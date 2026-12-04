import { useEffect } from 'react';
import { useCart } from '../../state/CartContext.jsx';
import { getProduct } from '../../data/products.js';
import { formatPrice } from '../../config/ordering.js';
import { site } from '../../config/site.js';
import { bookImg } from '../menu-book/BookPages.jsx';
import { SelectionSummary } from './CartDrawer.jsx';
import QuantityStepper from './QuantityStepper.jsx';
import TotalsList from './TotalsList.jsx';
import Logo from '../Logo.jsx';

export default function OrderSummary({ onExit }) {
  const { items, totals, setQuantity, removeItem, openCustomizer } = useCart();
  useEffect(() => { window.scrollTo(0, 0); document.getElementById('summary-title')?.focus(); }, []);

  return (
    <div className="op">
      <header className="op-top wrap">
        <Logo href="#" />
        <button type="button" className="mb-back" onClick={onExit}>Back to website</button>
      </header>
      <main className="op-main wrap" id="main-summary">
        <h1 id="summary-title" tabIndex={-1}>Order summary</h1>
        {items.length === 0 ? (
          <div className="op-empty">
            <p>There is nothing in your order yet.</p>
            <a className="btn" href="#menu-book">Open the menu</a>
          </div>
        ) : (
          <div className="op-grid">
            <section aria-label="Items">
              <ul className="op-lines">
                {items.map((item) => {
                  const p = getProduct(item.productId);
                  return (
                    <li key={item.uniqueId} className="op-line">
                      <img src={bookImg(p.image, 200)} alt={p.imageAlt} width="96" height="96" loading="lazy" />
                      <div className="op-line-body">
                        <div className="cart-line-top">
                          <h2 className="op-line-name">{item.productName}</h2>
                          <p className="cart-line-total">{formatPrice(item.totalPrice)}</p>
                        </div>
                        <SelectionSummary productId={item.productId} selections={item.selectedOptions} />
                        <p className="cart-line-unit">{formatPrice(item.unitPrice)} each</p>
                        <div className="cart-line-actions">
                          <QuantityStepper size="sm" value={item.quantity} onChange={(q) => setQuantity(item.uniqueId, q)} label={`Quantity of ${item.productName}`} />
                          {p.customizationGroups.length > 0 && <button type="button" className="link-btn cart-act" onClick={() => openCustomizer(item.productId, item.uniqueId)}>Edit</button>}
                          <button type="button" className="link-btn cart-act" onClick={() => removeItem(item.uniqueId)}>Remove</button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <a className="link-btn op-more" href="#menu-book">Add more from the menu</a>
            </section>
            <aside className="op-side" aria-label="Totals">
              <TotalsList totals={totals} />
              <a className="btn op-cta" href="#checkout">Continue to Checkout</a>
              <p className="op-fine">Nothing is sent from this page. You choose dine-in, takeaway or delivery and how to pay on the next step.</p>
            </aside>
          </div>
        )}
      </main>
      <footer className="op-foot wrap"><p>© {new Date().getFullYear()} {site.brand}</p></footer>
    </div>
  );
}
