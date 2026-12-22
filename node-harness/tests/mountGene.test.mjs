import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { expression } from '../../sim-server/public/full-sim/js/engine/developmentLoci.mjs';
import { planGrowCopy } from '../../sim-server/public/full-sim/js/engine/developmentTiming.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { computeGrowthSizeCostMultiplier } from '../../sim-server/public/full-sim/js/engine/growthControls.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { varyMount, validMount } from '../../sim-server/public/full-sim/js/engine/mountGene.mjs';
import { validShape } from '../../sim-server/public/full-sim/js/engine/growthShape.mjs';
import { mountedStroke } from '../../sim-server/public/full-sim/js/engine/mountStroke.mjs';
import { proposeStrokes, traceStrokes } from '../../sim-server/public/full-sim/js/engine/strokeField.mjs';

const basin = (rules=164) => createBasin({rules,scale:1,seed:1321,habitat:'archipelago',controller:'adaptive',gpu:false});
const op = b => b.growthGenome.growthProgram[0];
const stroke = { enabled:true, order:1, reflect:true, onset:10, duration:300, pitch:8.7,
  segments:1, angle:0.34, spread:0.5, turn:0, variant:1, offset:0, width:0.27, taper:1 };

test('position and signed angle can change independently, be lost, reappear and survive duplication', () => {
  const site={id:'site-30-0', stroke};
  const draws=(...xs)=>()=>{assert(xs.length);return xs.shift()};
  assert(!varyMount(site,1,0,draws()));
  assert(!varyMount(site,0,1,draws()));
  assert(varyMount(site,.3,1,draws(0,.75,.5)));
  assert.deepEqual(site.mount,{row:2,angle:0});
  assert(varyMount(site,.3,1,draws(.9,.1,.2,.9)));
  assert.deepEqual(site.mount,{row:1,angle:0});
  const copy=planGrowCopy([{op:'GROW',site}],0,false,()=>0).instruction.site;
  assert.deepEqual(copy.mount,site.mount);
  assert.notEqual(copy.mount,site.mount);
  assert(varyMount(site,.3,1,draws(.5,.5,0,.875,.25)));
  assert.deepEqual(site.mount,{row:1,angle:-.75*Math.PI});
  assert(varyMount(site,.3,1,draws(.02)));
  assert(!site.mount);
  assert.equal(copy.mount.angle,0);
});

test('an optional joint preference belongs only to a valid stroke under the new rules', () => {
  const q={op:'GROW',site:{stroke,mount:{row:1,angle:-Math.PI}}};
  assert(validShape(q,164));
  assert(!validShape(q,163));
  for(const mount of [{row:1,angle:0,x:0},{row:'2',angle:0},{row:0,angle:0},{row:1,angle:NaN},null]){
    assert(!validMount(mount));
    assert(!validShape({...q,site:{stroke,mount}},164));
  }
  assert(!validShape({...q,site:{mount:q.site.mount}},164));
});

test('a matching but obstructed joint cannot retry on the outer edge', async () => {
  const w=await basin();
  try {
    const b=w.living.get(3),site=op(b).site,mount={row:3,angle:0};
    b._ensureGrowthProgramState(b.growthGenome.growthProgram.length);
    Object.assign(site,{stroke,mount});
    const roots=mountedStroke(b,stroke,mount);
    assert.equal(roots.length,2);
    const rocks=roots.map(({path})=>({...path[1],radius:0.6}));
    const reefs={visible:()=>rocks}, seen=[];
    b.spatialGrid={observeStrokeMount:(body,g,m,lines,used)=>seen.push(used)};
    const n=b.massPoints.length, links=b.springs.length;
    function grow(m) {
      return proposeStrokes(b,stroke,b.growthGenome,expression(b,site),config,reefs,m);
    }
    assert.equal(grow(mount).nodesAdded,0);
    assert.equal(b.massPoints.length,n);
    assert.equal(b.springs.length,links);
    const outer=traceStrokes(b,stroke);
    assert(grow({...mount,row:7}).nodesAdded>0);
    assert.deepEqual(seen,[true,false]);
    assert(outer.some(line=>line.anchor===b.springs[links].p1||line.anchor===b.springs[links].p2));
  } finally {w.dispose()}
});

// Exercise the actual growth pass in isolation. Force only the first
// chance roll, then use reproducible draws for the new tissue and wiring.
async function buyPair(t) {
  const w=await basin();
  t.after(()=>w.dispose());
  const b=w.living.get(3), site=op(b).site, n=b.massPoints.length;
  const g={...stroke,offset:.11}, mount={row:3,angle:.28};
  Object.assign(site,{stroke:g,mount});
  b.creatureEnergy=b.currentMaxEnergy;
  b.growthCooldownRemaining=0;
  b.absoluteAgeTicks=g.onset;
  const [first,second]=mountedStroke(b,g,mount);
  const waits=[], draw=mulberry32(14), budget=b.creatureEnergy;
  b.spatialGrid={observeBudWait(body,item,reason){waits.push(reason)}};
  let rolls=0;
  const advance=(field=null)=>withRandomSource(()=>rolls++===0?0:draw(),()=>b._attemptGrowthStep(DT,field));
  assert.ok(advance());
  const {active,pending}=b.maturation;
  assert.equal(b.massPoints.length,n+1);
  assert.equal(active.rods[0].s.p1,first.anchor);
  assert.equal(pending.length,1);
  const [later]=pending;
  assert.equal(later.axis,second.axis);
  assert.equal(later.links[0].p1,second.anchor);
  assert(!b.massPoints.includes(later.point));
  const multiplier=computeGrowthSizeCostMultiplier({
    currentPoints:n+2,maxPoints:config.GROWTH_SIZE_COST_REFERENCE??config.GROWTH_MAX_POINTS_PER_CREATURE,
    exponent:config.GROWTH_SIZE_COST_EXPONENT,maxMultiplier:config.GROWTH_SIZE_COST_MAX_MULTIPLIER,
  });
  const cost=config.GROWTH_ENERGY_COST_SCALAR*multiplier*(
    2*config.GROWTH_COST_PER_NODE+2*config.GROWTH_COST_PER_EDGE+2*g.pitch*config.GROWTH_COST_PER_EDGE_LENGTH);
  assert.equal(b.totalGrowthEnergySpent,cost);
  assert.equal(b.creatureEnergy,budget-cost);
  function finishFirst(field) {
    for(let i=0; i<120 && b.maturation?.active===active; i++){
      b.absoluteAgeTicks++;
      advance(field);
    }
    assert.equal(active.elapsed,active.seconds);
  }
  return {b,site,second,later,cost,waits,finishFirst,advance};
}

