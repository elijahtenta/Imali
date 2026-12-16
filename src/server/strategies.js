// The strategies Imali tests, each written as an exact rule on hourly candles, and the replay
// that scores them. A candle is { time, open, high, low, close, volume, buyVolume }, where
// buyVolume is the part of the volume bought by orders that took the offer (order flow).
//
// Every strategy is replayed the same way so the numbers can be compared: stop 2 ATR away,
// target 3 ATR away (a win makes 1.5 times what a loss costs), closed at the price after 48
// hours, one trade at a time per market, a candle touching both stop and target counted as a
// loss, and a round-trip cost taken off every trade.

export const STOP_ATR = 2, TARGET_ATR = 3, MAX_HOLD = 48, WARMUP = 210;
export const COST = 0.005; // assumed round-trip cost (Robinhood's spread), as a share of price

const ema = (xs, span) => { const k = 2 / (span + 1); const out = []; let e = xs[0]; for (const x of xs) { e = x * k + e * (1 - k); out.push(e); } return out; };
const wilder = (xs, period) => { const out = []; let e = xs[0]; for (const x of xs) { e = e + (x - e) / period; out.push(e); } return out; };
const rollSum = (xs, n) => { const out = []; let s = 0; for (let i = 0; i < xs.length; i++) { s += xs[i]; if (i >= n) s -= xs[i - n]; out.push(i >= n - 1 ? s : null); } return out; };
const rollMax = (xs, n, i) => { let m = -Infinity; for (let j = i - n; j < i; j++) m = Math.max(m, xs[j]); return m; };
const rollMin = (xs, n, i) => { let m = Infinity; for (let j = i - n; j < i; j++) m = Math.min(m, xs[j]); return m; };

/** Everything the rules read, worked out once per market. */
export function prepare(candles) {
  const close = candles.map((c) => c.close), high = candles.map((c) => c.high), low = candles.map((c) => c.low);
  const volume = candles.map((c) => c.volume), buy = candles.map((c) => c.buyVolume);
  const gains = close.map((c, i) => (i ? Math.max(c - close[i - 1], 0) : 0)), losses = close.map((c, i) => (i ? Math.max(close[i - 1] - c, 0) : 0));
  const g = wilder(gains, 14), l = wilder(losses, 14);
  const rsi = g.map((x, i) => (l[i] === 0 ? 100 : 100 - 100 / (1 + x / l[i])));
  const e12 = ema(close, 12), e26 = ema(close, 26);
  const macdLine = e12.map((x, i) => x - e26[i]), signal = ema(macdLine, 9);
  const tr = candles.map((c, i) => (i ? Math.max(c.high - c.low, Math.abs(c.high - close[i - 1]), Math.abs(c.low - close[i - 1])) : c.high - c.low));
  const vol20 = rollSum(volume, 20), sum20 = rollSum(close, 20), sq20 = rollSum(close.map((c) => c * c), 20);
  const mid = sum20.map((s) => (s == null ? null : s / 20));
  const sd = sq20.map((s, i) => (s == null ? null : Math.sqrt(Math.max(s / 20 - mid[i] * mid[i], 0))));
  const pv24 = rollSum(candles.map((c) => ((c.high + c.low + c.close) / 3) * c.volume), 24), v24 = rollSum(volume, 24);
  const b3 = rollSum(buy, 3), v3 = rollSum(volume, 3), delta = candles.map((c) => 2 * c.buyVolume - c.volume), d6 = rollSum(delta, 6);
  return {
    candles, close, high, low, volume,
    ema20: ema(close, 20), ema50: ema(close, 50), ema200: ema(close, 200), rsi,
    hist: macdLine.map((x, i) => x - signal[i]), atr: wilder(tr, 14),
    volRatio: volume.map((v, i) => (i >= 20 && vol20[i - 1] ? v / (vol20[i - 1] / 20) : null)),
    share1: candles.map((c) => (c.volume > 0 ? c.buyVolume / c.volume : null)),
    share3: b3.map((b, i) => (b == null || !v3[i] ? null : b / v3[i])),
    delta6: d6, mid, sd, width: sd.map((s, i) => (s == null || !mid[i] ? null : (4 * s) / mid[i])),
    vwap24: pv24.map((p, i) => (p == null || !v24[i] ? null : p / v24[i])),
  };
}

