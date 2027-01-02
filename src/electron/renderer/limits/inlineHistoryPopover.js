// @ts-check
'use strict';

// In-window top-layer Quota History popover for platforms where global window
// positioning is unavailable (e.g. native Linux Wayland). Reuses the shared
// `TokenMonitorLimitsHistoryView` directly inside a `[popover="manual"]` card
// anchored to the triggering row in viewport coordinates, avoiding external
// window placement and `screen.getCursorScreenPoint()`.
(function exposeInlineLimitsHistoryPopover(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) Object.assign(root, { TokenMonitorInlineLimitsHistoryPopover: api });
})(typeof window !== 'undefined' ? window : null, function createInlineLimitsHistoryPopoverApi() {
  const VIEWPORT_GUTTER = 8;
  const ANCHOR_GAP = 6;
  const MAX_POPOVER_WIDTH = 310;
  const MAX_POPOVER_HEIGHT = 420;
  const LEAVE_CLOSE_DELAY_MS = 260;

  /**
   * Compute viewport-clamped popover coordinates relative to an anchor row rect.
   *
   * @param {{ x?: number, y?: number, left?: number, top?: number, width: number, height: number } | null | undefined} rect
   * @param {{ width: number, height: number }} viewport
   * @param {{ width?: number, height?: number }} [size]
   */
  function computePopoverPosition(rect, viewport, size = {}) {
    const vw = Math.max(120, Math.round(Number(viewport?.width) || 340));
    const vh = Math.max(160, Math.round(Number(viewport?.height) || 600));
    const maxWidth = Math.max(120, Math.min(MAX_POPOVER_WIDTH, vw - VIEWPORT_GUTTER * 2));
    const width = Math.min(maxWidth, Math.max(200, Math.round(Number(size.width) || maxWidth)));
    const maxHeight = Math.max(140, Math.min(MAX_POPOVER_HEIGHT, vh - VIEWPORT_GUTTER * 2));
    const measuredHeight = Math.round(Number(size.height) || 0);
    const height = measuredHeight > 0 ? Math.min(maxHeight, measuredHeight) : maxHeight;

    const anchorLeft = Number.isFinite(Number(rect?.left)) ? Number(rect?.left) : Number(rect?.x ?? VIEWPORT_GUTTER);
    const anchorTop = Number.isFinite(Number(rect?.top)) ? Number(rect?.top) : Number(rect?.y ?? VIEWPORT_GUTTER);
    const anchorWidth = Math.max(0, Number(rect?.width) || 0);
    const anchorHeight = Math.max(0, Number(rect?.height) || 0);
    const anchorBottom = anchorTop + anchorHeight;

    const spaceBelow = Math.max(0, vh - anchorBottom - ANCHOR_GAP - VIEWPORT_GUTTER);
    const spaceAbove = Math.max(0, anchorTop - ANCHOR_GAP - VIEWPORT_GUTTER);
    const openAbove = spaceBelow < Math.min(height, 260) && spaceAbove > spaceBelow;

    const preferredLeft = anchorLeft + (anchorWidth - width) / 2;
    const left = Math.round(Math.max(VIEWPORT_GUTTER, Math.min(preferredLeft, vw - width - VIEWPORT_GUTTER)));

    let top;
    let availableHeight;
    if (openAbove) {
      availableHeight = Math.min(maxHeight, Math.max(140, spaceAbove));
      const actualHeight = measuredHeight > 0 ? Math.min(availableHeight, measuredHeight) : availableHeight;
      top = anchorTop - ANCHOR_GAP - actualHeight;
    } else {
      availableHeight = Math.min(maxHeight, Math.max(140, spaceBelow));
      top = anchorBottom + ANCHOR_GAP;
    }
    const clampedTop = Math.round(Math.max(
      VIEWPORT_GUTTER,
      Math.min(top, vh - Math.min(availableHeight, height) - VIEWPORT_GUTTER)
    ));

    return {
      left,
      top: clampedTop,
      width,
      maxHeight: Math.min(maxHeight, vh - VIEWPORT_GUTTER * 2),
      side: openAbove ? 'top' : 'bottom'
    };
  }

  /**
   * @param {{
   *   document: Document,
   *   window?: Window & typeof globalThis,
   *   read: (key: string) => Promise<any>,
   *   rememberWindow?: (provider: string, windowKey: string) => void,
   *   getOpenMode?: () => string,
   *   onStateChange?: (open: boolean, key: string) => void,
   *   createView?: (options: any) => { element: HTMLElement, update: (payload: any, opts?: any) => void, drawTrend?: () => void },
   *   setTimer?: typeof setTimeout,
   *   clearTimer?: typeof clearTimeout
   * }} options
   */
  function create({
    document,
    window: win = /** @type {any} */ (document?.defaultView),
    read,
    rememberWindow = () => {},
    getOpenMode = () => 'hover',
    onStateChange = () => {},
    createView,
    setTimer = setTimeout,
    clearTimer = clearTimeout
  }) {
    const viewFactory = createView || ((/** @type {any} */ opts) => /** @type {any} */ (win)?.TokenMonitorLimitsHistoryView?.create?.(opts));
    /** @type {HTMLElement | null} */
    let popover = null;
    /** @type {{ element: HTMLElement, update: (payload: any, opts?: any) => void, drawTrend?: () => void } | null} */
    let view = null;
    /** @type {ResizeObserver | null} */
    let resizeObserver = null;
    let opened = false;
    let pinned = false;
    let activeKey = '';
    let activeSource = '';
    /** @type {{ x: number, y: number, width: number, height: number } | null} */
    let anchorRect = null;
    let pointerInsidePopover = false;
    let requestSeq = 0;
    let refreshSeq = 0;
    /** @type {ReturnType<typeof setTimeout> | null} */
    let closeTimer = null;
    let positionFrame = 0;
    let disposed = false;

    function cancelCloseTimer() {
      if (closeTimer !== null) {
        clearTimer(closeTimer);
        closeTimer = null;
      }
    }

    function liveAnchorRect() {
      if (activeKey && typeof document.querySelectorAll === 'function') {
        for (const node of document.querySelectorAll('[data-limit-history]')) {
          const el = /** @type {HTMLElement} */ (node);
          if (el.dataset?.limitHistory === activeKey && el.isConnected) {
            const r = el.getBoundingClientRect();
            if (r.width > 0 || r.height > 0) return { x: r.x, y: r.y, width: r.width, height: r.height };
          }
        }
      }
      return anchorRect;
    }

    function position() {
      if (!opened || !popover) return;
      const vw = Number(win?.innerWidth) || 340;
      const vh = Number(win?.innerHeight) || 600;
      const measured = popover.getBoundingClientRect ? popover.getBoundingClientRect() : { height: 0 };
      const contentHeight = view?.element?.scrollHeight
        ? view.element.scrollHeight + 24
        : (measured.height || 0);
      const pos = computePopoverPosition(liveAnchorRect(), { width: vw, height: vh }, { height: contentHeight });
      popover.style.left = `${pos.left}px`;
      popover.style.top = `${pos.top}px`;
      popover.style.width = `${pos.width}px`;
      popover.style.maxHeight = `${pos.maxHeight}px`;
      popover.dataset.side = pos.side;
      view?.drawTrend?.();
    }

    function schedulePosition() {
      if (!opened || disposed) return;
      if (positionFrame) return;
      const raf = typeof win?.requestAnimationFrame === 'function'
        ? win.requestAnimationFrame.bind(win)
        : (/** @type {FrameRequestCallback} */ cb) => { cb(0); return 0; };
      positionFrame = raf(() => {
        positionFrame = 0;
        position();
      });
    }

    function ensurePopover() {
      if (popover && view) return true;
      if (typeof viewFactory !== 'function') return false;
      const built = viewFactory({
        nonActivating: false,
        onSelect: () => schedulePosition(),
        /**
         * @param {string} provider
         * @param {string} key
         */
        rememberWindow(provider, key) {
          try { rememberWindow(provider, key); } catch (_) {}
        }
      });
      if (!built?.element) return false;
      view = built;
      const host = document.createElement('div');
      host.className = 'quota-history-popover';
      host.setAttribute('popover', 'manual');
      host.setAttribute('role', 'dialog');
      host.setAttribute('tabindex', '-1');
      host.hidden = true;
      host.append(built.element);
      host.addEventListener('pointerenter', () => {
        pointerInsidePopover = true;
        cancelCloseTimer();
      });
      host.addEventListener('pointerleave', () => {
        pointerInsidePopover = false;
        scheduleLeaveClose();
      });
      document.body.append(host);
      popover = host;
      if (typeof win?.ResizeObserver === 'function') {
        resizeObserver = new win.ResizeObserver(() => {
          if (opened) view?.drawTrend?.();
        });
        resizeObserver.observe(built.element);
      }
      return true;
    }

    function showHost() {
      if (!popover) return;
      popover.hidden = false;
      if (typeof popover.showPopover === 'function') {
        try {
          if (!popover.matches?.(':popover-open')) popover.showPopover();
        } catch (_) {}
      }
    }

    function hideHost() {
      if (!popover) return;
      if (typeof popover.hidePopover === 'function') {
        try {
          if (popover.matches?.(':popover-open')) popover.hidePopover();
        } catch (_) {}
      }
      popover.hidden = true;
    }

    function close() {
      cancelCloseTimer();
      requestSeq += 1;
      refreshSeq += 1;
      if (positionFrame && typeof win?.cancelAnimationFrame === 'function') {
        win.cancelAnimationFrame(positionFrame);
      }
      positionFrame = 0;
      const wasOpen = opened || Boolean(activeKey);
      opened = false;
      pinned = false;
      activeKey = '';
      activeSource = '';
      anchorRect = null;
      pointerInsidePopover = false;
      hideHost();
      if (wasOpen) onStateChange(false, '');
    }

    function scheduleLeaveClose() {
      cancelCloseTimer();
      if (!opened || pinned || pointerInsidePopover) return;
      closeTimer = setTimer(() => {
        closeTimer = null;
        if (!opened || pinned || pointerInsidePopover) return;
        close();
      }, LEAVE_CLOSE_DELAY_MS);
    }

    /**
     * @param {string} key
     * @param {{ x: number, y: number, width: number, height: number }} rect
     * @param {boolean} [interactive]
     */
    async function open(key, rect, interactive = false) {
      if (disposed || typeof key !== 'string' || !key) return false;
      const openMode = getOpenMode();
      if (openMode === 'off') { close(); return false; }
      if (!interactive && (openMode === 'click' || pinned)) return false;

      if (opened && activeKey === key) {
        cancelCloseTimer();
        if (interactive) {
          if (pinned) {
            close();
            return true;
          }
          pinned = true;
        }
        anchorRect = rect || anchorRect;
        schedulePosition();
        return true;
      }

      if (!ensurePopover()) return false;
      cancelCloseTimer();
      const seq = ++requestSeq;
      let payload;
      try {
        payload = await read(key);
      } catch (_) {
        return false;
      }
      if (disposed || seq !== requestSeq) return false;
      if (!payload || getOpenMode() === 'off' || (!interactive && getOpenMode() === 'click')) {
        if (opened && activeKey === key) close();
        return false;
      }

      activeKey = key;
      activeSource = String(payload.source || '');
      anchorRect = rect || null;
      pinned = interactive === true;
      const wasOpen = opened;
      opened = true;
      if (popover) {
        if (payload.color) popover.style.setProperty('--quota-history-accent', payload.color);
        else popover.style.removeProperty('--quota-history-accent');
        const label = typeof /** @type {any} */ (win)?.TokenMonitorI18n?.translate === 'function'
          ? /** @type {any} */ (win).TokenMonitorI18n.translate(payload.locale || 'en', 'limits.history.open')
          : 'Quota history';
        popover.setAttribute('aria-label', label);
      }
      view?.update(payload, { opening: !wasOpen });
      showHost();
      position();
      schedulePosition();
      onStateChange(true, key);
      return true;
    }

    /** @param {string} key */
    function enter(key) {
      if (opened && (!key || key === activeKey)) cancelCloseTimer();
    }

    /** @param {string} key */
    function leave(key) {
      if (!opened) return;
      if (key && key !== activeKey) return;
      scheduleLeaveClose();
    }

    async function refresh() {
      if (disposed || !opened || !activeKey) return;
      if (getOpenMode() === 'off' || (getOpenMode() === 'click' && !pinned)) {
        close();
        return;
      }
      const seq = ++refreshSeq;
      const targetKey = activeKey;
      let payload;
      try {
        payload = await read(targetKey);
      } catch (_) {
        return;
      }
      if (disposed || seq !== refreshSeq || !opened || activeKey !== targetKey) return;
      if (payload === undefined) return;
      if (!payload || (activeSource && payload.source && payload.source !== activeSource)) {
        close();
        return;
      }
      if (popover && payload.color) popover.style.setProperty('--quota-history-accent', payload.color);
      view?.update(payload, { opening: false });
      schedulePosition();
    }

    /** @param {EventTarget | null} target */
    function containsTarget(target) {
      return Boolean(popover && target && typeof /** @type {any} */ (popover).contains === 'function' && popover.contains(/** @type {Node} */ (target)));
    }

    const onViewportChange = () => { if (opened) schedulePosition(); };
    win?.addEventListener?.('resize', onViewportChange);
    win?.addEventListener?.('scroll', onViewportChange, true);

    function destroy() {
      disposed = true;
      close();
      win?.removeEventListener?.('resize', onViewportChange);
      win?.removeEventListener?.('scroll', onViewportChange, true);
      resizeObserver?.disconnect?.();
      resizeObserver = null;
      popover?.remove?.();
      popover = null;
      view = null;
    }

    return {
      open,
      enter,
      leave,
      close,
      refresh,
      containsTarget,
      isOpen: () => opened,
      activeKey: () => activeKey,
      destroy
    };
  }

  return {
    computePopoverPosition,
    create
  };
});
