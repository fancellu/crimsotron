import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { StickNeutralGate } from '../src/input/InputManager';
import { MenuNavModel, type MenuInputFrame, type MenuNavItem } from '../src/ui/MenuNavigator';

function emptyMenuInput(): MenuInputFrame {
  return { navX: 0, navY: 0, confirm: false, cancel: false, directDigit: null };
}

describe('Dialog Accessibility Invariant (Controller & Keyboard)', () => {
  it('verifies every .overlay dialog in index.html has interactive controls wired to HudController', () => {
    const html = readFileSync(resolve('index.html'), 'utf-8');
    const overlayMatches = [...html.matchAll(/<div id="([^"]+)" class="overlay[^"]*"/g)].map((m) => m[1]!);

    expect(overlayMatches).toEqual([
      'title-screen',
      'perk-screen',
      'pause-screen',
      'end-screen',
      'scores-screen',
      'quest-screen',
      'unlocks-screen',
    ]);

    const hudSrc = readFileSync(resolve('src/ui/HudController.ts'), 'utf-8');
    expect(hudSrc).toContain('getActiveOverlayElement');
    expect(hudSrc).toContain('this.titleEl');
    expect(hudSrc).toContain('this.perkEl');
    expect(hudSrc).toContain('this.pauseEl');
    expect(hudSrc).toContain('this.endEl');
    expect(hudSrc).toContain('this.scoresEl');
    expect(hudSrc).toContain('this.questEl');
    expect(hudSrc).toContain('this.unlocksEl');

    expect(html).toContain('id="btn-perk-ready"');
    expect(html).toContain('id="pause-unlocks"');
    const inputSrc = readFileSync(resolve('src/input/InputManager.ts'), 'utf-8');
    expect(inputSrc).toContain('openPerkMenu');
    const simSrc = readFileSync(resolve('src/sim/GameSim.ts'), 'utf-8');
    expect(simSrc).toContain('openPerkMenu()');

    const mainSrc = readFileSync(resolve('src/main.ts'), 'utf-8');
    expect(mainSrc).toContain('menuNav.update(');
    expect(mainSrc).toContain('pollMenuInput');
  });

  it('navigates Title Screen buttons with wrap-around and confirms focused item', () => {
    const model = new MenuNavModel();
    const items: MenuNavItem[] = [
      { id: 'btn-play-campaign', kind: 'button' },
      { id: 'btn-play-endless', kind: 'button' },
      { id: 'btn-watch-bot', kind: 'button' },
    ];
    model.syncOverlay('title-screen', items.length);
    expect(model.selectedIndex).toBe(0);

    // Move right twice -> Watch Bot Demo
    expect(model.step(items, { ...emptyMenuInput(), navX: 1 })).toEqual({ type: 'focus_change', index: 1 });
    expect(model.step(items, { ...emptyMenuInput(), navX: 1 })).toEqual({ type: 'focus_change', index: 2 });
    // Wrap around right -> Play Campaign
    expect(model.step(items, { ...emptyMenuInput(), navX: 1 })).toEqual({ type: 'focus_change', index: 0 });
    // Wrap around left -> Watch Bot Demo
    expect(model.step(items, { ...emptyMenuInput(), navX: -1 })).toEqual({ type: 'focus_change', index: 2 });
    // Confirm activates Watch Bot Demo
    expect(model.step(items, { ...emptyMenuInput(), confirm: true })).toEqual({ type: 'activate', index: 2 });
  });

  it('navigates Perk Selection modal via both D-Pad/Arrows+Confirm and direct Digit 1-4', () => {
    const model = new MenuNavModel();
    const items: MenuNavItem[] = [
      { id: 'perk-0', kind: 'button' },
      { id: 'perk-1', kind: 'button' },
      { id: 'perk-2', kind: 'button' },
      { id: 'perk-3', kind: 'button' },
    ];
    model.syncOverlay('perk-screen', items.length);
    expect(model.selectedIndex).toBe(0);

    model.step(items, { ...emptyMenuInput(), navX: 1 });
    expect(model.selectedIndex).toBe(1);
    expect(model.step(items, { ...emptyMenuInput(), confirm: true })).toEqual({ type: 'activate', index: 1 });

    // Direct digit shortcut selects & activates card 4 (index 3)
    expect(model.step(items, { ...emptyMenuInput(), directDigit: 3 })).toEqual({ type: 'activate', index: 3 });
  });

  it('adjusts range sliders left/right and handles cancel in Pause dialog', () => {
    const model = new MenuNavModel();
    const items: MenuNavItem[] = [
      { id: 'slider-sfx', kind: 'range' },
      { id: 'slider-music', kind: 'range' },
      { id: 'btn-resume', kind: 'button' },
    ];
    model.syncOverlay('pause-screen', items.length);

    expect(model.step(items, { ...emptyMenuInput(), navX: -1 })).toEqual({
      type: 'slider_step',
      index: 0,
      delta: -10,
    });
    expect(model.step(items, { ...emptyMenuInput(), navY: 1 })).toEqual({
      type: 'focus_change',
      index: 1,
    });
    expect(model.step(items, { ...emptyMenuInput(), cancel: true })).toEqual({
      type: 'cancel',
      index: 1,
    });
  });

  it('prevents Escape/KeyP double-triggering onPauseToggle and menu cancel on the same frame', () => {
    const inputSrc = readFileSync(resolve('src/input/InputManager.ts'), 'utf-8');
    // Regression guard: Escape/KeyP must only call onPauseToggle(), never also set pendingMenuCancel
    const escBlock = inputSrc.match(/if \(code === 'Escape' \|\| code === 'KeyP'\) \{[\s\S]*?\}/);
    expect(escBlock).not.toBeNull();
    expect(escBlock![0]).toContain('onPauseToggle()');
    expect(escBlock![0]).not.toContain('pendingMenuCancel = true');

    // Controller Start must also be polled during Bot Demo mode
    expect(inputSrc).toContain('pollBotDemoGamepadControl');
    const mainSrc = readFileSync(resolve('src/main.ts'), 'utf-8');
    expect(mainSrc).toContain('pollBotDemoGamepadControl');
    expect(mainSrc).toContain('clearMenuQueues');
  });

  it('locks controller sticks when any dialog opens until both sticks return to neutral', () => {
    const gate = new StickNeutralGate();
    expect(gate.isLocked()).toBe(false);
    expect(gate.update(0.9, 0, 0, 0)).toBe(true);

    // Lock when dialog opens
    gate.lock();
    expect(gate.isLocked()).toBe(true);

    // Still locked while left stick is held
    expect(gate.update(0.85, 0, 0, 0)).toBe(false);
    expect(gate.isLocked()).toBe(true);

    // Left stick released, right stick still deflected -> remains locked
    expect(gate.update(0, 0, -0.75, 0)).toBe(false);
    expect(gate.isLocked()).toBe(true);

    // Both sticks within neutral deadzone (<= 0.25) -> unlocks immediately
    expect(gate.update(0.1, 0.1, 0.05, -0.1)).toBe(true);
    expect(gate.isLocked()).toBe(false);

    // Subsequent deflections work normally until locked again
    expect(gate.update(0.9, 0, 0, 0)).toBe(true);

    const inputSrc = readFileSync(resolve('src/input/InputManager.ts'), 'utf-8');
    expect(inputSrc).toContain('menuStickGate');
    expect(inputSrc).toContain('public onDialogOpened()');
    const mainSrc = readFileSync(resolve('src/main.ts'), 'utf-8');
    expect(mainSrc).toContain('input.onDialogOpened()');
  });

  it('exposes the playable Cyber-Llama avatar toggle in Title & Pause dialogs with persistence', () => {
    const html = readFileSync(resolve('index.html'), 'utf-8');
    expect(html).toContain('id="btn-title-avatar"');
    expect(html).toContain('id="btn-avatar"');
    const hudSrc = readFileSync(resolve('src/ui/HudController.ts'), 'utf-8');
    expect(hudSrc).toContain('onToggleAvatar');
    const mainSrc = readFileSync(resolve('src/main.ts'), 'utf-8');
    expect(mainSrc).toContain('onToggleAvatar');
    expect(mainSrc).toContain('crimsotron.avatar');
  });
});
