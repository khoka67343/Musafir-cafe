// Website ordering switches and money formatting.
// Fees, charges, order types and payment methods live in src/config/restaurant.js.
//
// Phase 2: customise items, cart, order summary.
// Phase 3: checkout, order server, payments, confirmation and tracking.
export const ordering = {
  cartEnabled: true,
  checkoutEnabled: true,
  currency: 'BDT',
  locale: 'en-BD',
  maxQuantity: 20,   // per cart line
  storageKey: 'musafir:cart:v1',
  inactiveMessage: 'Online ordering opens soon. Please order in person or by phone.', // shown only if cartEnabled is false
};

const fmt = new Intl.NumberFormat(ordering.locale, {
  style: 'currency',
  currency: ordering.currency,
  currencyDisplay: 'narrowSymbol',
  maximumFractionDigits: 0,
});

export const formatPrice = (amount) => fmt.format(Math.round(amount));

// Signed add-on price for option labels: "+৳40", "Free" for 0.
export const formatDelta = (amount) => (amount ? `${amount > 0 ? '+' : '−'}${fmt.format(Math.abs(amount))}` : 'Included');
