import { useEffect } from 'react';
import { useCart } from '../../state/CartContext.jsx';
import { formatPrice } from '../../config/ordering.js';
import Logo from '../Logo.jsx';

// Phase 3 placeholder. Deliberately does NOT place, send or store an order.
// Phase 3 will add: dine-in / takeaway, table number, customer details,
// cash, bKash, Nagad and an online payment gateway.
export default function CheckoutPlaceholder({ onExit }) {
  const { totals } = useCart();
  useEffect(() => { window.scrollTo(0, 0); document.getElementById('checkout-title')?.focus(); }, []);
  return (
    <div className="op">
      <header className="op-top wrap">
        <Logo href="#" />
        <button type="button" className="mb-back" onClick={onExit}>Back to website</button>
      </header>
      <main className="op-main wrap op-checkout">
        <p className="op-phase">Phase 3 · coming next</p>
        <h1 id="checkout-title" tabIndex={-1}>Checkout is not open yet</h1>
        <p className="op-lede">
          Your order has <strong>not</strong> been placed and nothing has been charged.
          Your cart ({totals.itemCount} {totals.itemCount === 1 ? 'item' : 'items'}, estimated {formatPrice(totals.total)}) is saved on this device.
        </p>
        <p>The next phase adds choosing dine-in or takeaway, a table number, your details, and paying by cash, bKash, Nagad or card.</p>
        <p>Until then, please order in person or by phone.</p>
        <div className="op-actions">
          <a className="btn" href="#order-summary">Back to order summary</a>
          <a className="btn btn--ghost" href="#menu-book">Keep browsing the menu</a>
        </div>
      </main>
    </div>
  );
}
