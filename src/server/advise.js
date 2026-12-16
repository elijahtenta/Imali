// Imali's one rule: speak up only when Candl and the order flow agree. Otherwise, wait.
//
// Candl must rate its own signal "everything agrees" (all of its checks), and the order flow for
// that coin must lean the same way: buying for a BUY, selling for a SELL. Imali suggests; it never
// places, changes or cancels a trade, and it has no connection to any account.

const WANT = { BUY: 'buying', SELL: 'selling' };
const coin = (symbol) => symbol.replace('-USD', '');

/** One Candl signal set against that coin's order flow. */
export function weigh(signal, flow) {
  const want = WANT[signal.side];
  const flowSide = flow?.lean?.side ?? 'unknown';
  const candlAgrees = signal.ok === true;
  const flowAgrees = flowSide === want;
  let why;
  if (candlAgrees && flowAgrees) why = 'Candl and the order flow agree.';
  else if (!candlAgrees && !flowAgrees) why = `Candl is not convinced (${signal.verdict.toLowerCase()}) and the order flow is ${flowSide}, not ${want}.`;
  else if (!candlAgrees) why = `The order flow is ${flowSide}, but Candl is not convinced: ${signal.reason}`;
  else why = `Candl is convinced, but the order flow is ${flowSide}, not ${want}.`;
  return {
    id: signal.id, symbol: signal.symbol, coin: coin(signal.symbol), side: signal.side, timeframe: signal.timeframe,
    agree: candlAgrees && flowAgrees, why,
    entry: signal.entry, stop: signal.stop, target: signal.target, price: flow?.price ?? signal.price,
    candl: { ok: candlAgrees, verdict: signal.verdict, reason: signal.reason, score: signal.score, confidence: signal.confidence,
      expectedR: signal.expected_r, checks: signal.checks ?? [] },
    flow: flow ? { side: flowSide, why: flow.lean.why, windows: flow.windows } : { side: 'unknown', why: 'No order flow was read.', windows: [] },
  };
}

/** Candl can hold several open signals for one coin, one per candle. Only the newest counts. */
export function latestPerCoin(signals) {
  const newest = new Map();
  for (const s of signals) if (!newest.has(s.symbol) || s.id > newest.get(s.symbol).id) newest.set(s.symbol, s);
  return [...newest.values()];
}

/** The advice: one suggestion (the strongest agreement) or "wait", with every signal's weighing. */
export function advise(candl, flows, nowMs) {
  const note = 'Imali only suggests. It cannot place, change or cancel a trade, and it is not connected to any account. A signal can lose. Not financial advice.';
  if (!candl.ok) {
    return { at: nowMs, say: 'Wait.', detail: candl.why + ' Imali needs both Candl and the order flow, so it has nothing to suggest.', suggestion: null, weighed: [], note };
  }
  const weighed = latestPerCoin(candl.signals).map((s) => weigh(s, flows[s.symbol]));
  const agreed = weighed.filter((w) => w.agree).sort((a, b) => (b.candl.expectedR ?? 0) - (a.candl.expectedR ?? 0));
  if (!agreed.length) {
    const detail = weighed.length
      ? 'Candl and the order flow do not agree on any coin right now.'
      : 'Candl has no open signal right now, so there is nothing for the order flow to confirm.';
    return { at: nowMs, say: 'Wait.', detail, suggestion: null, weighed, note };
  }
  const best = agreed[0];
  const verb = best.side === 'BUY' ? 'buy' : 'sell';
  return {
    at: nowMs,
    say: `I found ${best.coin}. Should I go ahead and ${verb}?`,
    detail: best.side === 'SELL'
      ? 'Robinhood does not let you sell a coin you do not hold, so a sell only applies if you own it. In practice mode the trade is followed as a signal either way.'
      : 'If you say yes, Imali records a practice trade only. A real trade is yours to place by hand in Robinhood.',
    suggestion: best, weighed, note,
  };
}
