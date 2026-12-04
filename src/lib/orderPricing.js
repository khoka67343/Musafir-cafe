// Order pricing shared by the website and the order server.
//
// The SERVER runs quoteOrder() on what the customer submits and stores only its
// result — totals sent by a browser are never read. The website runs the same
// function so the numbers a customer sees are the numbers the server will charge.

import { getProduct } from '../data/products.js';
import { configurationKey, describeSelections, unitPrice, validateSelections } from './pricing.js';
import { ordering } from '../config/ordering.js';

export const MAX_ORDER_LINES = 40;

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// VAT and service charge on the food subtotal; rate 0 = not charged.
export function chargesFor(subtotal, settings) {
  const vatRate = Number(settings?.charges?.vat?.rate) || 0;
  const scRate = Number(settings?.charges?.serviceCharge?.rate) || 0;
  return { vat: Math.round(subtotal * vatRate), serviceCharge: Math.round(subtotal * scRate) };
}

// Delivery fee for an order type, or an error when delivery is not configured.
export function deliveryFeeFor(orderType, settings) {
  if (orderType !== 'DELIVERY') return { fee: 0 };
  const d = settings?.orderTypes?.DELIVERY;
  if (!d?.enabled || !Number.isFinite(d.fee) || d.fee < 0) return { fee: 0, error: 'Delivery is not available yet.' };
  return { fee: Math.round(d.fee) };
}

/**
 * Price raw cart lines against the trusted menu data.
 * rawItems: [{ productId, selectedOptions: { groupId: optionId[] }, quantity }]
 * Returns { lines, itemCount, subtotal, deliveryFee, vat, serviceCharge, total, errors[] }.
 * Anything unexpected is an error rather than silently "fixed", so a tampered or
 * stale cart can never be charged at a price the customer did not see.
 */
export function quoteOrder(rawItems, settings, orderType) {
  const errors = [];
  const merged = new Map();

  if (!Array.isArray(rawItems) || rawItems.length === 0) errors.push('Your order is empty.');
  else if (rawItems.length > MAX_ORDER_LINES) errors.push('Too many lines in one order.');

  for (const raw of Array.isArray(rawItems) ? rawItems.slice(0, MAX_ORDER_LINES) : []) {
    const product = getProduct(typeof raw?.productId === 'string' ? raw.productId : '');
    if (!product) { errors.push('An item in your order is no longer on the menu.'); continue; }
    if (!product.available) { errors.push(`${product.name} is sold out today.`); continue; }

    const quantity = raw.quantity;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > ordering.maxQuantity) {
      errors.push(`Choose between 1 and ${ordering.maxQuantity} of ${product.name}.`);
      continue;
    }

    // Selections must reference real groups/options and obey single/max rules exactly.
    const submitted = isPlainObject(raw.selectedOptions) ? raw.selectedOptions : {};
    const selections = {};
    let bad = false;
    for (const key of Object.keys(submitted)) {
      if (!product.customizationGroups.some((g) => g.id === key)) bad = true;
    }
    for (const g of product.customizationGroups) {
      const ids = submitted[g.id] ?? [];
      if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string' || !g.options.some((o) => o.id === id))) { bad = true; continue; }
      if (new Set(ids).size !== ids.length || (g.type === 'single' && ids.length > 1)) { bad = true; continue; }
      selections[g.id] = ids;
    }
    if (bad) { errors.push(`The options for ${product.name} have changed. Please edit it in your cart.`); continue; }
    const ruleErrors = validateSelections(product, selections);
    if (Object.keys(ruleErrors).length) { errors.push(`${product.name}: ${Object.values(ruleErrors)[0]}`); continue; }

    const key = configurationKey(product.id, selections);
    const price = unitPrice(product, selections);
    const prev = merged.get(key);
    if (prev) {
      prev.quantity += quantity;
      if (prev.quantity > ordering.maxQuantity) { errors.push(`Choose between 1 and ${ordering.maxQuantity} of ${product.name}.`); }
      prev.lineTotal = prev.unitPrice * prev.quantity;
      continue;
    }
    merged.set(key, {
      productId: product.id,
      productName: product.name,
      configurationKey: key,
      quantity,
      unitPrice: price,
      lineTotal: price * quantity,
      options: describeSelections(product, selections).flatMap((d) =>
        d.options.map((o) => ({ groupId: d.groupId, groupName: d.group, optionId: o.id, optionName: o.name, price: o.price }))
      ),
      selectedOptions: selections,
    });
  }

  const lines = [...merged.values()];
  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  const itemCount = lines.reduce((s, l) => s + l.quantity, 0);
  const delivery = deliveryFeeFor(orderType, settings);
  if (delivery.error) errors.push(delivery.error);
  const min = settings?.orderTypes?.DELIVERY?.minimumOrder;
  if (orderType === 'DELIVERY' && !delivery.error && Number.isFinite(min) && subtotal < min) {
    errors.push(`Delivery needs a food subtotal of at least ${min} BDT.`);
  }
  const { vat, serviceCharge } = chargesFor(subtotal, settings);
  const deliveryFee = delivery.fee;
  return { lines, itemCount, subtotal, deliveryFee, vat, serviceCharge, total: subtotal + deliveryFee + vat + serviceCharge, errors };
}
