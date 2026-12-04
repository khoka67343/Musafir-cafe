import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PageFlip } from '../../vendor/page-flip/page-flip.module.js';

/**
 * Thin React wrapper around StPageFlip (page-flip, MIT).
 *
 * Ownership model (avoids React/DOM conflicts and leaks):
 * - React owns only `host`. The flip engine's block and page elements are created
 *   imperatively inside it, so the engine can move/clone them freely.
 * - Page *content* is rendered by React through portals into those page elements.
 * - On unmount the engine is destroyed (removes its DOM + listeners) before the
 *   block is dropped, so nothing outlives the component.
 */
export default function FlipBook({ pages, renderPage, reducedMotion, onInit, onFlip, onOrientation, onState, onSwipeNext, onSwipePrev }) {
  const hostRef = useRef(null);
  const [pageEls, setPageEls] = useState([]);
  const cbs = useRef({});
  cbs.current = { onInit, onFlip, onOrientation, onState, onSwipeNext, onSwipePrev };

  useLayoutEffect(() => {
    const host = hostRef.current;
    const block = document.createElement('div');
    block.className = 'fb-block';
    host.appendChild(block);

    const els = pages.map((p) => {
      const el = document.createElement('div');
      el.className = `fb-page fb-page--${p.kind}${p.side ? ` fb-page--${p.side}` : ''}`;
      if (p.kind === 'cover' || p.kind === 'back') el.dataset.density = 'hard';
      block.appendChild(el);
      return el;
    });

    // On touch screens the engine's own gesture handling misreads backward swipes in
    // single-page mode (it starts a forward fold under the finger), so we handle
    // swipes ourselves there. Mouse users keep the engine's corner dragging.
    const touchUI = window.matchMedia('(pointer: coarse)').matches;

    const pf = new PageFlip(block, {
      width: 460,
      height: 640,
      size: 'stretch',
      // Below 2 × minWidth the engine shows one page at a time. 320 keeps spreads from
      // squeezing pages too narrow for three items and their Customize & Add buttons.
      minWidth: 320,
      maxWidth: 560,
      minHeight: 340,
      maxHeight: 780,
      showCover: true,
      usePortrait: true,
      autoSize: true,
      drawShadow: true,
      maxShadowOpacity: 0.5,
      flippingTime: reducedMotion ? 250 : 900,
      mobileScrollSupport: false,
      swipeDistance: 30,
      clickEventForward: true, // lets <button>/<a> inside pages receive clicks
      // Must stay false: when true the engine also drops programmatic flipPrev() in
      // single-page (portrait) mode, breaking Previous and back-swipes on phones.
      disableFlipByClick: false, // tapping a page's outer half turns it, like a real book
      showPageCorners: !reducedMotion,
      startZIndex: 1,
      useMouseEvents: !touchUI,
    });
    pf.loadFromHTML(els);
    if (import.meta.env.DEV) window.__pageFlip = pf; // dev-only handle for testing

    // Ignore anything a torn-down engine might still emit.
    let alive = true;
    pf.on('flip', (e) => alive && cbs.current.onFlip?.(e.data));
    pf.on('changeOrientation', (e) => alive && cbs.current.onOrientation?.(e.data));
    pf.on('changeState', (e) => alive && cbs.current.onState?.(e.data));

    // Simple, reliable swipe detection for touch screens.
    let touch = null;
    const onTouchStart = (e) => {
      if (e.touches.length !== 1) { touch = null; return; }
      const t = e.touches[0];
      touch = { x: t.clientX, y: t.clientY, time: Date.now() };
    };
    const onTouchEnd = (e) => {
      if (!touch) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - touch.x;
      const dy = t.clientY - touch.y;
      const quick = Date.now() - touch.time < 700;
      touch = null;
      if (quick && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        if (dx < 0) cbs.current.onSwipeNext?.(); else cbs.current.onSwipePrev?.();
      }
    };
    if (touchUI) {
      host.addEventListener('touchstart', onTouchStart, { passive: true });
      host.addEventListener('touchend', onTouchEnd, { passive: true });
    }

    setPageEls(els);
    cbs.current.onInit?.(pf);

    return () => {
      alive = false;
      cbs.current.onInit?.(null);
      host.removeEventListener('touchstart', onTouchStart);
      host.removeEventListener('touchend', onTouchEnd);
      const ui = pf.getUI?.();
      try { pf.destroy(); } catch { /* already torn down */ }
      // Upstream only removes its resize listener when mouse events are on.
      if (ui?.onResize) window.removeEventListener('resize', ui.onResize);
      block.remove();
      setPageEls([]);
    };
    // Pages are static for the lifetime of the book; rebuild only if motion preference changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion]);

  return (
    <div className="fb-host" ref={hostRef}>
      {pageEls.map((el, i) => createPortal(renderPage(pages[i], i), el, `p${i}`))}
    </div>
  );
}
