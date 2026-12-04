import { useEffect, useRef, useState } from 'react';
import { useCart } from '../../state/CartContext.jsx';
import { pulse } from '../../motion/motion.js';

export default function CartButton({ className = '' }) {
  const { totals, openDrawer } = useCart();
  const count = totals.itemCount;
  const [bump, setBump] = useState(false);
  const prev = useRef(count);
  const btn = useRef(null);
  useEffect(() => {
    if (count > prev.current) { setBump(true); pulse(btn.current); const t = setTimeout(() => setBump(false), 450); prev.current = count; return () => clearTimeout(t); }
    prev.current = count;
    return undefined;
  }, [count]);

  return (
    <button ref={btn} type="button" className={`cart-btn ${bump ? 'is-bump' : ''} ${className}`} onClick={openDrawer} aria-label={`Open cart, ${count} ${count === 1 ? 'item' : 'items'}`}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14l-1.2 11.2a1 1 0 0 1-1 .8H7.2a1 1 0 0 1-1-.8L5 8z" /><path d="M9 8V6.5a3 3 0 0 1 6 0V8" /></svg>
      {count > 0 && <span className="cart-badge" aria-hidden="true">{count > 99 ? '99+' : count}</span>}
    </button>
  );
}
