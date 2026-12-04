// Pricing + selection utilities. Every price shown in the UI comes from here.
//
// Selections shape: { [groupId]: string[] }  (single groups hold 0 or 1 id)
//
// Final item price = base price + Σ price of every selected option
//   (size difference + crust + sauce + extra toppings + other add-ons)
// Line total       = final item price × quantity

import { ordering } from '../config/ordering.js';
import { restaurantDefaults } from '../config/restaurant.js';
import { chargesFor } from './orderPricing.js';

export function defaultSelections(product) {
  const sel = {};
  for (const g of product.customizationGroups) {
    const ids = g.options.filter((o) => o.selectedByDefault).map((o) => o.id);
    sel[g.id] = g.type === 'single' ? ids.slice(0, 1) : ids;
  }
  return sel;
}

// Drop unknown groups/options (e.g. after the menu data was edited) and enforce single/max rules.
export function sanitizeSelections(product, selections = {}) {
  const clean = {};
  for (const g of product.customizationGroups) {
    const valid = new Set(g.options.map((o) => o.id));
    let ids = (selections[g.id] ?? []).filter((id) => valid.has(id));
    ids = [...new Set(ids)];
    if (g.type === 'single') ids = ids.slice(0, 1);
    if (g.max) ids = ids.slice(0, g.max);
    clean[g.id] = ids;
  }
  return clean;
}

export function toggleOption(product, selections, groupId, optionId) {
  const g = product.customizationGroups.find((x) => x.id === groupId);
  if (!g) return selections;
  const current = selections[groupId] ?? [];
  let next;
  if (g.type === 'single') {
    next = current[0] === optionId && !g.required ? [] : [optionId];
  } else if (current.includes(optionId)) {
    next = current.filter((id) => id !== optionId);
  } else {
    if (g.max && current.length >= g.max) return selections; // at limit; UI explains why
    next = [...current, optionId];
  }
  return { ...selections, [groupId]: next };
}

// Returns { [groupId]: message } for every unmet rule. Empty object = valid.
export function validateSelections(product, selections) {
  const errors = {};
  for (const g of product.customizationGroups) {
    const n = (selections[g.id] ?? []).length;
    if (g.required && n === 0) errors[g.id] = `Choose a ${g.name.toLowerCase()} to continue.`;
    else if (g.max && n > g.max) errors[g.id] = `Choose up to ${g.max}.`;
  }
  return errors;
}

export function optionsTotal(product, selections) {
  let sum = 0;
  for (const g of product.customizationGroups) {
    for (const id of selections[g.id] ?? []) {
      sum += g.options.find((o) => o.id === id)?.price ?? 0;
    }
  }
  return sum;
}

export const unitPrice = (product, selections) => product.basePrice + optionsTotal(product, selections);

export const clampQuantity = (q) => Math.max(1, Math.min(ordering.maxQuantity, Math.round(Number(q) || 1)));

// Human-readable list: [{ groupId, group, options: [{ id, name, price }] }] — only groups with a selection.
export function describeSelections(product, selections) {
  return product.customizationGroups
    .map((g) => ({
      groupId: g.id,
      group: g.name,
      options: (selections[g.id] ?? []).map((id) => g.options.find((o) => o.id === id)).filter(Boolean),
    }))
    .filter((d) => d.options.length);
}

// Canonical key: same product + same choices ⇒ same key (lines merge);
// any difference in choices ⇒ different key (separate cart lines).
export function configurationKey(productId, selections) {
  const parts = Object.keys(selections)
    .sort()
    .map((gid) => `${gid}=${[...(selections[gid] ?? [])].sort().join('+')}`);
  return `${productId}|${parts.join('|')}`;
}

// Cart estimate: food subtotal plus any configured VAT / service charge.
// Delivery (if offered) depends on the order type and is added at checkout.
export function orderTotals(items) {
  const subtotal = items.reduce((s, i) => s + i.totalPrice, 0);
  const itemCount = items.reduce((s, i) => s + i.quantity, 0);
  const { vat, serviceCharge } = chargesFor(subtotal, restaurantDefaults);
  return { itemCount, subtotal, vat, serviceCharge, total: subtotal + vat + serviceCharge };
}