test('a paid mirror bud waits for clearance and follows the turned shaft without a second debit',async t=>{
  const {b,site,second,later,cost,waits,finishFirst,advance}=await buyPair(t);
  const {anchor,axis}=second, balance=b.creatureEnergy;
  // A passing rock obscures the planned endpoint after purchase.
  const rock={...second.path[1],radius:.8}, field={reefs:{visible:()=>[rock]}};
  finishFirst(field);
  assert.deepEqual(waits,['blocked']);
  assert.equal(b.maturation.pending[0],later);
  assert.equal(b.maturation.active,null);
  // Leave the obstacle in place. Rotate only this terminal shaft.
  const turn=.62, dx=anchor.pos.x-axis.pos.x, dy=anchor.pos.y-axis.pos.y;
  anchor.pos.x=axis.pos.x+dx*Math.cos(turn)-dy*Math.sin(turn);
  anchor.pos.y=axis.pos.y+dx*Math.sin(turn)+dy*Math.cos(turn);
  b.absoluteAgeTicks++;
  assert.ok(advance(field));
  const {point,rods}=b.maturation.active;
  assert.equal(point,later.point);
  assert.equal(rods[0].s.p1,anchor);
  assert.equal(rods[0].end,site.stroke.pitch);
  const direction=Math.atan2(point.pos.y-anchor.pos.y,point.pos.x-anchor.pos.x);
  const expected=Math.atan2(dy,dx)+turn-site.mount.angle+site.stroke.offset;
  assert.ok(Math.abs(direction-expected)<1e-10);
  assert.equal(b.creatureEnergy,balance);
  assert.equal(b.totalGrowthEnergySpent,cost);
  assert.equal(b.growthEventsCompleted,1);
  assert.equal(b.growthProgramState.siteUses.get(site.id),1);
});

test('losing the incoming shaft cancels its pending bud without a refund or replacement',async t=>{
  const {b,second,later,cost,waits,finishFirst}=await buyPair(t);
  second.axis.maxAgeTicks=1;
  assert.equal(b._applyNodeAgingAndSenescence(),2);
  assert.ok(second.axis.detached && second.anchor.detached);
  const balance=b.creatureEnergy, n=b.massPoints.length;
  finishFirst();
  assert.deepEqual(waits,['unsupported']);
  assert.equal(b.maturation,null);
  assert.equal(b.massPoints.length,n);
  assert(!b.massPoints.includes(later.point));
  assert.equal(b.totalGrowthEnergySpent,cost);
  assert.equal(b.creatureEnergy,balance);
  assert.equal(b.growthEventsCompleted,1);
});

test('pollen carries the program donor’s preference, separate from the spring frame',async()=>{
  for(const [id,release,programId] of [[0,14,1],[9,346,9]]){
    const w=await basin();
    try {
      w.controls.mutation=0;
      const donor=w.living.get(id), mother=w.living.get(1);
      for(const b of [donor,mother]){
        b.creatureEnergy=b.currentMaxEnergy;
        b.ticksSinceBirth=.6*b.effectiveReproductionCooldown;
        Object.assign(b.dispersalGenes,{allocation:b===donor?1:0,affinity:.4,tolerance:.25});
        op(b).site.mount={row:b===donor?1:3,angle:b===donor ? .5 : -.5};
      }
      w.state.simulationStep=release;
      w.dispersal.step(DT,1);
      const [p]=w.dispersal.motes;
      donor.ticksSinceBirth=0;
      Object.assign(p,mother.massPoints[0].pos,{vx:0,vy:0});
      w.state.simulationStep++;
      w.dispersal.step(DT,1);
      const [seed]=w.dispersal.motes;
      assert.equal(seed.kind,'seed');
      assert.notEqual(seed.embryo.alleleSource.frame,programId);
      const before=op(w.living.get(programId)).site.mount;
      assert.deepEqual(op(seed.embryo).site.mount,before);
      assert.notEqual(op(seed.embryo).site.mount,before);
    } finally {w.dispose()}
  }
});

test('legacy births preserve old draw alignment and R164 cold saves preserve new preferences', async () => {
  const draws=organismDraws(451),a=draws.fertilize(4,77);
  const first=a.mount();
  a.mount();
  const other=[a(),a.growthStroke(),a.growthRate()];
  const b=draws.fertilize(4,77);
  assert.deepEqual([b(),b.growthStroke(),b.growthRate()],other);
  assert.equal(b.mount(),first);
  for (const rules of [163,164]) {
    const w=await basin(rules);
    try {
      assert.equal(w.population.some(b=>op(b).site.mount),rules===164);
      const copy=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
      try {
        assert.equal(await digest(w),await digest(copy));
        w.step();copy.step();
        assert.equal(await digest(w),await digest(copy));
      } finally {copy.dispose()}
    } finally {w.dispose()}
  }
});
