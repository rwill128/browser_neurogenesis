import assert from 'node:assert/strict';
import test from 'node:test';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { editProgram, planGrowCopy, validGrowthTiming } from '../../sim-server/public/full-sim/js/engine/developmentTiming.mjs';
import { RETURN_RULES, returnIndex, varyReturn } from '../../sim-server/public/full-sim/js/engine/growthReturn.mjs';
import { cleanSite, mutateSites } from '../../sim-server/public/full-sim/js/engine/developmentLoci.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';

const basin = (rules=RETURN_RULES) => createBasin({rules,scale:1,seed:1321,
  habitat:'archipelago',controller:'adaptive',gpu:false});
const addr = n => 'site-3-'+n;
const grow = n => ({op:'GROW',site:{id:addr(n),seed:44,fidelity:.73}});
function pair() {
  const p=[grow(0),grow(1)];
  p[1].site.resumeAt=addr(0);
  return p;
}
function draws(...xs) {return ()=>{assert(xs.length);return xs.shift()};}

test('return addresses survive insertions and stay silent across a missing, ambiguous or interrupted address',()=>{
  const p=pair();
  assert.equal(returnIndex(p),0);
  editProgram(p,0,grow(2));
  assert.equal(returnIndex(p),1);
  const copy=planGrowCopy(p,1,false,()=>.999).instruction;
  assert.equal(copy.site.resumeAt,addr(0));
  editProgram(p,2,copy);
  assert.equal(returnIndex(p),1);
  editProgram(p,2);
  for(const op of ['WAIT','INC','DEC','HALT','GOTO','IF_ENERGY_GOTO','IF_REG_GOTO']){
    editProgram(p,2,{op});
    assert.equal(returnIndex(p),-1,op);
    editProgram(p,2);
    assert.equal(returnIndex(p),1);
  }
  editProgram(p,0,grow(0));
  assert.equal(returnIndex(p),-1);
  editProgram(p,0);
  editProgram(p,1);
  assert.equal(returnIndex(p),-1);
  editProgram(p,1,grow(0));
  assert.equal(returnIndex(p),1);
  editProgram(p,p.length,grow(4));
  assert.equal(returnIndex(p),-1);
  editProgram(p,p.length-1);
  p.at(-1).site.resumeAt=p.at(-1).site.id;
  assert.equal(returnIndex(p),-1);
});

test('named terminal sites acquire, change and lose a target without moving other birth draws',async t=>{
  const w=await basin();
  t.after(()=>w.dispose());
  const p=[grow(0),grow(1),grow(2)];
  assert(!varyReturn(p,0,.25,draws()));
  assert(!varyReturn(p,1,0,draws()));
  assert(varyReturn(p,.1,.25,draws(.02,.99)));
  assert.equal(returnIndex(p),0);
  assert(varyReturn(p,.1,.25,draws(.01,.99)));
  assert.equal(returnIndex(p),1);
  assert.deepEqual(cleanSite(p.at(-1).site),p.at(-1).site);
  assert(varyReturn(p,.1,.25,draws(.02,.001)));
  assert.equal(returnIndex(p),-1);
  assert(!('resumeAt' in p[2].site));
  for(const phase of ['reproduce','fertilize']){
    const source=organismDraws(3917)[phase];
    const a=source(12,925);
    const first=a.growthReturn();
    assert.notEqual(first,a.mount());
    const b=source(12,925);
    const expected=[b(),b.growthRate(),b.mount(),b.growthStroke()];
    const c=source(12,925);
    assert.equal(c.growthReturn(),first);
    c.growthReturn();
    assert.deepEqual([c(),c.growthRate(),c.mount(),c.growthStroke()],expected);
    assert(mutateSites(p,1,.25,source(3,22)));
    assert(returnIndex(p)>=0);
    delete p.at(-1).site.resumeAt;
  }
});

test('only a reachable return allows an unfinished final visit in a save',()=>{
  const p=pair(),b={growthGenome:{growthProgram:p},growthProgramState:{ip:1,growRemaining:2}};
  p[1].attempts=3;
  assert(validGrowthTiming(b,165));
  assert(!validGrowthTiming(b,164));
  for(const bad of [null,1,{},'site-changed','']){
    p[1].site.resumeAt=bad;
    assert(!validGrowthTiming(b,165));
  }
  p[1].site.resumeAt=addr(4);
  assert(!validGrowthTiming(b,165));
  b.growthProgramState.growRemaining=0;
  assert(validGrowthTiming(b,165));
  assert(!validGrowthTiming(b,164));
});

async function prepared(t,rules=165){
  const w=await basin(rules);
  t.after(()=>w.dispose());
  const b=w.living.get(3),g=b.growthGenome;
  const site=structuredClone(g.growthProgram[0]);
  delete site.site.mount;delete site.site.stroke;
  const first=structuredClone(site);
  site.site.id=addr(1);
  site.site.resumeAt=first.site.id;
  first.attempts=2;
  site.attempts=3;
  const p=g.growthProgram=[first,site];
  const s=b._ensureGrowthProgramState(2);
  b.creatureEnergy=b.currentMaxEnergy;
  b.growthCooldownRemaining=0;
  return {w,b,g,p,s,step:()=>b._executeGrowthProgramStep(g,.8)};
}

