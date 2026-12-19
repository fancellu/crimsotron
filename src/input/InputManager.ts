import { emptyInput, type InputFrame } from '../sim/types';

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
 * Unified input layer combining:
 * - Keyboard + Mouse (exact diagonal normalization for W+D etc.)
 * - Standard Gamepad API (twin-stick + deadzone + optional right-stick auto-fire + rumble)
 * - Touch overlay virtual dual-sticks + action buttons
 */
export class InputManager {
  public readonly keys = new Set<string>();
  public mouseNormX = 0.5;
  public mouseNormY = 0.5;
  public mouseDownLeft = false;
  public mouseDownRight = false;
  public gamepadAutoFire = true;
  public usingGamepad = false;
  public usingTouch = false;

  private pendingWeaponSlot: number | null = null;
  private pendingNextWeapon = false;
  private pendingPrevWeapon = false;
  private pendingDrop = false;
  private pendingReload = false;
  private pendingDash = false;
  private pendingSwap = false;
  private pendingPerkChoice: number | null = null;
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

  public queueWeaponSlot(slot: number): void {
    this.pendingWeaponSlot = slot;
  }

  public queuePerkChoice(idx: number): void {
    this.pendingPerkChoice = idx;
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
    const code = e.code;

    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (e.repeat) return;
    this.keys.add(code);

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
    } else if (code === 'Digit1') {
      this.pendingWeaponSlot = 0;
      this.pendingPerkChoice = 0;
    } else if (code === 'Digit2') {
      this.pendingWeaponSlot = 1;
      this.pendingPerkChoice = 1;
    } else if (code === 'Digit3') {
      this.pendingWeaponSlot = 2;
      this.pendingPerkChoice = 2;
    } else if (code === 'Digit4') {
      this.pendingPerkChoice = 3;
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
    this.usingGamepad = false;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.mouseNormX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      this.mouseNormY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    this.callbacks.onUserGesture();
    if (e.pointerType === 'touch') {
      this.usingTouch = true;
      return;
    }
    if (e.target !== this.canvas) return;
    this.usingGamepad = false;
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
    if (e.deltaY > 0) this.pendingNextWeapon = true;
    else this.pendingPrevWeapon = true;
  };

  public sample(screenToWorld: (nx: number, ny: number) => { x: number; y: number }): InputFrame {
    const out = emptyInput();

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
      this.usingGamepad = false;
    }

    out.moveX = kx;
    out.moveY = ky;
    out.fire = this.mouseDownLeft || this.keys.has('Space');
    out.dash = this.pendingDash;
    out.reload = this.pendingReload;
    out.dropWeapon = this.pendingDrop;
    out.nextWeapon = this.pendingNextWeapon;
    out.prevWeapon = this.pendingPrevWeapon;
    out.weaponSlot = this.pendingWeaponSlot;
    out.pickupInteract = this.pendingSwap;
    out.perkChoice = this.pendingPerkChoice;

    // 2. Gamepad twin-stick polling
    const gps = navigator.getGamepads?.();
    const gp = gps ? [...gps].find((g): g is Gamepad => g !== null && g.connected) : undefined;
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
        this.usingGamepad = true;
      }
      // D-Pad movement support
      if (gp.buttons[14]?.pressed) gx -= 1;
      if (gp.buttons[15]?.pressed) gx += 1;
      if (gp.buttons[12]?.pressed) gy -= 1;
      if (gp.buttons[13]?.pressed) gy += 1;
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
        this.usingGamepad = true;
        if (this.gamepadAutoFire && rMag > 0.3) {
          out.fire = true;
        }
      }

      // Edge-triggered gamepad buttons
      const pressed = (idx: number): boolean => !!gp.buttons[idx]?.pressed;
      const justPressed = (idx: number): boolean => pressed(idx) && !this.prevGpButtons[idx];

      if (pressed(7) || pressed(5)) out.fire = true; // RT / RB
      if (justPressed(6) || justPressed(4) || justPressed(0)) out.dash = true; // LT / LB / A
      if (justPressed(2)) {
        out.reload = true;
        out.pickupInteract = true;
      } // X
      if (justPressed(3)) out.nextWeapon = true; // Y
      if (justPressed(1)) out.dropWeapon = true; // B
      if (justPressed(9)) this.callbacks.onPauseToggle(); // Start

      this.prevGpButtons = gp.buttons.map((b) => b.pressed);
    }

    // 3. Touch dual-stick overlay
    if (this.touchState.moveX !== 0 || this.touchState.moveY !== 0) {
      out.moveX = this.touchState.moveX;
      out.moveY = this.touchState.moveY;
    }
    if (this.touchState.aimActive) {
      out.aimX = this.touchState.aimX;
      out.aimY = this.touchState.aimY;
    }
    if (this.touchState.fire) out.fire = true;
    if (this.touchState.dash) {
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

    return out;
  }
}
