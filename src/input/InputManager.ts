import { emptyInput, type InputDevice, type InputFrame } from '../sim/types';
import type { MenuInputFrame } from '../ui/MenuNavigator';

export interface TouchInputState {
  moveX: number;
  moveY: number;
  aimX: number;
  aimY: number;
  aimActive: boolean;
  fire: boolean;
  dash: boolean;
  reload: boolean;
  dropWeapon: boolean;
  pickupInteract: boolean;
}

export interface InputCallbacks {
  onPauseToggle(): void;
  onMuteToggle(): void;
  onCrtCycle(): void;
  onBotToggle(): void;
  onUserGesture(): void;
}

/**
 * Pure, DOM-free gate that disables analog stick menu navigation whenever
 * a dialog opens until both thumbsticks return to neutral (within deadzone).
 */
export class StickNeutralGate {
  private locked = false;

  public lock(): void {
    this.locked = true;
  }

  public isLocked(): boolean {
    return this.locked;
  }

  /**
   * Returns true when stick input is enabled.
   * While locked, waits until both left and right sticks return within `deadzone`.
   */
  public update(lx: number, ly: number, rx = 0, ry = 0, deadzone = 0.25): boolean {
    if (!this.locked) return true;
    if (Math.hypot(lx, ly) <= deadzone && Math.hypot(rx, ry) <= deadzone) {
      this.locked = false;
      return true;
    }
    return false;
  }
}

/**
 * Unified input layer combining:
 * - Keyboard + Mouse (exact diagonal normalization for W+D etc.)
 * - Standard Gamepad API (twin-stick + deadzone + LB/RB/DPad/Y weapon select + rumble)
 * - Touch overlay virtual dual-sticks + action buttons
 * - Menu input polling for universal Keyboard & Controller dialog navigation
 */
export class InputManager {
  public readonly keys = new Set<string>();
  public mouseNormX = 0.5;
  public mouseNormY = 0.5;
  public mouseDownLeft = false;
  public mouseDownRight = false;
  public gamepadAutoFire = true;
  public activeDevice: InputDevice = 'kbm';
  public usingGamepad = false;
  public usingTouch = false;

  private lastMouseClientX = -999;
  private lastMouseClientY = -999;

  private pendingWeaponSlot: number | null = null;
  private pendingNextWeapon = false;
  private pendingPrevWeapon = false;
  private pendingDrop = false;
  private pendingReload = false;
  private pendingDash = false;
  private pendingSwap = false;
  private pendingPerkChoice: number | null = null;
  private pendingOpenPerk = false;

  // Menu-only edge-triggered queues
  private pendingMenuNavX: -1 | 0 | 1 = 0;
  private pendingMenuNavY: -1 | 0 | 1 = 0;
  private pendingMenuConfirm = false;
  private pendingMenuCancel = false;
  private pendingMenuDigit: number | null = null;

  // Repeat timer for held controller stick / dpad in menus
  private menuRepeatTimer = 0;
  private lastMenuDirX: -1 | 0 | 1 = 0;
  private lastMenuDirY: -1 | 0 | 1 = 0;
  private readonly menuStickGate = new StickNeutralGate();

  // Post-menu grace prevents A/Enter/Space confirm from accidentally dashing/firing
  private postMenuGrace = 0;

  private prevGpButtons: boolean[] = [];

