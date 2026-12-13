export const SHOE_UNIT_PRICE = 120;
export const PREMIUM_DISCOUNT_PERCENT = 10;
export const SHOE_SIZES = ['US 7', 'US 8', 'US 9', 'US 10', 'US 11', 'US 12'];

export function getShoeTotals(quantity, tier) {
  const subtotal = quantity * SHOE_UNIT_PRICE;
  const discount = tier === 'premium' ? (subtotal * PREMIUM_DISCOUNT_PERCENT) / 100 : 0;
  return { subtotal, discount, total: subtotal - discount };
}
