import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import FlipBook from './FlipBook.jsx';
import { renderBookPage } from './BookPages.jsx';
import { buildBookPages, menuSections, sectionPageIndex } from '../../data/menuBook.js';
import { site } from '../../config/site.js';
import { useCart } from '../../state/CartContext.jsx';
import CartButton from '../order/CartButton.jsx';

const usePrefersReducedMotion = () => {
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
};

export default function MenuBook({ onClose }) {
  const pages = useMemo(buildBookPages, []);
  const total = pages.length;
  const printedTotal = pages.filter((p) => p.number).length;
  const reduced = usePrefersReducedMotion();
  const { openCustomizer, overlayOpen } = useCart();

  const pfRef = useRef(null);
  const dialogRef = useRef(null);
  const [current, setCurrent] = useState(0);
  const [orientation, setOrientation] = useState('landscape');
  const [busy, setBusy] = useState(false); // true while a page is mid-turn

  const landscape = orientation !== 'portrait'; // engine reports null until its first layout
  const atCover = current === 0;
  const atBack = current === total - 1;

  // ---- navigation -------------------------------------------------------
  const goTo = useCallback((index) => {
    const pf = pfRef.current;
    if (!pf) return;
    const target = Math.max(0, Math.min(total - 1, index));
    if (reduced) { pf.turnToPage(target); setCurrent(pf.getCurrentPageIndex()); }
    else pf.flip(target);
  }, [reduced, total]);

  const next = useCallback(() => {
    const pf = pfRef.current;
    if (!pf || atBack) return;
    if (reduced) goTo(landscape && current > 0 ? current + 2 : current + 1);
    else pf.flipNext();
  }, [atBack, current, goTo, landscape, reduced]);

  const prev = useCallback(() => {
    const pf = pfRef.current;
    if (!pf || atCover) return;
    if (reduced) goTo(landscape ? current - 2 : current - 1);
    else pf.flipPrev();
  }, [atCover, current, goTo, landscape, reduced]);

  const closeBook = useCallback(() => goTo(0), [goTo]);

  // ---- engine callbacks -------------------------------------------------
  const onInit = useCallback((pf) => {
    pfRef.current = pf;
    if (pf) { setOrientation(pf.getOrientation()); setCurrent(pf.getCurrentPageIndex()); }
  }, []);
  const onState = useCallback((s) => setBusy(s !== 'read'), []);

  // ---- keyboard, focus, scroll lock ------------------------------------
  useEffect(() => {
    const prevFocus = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();
    return () => {
      document.body.style.overflow = prevOverflow;
      if (prevFocus && prevFocus.focus) prevFocus.focus();
    };
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (overlayOpen) return; // the customise panel or cart has the keyboard
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      switch (e.key) {
        case 'ArrowRight': case 'PageDown': e.preventDefault(); next(); break;
        case 'ArrowLeft': case 'PageUp': e.preventDefault(); prev(); break;
        case 'Home': e.preventDefault(); goTo(0); break;
        case 'End': e.preventDefault(); goTo(total - 1); break;
        case 'Escape': e.preventDefault(); onClose(); break;
        default:
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [next, prev, goTo, onClose, total, overlayOpen]);

  // ---- labels -----------------------------------------------------------
  const visible = landscape && !atCover && !atBack ? [current, current + 1] : [current];
  const visiblePages = visible.map((i) => pages[i]).filter(Boolean);
  const numbers = visiblePages.map((p) => p.number).filter(Boolean);
  const activeSection = visiblePages.find((p) => p.section)?.section?.id;

  let pageLabel;
  if (atCover) pageLabel = 'Cover';
  else if (atBack) pageLabel = 'Back cover';
  else if (numbers.length === 0) pageLabel = 'Contents';
  else pageLabel = `${numbers.length > 1 ? `Pages ${numbers[0]}–${numbers[numbers.length - 1]}` : `Page ${numbers[0]}`} of ${printedTotal}`;
  const sectionTitle = menuSections.find((s) => s.id === activeSection)?.title;

  // Keep the active category chip visible in the scrollable chip row (phones).
  const catsRef = useRef(null);
  useEffect(() => {
    const chip = catsRef.current?.querySelector('[aria-current]');
    const row = chip?.closest('ul');
    if (chip && row) row.scrollTo({ left: chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2, behavior: reduced ? 'auto' : 'smooth' });
  }, [activeSection, current, reduced]);

  const renderPage = useCallback(
    (page, index) => renderBookPage(page, index, { current, onOpen: next, onGo: goTo, onClose, onCustomize: (id) => openCustomizer(id) }),
    [current, next, goTo, onClose, openCustomizer]
  );

  const stageClass = [
    'mb-stage',
    landscape && atCover ? 'is-closed-front' : '',
    landscape && atBack ? 'is-closed-back' : '',
  ].join(' ');

  return (
    <div
      className={`mb ${busy ? 'is-turning' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={`${site.brand} menu book`}
      ref={dialogRef}
      tabIndex={-1}
      inert={overlayOpen ? true : undefined}
    >
      <header className="mb-top">
        <button type="button" className="mb-back" onClick={onClose}>Back to website</button>
        <p className="mb-title">{site.brand} <span>menu</span></p>
        <div className="mb-top-actions">
          <button type="button" className="mb-close-book" onClick={closeBook} disabled={atCover}>Close book</button>
          <CartButton />
        </div>
      </header>

      <nav className="mb-cats" aria-label="Menu categories" ref={catsRef}>
        <ul>
          <li>
            <button type="button" aria-current={current === 1 || current === 2 ? 'true' : undefined} onClick={() => goTo(1)}>Contents</button>
          </li>
          {menuSections.map((s) => (
            <li key={s.id}>
              <button type="button" aria-current={activeSection === s.id ? 'true' : undefined} onClick={() => goTo(sectionPageIndex(s.id))}>
                {s.title.replace(' Collection', '')}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <div className={stageClass}>
        <FlipBook
          pages={pages}
          renderPage={renderPage}
          reducedMotion={reduced}
          onInit={onInit}
          onFlip={(i) => { setCurrent(i); setOrientation(pfRef.current?.getOrientation() ?? orientation); }}
          onOrientation={setOrientation}
          onState={onState}
          onSwipeNext={next}
          onSwipePrev={prev}
        />
      </div>

      <footer className="mb-controls">
        <button type="button" className="mb-arrow" onClick={prev} disabled={atCover} aria-label="Previous page">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <p className="mb-indicator" aria-live="polite">
          <span>{pageLabel}</span>
          {sectionTitle && <span className="mb-indicator-sub">{sectionTitle}</span>}
        </p>
        <button type="button" className="mb-arrow" onClick={next} disabled={atBack} aria-label="Next page">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
        </button>
      </footer>
    </div>
  );
}
