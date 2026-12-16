// What Candl says. Candl runs on this computer; this only reads it.
const CANDL = process.env.CANDL_URL || 'http://127.0.0.1:8001';

async function get(path) {
  const r = await fetch(CANDL + path, { signal: AbortSignal.timeout(45000) });
  if (!r.ok) throw new Error('Candl answered ' + r.status);
  return r.json();
}

/** Candl's watchlist, its open signals with its own verdict on each, and its scorecard. */
export async function readCandl() {
  try {
    const [health, rec, card] = await Promise.all([get('/health'), get('/recommendation'), get('/scorecard').catch(() => null)]);
    return { ok: true, symbols: health.symbols, signals: rec.considered, movers: rec.movers, scorecard: card };
  } catch (error) {
    return { ok: false, symbols: [], signals: [], movers: [], scorecard: null, why: 'Candl is not answering on this computer (' + String(error.message || error) + ').' };
  }
}
