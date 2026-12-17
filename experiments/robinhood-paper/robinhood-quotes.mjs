import {createPrivateKey,sign} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const HOST='https://trading.robinhood.com';
const ROUTE='/api/v2/crypto/marketdata/best_bid_ask/';
const ALLOWED=new Set(['BTC-USD','ETH-USD']);

export async function getRobinhoodQuotes({
  symbols=['BTC-USD','ETH-USD'], apiKey, seedBase64, fetchImpl=fetch, now=Date.now,
}={}) {
  if(!Array.isArray(symbols)||!symbols.length||new Set(symbols).size!==symbols.length||
     symbols.some(s=>!ALLOWED.has(s))) throw Error('Use unique BTC-USD or ETH-USD symbols');
  if(!apiKey||!seedBase64) throw Error('Configure a read-only Robinhood API key and signing seed locally');
  const seed=Buffer.from(seedBase64,'base64');
  if(seed.length!==32) throw Error('Expected a 32-byte Ed25519 signing seed');
  const key=createPrivateKey({key:Buffer.concat([Buffer.from('302e020100300506032b657004220420','hex'),seed]),format:'der',type:'pkcs8'});
  const path=ROUTE+'?'+new URLSearchParams(symbols.map(s=>['symbol',s]));
  const ts=String(Math.floor(now()/1000));
  const signature=sign(null,Buffer.from(apiKey+ts+path+'GET','utf8'),key).toString('base64');
  const response=await fetchImpl(HOST+path,{method:'GET',redirect:'error',signal:AbortSignal.timeout(8000),
    headers:{'x-api-key':apiKey,'x-timestamp':ts,'x-signature':signature}});
  if(!response.ok) throw Error('Robinhood quote request returned HTTP '+response.status);
  const {results}=await response.json();
  if(!Array.isArray(results)||results.length!==symbols.length) throw Error('Missing or extra Robinhood quotes');
  const receivedAt=new Date(now()).toISOString();
  return symbols.map(symbol=>{
    const matches=results.filter(row=>row.symbol===symbol);
    if(matches.length!==1) throw Error('Missing or duplicate Robinhood quote: '+symbol);
    const {bid,ask}=matches[0];
    if(![bid,ask].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>0)||bid>ask)
      throw Error('Invalid Robinhood quote: '+symbol);
    return {source:'Robinhood Crypto API v2',symbol,bid,ask,receivedAt};
  });
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const symbols=process.argv.length>2?process.argv.slice(2):undefined;
  console.log(JSON.stringify(await getRobinhoodQuotes({symbols,
    apiKey:process.env.ROBINHOOD_API_KEY,seedBase64:process.env.ROBINHOOD_ED25519_SEED_BASE64}),null,2));
}
