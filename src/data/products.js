// Product catalogue for ordering.
//
// Since Phase 4 the source of truth is the server's database (edited in /admin).
// menuBook.js + customizations.js are only the SEED used to fill the database once,
// and the fallback shape before the live menu arrives. The server and the website both
// call applyCatalog() with the database snapshot, so the flipbook, the cart and server
// pricing always read the same data.
//
// Product: { id, name, description, image, imageAlt, category, categoryTitle,
//            basePrice, available, status, tags, customizationGroups }

import { menuSections } from './menuBook.js';
import { customizationTemplates } from './customizations.js';

// Which template each section uses by default. Items can override with
// `customization: 'templateName'` (or `null` for no options) and preselect options
// with `defaults: { groupId: optionId | optionId[] }`.
const sectionTemplate = {
  pizza: 'pizza',
  burgers: 'burger',
  pasta: 'pasta',
  chicken: 'chicken',
  drinks: { left: 'drink', right: 'dessert' },
};

function buildGroups(templateName, defaults = {}) {
  const template = templateName ? customizationTemplates[templateName] : null;
  if (!template) return [];
  return template.map((group) => {
    const wanted = defaults[group.id];
    if (wanted === undefined) return group;
    const ids = Array.isArray(wanted) ? wanted : [wanted];
    return {
      ...group,
      options: group.options.map((o) => ({ ...o, selectedByDefault: ids.includes(o.id) })),
    };
  });
}

function buildCatalogue() {
  const list = [];
  for (const section of menuSections) {
    for (const side of ['left', 'right']) {
      const fallback = sectionTemplate[section.id];
      const sideTemplate = typeof fallback === 'object' ? fallback?.[side] : fallback;
      for (const item of section[side]) {
        const templateName = item.customization === undefined ? sideTemplate : item.customization;
        list.push({
          id: item.id,
          name: item.name,
          description: item.description,
          image: item.photo,
          imageAlt: item.alt,
          category: section.id,
          categoryTitle: section.title,
          basePrice: item.price,
          available: item.status !== 'sold-out',
          status: item.status ?? 'available',
          tags: item.tags ?? [],
          customizationGroups: buildGroups(templateName, item.defaults),
        });
      }
    }
  }
  return list;
}

export const products = buildCatalogue();
let byId = new Map(products.map((p) => [p.id, p]));
export const getProduct = (id) => byId.get(id) ?? null;

// ── live catalogue ────────────────────────────────────────────────────────────
// snapshot = { version, sections: menuSections-shaped[], products: Product[] }
let version = 'seed';
const listeners = new Set();
export function applyCatalog(snapshot) {
  if (!snapshot || !Array.isArray(snapshot.sections) || !Array.isArray(snapshot.products)) return false;
  if (snapshot.version && snapshot.version === version) return false;
  menuSections.splice(0, menuSections.length, ...snapshot.sections);
  products.splice(0, products.length, ...snapshot.products);
  byId = new Map(products.map((p) => [p.id, p]));
  version = snapshot.version ?? String(Date.now());
  listeners.forEach((fn) => fn());
  return true;
}
export const catalogVersion = () => version;
export function subscribeCatalog(fn) { listeners.add(fn); return () => listeners.delete(fn); }
