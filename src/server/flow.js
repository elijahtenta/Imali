// Order flow for one market, worked out the way the Bitcoin order flow app does it: every public
// trade is read from Coinbase, the pieces of one order are added together, and what was bought
// (orders that took the offer) is set against what was sold (orders that hit the bid).
// The Bitcoin app follows Bitcoin only; this applies its engine (flow-core.js, copied from it
// unchanged) to any Coinbase market.
import FlowCore from './flow-core.js';

const BASE = 'https://api.exchange.coinbase.com';
export const WINDOWS = [5, 15, 60]; // minutes
export const LEAN = 0.55; // share of volume bought (or sold) in the 15 minutes that counts as a lean
export const BACKING = 0.5; // the hour must not point the other way
export const MIN_USD = 5000; // less traded than this in 15 minutes says too little

/** Public trades for a market back to `sinceMs`, oldest first. Stops early when pages run out. */
// A busy market can need many pages for a whole hour. After `easyPages` pages the download settles
// for the last `mustMs` (15 minutes), which is what the lean is read from.
export async function recentTrades(product, sinceMs, { fetchJson, maxPages = 40, easyPages = 12, mustMs = sinceMs + 45 * 60000 } = {}) {
  // Coinbase asks callers to slow down with a 429; wait a little and try again a few times.
  const get = fetchJson ?? (async (url) => {
    for (let attempt = 0; ; attempt++) {
      const r = await fetch(url, { headers: { 'User-Agent': 'imali-app' } });
      if (r.ok) return r.json();
      if (r.status !== 429 || attempt >= 4) throw new Error('Coinbase answered ' + r.status + ' for ' + product);
      await new Promise((done) => setTimeout(done, 500 * (attempt + 1)));
    }
  });
  const all = [];
  let after = '';
  let reached = false;
  for (let page = 0; page < maxPages; page++) {
    const rows = await get(`${BASE}/products/${product}/trades?limit=1000${after}`);
    if (!Array.isArray(rows) || !rows.length) { reached = true; break; }
    const trades = rows.map(FlowCore.normalizeCoinbaseRest);
    all.push(...trades);
    const oldest = trades[trades.length - 1];
    if (oldest.ts <= sinceMs) { reached = true; break; }
    if (page + 1 >= easyPages && oldest.ts <= mustMs) break;
    after = '&after=' + oldest.id;
  }
  all.sort((a, b) => a.ts - b.ts || a.id - b.id);
  return { trades: all, reached, oldestTs: all.length ? all[0].ts : null };
}

/** Bought against sold over each window ending now. */
export function measure(trades, nowMs, oldestTs, reached) {
  return WINDOWS.map((minutes) => {
    const from = nowMs - minutes * 60000;
    const prints = FlowCore.groupTrades(trades.filter((t) => t.ts >= from));
    let buy = 0, sell = 0, buyUsd = 0, sellUsd = 0, nBuy = 0, nSell = 0;
    for (const p of prints) {
      if (p.side === 'buy') { buy += p.size; buyUsd += p.size * p.price; nBuy++; }
      else { sell += p.size; sellUsd += p.size * p.price; nSell++; }
    }
    const total = buyUsd + sellUsd;
    return {
      minutes, buy, sell, net: buy - sell, buyUsd, sellUsd, netUsd: buyUsd - sellUsd, orders: nBuy + nSell,
      buyShare: total > 0 ? buyUsd / total : null,
      // The window is whole only if the downloaded trades reach back to its start.
      whole: reached || (oldestTs != null && oldestTs <= from),
    };
  });
}

/** Which way the flow leans: 'buying', 'selling', 'balanced', or 'unknown' when it cannot be judged. */
export function lean(windows) {
  const quarter = windows.find((w) => w.minutes === 15);
  const hour = windows.find((w) => w.minutes === 60);
  if (!quarter || !quarter.whole || quarter.buyShare == null) return { side: 'unknown', why: 'The last 15 minutes of trades could not be read in full.' };
  if (quarter.buyUsd + quarter.sellUsd < MIN_USD) return { side: 'unknown', why: 'Too little has traded in the last 15 minutes to say.' };
  const pct = (x) => Math.round(x * 100) + '%';
  const hourShare = hour && hour.whole && hour.buyShare != null ? hour.buyShare : null;
  if (quarter.buyShare >= LEAN && (hourShare == null || hourShare >= BACKING)) {
    return { side: 'buying', why: `${pct(quarter.buyShare)} of the last 15 minutes' volume was bought` + (hourShare == null ? '.' : `, ${pct(hourShare)} over the hour.`) };
  }
  if (quarter.buyShare <= 1 - LEAN && (hourShare == null || hourShare <= 1 - BACKING)) {
    return { side: 'selling', why: `${pct(1 - quarter.buyShare)} of the last 15 minutes' volume was sold` + (hourShare == null ? '.' : `, ${pct(1 - hourShare)} over the hour.`) };
  }
  return { side: 'balanced', why: `Buying and selling are close: ${pct(quarter.buyShare)} bought in the last 15 minutes` + (hourShare == null ? '.' : `, ${pct(hourShare)} over the hour.`) };
}

const cache = new Map();

/** Order flow for one market, kept for 30 seconds so the screen can refresh freely. */
export async function flowFor(product, { now = Date.now, fetchJson } = {}) {
  const kept = cache.get(product);
  if (kept && now() - kept.at < 30000) return kept.value;
  const nowMs = now();
  let value;
  try {
    const { trades, reached, oldestTs } = await recentTrades(product, nowMs - 60 * 60000, { fetchJson });
    const windows = measure(trades, nowMs, oldestTs, reached);
    const last = trades.length ? trades[trades.length - 1].price : null;
    value = { product, ok: true, at: nowMs, price: last, windows, lean: lean(windows) };
  } catch (error) {
    value = { product, ok: false, at: nowMs, price: null, windows: [], lean: { side: 'unknown', why: 'Order flow could not be read: ' + String(error.message || error) } };
  }
  cache.set(product, { at: nowMs, value });
  return value;
}
