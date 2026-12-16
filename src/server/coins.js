// The coins Robinhood lists, read from its public coin availability page by
// scripts/update-coins.mjs and kept in robinhood-coins.json with the date and source.
import fs from 'node:fs';
import path from 'node:path';

export function robinhoodList() {
  return JSON.parse(fs.readFileSync(path.join(process.cwd(), 'src', 'server', 'robinhood-coins.json'), 'utf8'));
}

/** Every coin Robinhood lists as tradable in its app, and whether Imali can advise on it. */
export function coverage(candlSymbols, flowCoins, list = robinhoodList()) {
  const candl = new Set(candlSymbols.map((s) => s.replace('-USD', '')));
  return list.coins.filter((c) => c.inApp).map((c) => {
    const hasCandl = candl.has(c.ticker);
    const hasFlow = flowCoins ? flowCoins.has(c.ticker) : null;
    return {
      ticker: c.ticker, name: c.name, covered: hasCandl && hasFlow !== false,
      why: hasCandl && hasFlow !== false ? 'Candl follows it and its order flow is public.'
        : !hasCandl && hasFlow === false ? 'Candl does not follow it and it has no public order flow on Coinbase.'
        : !hasCandl ? 'Candl does not follow it yet, so there is no signal to confirm.'
        : 'It has no public order flow on Coinbase.',
    };
  });
}
