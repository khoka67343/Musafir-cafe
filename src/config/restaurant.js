// ─────────────────────────────────────────────────────────────────────────────
// MUsafir CAfe — restaurant settings (PUBLIC, non-secret).
//
// Read by the website AND by the order server, so both always agree on fees and
// options. The server can override any value from its database
// (`npm run admin -- settings set <path> <json>`), and the checkout always shows
// the server's values.
//
// NOTHING HERE IS A REAL BUSINESS DETAIL. Replace every value marked OWNER before launch.
// Secrets (payment credentials) never go in this file — they live in .env on the server.
// ─────────────────────────────────────────────────────────────────────────────

export const restaurantDefaults = {
  name: 'MUsafir CAfe',
  currency: 'BDT',
  locale: 'en-BD',
  timezone: 'Asia/Dhaka',

  // OWNER: contact shown on the confirmation and tracking pages (null = "not set").
  contact: { phone: null, email: null, address: null },

  // OWNER: opening hours in 24h "HH:MM", per weekday (0 = Sunday … 6 = Saturday).
  // null = not configured: pickup times are then only checked to be in the future.
  // Example: { 0: ['10:00', '23:00'], 1: ['11:00', '23:00'], … }
  hours: null,

  // OWNER: average preparation time in minutes. null = not shown to customers.
  prepTimeMinutes: null,

  orderTypes: {
    DINE_IN: {
      enabled: true,
      // OWNER: list of table labels, e.g. ['1', '2', '3', 'Patio 1']. null = customer types it.
      tables: null,
    },
    TAKEAWAY: {
      enabled: true,
      minLeadMinutes: 15, // earliest pickup = now + this
      maxDaysAhead: 1,    // today or tomorrow
    },
    DELIVERY: {
      // Delivery stays OFF until the owner sets a real fee. It is never guessed.
      enabled: false,
      fee: null,          // OWNER: flat fee in BDT, e.g. 60
      areas: [],          // OWNER: optional list of served areas; [] = free text
      minimumOrder: null, // OWNER: optional minimum subtotal in BDT
    },
  },

  // OWNER: VAT / service charge as fractions (0.05 = 5%). 0 = not charged, and the line is hidden.
  charges: {
    vat: { rate: 0, label: 'VAT' },
    serviceCharge: { rate: 0, label: 'Service charge' },
  },

  // Which payment methods the restaurant wants to offer. A method is only selectable
  // when it is enabled here AND the server reports it as ready (credentials present).
  payments: {
    CASH: { enabled: true },
    BKASH: { enabled: true },
    NAGAD: { enabled: true },
    ONLINE: { enabled: true }, // card / mobile banking via a gateway such as SSLCOMMERZ
  },
};

export const ORDER_TYPES = ['DINE_IN', 'TAKEAWAY', 'DELIVERY'];
export const PAYMENT_METHODS = ['CASH', 'BKASH', 'NAGAD', 'ONLINE'];
export const PAYMENT_STATUSES = ['PENDING', 'PAID', 'FAILED', 'CANCELLED', 'REFUNDED'];
export const ORDER_STATUSES = ['RECEIVED', 'CONFIRMED', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED'];

export const orderTypeLabels = { DINE_IN: 'Dine-in', TAKEAWAY: 'Takeaway', DELIVERY: 'Delivery' };
export const paymentMethodLabels = { CASH: 'Cash', BKASH: 'bKash', NAGAD: 'Nagad', ONLINE: 'Online payment' };
export const paymentStatusLabels = { PENDING: 'Pending', PAID: 'Paid', FAILED: 'Failed', CANCELLED: 'Cancelled', REFUNDED: 'Refunded' };
export const orderStatusLabels = {
  RECEIVED: 'Received', CONFIRMED: 'Confirmed', PREPARING: 'Preparing',
  READY: 'Ready', COMPLETED: 'Completed', CANCELLED: 'Cancelled',
};
