import type { Order } from './delivery-schemas';
import type { Supply, SupplyMove } from './supply-schemas';

const DAY = 86_400_000;
/** Counts older than this do not say how fast it goes now. */
const WINDOW_DAYS = 60;
/** Without a running order to cover, the alert looks a week ahead. */
const HORIZON_DAYS = 7;

export type Forecast = {
  supplyId: string;
  placeId: string;
  /** What should be there today: the stock, less what went since the last count. */
  stock: number;
  /** Used per day, between counts; null below two counts (no rate is made up). */
  perDay: number | null;
  daysLeft: number | null;
  /** The day it runs out (YYYY-MM-DD). */
  outOn: string | null;
  /** Runs out before the end of the order on site (or within a week), or under its minimum. */
  atRisk: boolean;
  /** What to send to last until then, with the minimum on top. */
  suggest: number;
  lastCountAt: string | null;
};

const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);

/**
 * Lot 5, pure (server and offline copy): how fast a consumable goes on a site, from its counts. Each count after the first
 * says what went since the one before (its delta: counted, less the last count and what arrived since). The rate is that,
 * over the days between the first and the last count of the last 60 days.
 */
export function forecast(moves: SupplyMove[], o: { supplyId: string; placeId: string; stock: number; minStock: number | null; today: string; until?: string | null }): Forecast {
  const from = Date.parse(o.today) - WINDOW_DAYS * DAY;
  const counts = moves
    .filter((m) => m.supplyId === o.supplyId && m.placeId === o.placeId && m.type === 'count' && Date.parse(m.at) >= from)
    .sort((a, b) => a.at.localeCompare(b.at));
  const first = counts[0];
  const last = counts.at(-1);
  const days = first && last ? (Date.parse(last.at) - Date.parse(first.at)) / DAY : 0;
  const used = counts.slice(1).reduce((sum, m) => sum - m.delta, 0);
  const perDay = counts.length >= 2 && days >= 1 ? Math.max(0, used) / days : null;

  const since = last ? Math.max(0, (Date.parse(o.today) - Date.parse(last.at)) / DAY) : 0;
  const stock = Math.max(0, Math.round(o.stock - (perDay ?? 0) * since));
  const daysLeft = perDay ? stock / perDay : null;
  const horizon = o.until && o.until >= o.today ? (Date.parse(o.until) - Date.parse(o.today)) / DAY + 1 : HORIZON_DAYS;
  const min = o.minStock ?? 0;
  const atRisk = (o.minStock !== null && stock <= o.minStock) || (daysLeft !== null && daysLeft < horizon);
  return {
    supplyId: o.supplyId,
    placeId: o.placeId,
    stock,
    perDay: perDay === null ? null : Math.round(perDay * 10) / 10,
    daysLeft: daysLeft === null ? null : Math.floor(daysLeft),
    outOn: daysLeft === null ? null : addDays(o.today, Math.floor(daysLeft)),
    atRisk,
    suggest: atRisk ? Math.max(0, Math.ceil((perDay ?? 0) * horizon + min - stock)) : 0,
    lastCountAt: last?.at ?? null,
  };
}

/** The last day of the delivery running on a site today, if any: what the stock has to last until. */
export function runningUntil(orders: Order[], siteId: string, today: string) {
  return orders
    .filter((x) => (x.kind ?? 'delivery') === 'delivery' && x.site.id === siteId && x.status !== 'cancelled' && x.from <= today && today <= x.to)
    .reduce<string | null>((max, x) => (!max || x.to > max ? x.to : max), null);
}

/** Every product on every site, at risk first, then soonest out. */
export function forecastAll(supplies: Supply[], moves: SupplyMove[], orders: Order[], today: string) {
  return supplies
    .filter((s) => !s.retiredAt)
    .flatMap((s) => s.stock.filter((x) => x.place.kind === 'site').map((x) => ({
      supply: s,
      place: x.place,
      ...forecast(moves, { supplyId: s.id, placeId: x.place.id, stock: x.quantity, minStock: s.minStock, today, until: runningUntil(orders, x.place.id, today) }),
    })))
    .sort((a, b) => Number(b.atRisk) - Number(a.atRisk) || (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity));
}