/** Candl's rule (trend, price, RSI, MACD, volume; 4 of 5 must agree), as in ~/candl/backend/app/signals.py. */
export function candlSide(d, i) {
  let long = 0, short = 0;
  if (d.ema50[i] > d.ema200[i]) long += 20; else short += 20;
  if (d.close[i] > d.ema20[i]) long += 20; else short += 20;
  if (d.rsi[i] > 50 && d.rsi[i] < 70) long += 20; else if (d.rsi[i] > 30 && d.rsi[i] < 50) short += 20;
  if (d.hist[i] > 0 && d.hist[i] > d.hist[i - 1]) long += 20; else if (d.hist[i] < 0 && d.hist[i] < d.hist[i - 1]) short += 20;
  if (d.volRatio[i] > 1.5) { if (d.close[i] >= d.candles[i].open) long += 20; else short += 20; }
  if (long >= 70 && long > short) return 'BUY';
  if (short >= 70 && short > long) return 'SELL';
  return null;
}

const LEAN = 0.55;
const flowSide = (share) => (share == null ? null : share >= LEAN ? 'BUY' : share <= 1 - LEAN ? 'SELL' : null);

export const STRATEGIES = [
  { key: 'agreement', name: 'Candl and order flow agree (Imali\'s rule)',
    rule: 'Take Candl\'s signal only when that hour\'s order flow leans the same way: at least 55% of the hour\'s volume bought for a buy, or sold for a sell.',
    source: 'This app: the Candl signal confirmed by order flow.',
    side: (d, i) => { const c = candlSide(d, i); return c && c === flowSide(d.share1[i]) ? c : null; } },
  { key: 'candl', name: 'Candl\'s signal alone',
    rule: 'Trend, price against its average, RSI, MACD and volume; at least four of the five must agree.',
    source: 'The Candl app (~/candl).', side: candlSide },
  { key: 'flow', name: 'Order-flow lean with the short trend',
    rule: 'Buy when at least 55% of the last three hours\' volume was bought and price is above its 20-hour average; sell on the mirror image.',
    source: 'Taker buy/sell ratio and trade-flow imbalance, as described in 2026 order-flow guides (theledgermind.com, dextools.io).',
    side: (d, i) => { const f = flowSide(d.share3[i]); if (f === 'BUY' && d.close[i] > d.ema20[i]) return 'BUY'; if (f === 'SELL' && d.close[i] < d.ema20[i]) return 'SELL'; return null; } },
  { key: 'divergence', name: 'Order-flow divergence (absorption)',
    rule: 'Buy when price closes at its lowest in 24 hours while more was bought than sold over the last six hours; sell on the mirror image.',
    source: 'Cumulative volume delta divergence and absorption (dextools.io CVD guide, onebullex.com academy).',
    side: (d, i) => { if (d.delta6[i] == null) return null; if (d.close[i] <= rollMin(d.close, 24, i) && d.delta6[i] > 0) return 'BUY'; if (d.close[i] >= rollMax(d.close, 24, i) && d.delta6[i] < 0) return 'SELL'; return null; } },
  { key: 'squeeze', name: 'Volatility squeeze breakout with flow',
    rule: 'After the Bollinger bands have been at their narrowest fifth of the last 120 hours, buy a close above the upper band on at least 1.5 times usual volume with 55% of it bought; sell on the mirror image.',
    source: 'Squeeze breakout with volume confirmation (2026 strategy guides on dextools.io and TradingView scripts).',
    side: (d, i) => {
      if (d.width[i - 1] == null || i < 121) return null;
      const past = d.width.slice(i - 120, i).filter((w) => w != null).sort((a, b) => a - b);
      if (d.width[i - 1] > past[Math.floor(past.length * 0.2)] || !(d.volRatio[i] >= 1.5)) return null;
      if (d.close[i] > d.mid[i] + 2 * d.sd[i] && d.share1[i] >= LEAN) return 'BUY';
      if (d.close[i] < d.mid[i] - 2 * d.sd[i] && d.share1[i] <= 1 - LEAN) return 'SELL';
      return null;
    } },
  { key: 'sweep', name: 'Liquidity sweep reversal',
    rule: 'Buy when a candle dips below the lowest low of the previous 24 hours but closes back above it with at least half of its volume bought; sell on the mirror image.',
    source: 'Liquidity sweep / stop-run reversal (zebpay.com and innercircletrader.net 2026 articles).',
    side: (d, i) => { const lo = rollMin(d.low, 24, i), hi = rollMax(d.high, 24, i); if (d.low[i] < lo && d.close[i] > lo && d.share1[i] >= 0.5) return 'BUY'; if (d.high[i] > hi && d.close[i] < hi && d.share1[i] <= 0.5) return 'SELL'; return null; } },
  { key: 'vwap', name: 'VWAP mean reversion',
    rule: 'When the 50- and 200-hour averages are within 2% of each other (no strong trend), buy a close 2% or more below the 24-hour volume-weighted average price; sell 2% or more above it.',
    source: 'VWAP fade (dextools.io 2026 guide, which quotes 55-65% winners without a sample; cryptoquantix.github.io reports it losing).',
    side: (d, i) => { if (d.vwap24[i] == null || Math.abs(d.ema50[i] - d.ema200[i]) / d.close[i] > 0.02) return null; const gap = d.close[i] / d.vwap24[i] - 1; return gap <= -0.02 ? 'BUY' : gap >= 0.02 ? 'SELL' : null; } },
  { key: 'smallwins', name: 'Small targets, wide stops (what an 80% win rate looks like)',
    rule: 'The order-flow lean entries, but taking profit after only half an ATR while allowing a loss of three ATR.',
    source: 'Shown on purpose: a high win rate can be bought by taking tiny wins against big losses.',
    stopAtr: 3, targetAtr: 0.5,
    side: (d, i) => { const f = flowSide(d.share3[i]); if (f === 'BUY' && d.close[i] > d.ema20[i]) return 'BUY'; if (f === 'SELL' && d.close[i] < d.ema20[i]) return 'SELL'; return null; } },
];

