// Puts the pieces together for the app: coins, Candl, order flow, the advice and the practice record.
import { advise } from './advise.js';
import { readCandl } from './candl.js';
import { flowFor } from './flow.js';
import * as practice from './practice.js';
import { coverage, robinhoodList } from './coins.js';

let productsKept = { at: 0, set: null };
async function coinbaseMarkets() {
  if (productsKept.set && Date.now() - productsKept.at < 6 * 3600000) return productsKept.set;
  try {
    const r = await fetch('https://api.exchange.coinbase.com/products', { headers: { 'User-Agent': 'imali-app' } });
    const list = await r.json();
    productsKept = { at: Date.now(), set: new Set(list.filter((p) => p.quote_currency === 'USD' && p.status === 'online' && !p.trading_disabled).map((p) => p.base_currency)) };
  } catch { /* keep the last list, or none */ }
  return productsKept.set;
}

export async function currentAdvice() {
  const now = Date.now();
  const candl = await readCandl();
  const symbols = [...new Set(candl.signals.map((s) => s.symbol))];
  // One market at a time, so Coinbase is not asked for too much at once.
  const flows = {};
  for (const s of symbols) flows[s] = await flowFor(s);
  const advice = advise(candl, flows, now);
  const markets = await coinbaseMarkets();
  const robinhood = robinhoodList();
  const coins = coverage(candl.symbols, markets, robinhood);
  return { ...advice, candlOk: candl.ok, candlScorecard: candl.scorecard, movers: candl.movers,
    coins: { source: robinhood.source, readOn: robinhood.readOn, listed: coins.length, covered: coins.filter((c) => c.covered).length, list: coins } };
}

export async function practiceState() {
  const now = Date.now();
  const book = practice.load();
  let changed = false;
  for (const t of book.trades.filter((x) => x.status === 'OPEN')) {
    try {
      const before = t.status;
      practice.settle(t, await practice.candlesSince(t.symbol, t.openedAt, now), now);
      changed = changed || t.status !== before;
    } catch { /* prices could not be read; try again next time */ }
  }
  if (changed) practice.save(book);
  return { record: practice.record(book), trades: [...book.trades].reverse() };
}

/** "Yes" to the suggestion on screen: records a practice trade if that suggestion still stands. */
export async function sayYes(signalId) {
  const advice = await currentAdvice();
  const s = advice.suggestion;
  if (!s || s.id !== signalId) return { ok: false, why: 'That suggestion no longer stands. Nothing was recorded.' };
  const book = practice.load();
  const opened = practice.open(book, s, Date.now());
  if (opened.ok) practice.save(book);
  return opened;
}
