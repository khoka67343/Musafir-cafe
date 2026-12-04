// The menu in the database: seeding (once, from the bundled menu data), the public
// snapshot used by the flipbook / cart / server pricing, and the admin editor.
import { randomBytes } from 'node:crypto';
import { getDb, now, transaction, uuid } from './db.js';
import { audit, can } from './auth.js';
import { HttpError } from './errors.js';
import { applyCatalog } from '../src/data/products.js';
import { menuSections as seedSections } from '../src/data/menuBook.js';
import { products as seedProducts } from '../src/data/products.js';

export const MAX_PER_CATEGORY = 6;   // one flipbook spread: 3 dishes per page
export const MAX_CATEGORIES = 10;
const TAGS = ['vegetarian', 'spicy', 'signature'];
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const UNSPLASH = /^\d{9,13}-[0-9a-f]{10,14}$/;

// ── seed ──────────────────────────────────────────────────────────────────────
// Copies the Phase 1–3 menu into the database the first time Phase 4 runs, keeping
// every product id, group id and option id so existing carts and orders still match.
export function seedMenuIfNeeded(conn = getDb()) {
  const MARK = '002_seed_menu.js';
  if (conn.prepare('SELECT 1 FROM schema_migrations WHERE name = ?').get(MARK)) return false;
  transaction((c) => {
    const t = now();
    if (!c.prepare('SELECT 1 FROM menu_categories LIMIT 1').get()) {
      const byId = new Map(seedProducts.map((p) => [p.id, p]));
      seedSections.forEach((section, si) => {
        c.prepare(`INSERT INTO menu_categories (id, title, intro, left_heading, right_heading, sort_order, created_at, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(section.id, section.title, section.intro ?? null, section.leftHeading ?? null, section.rightHeading ?? null, si, t, t);
        [...section.left, ...section.right].forEach((item, ii) => {
          const product = byId.get(item.id);
          c.prepare(`INSERT INTO menu_products (id, category_id, name, description, price, available, badge, tags, photo_source, photo_ref, photo_alt, sort_order, created_at, updated_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'unsplash', ?, ?, ?, ?, ?)`)
            .run(item.id, section.id, item.name, item.description ?? '', item.price, item.status === 'sold-out' ? 0 : 1,
              ['new', 'limited'].includes(item.status) ? item.status : null, JSON.stringify(item.tags ?? []), item.photo, item.alt ?? '', ii, t, t);
          insertGroups(c, item.id, (product?.customizationGroups ?? []).map((g) => ({
            key: g.id, name: g.name, type: g.type, required: g.required, max: g.max ?? null,
            options: g.options.map((o) => ({ key: o.id, name: o.name, price: o.price, selectedByDefault: !!o.selectedByDefault, available: true })),
          })));
        });
      });
    }
    c.prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)').run(MARK, t);
  }, conn);
  return true;
}

function insertGroups(conn, productId, groups) {
  groups.forEach((g, gi) => {
    const gid = uuid();
    conn.prepare(`INSERT INTO customization_groups (id, product_id, key, name, type, required, max_select, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(gid, productId, g.key, g.name, g.type, g.type === 'single' && g.required ? 1 : 0, g.type === 'multiple' ? g.max ?? null : null, gi);
    g.options.forEach((o, oi) => {
      conn.prepare(`INSERT INTO customization_options (id, group_id, key, name, price, selected_by_default, available, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(uuid(), gid, o.key, o.name, o.price, o.selectedByDefault ? 1 : 0, o.available === false ? 0 : 1, oi);
    });
  });
}

// ── read ──────────────────────────────────────────────────────────────────────
function loadAll(conn = getDb()) {
  const categories = conn.prepare('SELECT * FROM menu_categories ORDER BY sort_order, title').all();
  const products = conn.prepare('SELECT * FROM menu_products ORDER BY sort_order, name').all();
  const groups = conn.prepare('SELECT * FROM customization_groups ORDER BY sort_order').all();
  const options = conn.prepare('SELECT * FROM customization_options ORDER BY sort_order').all();
  const optionsByGroup = Map.groupBy(options, (o) => o.group_id);
  const groupsByProduct = Map.groupBy(groups, (g) => g.product_id);
  return { categories, products, groupsByProduct, optionsByGroup };
}

const photoRef = (p) => (p.photo_source === 'upload' ? `upload:${p.photo_ref}` : p.photo_ref);
const parseTags = (s) => { try { const t = JSON.parse(s); return Array.isArray(t) ? t.filter((x) => TAGS.includes(x)) : []; } catch { return []; } };

// Public snapshot in exactly the shapes the website already uses (menuBook sections + products).
export function buildSnapshot(conn = getDb()) {
  const { categories, products, groupsByProduct, optionsByGroup } = loadAll(conn);
  const sections = [];
  const list = [];
  for (const cat of categories.filter((c) => !c.archived_at)) {
    const items = products.filter((p) => p.category_id === cat.id && !p.archived_at).slice(0, MAX_PER_CATEGORY);
    if (!items.length) continue;
    const bookItems = items.map((p) => ({
      id: p.id, name: p.name, description: p.description, price: p.price,
      status: p.available ? p.badge ?? undefined : 'sold-out',
      tags: parseTags(p.tags), photo: photoRef(p), alt: p.photo_alt,
    }));
    sections.push({
      id: cat.id, title: cat.title, intro: cat.intro ?? '',
      ...(cat.left_heading ? { leftHeading: cat.left_heading } : {}),
      ...(cat.right_heading ? { rightHeading: cat.right_heading } : {}),
      left: bookItems.slice(0, 3), right: bookItems.slice(3, 6),
    });
    for (const p of items) {
      list.push({
        id: p.id, name: p.name, description: p.description, image: photoRef(p), imageAlt: p.photo_alt,
        category: cat.id, categoryTitle: cat.title, basePrice: p.price,
        available: p.available === 1, status: p.available ? p.badge ?? 'available' : 'sold-out', tags: parseTags(p.tags),
        // Options switched off by staff are simply not offered (and so cannot be priced or ordered).
        customizationGroups: (groupsByProduct.get(p.id) ?? []).map((g) => ({
          id: g.key, name: g.name, type: g.type, required: g.required === 1, multipleSelection: g.type === 'multiple',
          ...(g.max_select ? { max: g.max_select } : {}),
          options: (optionsByGroup.get(g.id) ?? []).filter((o) => o.available === 1)
            .map((o) => ({ id: o.key, name: o.name, price: o.price, selectedByDefault: o.selected_by_default === 1 })),
        })),
      });
    }
  }
  const stamp = conn.prepare(`SELECT MAX(x) AS v FROM (SELECT MAX(updated_at) AS x FROM menu_products UNION ALL SELECT MAX(updated_at) FROM menu_categories)`).get().v;
  return { version: `${stamp ?? 'empty'}#${revision}`, sections, products: list };
}

// The server process keeps the live catalogue in memory; every edit refreshes it.
let revision = 0;
let loaded = false;
export function refreshCatalog() {
  revision++;
  applyCatalog(buildSnapshot());
  loaded = true;
}
export function ensureCatalog() { if (!loaded) refreshCatalog(); }
let cachedSnapshot = null, cachedRev = -1;
export function publicMenu() {
  ensureCatalog();
  if (cachedRev !== revision) { cachedSnapshot = buildSnapshot(); cachedRev = revision; }
  return cachedSnapshot;
}

// ── admin ─────────────────────────────────────────────────────────────────────
export function adminMenu() {
  const db = getDb();
  const { categories, products, groupsByProduct, optionsByGroup } = loadAll(db);
  const ordered = new Set(db.prepare('SELECT DISTINCT product_id FROM order_items').all().map((r) => r.product_id));
  return {
    limits: { perCategory: MAX_PER_CATEGORY, categories: MAX_CATEGORIES },
    tags: TAGS,
    categories: categories.map((c) => ({
      id: c.id, title: c.title, intro: c.intro ?? '', leftHeading: c.left_heading ?? '', rightHeading: c.right_heading ?? '',
      sortOrder: c.sort_order, archived: !!c.archived_at,
      productCount: products.filter((p) => p.category_id === c.id && !p.archived_at).length,
    })),
    products: products.map((p) => ({
      id: p.id, categoryId: p.category_id, name: p.name, description: p.description, price: p.price,
      available: p.available === 1, badge: p.badge, tags: parseTags(p.tags),
      photo: { source: p.photo_source, ref: p.photo_ref, alt: p.photo_alt }, sortOrder: p.sort_order,
      archived: !!p.archived_at, everOrdered: ordered.has(p.id), updatedAt: p.updated_at,
      groups: (groupsByProduct.get(p.id) ?? []).map((g) => ({
        key: g.key, name: g.name, type: g.type, required: g.required === 1, max: g.max_select,
        options: (optionsByGroup.get(g.id) ?? []).map((o) => ({ key: o.key, name: o.name, price: o.price, selectedByDefault: o.selected_by_default === 1, available: o.available === 1 })),
      })),
    })),
  };
}

const bad = (msg, field) => new HttpError(422, msg, field ? { fields: { [field]: msg } } : undefined);
const str = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');
const price = (v, field, { min = 0 } = {}) => {
  if (!Number.isInteger(v) || v < min || v > 100000) throw bad(`Enter a whole number of taka${min ? ' above 0' : ''} (up to 100000).`, field);
  return v;
};
const slugify = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

// ── categories ──
export function saveCategory(input, actor) {
  const title = str(input?.title);
  if (title.length < 2 || title.length > 60) throw bad('Enter a title (2–60 characters).', 'title');
  const intro = str(input?.intro);
  if (intro.length > 160) throw bad('Keep the intro under 160 characters.', 'intro');
  const leftHeading = str(input?.leftHeading), rightHeading = str(input?.rightHeading);
  if (leftHeading.length > 40 || rightHeading.length > 40) throw bad('Keep page headings under 40 characters.');
  const sortOrder = Number.isInteger(input?.sortOrder) ? input.sortOrder : 0;
  const t = now();
  const id = transaction((conn) => {
    if (input?.id) {
      const c = conn.prepare('SELECT * FROM menu_categories WHERE id = ?').get(input.id);
      if (!c) throw new HttpError(404, 'Category not found.');
      conn.prepare('UPDATE menu_categories SET title = ?, intro = ?, left_heading = ?, right_heading = ?, sort_order = ?, updated_at = ? WHERE id = ?')
        .run(title, intro || null, leftHeading || null, rightHeading || null, sortOrder, t, c.id);
      audit(actor, 'menu.category.update', 'menu_category', c.id, { title }, conn);
      return c.id;
    }
    const live = conn.prepare('SELECT COUNT(*) AS n FROM menu_categories WHERE archived_at IS NULL').get().n;
    if (live >= MAX_CATEGORIES) throw bad(`The menu book holds up to ${MAX_CATEGORIES} categories. Archive one first.`);
    let newId = slugify(title) || 'category';
    if (newId.length < 2) newId = `${newId}-cat`;
    if (conn.prepare('SELECT 1 FROM menu_categories WHERE id = ?').get(newId)) newId = `${newId.slice(0, 34)}-${randomBytes(2).toString('hex')}`;
    conn.prepare(`INSERT INTO menu_categories (id, title, intro, left_heading, right_heading, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(newId, title, intro || null, leftHeading || null, rightHeading || null, sortOrder, t, t);
    audit(actor, 'menu.category.create', 'menu_category', newId, { title }, conn);
    return newId;
  });
  refreshCatalog();
  return id;
}

export function setCategoryArchived(id, archived, actor) {
  transaction((conn) => {
    const c = conn.prepare('SELECT * FROM menu_categories WHERE id = ?').get(id);
    if (!c) throw new HttpError(404, 'Category not found.');
    if (!archived && conn.prepare('SELECT COUNT(*) AS n FROM menu_categories WHERE archived_at IS NULL').get().n >= MAX_CATEGORIES) throw bad(`The menu book holds up to ${MAX_CATEGORIES} categories.`);
    conn.prepare('UPDATE menu_categories SET archived_at = ?, updated_at = ? WHERE id = ?').run(archived ? now() : null, now(), id);
    audit(actor, archived ? 'menu.category.archive' : 'menu.category.restore', 'menu_category', id, null, conn);
  });
  refreshCatalog();
}

export function deleteCategory(id, actor) {
  transaction((conn) => {
    const c = conn.prepare('SELECT * FROM menu_categories WHERE id = ?').get(id);
    if (!c) throw new HttpError(404, 'Category not found.');
    if (conn.prepare('SELECT 1 FROM menu_products WHERE category_id = ?').get(id)) throw new HttpError(409, 'This category still has dishes (including archived ones). Move or delete them first, or archive the category instead.');
    conn.prepare('DELETE FROM menu_categories WHERE id = ?').run(id);
    audit(actor, 'menu.category.delete', 'menu_category', id, { title: c.title }, conn);
  });
  refreshCatalog();
}

// ── products ──
function cleanGroups(raw) {
  if (!Array.isArray(raw)) return [];
  if (raw.length > 8) throw bad('Use at most 8 option groups per dish.');
  const keys = new Set();
  return raw.map((g, gi) => {
    const name = str(g?.name);
    if (!name || name.length > 40) throw bad(`Group ${gi + 1}: enter a name (up to 40 characters).`);
    const key = str(g?.key) || slugify(name);
    if (!SLUG.test(key) || key.length > 40) throw bad(`Group "${name}": the id must be lowercase letters, numbers and dashes.`);
    if (keys.has(key)) throw bad(`Two groups use the id "${key}".`);
    keys.add(key);
    const type = g?.type === 'multiple' ? 'multiple' : 'single';
    const required = type === 'single' && !!g?.required;
    let max = null;
    if (type === 'multiple' && g?.max !== null && g?.max !== undefined && g?.max !== '') {
      if (!Number.isInteger(g.max) || g.max < 1 || g.max > 20) throw bad(`Group "${name}": the limit must be 1–20.`);
      max = g.max;
    }
    if (!Array.isArray(g?.options) || g.options.length === 0) throw bad(`Group "${name}": add at least one option.`);
    if (g.options.length > 20) throw bad(`Group "${name}": use at most 20 options.`);
    const okeys = new Set();
    const options = g.options.map((o, oi) => {
      const oname = str(o?.name);
      if (!oname || oname.length > 60) throw bad(`Group "${name}", option ${oi + 1}: enter a name.`);
      const okey = str(o?.key) || slugify(oname);
      if (!SLUG.test(okey) || okey.length > 40) throw bad(`Option "${oname}": the id must be lowercase letters, numbers and dashes.`);
      if (okeys.has(okey)) throw bad(`Group "${name}" has two options with the id "${okey}".`);
      okeys.add(okey);
      return { key: okey, name: oname, price: price(o?.price, null), selectedByDefault: !!o?.selectedByDefault, available: o?.available !== false };
    });
    const defaults = options.filter((o) => o.selectedByDefault && o.available).length;
    if (type === 'single' && defaults > 1) throw bad(`Group "${name}": choose at most one default.`);
    if (max && defaults > max) throw bad(`Group "${name}": more defaults than the limit.`);
    if (required && !options.some((o) => o.available)) throw bad(`Group "${name}" is required, so at least one option must be available.`);
    return { key, name, type, required, max, options };
  });
}

function cleanPhoto(conn, photo) {
  const source = photo?.source;
  const ref = str(photo?.ref);
  const alt = str(photo?.alt);
  if (alt.length < 3 || alt.length > 160) throw bad('Describe the photo for screen readers (3–160 characters).', 'photoAlt');
  if (source === 'unsplash') {
    if (!UNSPLASH.test(ref)) throw bad('That is not an Unsplash photo id (like 1574071318508-1cdbab80d002).', 'photo');
  } else if (source === 'upload') {
    if (!conn.prepare('SELECT 1 FROM menu_uploads WHERE file_name = ?').get(ref)) throw bad('Upload the photo first.', 'photo');
  } else throw bad('Choose a photo.', 'photo');
  return { source, ref, alt };
}

export function saveProduct(input, actor) {
  const name = str(input?.name);
  if (name.length < 2 || name.length > 60) throw bad('Enter a dish name (2–60 characters).', 'name');
  const description = str(input?.description);
  if (description.length > 200) throw bad('Keep the description under 200 characters.', 'description');
  const basePrice = price(input?.price, 'price', { min: 1 });
  const badge = ['new', 'limited'].includes(input?.badge) ? input.badge : null;
  const tags = Array.isArray(input?.tags) ? [...new Set(input.tags.filter((t) => TAGS.includes(t)))] : [];
  const groups = cleanGroups(input?.groups);
  const available = input?.available !== false;
  const sortOrder = Number.isInteger(input?.sortOrder) ? input.sortOrder : 0;

  const id = transaction((conn) => {
    const cat = conn.prepare('SELECT * FROM menu_categories WHERE id = ?').get(String(input?.categoryId ?? ''));
    if (!cat || cat.archived_at) throw bad('Choose a category.', 'categoryId');
    const photo = cleanPhoto(conn, input?.photo);
    const t = now();
    const existing = input?.id ? conn.prepare('SELECT * FROM menu_products WHERE id = ?').get(input.id) : null;
    if (input?.id && !existing) throw new HttpError(404, 'Dish not found.');
    const movingIn = !existing || existing.category_id !== cat.id || existing.archived_at;
    if (movingIn && conn.prepare('SELECT COUNT(*) AS n FROM menu_products WHERE category_id = ? AND archived_at IS NULL').get(cat.id).n >= MAX_PER_CATEGORY) {
      throw bad(`"${cat.title}" already has ${MAX_PER_CATEGORY} dishes, which fill its two book pages. Archive one or choose another category.`, 'categoryId');
    }

    if (existing) {
      // Prices: managers may set prices on NEW dishes/options, but only the owner changes an existing price.
      if (!can(actor, 'menu.pricing')) {
        if (existing.price !== basePrice) throw new HttpError(403, 'Only the owner can change prices.', { fields: { price: 'Only the owner can change prices.' } });
        const oldPrices = new Map(conn.prepare(`SELECT g.key AS gk, o.key AS ok, o.price FROM customization_groups g JOIN customization_options o ON o.group_id = g.id WHERE g.product_id = ?`)
          .all(existing.id).map((r) => [`${r.gk}/${r.ok}`, r.price]));
        for (const g of groups) for (const o of g.options) {
          const old = oldPrices.get(`${g.key}/${o.key}`);
          if (old !== undefined && old !== o.price) throw new HttpError(403, `Only the owner can change prices ("${o.name}").`);
        }
      }
      conn.prepare(`UPDATE menu_products SET category_id = ?, name = ?, description = ?, price = ?, available = ?, badge = ?, tags = ?, photo_source = ?, photo_ref = ?, photo_alt = ?, sort_order = ?, updated_at = ? WHERE id = ?`)
        .run(cat.id, name, description, basePrice, available ? 1 : 0, badge, JSON.stringify(tags), photo.source, photo.ref, photo.alt, sortOrder, t, existing.id);
      conn.prepare('DELETE FROM customization_groups WHERE product_id = ?').run(existing.id); // options cascade; past orders keep their own snapshot
      insertGroups(conn, existing.id, groups);
      const changes = {};
      if (existing.price !== basePrice) changes.price = [existing.price, basePrice];
      if (existing.available !== (available ? 1 : 0)) changes.available = available;
      if (existing.name !== name) changes.name = name;
      audit(actor, 'menu.product.update', 'menu_product', existing.id, changes, conn);
      return existing.id;
    }
    let newId = slugify(name) || 'dish';
    if (newId.length < 2 || conn.prepare('SELECT 1 FROM menu_products WHERE id = ?').get(newId)) newId = `${newId.slice(0, 50)}-${randomBytes(2).toString('hex')}`;
    conn.prepare(`INSERT INTO menu_products (id, category_id, name, description, price, available, badge, tags, photo_source, photo_ref, photo_alt, sort_order, created_at, updated_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(newId, cat.id, name, description, basePrice, available ? 1 : 0, badge, JSON.stringify(tags), photo.source, photo.ref, photo.alt, sortOrder, t, t);
    insertGroups(conn, newId, groups);
    audit(actor, 'menu.product.create', 'menu_product', newId, { name, price: basePrice }, conn);
    return newId;
  });
  refreshCatalog();
  return id;
}

export function setProductAvailability(id, available, actor) {
  transaction((conn) => {
    const p = conn.prepare('SELECT * FROM menu_products WHERE id = ?').get(id);
    if (!p) throw new HttpError(404, 'Dish not found.');
    conn.prepare('UPDATE menu_products SET available = ?, updated_at = ? WHERE id = ?').run(available ? 1 : 0, now(), id);
    audit(actor, available ? 'menu.product.available' : 'menu.product.unavailable', 'menu_product', id, null, conn);
  });
  refreshCatalog();
}

export function setProductArchived(id, archived, actor) {
  transaction((conn) => {
    const p = conn.prepare('SELECT * FROM menu_products WHERE id = ?').get(id);
    if (!p) throw new HttpError(404, 'Dish not found.');
    if (!archived && conn.prepare('SELECT COUNT(*) AS n FROM menu_products WHERE category_id = ? AND archived_at IS NULL').get(p.category_id).n >= MAX_PER_CATEGORY) {
      throw bad(`That category already has ${MAX_PER_CATEGORY} dishes. Archive one first.`);
    }
    conn.prepare('UPDATE menu_products SET archived_at = ?, updated_at = ? WHERE id = ?').run(archived ? now() : null, now(), id);
    audit(actor, archived ? 'menu.product.archive' : 'menu.product.restore', 'menu_product', id, null, conn);
  });
  refreshCatalog();
}

// Hard delete only for dishes that were never ordered; otherwise archive keeps history intact.
export function deleteProduct(id, actor) {
  transaction((conn) => {
    const p = conn.prepare('SELECT * FROM menu_products WHERE id = ?').get(id);
    if (!p) throw new HttpError(404, 'Dish not found.');
    if (conn.prepare('SELECT 1 FROM order_items WHERE product_id = ? LIMIT 1').get(id)) throw new HttpError(409, 'This dish has been ordered before, so it can only be archived (past orders keep their record).');
    conn.prepare('DELETE FROM menu_products WHERE id = ?').run(id);
    audit(actor, 'menu.product.delete', 'menu_product', id, { name: p.name }, conn);
  });
  refreshCatalog();
}
