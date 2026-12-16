// Practice trades: no real money. A "yes" to a suggestion is written down here with its entry,
// stop and target, then settled from live prices. The record is kept on this computer.
import fs from 'node:fs';
import path from 'node:path';

export const START_BALANCE = 10000; // practice dollars
export const RISK_SHARE = 0.01; // each practice trade risks 1% of the practice balance at the time
export const MAX_HOURS = 48; // a trade still open after this is closed at the price then

const FILE = path.join(process.cwd(), '.data', 'practice.json');

export function load(file = FILE) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return { nextId: 1, trades: [] }; }
}
export function save(book, file = FILE) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(book, null, 1));
}

/** Result of a finished trade in units of risk: -1 is a full stop-loss. */
export function resultR(trade, exit) {
  const risk = Math.abs(trade.entry - trade.stop);
  return (trade.side === 'BUY' ? exit - trade.entry : trade.entry - exit) / risk;
}

/** Open a practice trade from a suggestion, at the live price. The stop and target keep their
 *  distance from the entry the suggestion gave, so the risk and reward stay as suggested. */
export function open(book, s, nowMs) {
  if (book.trades.some((t) => t.status === 'OPEN' && t.symbol === s.symbol)) {
    return { ok: false, why: `There is already an open practice trade on ${s.coin}.` };
  }
  const shift = (s.price ?? s.entry) - s.entry;
  const trade = {
    id: book.nextId++, signalId: s.id, symbol: s.symbol, coin: s.coin, side: s.side, timeframe: s.timeframe,
    entry: s.entry + shift, stop: s.stop + shift, target: s.target + shift,
    openedAt: nowMs, status: 'OPEN', closedAt: null, exit: null, r: null, dollars: null,
    riskDollars: Math.round(balance(book) * RISK_SHARE * 100) / 100,
    why: s.why,
  };
  book.trades.push(trade);
  return { ok: true, trade };
}

/** Settle one open trade from candles that came after it opened (oldest first: {time, low, high, close}).
 *  A candle touching both the stop and the target counts as a loss. */
export function settle(trade, candles, nowMs) {
  if (trade.status !== 'OPEN') return trade;
  const close = (status, exit, at) => {
    const r = status === 'WON' ? Math.abs(trade.target - trade.entry) / Math.abs(trade.entry - trade.stop) : status === 'LOST' ? -1 : resultR(trade, exit);
    Object.assign(trade, { status: status === 'TIMED' ? (r > 0 ? 'WON' : 'LOST') : status, timedOut: status === 'TIMED', exit, closedAt: at, r: Math.round(r * 1000) / 1000, dollars: Math.round(r * trade.riskDollars * 100) / 100 });
    return trade;
  };
  let last = null;
  for (const c of candles) {
    if (c.time * 1000 + 60000 <= trade.openedAt) continue; // finished before the trade opened
    last = c;
    const hitStop = trade.side === 'BUY' ? c.low <= trade.stop : c.high >= trade.stop;
    const hitTarget = trade.side === 'BUY' ? c.high >= trade.target : c.low <= trade.target;
    if (hitStop) return close('LOST', trade.stop, c.time * 1000);
    if (hitTarget) return close('WON', trade.target, c.time * 1000);
  }
  if (nowMs - trade.openedAt > MAX_HOURS * 3600000 && last) return close('TIMED', last.close, nowMs);
  return trade;
}

export function balance(book) {
  return START_BALANCE + book.trades.reduce((sum, t) => sum + (t.dollars ?? 0), 0);
}

/** The running record. */
export function record(book) {
  const done = book.trades.filter((t) => t.status !== 'OPEN');
  const won = done.filter((t) => t.status === 'WON').length;
  return {
    open: book.trades.length - done.length, won, lost: done.length - won,
    winRate: done.length ? won / done.length : null,
    totalR: Math.round(done.reduce((s, t) => s + t.r, 0) * 100) / 100,
    startBalance: START_BALANCE, balance: Math.round(balance(book) * 100) / 100,
  };
}

/** Candles since a trade opened: one-minute candles for a young trade, hourly for an old one. */
export async function candlesSince(symbol, sinceMs, nowMs) {
  const young = nowMs - sinceMs < 4.5 * 3600000;
  const granularity = young ? 60 : 3600;
  const start = Math.floor(sinceMs / 1000 / granularity) * granularity;
  const url = `https://api.exchange.coinbase.com/products/${symbol}/candles?granularity=${granularity}&start=${start}&end=${Math.floor(nowMs / 1000)}`;
  const r = await fetch(url, { headers: { 'User-Agent': 'imali-app' } });
  if (!r.ok) throw new Error('Coinbase answered ' + r.status);
  // Rows are [time, low, high, open, close, volume], newest first.
  return (await r.json()).map((c) => ({ time: c[0], low: c[1], high: c[2], close: c[4] })).sort((a, b) => a.time - b.time);
}
