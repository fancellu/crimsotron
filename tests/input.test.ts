import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputManager } from '../src/input/InputManager';
import { GameSim } from '../src/sim/GameSim';
import { FIXED_DT } from '../src/sim/types';

type Listener = (e: unknown) => void;

const BUTTON = { A: 0, B: 1, SELECT: 8, START: 9, RT: 7 };

function setup() {
  const listeners = new Map<string, Listener>();
  const target = {
    addEventListener: (type: string, fn: Listener) => listeners.set(type, fn),
    removeEventListener: (type: string) => listeners.delete(type),
  };
  const pad = {
    connected: true,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
  };
  let padPluggedIn = false;
  vi.stubGlobal('window', target);
  vi.stubGlobal('navigator', { getGamepads: () => (padPluggedIn ? [pad] : []) });

  const canvas = {
    ...target,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
  };
  const callbacks = {
    onPauseToggle: vi.fn(),
    onMuteToggle: vi.fn(),
    onCrtCycle: vi.fn(),
    onBotToggle: vi.fn(),
    onUserGesture: vi.fn(),
  };
  const input = new InputManager(canvas as unknown as HTMLCanvasElement, callbacks);

  return {
    input,
    callbacks,
    pad,
    plugInPad: () => (padPluggedIn = true),
    sample: () => input.sample(FIXED_DT, (nx, ny) => ({ x: nx * 1000, y: ny * 1000 })),
    key: (code: string) => {
      const e = { code, repeat: false, shiftKey: false, preventDefault: vi.fn() };
      listeners.get('keydown')!(e);
      listeners.get('keyup')!(e);
      return e;
    },
    fire: (type: string, e: object) => listeners.get(type)!(e),
  };
}

let t: ReturnType<typeof setup>;
beforeEach(() => {
  t = setup();
});
afterEach(() => vi.unstubAllGlobals());

describe('InputManager', () => {
  it.each(['Enter', 'NumpadEnter', 'Space'])(
    'suppresses the browser click for %s so a menu item is only activated once (#23)',
    (code) => {
      expect(t.key(code).preventDefault).toHaveBeenCalled();
      expect(t.input.pollMenuInput(FIXED_DT).confirm).toBe(true);
      expect(t.input.pollMenuInput(FIXED_DT).confirm).toBe(false);
    }
  );

  it.each(['Escape', 'KeyP'])('%s toggles pause once and does not also cancel the menu', (code) => {
    t.key(code);
    expect(t.callbacks.onPauseToggle).toHaveBeenCalledTimes(1);
    expect(t.input.pollMenuInput(FIXED_DT).cancel).toBe(false);
  });

  it('keeps the aim angle when the right stick is released (#25)', () => {
    t.plugInPad();
    const sim = new GameSim({ seed: 1 });
    const step = () => sim.step(FIXED_DT, t.sample());

    t.pad.axes = [0, 0, -1, 0];
    step();
    expect(Math.abs(sim.player.aimAngle)).toBeCloseTo(Math.PI);

    t.pad.axes = [0, 0, 0, 0];
    t.pad.buttons[BUTTON.RT]!.pressed = true;
    step();
    expect(Math.abs(sim.player.aimAngle)).toBeCloseTo(Math.PI);
  });

  it('keeps the aim angle when the touch aim pad is released (#25)', () => {
    Object.assign(t.input.touchState, { aimActive: true, aimX: 0, aimY: -1 });
    expect(t.sample()).toMatchObject({ aimX: 0, aimY: -1 });

    t.input.touchState.aimActive = false;
    expect(t.sample()).toMatchObject({ aimX: 0, aimY: 0 });
    expect(t.sample().aimWorldX).toBeUndefined();
  });

  it('aims at the mouse pointer when mouse and keyboard are in use', () => {
    t.fire('pointermove', { pointerType: 'mouse', clientX: 25, clientY: 75 });
    expect(t.sample()).toMatchObject({ aimWorldX: 250, aimWorldY: 750 });
  });

  it('lets gamepad Start pause both normal play and the bot demo, once per press', () => {
    t.plugInPad();
    t.pad.buttons[BUTTON.START]!.pressed = true;
    t.sample();
    t.sample();
    expect(t.callbacks.onPauseToggle).toHaveBeenCalledTimes(1);

    t.pad.buttons[BUTTON.START]!.pressed = false;
    expect(t.input.pollBotDemoGamepadControl()).toBe('none');
    t.pad.buttons[BUTTON.START]!.pressed = true;
    expect(t.input.pollBotDemoGamepadControl()).toBe('pause');
    expect(t.input.pollBotDemoGamepadControl()).toBe('none');
  });

  it('opens the perk menu with Tab or gamepad Select', () => {
    t.key('Tab');
    expect(t.sample().openPerkMenu).toBe(true);
    expect(t.sample().openPerkMenu).toBe(false);

    t.plugInPad();
    t.pad.buttons[BUTTON.SELECT]!.pressed = true;
    expect(t.sample().openPerkMenu).toBe(true);
  });

  it('ignores a held stick when a dialog opens, until it returns to neutral', () => {
    t.plugInPad();
    t.pad.axes = [1, 0, 0, 0];
    t.input.onDialogOpened();
    expect(t.input.pollMenuInput(FIXED_DT).navX).toBe(0);

    t.pad.axes = [0, 0, 0, 0];
    t.input.pollMenuInput(FIXED_DT);
    t.pad.axes = [1, 0, 0, 0];
    expect(t.input.pollMenuInput(FIXED_DT).navX).toBe(1);
  });
});
