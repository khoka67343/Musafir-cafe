import { useEffect } from 'react';
import { useCart } from '../../state/CartContext.jsx';
import { getProduct } from '../../data/products.js';
import { formatPrice } from '../../config/ordering.js';
import { describeSelections } from '../../lib/pricing.js';
import { useDialog } from '../../lib/useDialog.js';
import { bookImg } from '../menu-book/BookPages.jsx';
import QuantityStepper from './QuantityStepper.jsx';
import TotalsList from './TotalsList.jsx';

export function SelectionSummary({ productId, selections }) {
  const product = getProduct(productId);
  if (!product) return null;
  const lines = describeSelections(product, selections);
  if (!lines.length) return null;
  return (
    <ul className="sel-summary">
      {lines.map((l) => (
        <li key={l.groupId}><span>{l.group}:</span> {l.options.map((o) => o.name).join(', ')}</li>
      ))}
    </ul>
  );
}

export default function CartDrawer() {
  const { drawerOpen, closeDrawer, items, totals, setQuantity, removeItem, openCustomizer } = useCart();
  const ref = useDialog(drawerOpen, closeDrawer);

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [drawerOpen]);

  const goSummary = () => { closeDrawer(); window.location.hash = 'order-summary'; };
  const goMenu = () => { closeDrawer(); window.location.hash = 'menu-book'; };

  return (
    <div className={`cart-layer ${drawerOpen ? 'is-open' : ''}`} aria-hidden={!drawerOpen} inert={drawerOpen ? undefined : true}>
      <div className="cart-backdrop" onClick={closeDrawer} />
      <aside className="cart" role="dialog" aria-modal="true" aria-labelledby="cart-title" ref={ref}>
        <header className="cart-head">
          <h2 id="cart-title">Your order {totals.itemCount > 0 && <span className="cart-count">{totals.itemCount} {totals.itemCount === 1 ? 'item' : 'items'}</span>}</h2>
          <button type="button" className="cz-close cart-close" onClick={closeDrawer} aria-label="Close cart">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </header>

        {items.length === 0 ? (
          <div className="cart-empty">
            <svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="22" /><path d="M16 41 Q32 12 48 41" strokeDasharray="3 4" /><circle cx="48" cy="41" r="2.5" /></svg>
            <p className="cart-empty-title">Your order is empty</p>
            <p>Open the menu and tap Customize &amp; Add on anything you fancy.</p>
            <button type="button" className="btn" onClick={goMenu} data-autofocus>Open the menu</button>
          </div>
        ) : (
          <>
            <ul className="cart-lines">
              {items.map((item) => {
                const product = getProduct(item.productId);
                return (
                  <li key={item.uniqueId} className="cart-line">
                    <img src={bookImg(product.image, 160)} alt="" width="80" height="80" loading="lazy" />
                    <div className="cart-line-body">
                      <div className="cart-line-top">
                        <p className="cart-line-name">{item.productName}</p>
                        <p className="cart-line-total">{formatPrice(item.totalPrice)}</p>
                      </div>
                      <SelectionSummary productId={item.productId} selections={item.selectedOptions} />
                      <p className="cart-line-unit">{formatPrice(item.unitPrice)} each</p>
                      <div className="cart-line-actions">
                        <QuantityStepper size="sm" value={item.quantity} onChange={(q) => setQuantity(item.uniqueId, q)} label={`Quantity of ${item.productName}`} />
                        {product.customizationGroups.length > 0 && (
                          <button type="button" className="link-btn cart-act" onClick={() => openCustomizer(item.productId, item.uniqueId)}>Edit</button>
                        )}
                        <button type="button" className="link-btn cart-act" onClick={() => removeItem(item.uniqueId)}>Remove</button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
            <footer className="cart-foot">
              <TotalsList totals={totals} />
              <button type="button" className="btn cart-cta" onClick={goSummary}>Review order</button>
              <button type="button" className="link-btn cart-more" onClick={goMenu}>Add more from the menu</button>
            </footer>
          </>
        )}
      </aside>
    </div>
  );
}
