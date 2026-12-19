export interface MenuInputFrame {
  navX: -1 | 0 | 1;
  navY: -1 | 0 | 1;
  confirm: boolean;
  cancel: boolean;
  directDigit: number | null; // 0-based (key 1 -> 0, key 4 -> 3)
}

export interface MenuNavItem {
  id: string;
  kind: 'button' | 'range';
}

export interface MenuNavAction {
  type: 'none' | 'focus_change' | 'activate' | 'slider_step' | 'cancel';
  index: number;
  delta?: number;
}

/**
 * Pure, DOM-free dialog navigation state machine.
 * Enforces the accessibility invariant that EVERY dialog is 100% navigable
 * and actionable from both keyboard and controller without a mouse.
 */
export class MenuNavModel {
  public overlayId: string | null = null;
  public selectedIndex = 0;

  public syncOverlay(overlayId: string | null, itemCount: number): void {
    if (overlayId !== this.overlayId) {
      this.overlayId = overlayId;
      this.selectedIndex = 0;
    } else if (itemCount > 0) {
      this.selectedIndex = ((this.selectedIndex % itemCount) + itemCount) % itemCount;
    } else {
      this.selectedIndex = 0;
    }
  }

  public setFocusIndex(idx: number, itemCount: number): void {
    if (itemCount <= 0) {
      this.selectedIndex = 0;
      return;
    }
    this.selectedIndex = Math.max(0, Math.min(itemCount - 1, idx));
  }

  public step(items: readonly MenuNavItem[], input: MenuInputFrame): MenuNavAction {
    if (items.length === 0) {
      return input.cancel ? { type: 'cancel', index: -1 } : { type: 'none', index: -1 };
    }

    if (input.cancel) {
      return { type: 'cancel', index: this.selectedIndex };
    }

    if (input.directDigit !== null && input.directDigit >= 0 && input.directDigit < items.length) {
      const target = items[input.directDigit]!;
      if (target.kind === 'button') {
        this.selectedIndex = input.directDigit;
        return { type: 'activate', index: input.directDigit };
      }
    }

    const current = items[this.selectedIndex] ?? items[0]!;

    // Left/Right on range slider adjusts value instead of moving focus
    if (current.kind === 'range' && input.navX !== 0) {
      return { type: 'slider_step', index: this.selectedIndex, delta: input.navX * 10 };
    }

    const dir = input.navY !== 0 ? input.navY : input.navX;
    if (dir !== 0) {
      const next = (this.selectedIndex + dir + items.length) % items.length;
      if (next !== this.selectedIndex) {
        this.selectedIndex = next;
        return { type: 'focus_change', index: next };
      }
    }

    if (input.confirm && current.kind === 'button') {
      return { type: 'activate', index: this.selectedIndex };
    }

    return { type: 'none', index: this.selectedIndex };
  }
}

export interface MenuNavigatorCallbacks {
  onCancel(): void;
  onActivate?(): void;
}

/**
 * DOM adapter that wires MenuNavModel to every visible `.overlay` dialog.
 * Adds unmistakable `.menu-focus` styling and supports hover sync + range sliders.
 */
export class MenuNavigator {
  public readonly model = new MenuNavModel();
  private lastFocusedEl: HTMLElement | null = null;
  private boundHoverEls = new WeakSet<HTMLElement>();
  private lastSignature = '';

  constructor(private readonly cb: MenuNavigatorCallbacks) {}

  private getItems(overlay: HTMLElement): HTMLElement[] {
    const raw = overlay.querySelectorAll<HTMLElement>('button, input[type="range"]');
    const out: HTMLElement[] = [];
    raw.forEach((el) => {
      if (el.classList.contains('hidden')) return;
      if ((el as HTMLButtonElement).disabled) return;
      // Check hidden ancestors inside the overlay
      if (el.closest('.hidden') && el.closest('.hidden') !== overlay) return;
      if (el.offsetParent === null) return;
      out.push(el);
    });
    return out;
  }

  public clearFocus(): void {
    if (this.lastFocusedEl) {
      this.lastFocusedEl.classList.remove('menu-focus');
      this.lastFocusedEl.closest('.slider-row')?.classList.remove('menu-focus');
      this.lastFocusedEl = null;
    }
    this.model.syncOverlay(null, 0);
    this.lastSignature = '';
  }

  public update(activeOverlay: HTMLElement | null, input: MenuInputFrame): void {
    if (!activeOverlay || activeOverlay.classList.contains('hidden')) {
      this.clearFocus();
      return;
    }

    const els = this.getItems(activeOverlay);
    const sig = `${activeOverlay.id}:${els.map((e) => e.id || e.dataset.perkIdx || e.textContent?.slice(0, 8) || '').join('|')}`;
    const wasNewOverlay = activeOverlay.id !== this.model.overlayId || sig !== this.lastSignature;
    this.model.syncOverlay(activeOverlay.id, els.length);
    if (wasNewOverlay) {
      this.model.setFocusIndex(0, els.length);
      this.lastSignature = sig;
    }

    // Bind pointer hover so mouse & controller focus stay in harmony
    els.forEach((el) => {
      if (this.boundHoverEls.has(el)) return;
      this.boundHoverEls.add(el);
      el.addEventListener('pointerenter', () => {
        if (this.model.overlayId === activeOverlay.id) {
          const currentEls = this.getItems(activeOverlay);
          const realIdx = currentEls.indexOf(el);
          if (realIdx >= 0) {
            this.model.setFocusIndex(realIdx, currentEls.length);
            this.applyVisualFocus(currentEls[realIdx]!);
          }
        }
      });
    });

    const items: MenuNavItem[] = els.map((el, idx) => ({
      id: el.id || String(idx),
      kind: el.tagName === 'INPUT' ? 'range' : 'button',
    }));

    const action = this.model.step(items, input);

    if (action.type === 'cancel') {
      this.cb.onCancel();
      return;
    }

    const focused = els[this.model.selectedIndex] ?? null;
    if (focused) {
      this.applyVisualFocus(focused);
    }

    if (action.type === 'slider_step' && focused instanceof HTMLInputElement && action.delta) {
      const min = Number(focused.min || '0');
      const max = Number(focused.max || '100');
      const next = Math.max(min, Math.min(max, Number(focused.value) + action.delta));
      focused.value = String(next);
      focused.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (action.type === 'activate' && focused) {
      this.cb.onActivate?.();
      focused.click();
    }
  }

  private applyVisualFocus(el: HTMLElement): void {
    if (this.lastFocusedEl === el) return;
    if (this.lastFocusedEl) {
      this.lastFocusedEl.classList.remove('menu-focus');
      this.lastFocusedEl.closest('.slider-row')?.classList.remove('menu-focus');
    }
    el.classList.add('menu-focus');
    el.closest('.slider-row')?.classList.add('menu-focus');
    this.lastFocusedEl = el;
  }
}
