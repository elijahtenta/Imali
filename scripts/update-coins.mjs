// Reads Robinhood's public coin-availability page (no account) and saves the coins it lists as
// tradable in the Robinhood app. Run: node scripts/update-coins.mjs
import fs from 'node:fs';

const SOURCE = 'https://robinhood.com/us/en/support/articles/coin-availability/';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const html = await (await fetch(SOURCE, { headers: { 'User-Agent': UA } })).text();
const text = html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
// A row of the table reads: Name (TICKER) footnote marks, then Yes or No four times. The first
// answer is "tradable in the app and on the web".
const rows = [...text.matchAll(/([A-Za-z0-9][A-Za-z0-9.'’& -]{0,40}?) \(([A-Z0-9]{2,10})\)[¹²³⁴ ]* (Yes|No) (Yes|No) (Yes|No) (Yes|No)/g)];
const coins = rows.map((m) => ({ name: m[1].replace(/^(Yes|No|Viewable on Legend)\s+/g, '').replace(/^((Yes|No)\s+)+/g, '').replace(/^.*Legend /, '').trim(), ticker: m[2], inApp: m[3] === 'Yes' }));
if (coins.length < 20) throw new Error('The page did not read as expected: only ' + coins.length + ' rows found.');
fs.writeFileSync(new URL('../src/server/robinhood-coins.json', import.meta.url),
  JSON.stringify({ source: SOURCE, readOn: new Date().toISOString().slice(0, 10), coins }, null, 1) + '\n');
console.log(coins.length, 'coins;', coins.filter((c) => c.inApp).length, 'tradable in the app');
console.log(coins.map((c) => c.ticker).join(' '));
