import type { InputManager } from './InputManager';

/**
 * Virtual twin-stick touch controls overlay with left move stick,
 * right aim+fire stick, and tactile DASH / RELOAD / DROP / SWAP buttons.
 */
export class TouchOverlay {
  public readonly root: HTMLDivElement;
  private enabled = false;
  private movePointerId: number | null = null;
  private aimPointerId: number | null = null;
  private moveCenter = { x: 0, y: 0 };
  private aimCenter = { x: 0, y: 0 };
  private readonly moveKnob: HTMLDivElement;
  private readonly aimKnob: HTMLDivElement;
  private readonly movePad: HTMLDivElement;
  private readonly aimPad: HTMLDivElement;

  constructor(private readonly input: InputManager) {
    this.root = document.createElement('div');
    this.root.className = 'touch-overlay hidden';

    this.movePad = document.createElement('div');
    this.movePad.className = 'touch-stick left';
    this.moveKnob = document.createElement('div');
    this.moveKnob.className = 'touch-knob';
    this.movePad.appendChild(this.moveKnob);

    this.aimPad = document.createElement('div');
    this.aimPad.className = 'touch-stick right';
    this.aimKnob = document.createElement('div');
    this.aimKnob.className = 'touch-knob aim';
    this.aimPad.appendChild(this.aimKnob);

    const actions = document.createElement('div');
    actions.className = 'touch-actions';
    const makeBtn = (label: string, onTap: () => void, cls = ''): HTMLButtonElement => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `touch-btn ${cls}`;
      b.textContent = label;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        onTap();
      });
      return b;
    };

    actions.append(
      makeBtn('DASH', () => {
        this.input.touchState.dash = true;
      }, 'cyan'),
      makeBtn('RELOAD', () => {
        this.input.touchState.reload = true;
      }),
      makeBtn('SWAP', () => {
        this.input.touchState.pickupInteract = true;
      }, 'gold'),
      makeBtn('DROP', () => {
        this.input.touchState.dropWeapon = true;
      }, 'red')
    );

    this.root.append(this.movePad, this.aimPad, actions);
    document.body.appendChild(this.root);

    this.bindStick(this.movePad, this.moveKnob, 'move');
    this.bindStick(this.aimPad, this.aimKnob, 'aim');

    // Auto-show on touch devices when first tapped
    if ('ontouchstart' in window || navigator.maxTouchPoints > 0) {
      this.setEnabled(true);
    }
  }

  public setEnabled(on: boolean): void {
    this.enabled = on;
    this.root.classList.toggle('hidden', !on);
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  private bindStick(pad: HTMLDivElement, knob: HTMLDivElement, kind: 'move' | 'aim'): void {
    const maxR = 42;
    pad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      pad.setPointerCapture(e.pointerId);
      const rect = pad.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      if (kind === 'move') {
        this.movePointerId = e.pointerId;
        this.moveCenter = { x: cx, y: cy };
      } else {
        this.aimPointerId = e.pointerId;
        this.aimCenter = { x: cx, y: cy };
        this.input.touchState.aimActive = true;
        this.input.touchState.fire = true;
      }
      updateStick(e);
    });

    const updateStick = (e: PointerEvent): void => {
      const id = kind === 'move' ? this.movePointerId : this.aimPointerId;
      if (e.pointerId !== id) return;
      const center = kind === 'move' ? this.moveCenter : this.aimCenter;
      const dx = e.clientX - center.x;
      const dy = e.clientY - center.y;
      const d = Math.hypot(dx, dy);
      const clamped = Math.min(maxR, d);
      const nx = d > 1 ? dx / d : 0;
      const ny = d > 1 ? dy / d : 0;
      knob.style.transform = `translate(${nx * clamped}px, ${ny * clamped}px)`;
      if (kind === 'move') {
        this.input.touchState.moveX = nx * (clamped / maxR);
        this.input.touchState.moveY = ny * (clamped / maxR);
      } else {
        if (d > 6) {
          this.input.touchState.aimX = nx;
          this.input.touchState.aimY = ny;
        }
        this.input.touchState.aimActive = true;
        this.input.touchState.fire = d > 10;
      }
    };

    const endStick = (e: PointerEvent): void => {
      const id = kind === 'move' ? this.movePointerId : this.aimPointerId;
      if (e.pointerId !== id) return;
      knob.style.transform = 'translate(0px, 0px)';
      if (kind === 'move') {
        this.movePointerId = null;
        this.input.touchState.moveX = 0;
        this.input.touchState.moveY = 0;
      } else {
        this.aimPointerId = null;
        this.input.touchState.aimActive = false;
        this.input.touchState.fire = false;
      }
    };

    pad.addEventListener('pointermove', updateStick);
    pad.addEventListener('pointerup', endStick);
    pad.addEventListener('pointercancel', endStick);
  }
}
