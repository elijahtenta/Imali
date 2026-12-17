import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {captureQuotes} from './capture-quotes.mjs';
test('appends only quote data, preserves prior snapshots, and writes nothing if the feed fails',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'imali-capture-'));
 try {
  const file=join(dir,'quotes.jsonl');
  const row={source:'Robinhood Crypto API v2',symbol:'BTC-USD',bid:99,ask:101,receivedAt:'2026-12-17T00:00:00.000Z'};
  const getQuotes=()=>[{...row,ignoreMe:'never written'}];
  assert.equal(await captureQuotes({file,getQuotes}),1);
  await captureQuotes({file,getQuotes});
  await assert.rejects(captureQuotes({file,getQuotes:async()=>{throw Error('feed unavailable');}}),/unavailable/);
  assert.deepEqual(readFileSync(file,'utf8').trim().split('\n').map(JSON.parse),[row,row]);
 } finally {rmSync(dir,{recursive:true,force:true});}
});
