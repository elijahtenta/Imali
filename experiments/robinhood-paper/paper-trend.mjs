import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const DAY=86_400_000;
export function simulate(rows,{cash=10000,days=200,extraBps=10,maxSpreadBps=100,allocation=0.25,benchmark=false}={}) {
  if(!Number.isInteger(days)||days<2||!Number.isFinite(cash)||cash<=0||
     !Number.isFinite(extraBps)||extraBps<0||extraBps>=10000||
     !Number.isFinite(maxSpreadBps)||maxSpreadBps<0||!Number.isFinite(allocation)||allocation<=0||allocation>1) throw Error('Invalid configuration');
  if(!Array.isArray(rows)||rows.length<=days) throw Error('Need more than '+days+' complete daily rows');
  const start=cash; let position=0, peak=cash, maxDrawdown=0, turnover=0, pending=null, previous=null;
  const trades=[], curve=[], skipped=[];
  let total=0;
  for(let i=0;i<rows.length;i++){
    const {date,close,bid,ask}=rows[i];
    const at=Date.parse(date);
    if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(at)||
      new Date(at).toISOString().slice(0,10)!==date||(previous!==null&&at-previous!==DAY)||
      ![close,bid,ask].every(n=>Number.isFinite(n)&&n>0)||bid>ask)
      throw Error('Require consecutive UTC dates, positive prices and bid <= ask: '+date);
    previous=at;
    if(pending!==null){
      const spreadBps=(ask-bid)/((ask+bid)/2)*10000;
      if(spreadBps>maxSpreadBps) {
        skipped.push({date,reason:'spread cap',side:pending?'BUY':'SELL',retry:!pending&&position>0});
        if(pending||position===0) pending=null;
      }
      else if(pending&&position===0){
        const debit=ask*(1+extraBps/10000), spent=cash*allocation; position=spent/debit;
        turnover+=spent; cash-=spent; trades.push({date,side:'BUY',quote:ask,netPrice:debit,spent});
      }else if(!pending&&position>0){
        const credit=bid*(1-extraBps/10000); const proceeds=position*credit; cash+=proceeds;
        turnover+=proceeds; position=0; trades.push({date,side:'SELL',quote:bid,netPrice:credit});
      }
      if(spreadBps<=maxSpreadBps) pending=null;
    }
    total+=close;
    if(i>=days) total-=rows[i-days].close;
    if(i>=days-1 && new Date(at).getUTCDay()===0 && (!benchmark || position===0) && pending===null)
      pending=benchmark||close>total/days;
    const equity=cash+position*bid*(1-extraBps/10000);
    peak=Math.max(peak,equity); maxDrawdown=Math.max(maxDrawdown,1-equity/peak);
    curve.push({date,equity});
  }
  const end=curve.at(-1).equity;
  return {start,end,netReturn:end/start-1,maxDrawdown,turnover,trades,skipped,openUnits:position,curve};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  if(!process.argv[2]) throw Error('Usage: node paper-trend.mjs daily-quotes.json');
  const rows=JSON.parse(readFileSync(process.argv[2],'utf8'));
  const compact=({curve,...result})=>result;
  console.log(JSON.stringify({trend:compact(simulate(rows)),buyAndHold:compact(simulate(rows,{benchmark:true}))},null,2));
}
