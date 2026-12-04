import { useEffect, useId, useRef, useState } from 'react';
import { ordering } from '../config/ordering.js';

// "Order now" opens the menu book once the cart is live (Phase 2).
// If the cart is switched off it falls back to an honest inactive preview.
export default function OrderButton({ className = '' }) {
  const [open, setOpen] = useState(false);
  const noteId = useId();
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  if (ordering.cartEnabled) {
    return <a className={`btn btn--order ${className}`} href="#menu-book">Order now</a>;
  }

  return (
    <span className="order" ref={ref}>
      <button
        type="button"
        className={`btn btn--order ${className}`}
        aria-disabled="true"
        aria-describedby={noteId}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        Order now <span className="order-soon">Soon</span>
      </button>
      <span id={noteId} role="status" className={`order-note ${open ? 'is-open' : ''}`}>
        {ordering.inactiveMessage}
      </span>
    </span>
  );
}
