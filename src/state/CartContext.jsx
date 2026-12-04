import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { getProduct } from '../data/products.js';
import { ordering } from '../config/ordering.js';
import { clampQuantity, configurationKey, orderTotals, sanitizeSelections, unitPrice } from '../lib/pricing.js';

// CartItem: { uniqueId, productId, productName, selectedOptions, quantity, unitPrice, totalPrice }
// `uniqueId` is the configuration key, so identical configurations merge and any
// difference in options stays a separate line.

const STORAGE_VERSION = 1;

// Rebuild a line from current menu data — prices are never trusted from storage.
function hydrateLine(raw) {
  const product = getProduct(raw?.productId);
  if (!product || !product.available) return null;
  const selectedOptions = sanitizeSelections(product, raw.selectedOptions);
  const quantity = clampQuantity(raw.quantity);
  const price = unitPrice(product, selectedOptions);
  return {
    uniqueId: configurationKey(product.id, selectedOptions),
    productId: product.id,
    productName: product.name,
    selectedOptions,
    quantity,
    unitPrice: price,
    totalPrice: price * quantity,
  };
}

function mergeLines(lines) {
  const map = new Map();
  for (const line of lines) {
    if (!line) continue;
    const prev = map.get(line.uniqueId);
    if (prev) {
      const quantity = clampQuantity(prev.quantity + line.quantity);
      map.set(line.uniqueId, { ...prev, quantity, totalPrice: prev.unitPrice * quantity });
    } else map.set(line.uniqueId, line);
  }
  return [...map.values()];
}

function loadCart() {
  try {
    const data = JSON.parse(localStorage.getItem(ordering.storageKey) || 'null');
    if (!data || data.version !== STORAGE_VERSION || !Array.isArray(data.items)) return [];
    return mergeLines(data.items.map(hydrateLine));
  } catch {
    return [];
  }
}

function reducer(items, action) {
  switch (action.type) {
    case 'add':
      return mergeLines([...items, hydrateLine(action.line)]);
    case 'replace': {
      // Edit: swap the old line for the new configuration, keeping its position.
      const next = hydrateLine(action.line);
      if (!next) return items;
      const idx = items.findIndex((i) => i.uniqueId === action.uniqueId);
      if (idx < 0) return mergeLines([...items, next]);
      const copy = [...items];
      copy.splice(idx, 1, next);
      return mergeLines(copy);
    }
    case 'quantity':
      return items.map((i) =>
        i.uniqueId === action.uniqueId
          ? { ...i, quantity: clampQuantity(action.quantity), totalPrice: i.unitPrice * clampQuantity(action.quantity) }
          : i
      );
    case 'remove':
      return items.filter((i) => i.uniqueId !== action.uniqueId);
    case 'restore':
      return mergeLines([...items.slice(0, action.index), action.line, ...items.slice(action.index)]);
    case 'clear':
      return [];
    case 'sync':
      return action.items;
    default:
      return items;
  }
}

const CartContext = createContext(null);

export function CartProvider({ children }) {
  const [items, dispatch] = useReducer(reducer, undefined, loadCart);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [customizing, setCustomizing] = useState(null); // { productId, uniqueId? }
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  // Persist on every change.
  useEffect(() => {
    try {
      localStorage.setItem(
        ordering.storageKey,
        JSON.stringify({
          version: STORAGE_VERSION,
          items: items.map(({ productId, selectedOptions, quantity }) => ({ productId, selectedOptions, quantity })),
        })
      );
    } catch { /* storage full or blocked: cart still works for this visit */ }
  }, [items]);

  // Keep several open tabs in sync.
  useEffect(() => {
    const onStorage = (e) => { if (e.key === ordering.storageKey) dispatch({ type: 'sync', items: loadCart() }); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const showToast = useCallback((t) => {
    clearTimeout(toastTimer.current);
    setToast({ ...t, id: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), t.duration ?? 4000);
  }, []);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const addItem = useCallback((productId, selectedOptions, quantity) => {
    dispatch({ type: 'add', line: { productId, selectedOptions, quantity } });
    const p = getProduct(productId);
    showToast({ message: `${quantity} × ${p?.name ?? 'Item'} added to your order`, action: 'view-cart' });
  }, [showToast]);

  const updateItem = useCallback((uniqueId, productId, selectedOptions, quantity) => {
    dispatch({ type: 'replace', uniqueId, line: { productId, selectedOptions, quantity } });
    showToast({ message: 'Item updated' });
  }, [showToast]);

  const setQuantity = useCallback((uniqueId, quantity) => dispatch({ type: 'quantity', uniqueId, quantity }), []);

  const removeItem = useCallback((uniqueId) => {
    const index = items.findIndex((i) => i.uniqueId === uniqueId);
    const line = items[index];
    if (!line) return;
    dispatch({ type: 'remove', uniqueId });
    showToast({ message: `${line.productName} removed`, action: 'undo', undo: { index, line }, duration: 6000 });
  }, [items, showToast]);

  const undoRemove = useCallback((undo) => {
    dispatch({ type: 'restore', index: undo.index, line: undo.line });
    setToast(null);
  }, []);

  const clearCart = useCallback(() => dispatch({ type: 'clear' }), []);

  const totals = useMemo(() => orderTotals(items), [items]);

  const value = useMemo(() => ({
    items, totals,
    addItem, updateItem, setQuantity, removeItem, undoRemove, clearCart,
    drawerOpen, openDrawer: () => setDrawerOpen(true), closeDrawer: () => setDrawerOpen(false),
    customizing, openCustomizer: (productId, uniqueId) => setCustomizing({ productId, uniqueId }), closeCustomizer: () => setCustomizing(null),
    toast, dismissToast: () => setToast(null),
    overlayOpen: drawerOpen || !!customizing,
  }), [items, totals, addItem, updateItem, setQuantity, removeItem, undoRemove, clearCart, drawerOpen, customizing, toast]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside <CartProvider>');
  return ctx;
}
