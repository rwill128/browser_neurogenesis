import assert from 'node:assert/strict';
import test from 'node:test';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { inspectMotors } from '../../sim-server/public/observatory/motorView.mjs';
import { senescenceScale } from '../../sim-server/public/full-sim/js/classes/senescence.mjs';
import { RENEWAL_RULES, renewCell, renewalLimit, validRenewal } from '../../sim-server/public/full-sim/js/classes/renewal.mjs';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { digest } from '../../scripts/replay-world.mjs';

const close = (a,b) => assert.ok(Math.abs(a - b) <= 2e-10 * Math.max(1, Math.abs(b)), a + ' vs ' + b);

test('ordinary reuse takes priority, scarce stock limits work and the bill follows actual work', () => {
  const p = { ageTicks: 600, maxAgeTicks: 1000, reclaim: DT };
  assert.equal(renewCell(p, 1, DT, .5, 2), 0);
  assert.equal(p.renewedTicks, undefined);
  p.ageTicks = 700;
  close(renewalLimit(700,1000,1), 1/3);
  assert.equal(renewCell(p, 1, DT, 1, 2), 0);
  assert.equal(renewCell(p, 0, DT, .25, 2), 0);
  assert.equal(renewCell(p, 1, DT, .25, 0), 0);
  assert.equal(p.reclaim, DT);
  p.ageTicks = 850;
  // After reserving 90% of a unit per second, the last 10% can
  // postpone 0.4 ticks even though full expression requests 2/3.
  close(renewCell(p, 1, DT, .9, 2), 2 * .45 * .4 ** 2);
  close(p.reclaim, DT * .9);
  close(p.renewalStep, .4);
  close(p.renewedTicks, .4);
});

test('even unlimited stock eventually loses the same tissue, without resetting elapsed age or reducing wear', () => {
  const advanceAge = SoftBody.prototype._applyNodeAgingAndSenescence;
  for (const [trait, expiry] of [[0,1000],[.5,1150],[1,1599]]) {
    const p = {ageTicks:0,maxAgeTicks:1000,senescenceScale:1,policyOrigin:'x',nodeType:2};
    const body = {id:4,massPoints:[p],springs:[],surfaceGenes:{renewal:trait,recycling:1},energyCostFromBaseNodes:1e4};
    let prior = 0;
    for(let t=1;t<=1601;t++){
      p.reclaim = 1;
      const rate = renewCell(p,trait,DT,0,1);
      if (rate) body.energyCostFromRenewal = (body.energyCostFromRenewal??0)+rate*DT;
      const removed = advanceAge.call(body);
      assert.equal(p.ageTicks,t);
      const wear = t - (p.renewedTicks??0);
      assert.ok(wear-prior >= 1/3-1e-10 && wear-prior <= 1+1e-10);
      prior = wear;
      if (removed) break;
      assert.equal(p.senescenceScale,senescenceScale(wear,p.maxAgeTicks));
      assert.ok(validRenewal(body,RENEWAL_RULES));
      assert.equal(body.massPoints[0],p);
    }
    assert.equal(body.massPoints.length,0);
    // At full expression the exact sum lands on the boundary. Repeated
    // additions of 2/3 can leave the cell just short for one more tick.
    assert.ok(p.ageTicks===expiry || (trait===1 && p.ageTicks===expiry+1));
  }
});

test('a single expression control leaves young worlds identical, then bills once and preserves motor timing', async t => {
  async function make() {
    const w=await createBasin({seed:7319,scale:1,rules:RENEWAL_RULES,gpu:false});
    t.after(()=>w.dispose());
    const b=w.population.find(b=>b.massPoints.some(p=>[5,7].includes(p.nodeType)));
    const p=b.massPoints.find(p=>[5,7].includes(p.nodeType));
    Object.assign(b.surfaceGenes,{renewal:.75,recycling:1});
    p.maxAgeTicks=40;
    b.creatureEnergy=.45*b.currentMaxEnergy;
    return {w,b,p};
  }
  const a=await make(), c=await make();
  Object.defineProperty(c.w.state.spatialGrid,'expressRenewal',{value:(b,g)=>b===c.b?0:g});
  for(let i=0;i<25;i++){a.w.step();c.w.step()}
  assert.equal(await digest(a.w),await digest(c.w));
  assert.equal(a.b.energyCostFromRenewal, undefined);
  a.w.step();c.w.step();
  const cost=a.b.energyCostFromRenewal;
  assert.ok(cost>0);
  close(a.b.energyCostFromBaseNodes-c.b.energyCostFromBaseNodes, cost);
  close(c.b.creatureEnergy-a.b.creatureEnergy,cost);
  close(c.p.reclaim-a.p.reclaim, .25 * DT * a.p.renewalStep);
  assert.equal(c.b.energyCostFromRenewal,undefined);
  assert.equal(a.p.ageTicks,c.p.ageTicks);
  while (a.w.tick<40) {
    const k=a.p.senescenceScale;
    a.w.step();
    const r=inspectMotors(a.b).find(r=>r.index===a.b.massPoints.indexOf(a.p));
    assert.equal(r.ageScale??1,k);
  }
  assert.ok(a.p.senescenceScale<1 && a.b.massPoints.includes(a.p));
  // Once expression stops, the previous credit remains, but the next
  // wear step is a whole tick. The impulse reports the pre-step scale.
  const prior=a.p.renewedTicks,k=a.p.senescenceScale;
  Object.defineProperty(a.w.state.spatialGrid,'expressRenewal',{value:()=>0});
  a.w.step();
  assert.equal(a.p.renewedTicks,prior);
  assert.equal(a.p.renewalStep,0);
  assert.equal(inspectMotors(a.b).find(r=>r.index===a.b.massPoints.indexOf(a.p)).ageScale,k);
});
