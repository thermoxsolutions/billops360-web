/**
 * order-types.js - the order type rules, on this side of the wire.
 *
 * The server is the authority: it prices the bill and applies the charges.
 * But the menu screen has to switch between dine-in and delivery instantly,
 * and it has to keep working on a handheld that has lost signal halfway
 * through a shift. Both need these two rules locally.
 *
 * So the server sends every item whole, with its overrides and where it is
 * sold, and this file reads them the same way Code_OrderTypes.gs does. The
 * two are kept honest by a test that runs the same cases through both.
 */

export const ORDER_TYPES = ['DINE_IN', 'TAKEAWAY', 'DELIVERY', 'COUNTER'];

/** What one item costs for a given order type. Zero override = base price. */
export function priceFor(item, orderType) {
  const base = Number(item.base_price !== undefined ? item.base_price : item.price) || 0;
  const key = String(orderType || '').toUpperCase();
  if (key === 'TAKEAWAY') {
    const t = Number(item.price_takeaway) || 0;
    return t > 0 ? t : base;
  }
  if (key === 'DELIVERY') {
    const d = Number(item.price_delivery) || 0;
    return d > 0 ? d : base;
  }
  return base;
}

/** Whether an item is sold at all for this order type. Blank = everywhere. */
export function availableFor(item, orderType) {
  const raw = String(item.available_in || '').trim();
  if (!raw) return true;
  const key = String(orderType || '').toUpperCase();
  return raw.toUpperCase().split(',').map((s) => s.trim()).includes(key);
}

/**
 * Take the full menu the server sent and shape it for one order type.
 * Returns new objects so switching back and forth cannot corrupt the
 * cached copy with a price from another type.
 */
export function menuForType(items, orderType) {
  if (!orderType) return items.slice();
  return items
    .filter((m) => availableFor(m, orderType))
    .map((m) => Object.assign({}, m, { price: priceFor(m, orderType) }));
}

export default { ORDER_TYPES, priceFor, availableFor, menuForType };
