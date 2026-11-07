import { ACTIVE_ORDER, type Order } from './delivery-schemas';
import type { Asset } from './schemas';

export type Returnable = { order: Order; pieces: Asset[]; ended: boolean };

/**
 * Lot 6, pure (server and offline copy): what can be brought back. Delivered orders with pieces still on their site and
 * not already on an active return; those whose period is over come first (`ended`), then by end date.
 */
export function returnable(orders: Order[], today: string): Returnable[] {
  const onReturn = new Set(orders.filter((o) => o.kind === 'return' && ACTIVE_ORDER.includes(o.status)).flatMap((o) => o.picked.map((a) => a.code)));
  return orders
    .filter((o) => (o.kind ?? 'delivery') === 'delivery' && (o.status === 'delivered' || o.status === 'delivered_issues'))
    .map((order) => ({
      order,
      pieces: order.picked.filter((a) => a.status === 'site' && a.place?.id === order.site.id && !a.retiredAt && !onReturn.has(a.code)),
      ended: order.to < today,
    }))
    .filter((r) => r.pieces.length > 0)
    .sort((a, b) => Number(b.ended) - Number(a.ended) || a.order.to.localeCompare(b.order.to));
}
