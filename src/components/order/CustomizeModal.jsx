import { useEffect, useMemo, useRef, useState } from 'react';
import { useCart } from '../../state/CartContext.jsx';
import { getProduct } from '../../data/products.js';
import { statusLabels } from '../../data/menuBook.js';
import { formatDelta, formatPrice } from '../../config/ordering.js';
import { clampQuantity, defaultSelections, toggleOption, unitPrice, validateSelections } from '../../lib/pricing.js';
import { useDialog } from '../../lib/useDialog.js';
import { bookImg } from '../menu-book/BookPages.jsx';
import QuantityControl from './QuantityStepper.jsx';

export default function CustomizeModal() {
  const { customizing, closeCustomizer, addItem, updateItem, items } = useCart();
  const product = customizing ? getProduct(customizing.productId) : null;
  if (!product) return null;
  const editing = customizing.uniqueId ? items.find((i) => i.uniqueId === customizing.uniqueId) : null;
  return (
    <Panel
      key={`${product.id}:${customizing.uniqueId ?? 'new'}`}
      product={product}
      editing={editing}
      onClose={closeCustomizer}
      onAdd={addItem}
      onUpdate={updateItem}
    />
  );
}

function Panel({ product, editing, onClose, onAdd, onUpdate }) {
  const [selections, setSelections] = useState(() => editing?.selectedOptions ?? defaultSelections(product));
  const [quantity, setQuantity] = useState(editing?.quantity ?? 1);
  const [showErrors, setShowErrors] = useState(false);
  const [limitNote, setLimitNote] = useState(null);
  const [saving, setSaving] = useState(false);
  const ref = useDialog(true, onClose);
  const bodyRef = useRef(null);

  const price = unitPrice(product, selections);
  const errors = useMemo(() => validateSelections(product, selections), [product, selections]);
  const hasErrors = Object.keys(errors).length > 0;
  const titleId = `cz-title-${product.id}`;

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  // Functional update so rapid taps never read stale selections.
  const choose = (group, optionId) => {
    setSelections((prev) => {
      const next = toggleOption(product, prev, group.id, optionId);
      setLimitNote(next === prev && group.max ? { group: group.id, text: `You can choose up to ${group.max}.` } : null);
      return next;
    });
  };

  const submit = () => {
    if (hasErrors) {
      setShowErrors(true);
      const first = bodyRef.current?.querySelector('[data-invalid="true"]');
      first?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      first?.querySelector('button')?.focus({ preventScroll: true });
      return;
    }
    setSaving(true);
    // Brief confirmation state so the tap feels acknowledged; the cart update itself is instant.
    window.setTimeout(() => {
      if (editing) onUpdate(editing.uniqueId, product.id, selections, quantity);
      else onAdd(product.id, selections, quantity);
      onClose();
    }, 220);
  };

  return (
    <div className="cz-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cz" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={ref}>
        <button type="button" className="cz-close" onClick={onClose} aria-label="Close">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>

        <div className="cz-scroll" ref={bodyRef}>
          <div className="cz-hero">
            <img src={bookImg(product.image, 720, 480)} alt={product.imageAlt} width="720" height="480" />
          </div>
          <div className="cz-head">
            <p className="cz-cat">{product.categoryTitle}</p>
            <h2 id={titleId} className="cz-title">{product.name}</h2>
            <p className="cz-desc">{product.description}</p>
            <p className="cz-base">
              <span>From {formatPrice(product.basePrice)}</span>
              {product.status !== 'available' && statusLabels[product.status] && (
                <span className={`bk-status bk-status--${product.status}`}>{statusLabels[product.status]}</span>
              )}
            </p>
          </div>

          {product.customizationGroups.length === 0 && <p className="cz-none">No options for this item. Choose how many you would like.</p>}

          {product.customizationGroups.map((group) => {
            const chosen = selections[group.id] ?? [];
            const invalid = showErrors && !!errors[group.id];
            const hint = group.type === 'single'
              ? (group.required ? 'Required · choose 1' : 'Optional · choose 1')
              : (group.max ? `Optional · up to ${group.max}` : 'Optional · choose any');
            return (
              <fieldset key={group.id} className={`cz-group ${invalid ? 'is-invalid' : ''}`} data-invalid={invalid}>
                <legend>
                  <span className="cz-group-name">{group.name}</span>
                  <span className="cz-group-hint">{hint}</span>
                </legend>
                <div className="cz-options" role={group.type === 'single' ? 'radiogroup' : 'group'} aria-label={group.name}>
                  {group.options.map((o) => {
                    const on = chosen.includes(o.id);
                    return (
                      <button
                        key={o.id}
                        type="button"
                        className={`cz-opt ${on ? 'is-on' : ''}`}
                        role={group.type === 'single' ? 'radio' : 'checkbox'}
                        aria-checked={on}
                        onClick={() => choose(group, o.id)}
                      >
                        <span className={`cz-tick cz-tick--${group.type}`} aria-hidden="true" />
                        <span className="cz-opt-name">{o.name}</span>
                        <span className="cz-opt-price">{formatDelta(o.price)}</span>
                      </button>
                    );
                  })}
                </div>
                {invalid && <p className="cz-error" role="alert">{errors[group.id]}</p>}
                {limitNote?.group === group.id && <p className="cz-note" role="status">{limitNote.text}</p>}
              </fieldset>
            );
          })}
        </div>

        <footer className="cz-foot">
          <div className="cz-qty">
            <QuantityControl value={quantity} onChange={(q) => setQuantity(clampQuantity(q))} />
            <p className="cz-unit">{formatPrice(price)} each</p>
          </div>
          <button type="button" className="btn cz-add" onClick={submit} disabled={!product.available || saving} aria-describedby={showErrors && hasErrors ? `${titleId}-err` : undefined}>
            {!product.available ? 'Sold out' : saving ? (editing ? 'Saving…' : 'Adding…') : `${editing ? 'Update item' : 'Add to cart'} · ${formatPrice(price * quantity)}`}
          </button>
          {showErrors && hasErrors && <p id={`${titleId}-err`} className="cz-error cz-error--foot">Some choices are still needed above.</p>}
        </footer>
      </div>
    </div>
  );
}