test('limited attempts remain competitive and never run two instructions on the same tick',async t=>{
  const {p,s,step}=await prepared(t);
  assert.equal(returnIndex(p),0);
  for(let i=0;i<300;i++){
    const a=step();
    assert.equal(a.site,p[i%5<2?0:1].site);
    assert.equal(s.ip,[0,1,1,1,0][i%5]);
    assert.equal(s.growRemaining,[1,0,2,1,0][i%5]);
    assert.equal(s.executed,i+1);
  }
  assert(!s.halted);
});

test('a final purchase ends the visit early and only then can another site start',async t=>{
  const {b,p,s}=await prepared(t);
  s.ip=1;
  let calls=0,redirects=0,purchases=0;
  b.spatialGrid={observeGrowthReturn(body,to){assert.equal(to,0);redirects++},
    observeGrowthPurchase(body,site,cost){assert.equal(site,p[1].site);assert(cost>0);purchases++}};
  const draw=mulberry32(14),before=b.creatureEnergy;
  const paid=withRandomSource(()=>calls++===0?0:draw(),()=>b._attemptGrowthStep(DT));
  assert(paid);
  assert.equal(redirects,1);
  assert.equal(purchases,1);
  assert.equal(s.ip,0);
  assert.equal(s.growRemaining,0);
  assert.equal(s.executed,1);
  assert.equal(b.creatureEnergy,before-b.totalGrowthEnergySpent);
  b._attemptGrowthStep(DT);
  assert.equal(s.executed,1);
  assert.equal(redirects,1);
});

test('older rules and silent targets keep their existing terminal repetition',async t=>{
  const {s,step,p}=await prepared(t,164);
  s.ip=1;
  for(let i=0;i<6;i++){
    assert.equal(step().site,p[1].site);
    assert.equal(s.ip,1);
    assert(!s.growRemaining);
  }
  assert(!cleanSite(p[1].site).resumeAt);
});

test('saving partway through the final visit preserves the next paid or timed return',async t=>{
  const {w,b,step,s}=await prepared(t);
  s.ip=1;
  step();
  assert.equal(s.growRemaining,2);
  assert(validGrowthTiming(b,165));
  const restored=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>restored.dispose());
  assert.equal(await digest(w),await digest(restored));
  const r=restored.living.get(b.id);
  assert.equal(returnIndex(r.growthGenome.growthProgram),0);
  for(let i=0;i<2;i++){
    step();
    r._executeGrowthProgramStep(r.growthGenome,.8);
  }
  assert.equal(s.ip,0);
  assert.equal(r.growthProgramState.ip,0);
  w.step();restored.step();
  assert.equal(await digest(w),await digest(restored));
});

test('a new visit waits for onset, then spends its budget even if energy is low',async t=>{
  const {p,b,s}=await prepared(t);
  b.absoluteAgeTicks=17;
  p[0].site.stroke={enabled:true,onset:18};
  b.creatureEnergy=0;
  b._attemptGrowthStep(DT);
  assert.equal(s.executed,0);
  b.absoluteAgeTicks++;
  for(let i=0;i<5;i++){
    assert(!b._attemptGrowthStep(DT));
    assert.equal(s.executed,i+1);
  }
  assert.equal(b.growthSuppressedByEnergy,5);
  assert.equal(s.ip,0);
  assert.equal(s.growRemaining,0);
  assert.equal(b.growthEventsCompleted,0);
});

test('a dormant embryo keeps the other parent’s ordered program under either pollen draw',async()=>{
  for(const [id,release,source] of [[0,14,1],[9,346,9]]){
    const w=await basin();
    try{
      w.controls.mutation=0;
      const donor=w.living.get(id),mother=w.living.get(1);
      for(const b of [donor,mother]){
        b.creatureEnergy=b.currentMaxEnergy;
        b.ticksSinceBirth=.6*b.effectiveReproductionCooldown;
        Object.assign(b.dispersalGenes,{allocation:b===donor?1:0,affinity:.4,tolerance:.25});
        const p=b.growthGenome.growthProgram;
        const second=structuredClone(p[0]);
        second.site.id='site-'+b.id+'-1';
        second.site.resumeAt=p[0].site.id;
        second.attempts=29;
        p.splice(1,p.length-1,second);
      }
      w.state.simulationStep=release;
      w.dispersal.step(DT,1);
      const [grain]=w.dispersal.motes;
      donor.ticksSinceBirth=0;
      Object.assign(grain,mother.massPoints[0].pos,{vx:0,vy:0});
      w.state.simulationStep++;
      w.dispersal.step(DT,1);
      const [seed]=w.dispersal.motes;
      assert.equal(seed.kind,'seed');
      const genes=seed.embryo.growthGenome.growthProgram;
      assert.notEqual(seed.embryo.alleleSource.frame,source);
      assert.equal(returnIndex(genes),0);
      assert.equal(genes[1].site.resumeAt,w.living.get(source).growthGenome.growthProgram[0].site.id);
      assert.equal(genes[1].attempts,29);
    }finally{w.dispose()}
  }
});
