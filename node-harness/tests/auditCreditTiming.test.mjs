import test from 'node:test';
import assert from 'node:assert/strict';
import { auditCreditTiming, batchScore, timingReport } from '../../scripts/audit-credit-timing.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { digest } from '../../scripts/replay-world.mjs';

test('a fresh choice pays the outlook once, earlier choices retain the base residuals of later idle ticks',()=>{
  const batch=[
    {reward:3, forecast:2, immediateForecast:4, outlookCredit:-1},
    {reward:5, forecast:1, immediateForecast:-3, outlookCredit:6},
    {reward:9, forecast:1, immediateForecast:10, outlookCredit:4}
  ];
  // The first row sees .5*4 + .25*8 of delayed reward. It pays the
  // immediate error twice. No later outlook adjusts an earlier sample.
  assert.deepEqual(batchScore(batch,0,.5),{age:2,partial:4,without:2,score:3});
  assert.deepEqual(batchScore(batch,2,.5),{age:0,partial:0,without:-2,score:-6});
});

test('payments after training on the same tick count as late, while misses stay in the denominator',()=>{
  const row={seed:1,id:1,age:2,first:3,firstSource:'otherMouth',predicted:10,credit:5,
    earlyAbs:0,earlyPos:0,lateAbs:11,latePos:11,partial:0,observed:11,score:-4,without:1,fullScore:7};
  const report=timingReport([row,{...row,first:2},{...row,first:null}]);
  assert.equal(report.n,3);
  assert.equal(report.firstLoose,2);
  assert.equal(report.firstAfter,1);
  assert.equal(report.firstInTrainingTick,1);
  assert.equal(report.firstAfterDifferentMouth,1);
  assert.equal(report.firstAfterNegativeThenPositive,1);
  assert.equal(report.firstAfterTurnedNegative,1);
  assert.equal(report.partial.credit,5);
  assert.equal(report.complete.credit,6);
  assert.equal(timingReport([]).complete.credit,null);
});

test('real choices in one R136 batch settle before a different grain pays and leave the world untouched',async t=>{
  const open=async()=>{
    const w=await createBasin({rules:136,seed:6,scale:1,habitat:'archipelago',gpu:false});
    t.after(()=>w.dispose());
    return w;
  };
  const reference=await open(),w=await open();
  for(let i=0;i<330;i++) reference.step();
  const expected=await digest(reference);
  const r=await auditCreditTiming(w,{ticks:330,details:true,expect:expected});
  assert.equal(r.end,expected);
  assert.equal(r.nonzero,r.all.n+r.incomplete);
  assert.ok(!('observeFood' in w.state.spatialGrid));
  for (const b of w.living.values()) if (b.brain) assert.ok(!Object.hasOwn(b.brain,'_trainRecurrentPolicy'));
  const [a,b]=r.rows.filter(r=>r.id===3 && [309,310].includes(r.tick));
  assert.deepEqual([a.age,b.age],[1,0]);
  assert.ok(a.ports.some(p=>p.endsWith('/JET/0')));
  assert.equal(b.partial,0);
  for (const row of [a,b]) {
    assert.equal(row.trained,311);
    assert.equal(row.tick+row.first,316);
    assert.equal(row.firstSource,'otherParticle');
    assert.equal(row.sourcePaid,null);
    assert.ok(row.updated && row.without>0 && row.score<0 && row.fullScore>0);
    assert.equal(row.ports.length,row.draws.length);
    assert.ok(row.draws.every(Number.isFinite));
    assert.ok(row.tick+13<=r.until);
  }
});
