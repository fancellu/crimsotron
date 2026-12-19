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
 * Caches queried items per overlay/contentVersion and uses pure class-based
 * visibility (never `offsetParent`), avoiding per-frame forced layout passes.
 */
export class MenuNavigator {
  public readonly model = new MenuNavModel();
  private lastFocusedEl: HTMLElement | null = null;
  private boundHoverEls = new WeakSet<HTMLElement>();
  private cachedOverlayId: string | null = null;
  private cachedVersion = -1;
  private cachedEls: HTMLElement[] = [];
  private cachedItems: MenuNavItem[] = [];

  constructor(private readonly cb: MenuNavigatorCallbacks) {}

  private queryItems(overlay: HTMLElement): void {
    const raw = overlay.querySelectorAll<HTMLElement>('button, input[type="range"]');
    const els: HTMLElement[] = [];
    const items: MenuNavItem[] = [];
    for (let i = 0; i < raw.length; i++) {
      const el = raw[i]!;
      if (el.classList.contains('hidden')) continue;
      if ((el as HTMLButtonElement).disabled) continue;
      // Pure class-based visibility check (zero forced layout!)
      const hiddenAncestor = el.closest('.hidden');
      if (hiddenAncestor && hiddenAncestor !== overlay) continue;
      els.push(el);
      items.push({
        id: el.id || String(els.length - 1),
        kind: el.tagName === 'INPUT' ? 'range' : 'button',
      });

      if (!this.boundHoverEls.has(el)) {
        this.boundHoverEls.add(el);
        el.addEventListener('pointerenter', () => {
          if (this.model.overlayId === overlay.id) {
            const realIdx = this.cachedEls.indexOf(el);
            if (realIdx >= 0) {
              this.model.setFocusIndex(realIdx, this.cachedEls.length);
              this.applyVisualFocus(this.cachedEls[realIdx]!);
            }
          }
        });
      }
    }
    this.cachedEls = els;
    this.cachedItems = items;
  }

  public clearFocus(): void {
    if (this.lastFocusedEl) {
      this.lastFocusedEl.classList.remove('menu-focus');
      this.lastFocusedEl.closest('.slider-row')?.classList.remove('menu-focus');
      this.lastFocusedEl = null;
    }
    this.model.syncOverlay(null, 0);
    this.cachedOverlayId = null;
    this.cachedVersion = -1;
    this.cachedEls = [];
    this.cachedItems = [];
  }

  public update(activeOverlay: HTMLElement | null, input: MenuInputFrame, contentVersion = 0): void {
    if (!activeOverlay || activeOverlay.classList.contains('hidden')) {
      this.clearFocus();
      return;
    }

    const overlayChanged = activeOverlay.id !== this.cachedOverlayId;
    const versionChanged = contentVersion !== this.cachedVersion;
    if (overlayChanged || versionChanged || this.cachedEls.length === 0) {
      this.cachedOverlayId = activeOverlay.id;
      this.cachedVersion = contentVersion;
      this.queryItems(activeOverlay);
      this.model.syncOverlay(activeOverlay.id, this.cachedEls.length);
      if (overlayChanged) {
        this.model.setFocusIndex(0, this.cachedEls.length);
      }
    }

    const action = this.model.step(this.cachedItems, input);

    if (action.type === 'cancel') {
      this.cb.onCancel();
      return;
    }

    const focused = this.cachedEls[this.model.selectedIndex] ?? null;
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
