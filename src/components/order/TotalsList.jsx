import { formatPrice } from '../../config/ordering.js';
import { restaurantDefaults } from '../../config/restaurant.js';

// Cart estimate (final = false) or the exact checkout / order totals (final = true).
// VAT and service charge rows appear only when the restaurant has configured them.
export default function TotalsList({ totals, final = false, showDelivery = false, settings = restaurantDefaults }) {
  const pct = (rate) => `${+(rate * 100).toFixed(2)}%`;
  const vat = settings.charges?.vat;
  const sc = settings.charges?.serviceCharge;
  return (
    <dl className="totals">
      <div><dt>Subtotal</dt><dd>{formatPrice(totals.subtotal)}</dd></div>
      {showDelivery && <div><dt>Delivery fee</dt><dd>{formatPrice(totals.deliveryFee ?? 0)}</dd></div>}
      {totals.vat > 0 && <div><dt>{vat?.label ?? 'VAT'} {vat?.rate ? pct(vat.rate) : ''}</dt><dd>{formatPrice(totals.vat)}</dd></div>}
      {totals.serviceCharge > 0 && <div><dt>{sc?.label ?? 'Service charge'} {sc?.rate ? pct(sc.rate) : ''}</dt><dd>{formatPrice(totals.serviceCharge)}</dd></div>}
      <div className="totals-total"><dt>{final ? 'Total to pay' : 'Estimated total'}</dt><dd>{formatPrice(totals.total)}</dd></div>
      {!final && <p className="totals-fine">Delivery, if available, is added at checkout.</p>}
    </dl>
  );
}
