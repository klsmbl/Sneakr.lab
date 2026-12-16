import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useSubscription } from './SubscriptionContext';
import { getShoeTotals } from '../data/checkoutPricing';

const CART_STORAGE_KEY = 'sneakr_cart_items';
const PENDING_CHECKOUT_KEY = 'sneakr_pending_checkout';

const CartContext = createContext(null);

function readStoredCart() {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function normalizeQuantity(quantity) {
  const safe = Math.trunc(Number(quantity)) || 1;
  return Math.max(1, Math.min(10, safe));
}

function getCartFingerprint(item) {
  const colorKey = Object.entries(item.layerColors || {})
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([part, color]) => `${part}:${color}`)
    .join('|');

  const finishes = Object.entries(item.layerMaterials || {})
    .sort(([a], [b]) => a.localeCompare(b));
  return [
    item.modelId,
    item.designId,
    item.size,
    item.logoPrompt || '',
    colorKey,
    ...(finishes.length ? [JSON.stringify(finishes)] : []),
  ].join('::');
}

export function CartProvider({ children }) {
  const { tier } = useSubscription();
  const [items, setItems] = useState(() => readStoredCart());
  const [isCartOpen, setIsCartOpen] = useState(false);

  useEffect(() => {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
  }, [items]);

  const addItem = useCallback((item, { open = true } = {}) => {
    const fallbackPreview = localStorage.getItem('shoe_image');

    const normalized = {
      ...item,
      quantity: normalizeQuantity(item.quantity),
      cartFingerprint: getCartFingerprint(item),
      id: item.id || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      previewImage: item.previewImage || fallbackPreview || null,
    };

    setItems((prev) => {
      const idx = prev.findIndex((x) => x.cartFingerprint === normalized.cartFingerprint);
      if (idx === -1) return [normalized, ...prev];

      const updated = [...prev];
      const mergedQty = normalizeQuantity(updated[idx].quantity + normalized.quantity);
      updated[idx] = {
        ...updated[idx],
        ...normalized,
        id: updated[idx].id,
        quantity: mergedQty,
        previewImage: normalized.previewImage || updated[idx].previewImage || null,
      };
      return updated;
    });

    setIsCartOpen(open);
  }, []);

  const updateItemQuantity = useCallback((id, quantity) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, quantity: normalizeQuantity(quantity) } : item))
    );
  }, []);

  const removeItem = useCallback((id) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
  }, []);

  const recordPendingCheckout = (orderId, purchasedItems) => {
    const quantities = Object.fromEntries(purchasedItems.map(({ id, quantity }) => [id, quantity]));
    sessionStorage.setItem(PENDING_CHECKOUT_KEY, JSON.stringify({ orderId, quantities }));
  };

  const completeCheckout = useCallback((orderId) => {
    let pending;
    try {
      pending = JSON.parse(sessionStorage.getItem(PENDING_CHECKOUT_KEY));
    } catch {
      return;
    }
    if (!pending?.quantities || pending.orderId !== orderId) return;

    sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
    setItems((previous) => previous.flatMap((item) => {
      const purchased = pending.quantities[item.id] || 0;
      if (!purchased) return [item];
      const remaining = item.quantity - purchased;
      return remaining > 0 ? [{ ...item, quantity: remaining }] : [];
    }));
  }, []);

  const itemCount = useMemo(
    () => items.reduce((total, item) => total + Number(item.quantity || 0), 0),
    [items]
  );

  const { subtotal, discount, total } = getShoeTotals(itemCount, tier);

  const value = {
    items,
    isCartOpen,
    itemCount,
    subtotal,
    discount,
    total,
    addItem,
    updateItemQuantity,
    removeItem,
    clearCart,
    recordPendingCheckout,
    completeCheckout,
    openCart: () => setIsCartOpen(true),
    closeCart: () => setIsCartOpen(false),
    toggleCart: () => setIsCartOpen((v) => !v),
  };

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within CartProvider');
  }
  return context;
}
