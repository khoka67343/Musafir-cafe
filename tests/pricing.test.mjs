// Unit tests for the shared pricing, quoting and validation modules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getProduct, products } from '../src/data/products.js';
import * as P from '../src/lib/pricing.js';
import { quoteOrder } from '../src/lib/orderPricing.js';
import { normalizeBdPhone, validateCheckout } from '../src/lib/checkoutValidation.js';
import { restaurantDefaults } from '../src/config/restaurant.js';

const pz = getProduct('pz-margherita');

test('pizza defaults and required crust', () => {
  const s = P.defaultSelections(pz);
  assert.deepEqual(s, { size: ['regular'], crust: [], sauce: ['tomato'], toppings: [] });
  assert.ok(P.validateSelections(pz, s).crust);
});

test('price = base + size + crust + sauce + toppings', () => {
  let s = P.defaultSelections(pz);
  for (const [g, o] of [['crust', 'cheese-burst'], ['size', 'large'], ['sauce', 'bbq'], ['toppings', 'mushroom'], ['toppings', 'pepperoni']]) s = P.toggleOption(pz, s, g, o);
  assert.deepEqual(P.validateSelections(pz, s), {});
  assert.equal(P.unitPrice(pz, s), 449 + 300 + 120 + 30 + 40 + 90);
  s = P.toggleOption(pz, s, 'toppings', 'mushroom');
  assert.equal(P.unitPrice(pz, s), 449 + 300 + 120 + 30 + 90);
});

test('configuration keys merge identical choices only', () => {
  const k1 = P.configurationKey(pz.id, { toppings: ['a', 'b'], size: ['x'] });
  assert.equal(k1, P.configurationKey(pz.id, { size: ['x'], toppings: ['b', 'a'] }));
  assert.notEqual(k1, P.configurationKey(pz.id, { size: ['x'], toppings: ['a'] }));
});

test('templates, limits and availability', () => {
  const ck = getProduct('ck-wings');
  let d = P.defaultSelections(ck);
  for (const o of ['bbq', 'hot', 'garlic-mayo']) d = P.toggleOption(ck, d, 'dips', o);
  assert.equal(d.dips.length, 2);
  assert.equal(P.defaultSelections(getProduct('pa-arrabbiata')).sauce[0], 'spicy');
  assert.equal(getProduct('nd-ramen').customizationGroups[0].id, 'spice');
  assert.equal(getProduct('ck-roast').available, false);
  assert.equal(products.length, 30);
});

test('cart estimate has no invented delivery fee or tax', () => {
  const t = P.orderTotals([{ totalPrice: 1000, quantity: 2 }, { totalPrice: 500, quantity: 1 }]);
  assert.deepEqual(t, { itemCount: 3, subtotal: 1500, vat: 0, serviceCharge: 0, total: 1500 });
  assert.equal(P.orderTotals([]).total, 0);
});

test('quoteOrder merges identical lines and rejects bad input', () => {
  const line = { productId: 'bg-classic', quantity: 1, selectedOptions: { patty: ['single'], addons: [] } };
  const q = quoteOrder([line, { ...line, quantity: 2 }], restaurantDefaults, 'DINE_IN');
  assert.deepEqual(q.errors, []);
  assert.equal(q.lines.length, 1);
  assert.equal(q.lines[0].quantity, 3);
  assert.equal(q.total, 349 * 3);
  assert.ok(quoteOrder([{ ...line, quantity: 1.5 }], restaurantDefaults, 'DINE_IN').errors.length);
  assert.ok(quoteOrder([{ ...line, selectedOptions: { patty: ['single', 'double'] } }], restaurantDefaults, 'DINE_IN').errors.length);
  assert.match(quoteOrder([line], restaurantDefaults, 'DELIVERY').errors.join(), /Delivery is not available/);
});

test('Bangladesh phone numbers', () => {
  assert.equal(normalizeBdPhone('01712-345678'), '01712345678');
  assert.equal(normalizeBdPhone('+880 1912 345678'), '01912345678');
  assert.equal(normalizeBdPhone('8801512345678'), '01512345678');
  assert.equal(normalizeBdPhone('01212345678'), null); // 012 is not a mobile prefix
  assert.equal(normalizeBdPhone('0171234567'), null);  // too short
});

test('checkout validation per order type', () => {
  const ok = validateCheckout({ name: 'Rafi', phone: '01712345678', orderType: 'DINE_IN', tableNumber: '4', paymentMethod: 'CASH' }, restaurantDefaults);
  assert.deepEqual(ok.errors, {});
  const takeaway = validateCheckout({ name: 'Rafi', phone: '01712345678', orderType: 'TAKEAWAY', pickupTime: 'yesterday', paymentMethod: 'CASH' }, restaurantDefaults);
  assert.ok(takeaway.errors.pickupTime);
  const hours = { ...restaurantDefaults, hours: { 0: ['11:00', '23:00'], 1: ['11:00', '23:00'], 2: ['11:00', '23:00'], 3: ['11:00', '23:00'], 4: ['11:00', '23:00'], 5: ['11:00', '23:00'], 6: ['11:00', '23:00'] } };
  const at3am = new Date('2026-12-05T21:00:00Z'); // 03:00 in Dhaka
  assert.match(validateCheckout({ name: 'Rafi', phone: '01712345678', orderType: 'TAKEAWAY', pickupTime: 'ASAP', paymentMethod: 'CASH' }, hours, at3am).errors.pickupTime, /closed/);
});