  public touchState: TouchInputState = {
    moveX: 0,
    moveY: 0,
    aimX: 0,
    aimY: 0,
    aimActive: false,
    fire: false,
    dash: false,
    reload: false,
    dropWeapon: false,
    pickupInteract: false,
  };

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly callbacks: InputCallbacks
  ) {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('wheel', this.handleWheel, { passive: true });
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('wheel', this.handleWheel);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
  }

  public onDialogOpened(): void {
    this.menuStickGate.lock();
    this.clearMenuQueues();
    this.lastMenuDirX = 0;
    this.lastMenuDirY = 0;
    this.menuRepeatTimer = 0;
  }

  public beginPostMenuGrace(seconds = 0.24): void {
    this.postMenuGrace = Math.max(this.postMenuGrace, seconds);
    this.pendingDash = false;
    this.pendingSwap = false;
    this.pendingDrop = false;
    this.pendingReload = false;
    this.pendingWeaponSlot = null;
    this.pendingPerkChoice = null;
    this.pendingOpenPerk = false;
    this.pendingMenuConfirm = false;
    this.pendingMenuCancel = false;
    this.pendingMenuDigit = null;
  }

  public queueWeaponSlot(slot: number): void {
    this.pendingWeaponSlot = slot;
  }

  public queuePerkChoice(idx: number): void {
    this.pendingPerkChoice = idx;
  }

  public queueOpenPerk(): void {
    this.pendingOpenPerk = true;
  }

  public clearMenuQueues(): void {
    this.pendingMenuNavX = 0;
    this.pendingMenuNavY = 0;
    this.pendingMenuConfirm = false;
    this.pendingMenuCancel = false;
    this.pendingMenuDigit = null;
  }

  public triggerRumble(intensity = 0.5, durationMs = 110): void {
    try {
      const gps = navigator.getGamepads?.();
      if (!gps) return;
      for (const gp of gps) {
        if (!gp) continue;
        const actuator = (gp as unknown as {
          vibrationActuator?: {
            playEffect?: (type: string, opts: Record<string, number>) => Promise<void>;
          };
        }).vibrationActuator;
        if (actuator?.playEffect) {
          void actuator.playEffect('dual-rumble', {
            startDelay: 0,
            duration: durationMs,
            weakMagnitude: intensity * 0.65,
            strongMagnitude: intensity,
          });
        }
      }
    } catch {
      // Safe no-op on browsers without haptics
    }
  }

  private setActiveDevice(dev: InputDevice): void {
    this.activeDevice = dev;
    this.usingGamepad = dev === 'gamepad';
    if (dev === 'touch') this.usingTouch = true;
  }

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.callbacks.onUserGesture();
    this.setActiveDevice('kbm');
    const code = e.code;

    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space' ||
      code === 'Tab'
    ) {
      e.preventDefault();
    }

    if (e.repeat) return;
    this.keys.add(code);

    // Universal menu navigation keys
    if (code === 'ArrowLeft' || code === 'KeyA') this.pendingMenuNavX = -1;
    else if (code === 'ArrowRight' || code === 'KeyD') this.pendingMenuNavX = 1;
    else if (code === 'ArrowUp' || code === 'KeyW') this.pendingMenuNavY = -1;
    else if (code === 'ArrowDown' || code === 'KeyS') this.pendingMenuNavY = 1;
    else if (code === 'Tab') {
      this.pendingMenuNavY = e.shiftKey ? -1 : 1;
      this.pendingOpenPerk = true;
    }
    else if (code === 'Enter' || code === 'Space' || code === 'NumpadEnter') this.pendingMenuConfirm = true;

    if (code === 'Escape' || code === 'KeyP') {
      this.callbacks.onPauseToggle();
    } else if (code === 'KeyM') {
      this.callbacks.onMuteToggle();
    } else if (code === 'F2') {
      e.preventDefault();
      this.callbacks.onCrtCycle();
    } else if (code === 'F8') {
      e.preventDefault();
      this.callbacks.onBotToggle();
    } else if (code === 'Digit1' || code === 'Numpad1') {
      this.pendingWeaponSlot = 0;
      this.pendingPerkChoice = 0;
      this.pendingMenuDigit = 0;
    } else if (code === 'Digit2' || code === 'Numpad2') {
      this.pendingWeaponSlot = 1;
      this.pendingPerkChoice = 1;
      this.pendingMenuDigit = 1;
    } else if (code === 'Digit3' || code === 'Numpad3') {
      this.pendingWeaponSlot = 2;
      this.pendingPerkChoice = 2;
      this.pendingMenuDigit = 2;
    } else if (code === 'Digit4' || code === 'Numpad4') {
      this.pendingPerkChoice = 3;
      this.pendingMenuDigit = 3;
    } else if (code === 'Digit5' || code === 'Numpad5') {
      this.pendingPerkChoice = 4;
      this.pendingMenuDigit = 4;
    } else if (code === 'Digit6' || code === 'Numpad6') {
      this.pendingPerkChoice = 5;
      this.pendingMenuDigit = 5;
    } else if (code === 'KeyG' || code === 'KeyQ') {
      this.pendingDrop = true;
    } else if (code === 'KeyR') {
      this.pendingReload = true;
    } else if (code === 'KeyE') {
      this.pendingSwap = true;
    } else if (code === 'ShiftLeft' || code === 'ShiftRight') {
      this.pendingDash = true;
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') return;
    // Ignore tiny desk-bump jitter so controller prompts don't flicker back to [E]
    const moveDist = Math.hypot(e.clientX - this.lastMouseClientX, e.clientY - this.lastMouseClientY);
    if (this.lastMouseClientX >= 0 && moveDist > 4) {
      this.setActiveDevice('kbm');
    }
    this.lastMouseClientX = e.clientX;
    this.lastMouseClientY = e.clientY;

    const rect = this.canvas.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.mouseNormX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      this.mouseNormY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    this.callbacks.onUserGesture();
    if (e.pointerType === 'touch') {
      this.setActiveDevice('touch');
      return;
    }
    this.setActiveDevice('kbm');
    if (e.target !== this.canvas) return;
    if (e.button === 0) this.mouseDownLeft = true;
    if (e.button === 2) {
      this.mouseDownRight = true;
      this.pendingDash = true;
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') return;
    if (e.button === 0) this.mouseDownLeft = false;
    if (e.button === 2) this.mouseDownRight = false;
  };

  private handleWheel = (e: WheelEvent): void => {
    if (Math.abs(e.deltaY) < 4) return;
    this.setActiveDevice('kbm');
    if (e.deltaY > 0) this.pendingNextWeapon = true;
    else this.pendingPrevWeapon = true;
  };

  private readGamepad(): Gamepad | undefined {
    const gps = navigator.getGamepads?.();
    if (!gps) return undefined;
    for (let i = 0; i < gps.length; i++) {
      const g = gps[i];
      if (g !== null && g !== undefined && g.connected) return g;
    }
    return undefined;
  }

  private syncPrevGamepadButtons(gp: Gamepad): void {
    const len = gp.buttons.length;
    if (this.prevGpButtons.length !== len) {
      this.prevGpButtons.length = len;
    }
    for (let i = 0; i < len; i++) {
      this.prevGpButtons[i] = gp.buttons[i]!.pressed;
    }
  }

  /**
   * During Bot Demo mode, still watch Gamepad Start button so controller users
   * can pause / exit the demo back to Title or take over.
   */
  public pollBotDemoGamepadControl(): 'pause' | 'none' {
    const gp = this.readGamepad();
    if (!gp) return 'none';
    const pressed = (idx: number): boolean => !!gp.buttons[idx]?.pressed;
    const justPressed = (idx: number): boolean => pressed(idx) && !this.prevGpButtons[idx];
    const shouldPause = justPressed(9); // Start
    if (shouldPause) {
      this.callbacks.onUserGesture();
      this.setActiveDevice('gamepad');
    }
    this.syncPrevGamepadButtons(gp);
    return shouldPause ? 'pause' : 'none';
  }

  /**
   * Poll keyboard & controller navigation input for ALL dialogs/overlays
   * (title, perk picker, pause/settings, victory/game-over).
   */
  public pollMenuInput(dt: number): MenuInputFrame {
    const out: MenuInputFrame = {
      navX: this.pendingMenuNavX,
      navY: this.pendingMenuNavY,
      confirm: this.pendingMenuConfirm,
      cancel: this.pendingMenuCancel,
      directDigit: this.pendingMenuDigit,
    };

    // Clear queued keyboard edges
    this.pendingMenuNavX = 0;
    this.pendingMenuNavY = 0;
    this.pendingMenuConfirm = false;
    this.pendingMenuCancel = false;
    this.pendingMenuDigit = null;

    // Also clear gameplay queues so switching back to playing is clean
    this.pendingWeaponSlot = null;
    this.pendingNextWeapon = false;
    this.pendingPrevWeapon = false;
    this.pendingDrop = false;
    this.pendingReload = false;
    this.pendingDash = false;
    this.pendingSwap = false;
    this.pendingPerkChoice = null;
    this.pendingOpenPerk = false;

    const gp = this.readGamepad();
    if (gp) {
      const pressed = (idx: number): boolean => !!gp.buttons[idx]?.pressed;
      const justPressed = (idx: number): boolean => pressed(idx) && !this.prevGpButtons[idx];

      // Detect any button or stick touch to flip prompt device to gamepad
      const lx = gp.axes[0] ?? 0;
      const ly = gp.axes[1] ?? 0;
      const rx = gp.axes[2] ?? 0;
      const ry = gp.axes[3] ?? 0;
      const sticksEnabled = this.menuStickGate.update(lx, ly, rx, ry);
      const anyBtn = gp.buttons.some((b) => b.pressed);
      if (anyBtn || Math.hypot(lx, ly) > 0.35) {
        this.callbacks.onUserGesture();
        this.setActiveDevice('gamepad');
      }

      // Continuous directional state (D-Pad OR Left Stick when unlocked)
      let dirX: -1 | 0 | 1 = 0;
      let dirY: -1 | 0 | 1 = 0;
      if (pressed(14) || (sticksEnabled && lx < -0.5)) dirX = -1;
      else if (pressed(15) || (sticksEnabled && lx > 0.5)) dirX = 1;
      if (pressed(12) || (sticksEnabled && ly < -0.5)) dirY = -1;
      else if (pressed(13) || (sticksEnabled && ly > 0.5)) dirY = 1;

      if (dirX !== this.lastMenuDirX || dirY !== this.lastMenuDirY) {
        if (dirX !== 0) out.navX = dirX;
        if (dirY !== 0) out.navY = dirY;
        this.menuRepeatTimer = 0.3;
        this.lastMenuDirX = dirX;
        this.lastMenuDirY = dirY;
      } else if (dirX !== 0 || dirY !== 0) {
        this.menuRepeatTimer -= dt;
        if (this.menuRepeatTimer <= 0) {
          if (dirX !== 0) out.navX = dirX;
          if (dirY !== 0) out.navY = dirY;
          this.menuRepeatTimer = 0.13;
        }
      }

      if (justPressed(0)) out.confirm = true; // A
      if (justPressed(1) || justPressed(9)) out.cancel = true; // B / Start

      this.syncPrevGamepadButtons(gp);
    }

    return out;
  }

  public sample(dt: number, screenToWorld: (nx: number, ny: number) => { x: number; y: number }): InputFrame {
    const out = emptyInput();
    if (this.postMenuGrace > 0) {
      this.postMenuGrace = Math.max(0, this.postMenuGrace - dt);
    }

    // Clear stale menu queues while playing
    this.clearMenuQueues();

    // 1. Keyboard movement (normalized so W+D moves at exact 45°, magnitude = 1)
    let kx = 0;
    let ky = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky += 1;
    const kLen = Math.hypot(kx, ky);
    if (kLen > 0) {
      kx /= kLen;
      ky /= kLen;
      this.setActiveDevice('kbm');
    }

    out.moveX = kx;
    out.moveY = ky;
    out.fire = (this.mouseDownLeft || this.keys.has('Space')) && this.postMenuGrace <= 0;
    out.dash = this.pendingDash && this.postMenuGrace <= 0;
    out.reload = this.pendingReload;
    out.dropWeapon = this.pendingDrop;
    out.nextWeapon = this.pendingNextWeapon;
    out.prevWeapon = this.pendingPrevWeapon;
    out.weaponSlot = this.pendingWeaponSlot;
    out.pickupInteract = this.pendingSwap;
    out.perkChoice = this.pendingPerkChoice;
    out.openPerkMenu = this.pendingOpenPerk && this.postMenuGrace <= 0;

    // 2. Gamepad twin-stick polling
    const gp = this.readGamepad();
    if (gp) {
      const deadzone = 0.16;
      const lx = gp.axes[0] ?? 0;
      const ly = gp.axes[1] ?? 0;
      const lMag = Math.hypot(lx, ly);
      let gx = 0;
      let gy = 0;
      if (lMag > deadzone) {
        const scaled = (lMag - deadzone) / (1 - deadzone);
        gx = (lx / lMag) * Math.min(1, scaled);
        gy = (ly / lMag) * Math.min(1, scaled);
        this.setActiveDevice('gamepad');
      }
      const gLen = Math.hypot(gx, gy);
      if (gLen > 0) {
        out.moveX = gLen > 1 ? gx / gLen : gx;
        out.moveY = gLen > 1 ? gy / gLen : gy;
      }

      const rx = gp.axes[2] ?? 0;
      const ry = gp.axes[3] ?? 0;
      const rMag = Math.hypot(rx, ry);
      if (rMag > 0.2) {
        out.aimX = rx / rMag;
        out.aimY = ry / rMag;
        this.setActiveDevice('gamepad');
        if (this.gamepadAutoFire && rMag > 0.3 && this.postMenuGrace <= 0) {
          out.fire = true;
        }
      }

      // Edge-triggered gamepad buttons
      const pressed = (idx: number): boolean => !!gp.buttons[idx]?.pressed;
      const justPressed = (idx: number): boolean => pressed(idx) && !this.prevGpButtons[idx];
      if (gp.buttons.some((b) => b.pressed)) {
        this.callbacks.onUserGesture();
        this.setActiveDevice('gamepad');
      }

      if (pressed(7) && this.postMenuGrace <= 0) out.fire = true; // RT
      if ((justPressed(6) || justPressed(0)) && this.postMenuGrace <= 0) out.dash = true; // LT / A
      if (justPressed(4) || justPressed(14)) out.prevWeapon = true; // LB / D-Pad Left
      if (justPressed(5) || justPressed(15) || justPressed(3)) out.nextWeapon = true; // RB / D-Pad Right / Y
      if (justPressed(2)) {
        out.reload = true;
        out.pickupInteract = true;
      } // X
      if (justPressed(1)) out.dropWeapon = true; // B
      if (justPressed(8) && this.postMenuGrace <= 0) out.openPerkMenu = true; // Select / View / Back
      if (justPressed(9)) this.callbacks.onPauseToggle(); // Start

      this.syncPrevGamepadButtons(gp);
    }

    // 3. Touch dual-stick overlay
    if (this.touchState.moveX !== 0 || this.touchState.moveY !== 0) {
      out.moveX = this.touchState.moveX;
      out.moveY = this.touchState.moveY;
      this.setActiveDevice('touch');
    }
    if (this.touchState.aimActive) {
      out.aimX = this.touchState.aimX;
      out.aimY = this.touchState.aimY;
      this.setActiveDevice('touch');
    }
    if (this.touchState.fire && this.postMenuGrace <= 0) out.fire = true;
    if (this.touchState.dash && this.postMenuGrace <= 0) {
      out.dash = true;
      this.touchState.dash = false;
    }
    if (this.touchState.reload) {
      out.reload = true;
      this.touchState.reload = false;
    }
    if (this.touchState.dropWeapon) {
      out.dropWeapon = true;
      this.touchState.dropWeapon = false;
    }
    if (this.touchState.pickupInteract) {
      out.pickupInteract = true;
      this.touchState.pickupInteract = false;
    }

    // Mouse world aim when not driven by gamepad stick / touch stick
    if (!this.usingGamepad && !this.touchState.aimActive) {
      const worldAim = screenToWorld(this.mouseNormX, this.mouseNormY);
      out.aimWorldX = worldAim.x;
      out.aimWorldY = worldAim.y;
    }

    // Clear one-shot queued actions
    this.pendingWeaponSlot = null;
    this.pendingNextWeapon = false;
    this.pendingPrevWeapon = false;
    this.pendingDrop = false;
    this.pendingReload = false;
    this.pendingDash = false;
    this.pendingSwap = false;
    this.pendingPerkChoice = null;
    this.pendingOpenPerk = false;

    return out;
  }
}
