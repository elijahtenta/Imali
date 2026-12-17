import test from 'node:test';
import assert from 'node:assert/strict';
import {createPublicKey,createPrivateKey,verify} from 'node:crypto';
import {getRobinhoodQuotes} from './robinhood-quotes.mjs';

const seed=Buffer.alloc(32,7), secret=seed.toString('base64'), time=1797472800000;
test('uses only signed GET to Robinhood’s best-price market-data endpoint',async()=>{
 const quotes=await getRobinhoodQuotes({symbols:['BTC-USD'],apiKey:'dummy',seedBase64:secret,now:()=>time,
 fetchImpl:async(url,options)=>{
   const route='/api/v2/crypto/marketdata/best_bid_ask/?symbol=BTC-USD';
   assert.equal(url,'https://trading.robinhood.com'+route);
   assert.equal(options.method,'GET'); assert.equal(options.redirect,'error'); assert.equal(options.body,undefined);
   const key=createPrivateKey({key:Buffer.concat([Buffer.from('302e020100300506032b657004220420','hex'),seed]),format:'der',type:'pkcs8'});
   assert.ok(verify(null,Buffer.from('dummy1797472800'+route+'GET'),createPublicKey(key),Buffer.from(options.headers['x-signature'],'base64')));
   return Response.json({results:[{symbol:'BTC-USD',bid:99,ask:101}]});
 }});
 assert.equal(quotes[0].ask,101);assert.equal(quotes[0].bid,99);
});
test('fails closed on unusable credentials, symbols, quote data, and API rejection',async()=>{
 const a={symbols:['BTC-USD'],apiKey:'dummy',seedBase64:secret};
 await assert.rejects(getRobinhoodQuotes({...a,symbols:['../orders']}),/symbols/);
 await assert.rejects(getRobinhoodQuotes({...a,seedBase64:''}),/read-only/);
 await assert.rejects(getRobinhoodQuotes({...a,fetchImpl:async()=>new Response('',{status:403})}),/HTTP 403/);
 await assert.rejects(getRobinhoodQuotes({...a,fetchImpl:async()=>Response.json({results:[{symbol:'BTC-USD',bid:102,ask:100}]})}),/Invalid/);
});
