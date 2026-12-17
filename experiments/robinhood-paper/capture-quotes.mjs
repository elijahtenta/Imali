import {appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {getRobinhoodQuotes} from './robinhood-quotes.mjs';

export async function captureQuotes({file,getQuotes=getRobinhoodQuotes,options}={}){
  if(typeof file!=='string'||!file.length) throw Error('Provide a local JSONL capture path');
  const rows=await getQuotes(options);
  appendFileSync(file,rows.map(r=>JSON.stringify({
    source:r.source,symbol:r.symbol,bid:r.bid,ask:r.ask,receivedAt:r.receivedAt,
  })).join('\n')+'\n',{encoding:'utf8',mode:0o600});
  return rows.length;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  console.log('Captured '+await captureQuotes({file:process.argv[2],options:{
    apiKey:process.env.ROBINHOOD_API_KEY,seedBase64:process.env.ROBINHOOD_ED25519_SEED_BASE64,
  }})+' read-only quote snapshots.');
}
