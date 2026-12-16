# Imali

Crypto suggestions for trading by hand on Robinhood. Imali reads two things and speaks up only
when they agree:

- **Candl's signal** for a coin (the [Candl](https://github.com/elijahtenta/Candl) app), and Candl's own verdict on it.
- **Order flow** for that coin: what is being bought against what is being sold right now, worked
  out with the engine from the Bitcoin order flow app ([Flo](https://github.com/elijahtenta/Flo), `flow-core.js`, copied
  here unchanged). That app follows Bitcoin only; Imali applies its method to the other coins.

When Candl says "everything agrees" and the last 15 minutes of order flow lean the same way,
Imali asks: "I found DOT. Should I go ahead and sell?" Otherwise it says "Wait." and shows what
each side says.

## What it will not do

Imali only suggests. It has no connection to Robinhood or to any account, asks for no key or
password, and has no code that places, changes or cancels a trade. Saying yes records a
**practice trade** on this computer and nothing else. A real trade is placed by hand in Robinhood.

## Parts

| Path | What it holds |
| --- | --- |
| `src/server/flow.js` | Order flow per coin from Coinbase's public trades. |
| `src/server/candl.js` | Reads Candl on this computer (`http://127.0.0.1:8001`). |
| `src/server/advise.js` | The agreement rule and the words Imali says. |
| `src/server/practice.js` | Practice trades and the running record (`.data/practice.json`). |
| `src/server/strategies.js` | The strategies as exact rules, and the replay that scores them. |
| `src/server/coins.js`, `robinhood-coins.json` | The coins Robinhood lists, with source and date. |
| `src/app/api/` | The routes the app calls. They run inside the dev server. |
| `src/screens/imali.jsx` | The app: Imali, Practice, Strategies, Coins. |

## Running

Candl must be running (`backend/run.sh` in the Candl project). Then:

```
npx expo start --tunnel --port 8087
```

Open the address it prints in Expo Go. `npm test` runs the tests; `node scripts/update-coins.mjs`
re-reads Robinhood's public coin list; `node scripts/backtest.mjs` re-runs the strategy tests.

## The strategy tests, honestly

`scripts/backtest.mjs` replays each strategy on 180 days of hourly candles for the covered coins
(Binance public data, which says how much of each hour was bought). The most recent 30% is held
back and is the part reported. Every trade pays an assumed 0.5% round-trip cost for Robinhood's
spread. A strategy is kept only if it is ahead after costs in both the earlier and the held-back
period. On 2026-12-15 none was: before costs the strategies were about break-even with 36 to 50%
winners, and the cost took them below. A version with tiny targets and wide stops won 86% of
its trades before costs and still made nothing, which is why a high win rate alone is not the aim.

Past results do not promise future ones. Not financial advice.
