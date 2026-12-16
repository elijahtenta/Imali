import assert from 'node:assert/strict';
import test from 'node:test';

import { advise, latestPerCoin, weigh } from './advise.js';
import { lean, measure } from './flow.js';
import * as practice from './practice.js';
import { coverage } from './coins.js';

const NOW = 1_800_000_000_000;
const trade = (minutesAgo, side, size, price = 100, id = 1) => ({ venue: 'coinbase', id, ts: NOW - minutesAgo * 60000, side, size, price, key: String(minutesAgo) + side + id });
const windows = (buy15, sell15, buy60, sell60) => measure([
  trade(40, 'buy', buy60 - buy15, 100, 1), trade(39, 'sell', sell60 - sell15, 100, 2),
  trade(10, 'buy', buy15, 100, 3), trade(9, 'sell', sell15, 100, 4),
], NOW, NOW - 61 * 60000, true);

test('order flow adds up what was bought and sold in each window', () => {
  const w = windows(70, 30, 120, 80);
  const quarter = w.find((x) => x.minutes === 15), hour = w.find((x) => x.minutes === 60);
  assert.equal(Math.round(quarter.buyUsd), 7000); assert.equal(Math.round(quarter.sellUsd), 3000);
  assert.equal(quarter.buyShare, 0.7); assert.equal(hour.buyShare, 0.6); assert.ok(quarter.whole && hour.whole);
});

test('the flow leans only when the last 15 minutes are lopsided and the hour does not disagree', () => {
  assert.equal(lean(windows(70, 30, 120, 80)).side, 'buying');
  assert.equal(lean(windows(30, 70, 80, 120)).side, 'selling');
  assert.equal(lean(windows(52, 48, 100, 100)).side, 'balanced');
  assert.equal(lean(windows(70, 30, 80, 220)).side, 'balanced');       // the hour points the other way
  assert.equal(lean(windows(7, 3, 12, 8)).side, 'unknown');            // too little traded
  const part = measure([trade(5, 'buy', 90), trade(4, 'sell', 10)], NOW, NOW - 6 * 60000, false);
  assert.equal(lean(part).side, 'unknown');                            // the window was not read in full
});

const signal = (over = {}) => ({ id: 7, symbol: 'DOT-USD', timeframe: '1h', side: 'SELL', score: 80, confidence: 0.6, expected_r: 0.5,
  entry: 10, stop: 10.4, target: 9.4, price: 9.98, ok: true, verdict: 'Everything agrees', reason: 'All 5 checks agree.', checks: [], ...over });
const flow = (side) => ({ price: 9.97, windows: [], lean: { side, why: 'test' } });

test('a suggestion needs Candl convinced and the order flow leaning the same way', () => {
  assert.ok(weigh(signal(), flow('selling')).agree);
  assert.ok(!weigh(signal(), flow('buying')).agree);
  assert.ok(!weigh(signal(), flow('balanced')).agree);
  assert.ok(!weigh(signal(), flow('unknown')).agree);
  assert.ok(!weigh(signal({ ok: false, verdict: 'Not enough agreement' }), flow('selling')).agree);
  assert.ok(weigh(signal({ side: 'BUY' }), flow('buying')).agree);
  assert.ok(!weigh(signal({ side: 'BUY' }), flow('selling')).agree);
});

test('the advice asks the question for the strongest agreement and otherwise says wait', () => {
  const candl = { ok: true, signals: [signal(), signal({ id: 8, symbol: 'SOL-USD', side: 'BUY', expected_r: 0.9 })] };
  const both = advise(candl, { 'DOT-USD': flow('selling'), 'SOL-USD': flow('buying') }, NOW);
  assert.equal(both.say, 'I found SOL. Should I go ahead and buy?'); assert.equal(both.suggestion.id, 8);
  const one = advise(candl, { 'DOT-USD': flow('selling'), 'SOL-USD': flow('selling') }, NOW);
  assert.equal(one.say, 'I found DOT. Should I go ahead and sell?');
  const none = advise(candl, { 'DOT-USD': flow('buying'), 'SOL-USD': flow('selling') }, NOW);
  assert.equal(none.say, 'Wait.'); assert.equal(none.suggestion, null); assert.equal(none.weighed.length, 2);
  assert.equal(advise({ ok: true, signals: [] }, {}, NOW).say, 'Wait.');
  const down = advise({ ok: false, why: 'Candl is not answering.', signals: [] }, {}, NOW);
  assert.equal(down.say, 'Wait.'); assert.match(down.detail, /Candl is not answering/);
});

const suggestion = { id: 7, symbol: 'DOT-USD', coin: 'DOT', side: 'SELL', timeframe: '1h', entry: 10, stop: 10.4, target: 9.4, price: 9.9, why: 'test' };
const candle = (minutesAfter, low, high, close = (low + high) / 2) => ({ time: (NOW + minutesAfter * 60000) / 1000, low, high, close });

test('a practice trade opens at the live price with the same risk and reward, one per coin', () => {
  const book = { nextId: 1, trades: [] };
  const got = practice.open(book, suggestion, NOW);
  assert.ok(got.ok); assert.equal(got.trade.entry, 9.9);
  assert.ok(Math.abs(got.trade.stop - 10.3) < 1e-9 && Math.abs(got.trade.target - 9.3) < 1e-9);
  assert.equal(got.trade.riskDollars, 100);
  assert.ok(!practice.open(book, suggestion, NOW).ok);
});

