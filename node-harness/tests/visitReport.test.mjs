import test from 'node:test';
import assert from 'node:assert/strict';
import {report} from '../../scripts/visits/visit-report.mjs';
import {roster} from '../../scripts/visits/replay-visits.mjs';

// Minimal fixture. The two runs differ on the second dispatch only.
// An already fertilized sibling must not count towards later conceptions.
function trial(mode){
  const retry=Number(mode==='burst');
  const site=(id,calls,paid,role)=>({
    id,calls,low:0,draws:calls,chance:calls-paid,hazard:.01*calls,price:0,placement:0,cap:0,
    start:0,rate:1,paid,cost:paid*11,firstBuy:paid?12:null,
    events:paid?[{tick:12,age:82,u:.001,ratio:.6,code:'paid',spent:11,repeat:!!retry}]:[],
    buds:paid?[{tick:12,paidAt:12,mature:22,lost:null,role,light:0}]:[]
  });
  const rows=[{opening:{id:30,early:'site-1-0',last:'site-1-1',group:'passed',shape:{n:8},startTick:10},
    early:site('site-1-0',retry,retry,'Fang'),last:site('site-1-1',2-retry,1-retry,'Mouth'),
    actionCount:2,returns:retry,retries:retry,repeatPaid:retry,firstChange:retry?11:null,firstRetry:retry?12:null,
    death:null,final:{n:9},total:{through:100,calls:2,paid:1,spent:11},
    children:[{id:71,parent:30,donor:31,fertilized:5,tick:40,role:'earlier',offspring:[82],alive:true},
      {id:79,parent:30,donor:null,tick:50,role:'direct',offspring:[],alive:true}]}];
  return {source:'start',endpoint:'end',expected:'end',verified:true,seed:1,rules:163,from:10,to:100,cap:3,
    scale:12,mode,roster:roster(rows),summary:{n:1},rows,dormant:[{parent:30,donor:44,fertilized:7,release:4}]};
}

test('separate late births from preexisting embryos and keep unfinished treatments pending',()=>{
  const r=report([trial('ordinary')]);
  assert.deepEqual(r.pending,['burst','spaced','return']);
  const {audit,all}=r.arms.ordinary;
  assert.equal(audit.priorSeeds,1);
  assert.equal(audit.unique,1);
  assert.equal(audit.prior,1);
  assert.equal(audit.reproduced,0);
  assert.equal(audit.censoredYoung,1);
  assert.equal(all.reproducingChild,0);
});

test('equal draws at different instructions can change tissue without changing payment counts',()=>{
  const a=trial('ordinary'),b=trial('burst');
  const r=report([a,b]);
  const c=r.contrasts[0],d=c.equalDraw[0];
  assert.equal(d.id,30);assert.equal(d.tick,12);
  assert.equal(d.left.cells[0].role,'Mouth');
  assert.equal(d.right.cells[0].role,'Fang');
  assert.equal(c.swap,1);assert.equal(c.last.loss,1);
  assert.equal(c.paid.same,1);
  assert.equal(r.perPair['site-1-0 / site-1-1'].burst.early,1);
  b.rows[0].early.events[0].u=.002;
  assert.equal(report([a,b]).contrasts[0].equalDraw.length,0);
});

test('reject wrong endpoint, mismatched source and inconsistent payments',()=>{
  const a=trial('ordinary'),b=trial('burst');
  assert.throws(()=>report([{...a,verified:false}]),/verified/);
  assert.throws(()=>report([a,{...b,source:'wrong'}]),/Unmatched/);
  b.rows[0].last.paid++;
  assert.throws(()=>report([a,b]));
});
