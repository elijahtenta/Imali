import test from 'node:test';
import assert from 'node:assert/strict';
import {simulate} from './paper-trend.mjs';
const make=(prices)=>prices.map((close,i)=>({
 date:new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),close,bid:close-0.1,ask:close+0.1
}));
const prices=[10,10,12,13,14,14,14,13,12,11,10,10,10,9];
test('weekly close signal never fills on that same date; buys at ask and sells owned units at bid',()=>{
 const {trades,openUnits}=simulate(make(prices),{days:3,extraBps:0,maxSpreadBps:500});
 assert.deepEqual(trades.map(t=>[t.date,t.side,t.netPrice]),[['2026-01-05','BUY',14.1],['2026-01-12','SELL',9.9]]);
 assert.equal(openUnits,0);
});
test('falling prices produce no short; benchmark uses the same first eligible week and quotes',()=>{
 const rows=make([15,14,13,12,11,10,9,8]);
 assert.equal(simulate(rows,{days:3,maxSpreadBps:500}).trades.length,0);
 assert.equal(simulate(rows,{days:3,maxSpreadBps:500,benchmark:true}).trades[0].date,'2026-01-05');
});
test('suspicious spreads suppress new fills and missing days fail',()=>{
 const rows=make(prices);
 assert.equal(simulate(rows,{days:3,maxSpreadBps:5}).trades.length,0);
 assert.throws(()=>simulate(rows.filter((_,i)=>i!==5),{days:3}),/consecutive/);
 assert.throws(()=>simulate(rows,{days:3,extraBps:-1}),/configuration/);
});

test('caps entries to a quarter of cash by default',()=>{
 const r=simulate(make(prices),{days:3,extraBps:0,maxSpreadBps:500});
 assert.equal(r.trades[0].spent,2500);
 assert.ok(r.end>9000);
});
test('blocked exit retries next day without selling at a made-up fill',()=>{
 const rows=make(prices);
 rows[11]={...rows[11],bid:8,ask:11};
 const r=simulate(rows,{days:3,extraBps:0,maxSpreadBps:500});
 assert.deepEqual(r.skipped,[{date:'2026-01-12',reason:'spread cap',side:'SELL',retry:true}]);
 assert.equal(r.trades[1].date,'2026-01-13');
 assert.equal(r.trades[1].netPrice,9.9);
});