test('practice trades settle from later prices, and a candle touching both counts as a loss', () => {
  const fresh = () => practice.open({ nextId: 1, trades: [] }, suggestion, NOW).trade;
  const won = practice.settle(fresh(), [candle(1, 9.8, 9.95), candle(2, 9.25, 9.8)], NOW + 3 * 60000);
  assert.equal(won.status, 'WON'); assert.equal(won.r, 1.5); assert.equal(won.dollars, 150);
  const lost = practice.settle(fresh(), [candle(1, 9.85, 10.35)], NOW + 2 * 60000);
  assert.equal(lost.status, 'LOST'); assert.equal(lost.r, -1); assert.equal(lost.dollars, -100);
  assert.equal(practice.settle(fresh(), [candle(1, 9.2, 10.4)], NOW + 2 * 60000).status, 'LOST');
  assert.equal(practice.settle(fresh(), [candle(1, 9.8, 9.95)], NOW + 2 * 60000).status, 'OPEN');
  const timed = practice.settle(fresh(), [candle(60, 9.6, 9.8, 9.7)], NOW + 49 * 3600000);
  assert.equal(timed.status, 'WON'); assert.ok(timed.timedOut); assert.equal(timed.r, 0.5);
  const before = practice.settle(fresh(), [candle(-5, 9.0, 11)], NOW + 60000);
  assert.equal(before.status, 'OPEN');                                  // a candle from before the trade does not count
});

test('the running record counts wins and losses and moves the practice balance', () => {
  const book = { nextId: 1, trades: [] };
  practice.settle(practice.open(book, suggestion, NOW).trade, [candle(1, 9.25, 9.8)], NOW + 120000);
  practice.settle(practice.open(book, { ...suggestion, symbol: 'SOL-USD', coin: 'SOL' }, NOW).trade, [candle(1, 9.85, 10.35)], NOW + 120000);
  practice.open(book, { ...suggestion, symbol: 'ADA-USD', coin: 'ADA' }, NOW);
  const r = practice.record(book);
  assert.deepEqual([r.won, r.lost, r.open, r.winRate, r.totalR], [1, 1, 1, 0.5, 0.5]);
  assert.ok(Math.abs(r.balance - (10000 + 150 - 101.5)) < 0.01);
});

test('coverage names every Robinhood coin and says why one is not covered', () => {
  const list = coverage(['BTC-USD', 'DOT-USD'], new Set(['BTC', 'DOT', 'ETH']));
  const by = Object.fromEntries(list.map((c) => [c.ticker, c]));
  assert.ok(by.BTC.covered && by.DOT.covered);
  assert.ok(!by.ETH.covered && /Candl does not follow/.test(by.ETH.why));
  assert.ok(list.length > 50 && list.every((c) => c.why));
});

test('only the newest Candl signal for a coin is weighed', () => {
  const kept = latestPerCoin([signal({ id: 3 }), signal({ id: 9 }), signal({ id: 5, symbol: 'SOL-USD' })]);
  assert.deepEqual(kept.map((s) => s.id).sort(), [5, 9]);
  const candl = { ok: true, signals: [signal({ id: 3 }), signal({ id: 9 })] };
  assert.equal(advise(candl, { 'DOT-USD': flow('selling') }, NOW).weighed.length, 1);
});

// ----- the strategy replay -----
import { candlSide, prepare, replay, summary } from './strategies.js';

function series(n, step) {
  const out = [];
  let p = 100;
  for (let i = 0; i < n; i++) { const open = p; p = p * (1 + step(i)); out.push({ time: i * 3600, open, high: Math.max(open, p) * 1.001, low: Math.min(open, p) * 0.999, close: p, volume: 100, buyVolume: 50 }); }
  return out;
}

test('summary counts winners and averages the result', () => {
  assert.deepEqual(summary([1.5, -1, 1.5, -1]), { trades: 4, wins: 2, winRate: 0.5, avgR: 0.25, totalR: 1 });
  assert.equal(summary([]).winRate, null);
});

test('Candl\'s rule needs four of its five checks, and the fifth here is a volume surge on an up candle', () => {
  const up = series(600, (i) => (i % 2 === 0 ? 0.006 : -0.004));         // rising, RSI near 60
  up[400].volume = 400;
  assert.equal(candlSide(prepare(up), 400), 'BUY');
  const down = series(600, (i) => (i % 2 === 0 ? -0.006 : 0.004));       // the mirror image
  down[400].volume = 400;
  assert.equal(candlSide(prepare(down), 400), 'SELL');
});

test('buying a steadily rising market wins 1.5R each time before costs and loses to a big enough cost', () => {
  const d = prepare(series(600, (i) => 0.004 + (i % 3 === 0 ? -0.002 : 0.001)));
  const always = { side: () => 'BUY' };
  const free = replay(d, always, 210, 599, 0);
  assert.ok(free.length > 3 && free.slice(0, -1).every((r) => Math.abs(r - 1.5) < 1e-9));
  assert.ok(replay(d, always, 210, 599, 0.5).every((r) => r < 0));
});

test('a trade is stopped at -1R, and a candle touching both stop and target counts as a loss', () => {
  const d = prepare(series(600, (i) => (i > 300 ? -0.01 : 0.0001)));
  const once = { side: (_, i) => (i === 300 ? 'BUY' : null) };
  assert.deepEqual(replay(d, once, 210, 599, 0), [-1]);
  const wild = series(600, () => 0.0001);
  wild[301].high = wild[301].close * 2; wild[301].low = wild[301].close / 2;
  assert.deepEqual(replay(prepare(wild), once, 210, 599, 0), [-1]);
});

test('only one trade is open at a time and nothing trades before the indicators settle', () => {
  const d = prepare(series(600, (i) => (i % 2 ? 0.003 : -0.003)));
  const got = replay(d, { side: () => 'BUY' }, 0, 599, 0);
  assert.ok(got.length < 390 / 2);
});