/** Replay one strategy on one market between two candle indexes. Results are in units of risk, after cost. */
export function replay(d, strategy, from = WARMUP, to = d.candles.length - 1, cost = COST) {
  const stopAtr = strategy.stopAtr ?? STOP_ATR, targetAtr = strategy.targetAtr ?? TARGET_ATR;
  const results = [];
  let i = Math.max(from, WARMUP);
  while (i < to) {
    const side = strategy.side(d, i);
    if (!side || !(d.atr[i] > 0)) { i++; continue; }
    const entry = d.close[i], risk = stopAtr * d.atr[i], reward = targetAtr * d.atr[i];
    const stop = side === 'BUY' ? entry - risk : entry + risk, target = side === 'BUY' ? entry + reward : entry - reward;
    const last = Math.min(i + MAX_HOLD, to);
    let r = null, exit = last;
    for (let j = i + 1; j <= last; j++) {
      const hitStop = side === 'BUY' ? d.low[j] <= stop : d.high[j] >= stop;
      const hitTarget = side === 'BUY' ? d.high[j] >= target : d.low[j] <= target;
      if (hitStop) { r = -1; exit = j; break; }
      if (hitTarget) { r = reward / risk; exit = j; break; }
    }
    if (r == null) r = (side === 'BUY' ? d.close[last] - entry : entry - d.close[last]) / risk;
    results.push(r - (cost * entry) / risk);
    i = exit + 1;
  }
  return results;
}

export function summary(results) {
  const n = results.length, wins = results.filter((r) => r > 0).length, total = results.reduce((a, b) => a + b, 0);
  return { trades: n, wins, winRate: n ? Math.round((wins / n) * 1000) / 1000 : null, avgR: n ? Math.round((total / n) * 1000) / 1000 : null, totalR: Math.round(total * 100) / 100 };
}
