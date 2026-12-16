// Replays every strategy on recent hourly candles of the covered coins and saves the honest
// numbers for the app. Run: node scripts/backtest.mjs
// Data: Binance's public market-data service (no key). Its hourly candles say how much of each
// hour's volume was bought, which is the order-flow measure these tests can reach back with.
import fs from 'node:fs';
import { COST, STRATEGIES, WARMUP, prepare, replay, summary } from '../src/server/strategies.js';

const COINS = (process.env.COINS || 'BTC ETH DOGE LTC AAVE AVAX BCH ADA LINK ATOM NEAR DOT SOL UNI XRP').split(' ');
const HOURS = 24 * 180, HELD_BACK = 0.3, MIN_TRADES = 30;

async function candles(coin) {
  const out = [];
  let end = Date.now();
  while (out.length < HOURS) {
    const r = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${coin}USDT&interval=1h&limit=1000&endTime=${end}`);
    if (!r.ok) throw new Error(`Binance answered ${r.status} for ${coin}`);
    const rows = await r.json();
    if (!rows.length) break;
    out.unshift(...rows.map((k) => ({ time: k[0] / 1000, open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5], buyVolume: +k[9], closed: k[6] < Date.now() })));
    end = rows[0][0] - 1;
    if (rows.length < 1000) break;
  }
  return out.filter((c) => c.closed).slice(-HOURS);
}

const pooled = Object.fromEntries(STRATEGIES.map((s) => [s.key, { early: [], late: [], lateFree: [] }]));
const failed = [];
let from = Infinity, split = 0, to = 0, used = 0;
for (const coin of COINS) {
  try {
    const cs = await candles(coin);
    if (cs.length < WARMUP + 500) throw new Error('too little history');
    const d = prepare(cs), cut = Math.floor(cs.length * (1 - HELD_BACK));
    from = Math.min(from, cs[WARMUP].time); split = Math.max(split, cs[cut].time); to = Math.max(to, cs[cs.length - 1].time); used++;
    for (const s of STRATEGIES) {
      pooled[s.key].early.push(...replay(d, s, WARMUP, cut - 1));
      pooled[s.key].late.push(...replay(d, s, cut, cs.length - 1));
      pooled[s.key].lateFree.push(...replay(d, s, cut, cs.length - 1, 0));
    }
    console.log(coin, cs.length, 'hours');
  } catch (error) { failed.push(coin + ': ' + error.message); console.log(coin, 'FAILED', error.message); }
}
const day = (t) => new Date(t * 1000).toISOString().slice(0, 10);
const strategies = STRATEGIES.map((s) => {
  const early = summary(pooled[s.key].early), test = summary(pooled[s.key].late), beforeCosts = summary(pooled[s.key].lateFree);
  const enough = test.trades >= MIN_TRADES;
  const kept = enough && test.avgR > 0 && early.avgR > 0;
  const verdict = !enough ? `Rejected: only ${test.trades} trades in the held-back period, too few to judge.`
    : kept ? `Kept: ahead after costs in both periods (earlier period ${early.avgR > 0 ? '+' : ''}${early.avgR}R per trade over ${early.trades} trades).`
    : `Rejected: ${test.avgR <= 0 ? 'it lost money after costs in the held-back period' : 'it was ahead in the held-back period but lost in the earlier one'} (earlier period ${early.avgR > 0 ? '+' : ''}${early.avgR}R per trade, ${Math.round((early.winRate ?? 0) * 100)}% winners over ${early.trades} trades).`;
  return { key: s.key, name: s.name, rule: s.rule, source: s.source, kept, verdict, test, beforeCosts, early };
});
const best = strategies.filter((s) => s.kept).sort((a, b) => b.test.avgR - a.test.avgR);
const top = Math.max(...strategies.filter((s) => s.test.trades >= MIN_TRADES && s.key !== 'smallwins').map((s) => s.test.winRate));
const out = {
  ranOn: new Date().toISOString(),
  period: { from: day(from), heldBackFrom: day(split), to: day(to), coins: used, failed },
  summary: `${best.length} of ${strategies.length} strategies held up. ` +
    `After costs, the highest win rate among the normal strategies was ${Math.round(top * 100)}% in the held-back period, so none reaches 80% winners. ` +
    (best.length ? `Best kept: ${best[0].name}, ${Math.round(best[0].test.winRate * 100)}% winners and ${best[0].test.avgR > 0 ? '+' : ''}${best[0].test.avgR}R per trade.` : 'None was ahead after costs in both periods.'),
  method: `Hourly candles of ${used} coins from ${day(from)} to ${day(to)} (Binance public data, which shows how much of each hour was bought). ` +
    `The numbers shown are from the held-back part, ${day(split)} onward, which no rule was adjusted on. Every trade: stop 2 ATR, target 3 ATR, closed after 48 hours, ` +
    `a candle touching both counted as a loss, and ${COST * 100}% of price taken off as an assumed round-trip cost on Robinhood. R is one unit of risk.`,
  note: 'These are results on past prices. They do not promise what will happen, and any trade can lose. Hourly order flow from Binance stands in for the live 15-minute Coinbase flow the app reads, because public trade history only reaches back a few hours.',
  strategies,
};
fs.mkdirSync(new URL('../.data/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL('../.data/strategies.json', import.meta.url), JSON.stringify(out, null, 1));
console.log('\n' + out.summary);
for (const s of strategies) console.log((s.kept ? 'KEPT    ' : 'rejected') + ' ' + s.key.padEnd(11), 'after costs:', s.test.trades, 'trades', s.test.winRate, s.test.avgR + 'R', '| before costs:', s.beforeCosts.winRate, s.beforeCosts.avgR + 'R', '| earlier:', s.early.winRate, s.early.avgR + 'R');
