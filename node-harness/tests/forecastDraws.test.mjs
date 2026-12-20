import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { forecastDraws, forecastStats } from '../../scripts/forecast-draws.mjs';
import { digest } from '../../scripts/replay-world.mjs';

test('finite-draw residuals split into variation at fixed history and error of the matched mean',()=>{
  const before={applied:0,base:1,learned:2,draws:1};
  const draw=(reward,motion,loose)=>({reward,motion,loose,receipts:loose?[[7,9,3,loose]]:[],commands:[]});
  const a={before,samples:[draw(1,2,2),draw(3,0,2)]};
  const b={before:{...before,applied:4},samples:[draw(4,2,0),draw(6,0,1)]};
  const missing={before,samples:[draw(1,2,2),draw(null,0,0)]};
  const r=forecastStats([a,b,missing]);
  assert.equal(r.selected,3);
  assert.equal(r.complete,2);
  assert.equal(r.within,1);
  assert.equal(r.variance,3.25);
  assert.equal(r.withinVarianceShare,1/3.25);
  assert.equal(r.stateError,2.5);
  assert.equal(r.mse,3.5);
  assert.equal(r.withinShare,1/3.5);
  assert.equal(r.addingMotionBack,0);
  assert.equal(r.changedPaidStatus,1);
  assert.equal(r.changedSource,1);
  assert.equal(r.changedReceipt,1);
  assert.equal(r.medianRange,2);
  assert.equal(forecastStats([missing]).complete,0);
});

test('a change in latent angle cannot count as propulsion while the effector is resting',()=>{
  const sample=(u,a)=>({commands:[[2,u,a]],reward:0,loose:0,receipts:[],motion:0});
  const before={applied:0,base:0,learned:0,draws:2};
  const rows=[{before,samples:[sample(0,-3),sample(0,2)]},
    {before,samples:[sample(.1,0),sample(.1,Math.PI)]}];
  const r=forecastStats(rows);
  assert.equal(r.changedThrust,1);
  assert.equal(r.strongThrust,1);
  assert.equal(r.withinShare,null);
  assert.equal(r.withinVarianceShare,null);
});

test('real R134 one-decision draws leave the untreated digest intact, including payment on a held command',async t=>{
  const w=await createBasin({seed:6,scale:1,habitat:'archipelago',rules:134,gpu:false});
  t.after(()=>w.dispose());
  const dir=await mkdtemp(join(tmpdir(),'forecast-draws-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const source=join(dir,'opening.ngz');
  for (let i=0;i<24;i++) w.step();
  const initial=await digest(w);
  await writeFile(source,new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  for (let i=0;i<21;i++) w.step();
  const opts={source,window:20,keys:[0,1],expect:await digest(w)};
  const study=await forecastDraws(opts);
  assert.equal(study.end,opts.expect);
  assert.equal(study.initial,initial);
  assert.equal(study.fresh.complete,study.roster.length);
  assert.ok(study.fresh.changedReward>0);
  assert.ok(study.fresh.changedThrust>0);
  const meal=study.rows.find(r=>r.id===3&&r.paid);
  assert.equal(meal.tick,30);
  assert.equal(meal.before.draws,0);
  assert.ok(meal.receipt>0);
  assert.deepEqual(meal.samples.map(r=>r.key),[6,0,1]);
  for (const s of meal.samples) {
    assert.equal(s.loose,meal.receipt);
    assert.equal(s.reward,meal.samples[0].reward);
    assert.deepEqual(s.receipts,meal.samples[0].receipts);
  }
  // Reordering isolated draws cannot change a later decision or the RNG.
  const again=await forecastDraws({...opts,id:3,keys:[1,0],exchanges:true});
  for (const row of again.rows) {
    const [ordinary,a,b]=row.samples.map(({exchanges,...out})=>{
      assert.ok(Array.isArray(exchanges));
      return out;
    });
    assert.deepEqual({...row,samples:[ordinary,b,a]},study.rows.find(r=>r.id===row.id&&r.tick===row.tick));
  }
  const detail=await forecastDraws({...opts,window:10,through:45,id:3,follow:6});
  const hit=detail.rows.find(r=>r.paid);
  assert.deepEqual([hit.grain.key,hit.grain.age,hit.grain.cell],meal.samples[0].receipts[0].slice(0,3));
  for (const [i,{follow,...info}] of hit.samples.entries()) {
    assert.deepEqual(info,meal.samples[i]);
    assert.ok(follow.feedingGap<0 && follow.choiceGap!==follow.feedingGap);
    assert.deepEqual(follow.bites,[{tick:30,id:3,cell:hit.grain.cell,amount:meal.receipt}]);
    assert.equal(follow.remaining,false);
  }
  await assert.rejects(forecastDraws({...opts,follow:6}),/one --id/);
  await assert.rejects(forecastDraws({...opts,keys:[6]}),/distinct alternate/);
  await assert.rejects(forecastDraws({...opts,keys:[0,0]}),/distinct alternate/);
});
