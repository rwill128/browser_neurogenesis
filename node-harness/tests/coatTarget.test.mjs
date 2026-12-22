import test from 'node:test';
import assert from 'node:assert/strict';
import { LOCAL_COAT_RULES as rules, SPARSE_COAT_RULES, seedCoatTargets, mutateCoatTargets }
  from '../../sim-server/public/full-sim/js/classes/surfaceGenes.mjs';
import { coverageGoal, depositShell, shellUnitCost, REPAIR_DELAY, strike }
  from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { contactPatch, wearPatch } from '../../sim-server/public/full-sim/js/classes/shellRing.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const cell = coatTarget => ({ coatTarget, shell:0, radius:2, linkCount:2, localReserve:100, nodeType:2 });
const animal = (...targets) => ({
  surfaceGenes:{ coat:.25, bias:.5, hardness:.5 }, massPoints:targets.map(cell),
  creatureEnergy:100 * targets.length, energyCostFromBaseNodes:0
});
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-10, a+' vs '+b);
const impact = { nx:1, ny:0, width:1, normal:1, signed:0, work:.001, normalWork:.001 };
const values = points => points.map(p=>p.coatTarget);

test('R180 starts most sites bare while keeping R179 seeds and inherited coatings intact',()=>{
  const plan=()=>({id:16,blueprintPoints:Array.from({length:1024},()=>({}))});
  const old=plan(), fresh=plan();
  seedCoatTargets(old,11,rules);
  seedCoatTargets(fresh,11,SPARSE_COAT_RULES);
  const prior=values(old.blueprintPoints), current=values(fresh.blueprintPoints);
  assert.equal(prior[0],.26343422443169356);
  assert.equal(current[0],0);
  assert.ok(prior.filter(Boolean).length>700);
  const coated=current.filter(Boolean);
  assert.ok(coated.length>100 && coated.length<160);
  assert.ok(coated.some(n=>n>.9));
  seedCoatTargets(old,11,SPARSE_COAT_RULES);
  assert.deepEqual(values(old.blueprintPoints),prior);
});

test('identical tissues can be bare and armored, pay locally and respond differently to the same fang',()=>{
  const b=animal(0,1,.5);
  const [bare,plated,half]=b.massPoints;
  for(let t=1;t<=5;t++) depositShell(b,1,t,true,rules);
  assert.deepEqual(b.massPoints.map(p=>p.shell),[0,1,.5]);
  assert.equal(shellUnitCost(.5,2),7);
  assert.equal(shellUnitCost(.5,4),28);
  for(const p of b.massPoints) near(p.localReserve,100-7*p.coatTarget);
  near(b.creatureEnergy,289.5);
  near(b.energyCostFromBaseNodes,10.5);
  // Loss of links and changes to the old body traits cannot move the target.
  b.surfaceGenes.coat=0;
  plated.linkCount=0;
  half.linkCount=6;
  depositShell(b,1,6,true,rules);
  assert.deepEqual(b.massPoints.map(p=>p.shell),[0,1,.5]);
  near(b.creatureEnergy,289.5);
  const bite = target => {
    const fang = { radius:2 }, predator = {creatureEnergy:10,currentMaxEnergy:100,energyGainedFromPredation:0};
    const tooth = {item:{pointRef:target,bodyRef:b},radius:2,tip:.5};
    return strike(tooth,predator,fang,{surfaceTick:7},1,Infinity,
      {...impact,patch:contactPatch(target,impact,rules)}) ?? 0;
  };
  assert.ok(bite(bare)>0);
  assert.equal(bite(plated),0);
  assert.ok(plated.shell < 1 && plated.shell > .9);
});

test('a repair is paid for once by its own cell and cannot consume a neighbor’s reserve',()=>{
  const b=animal(.5,.5), [p,q]=b.massPoints;
  depositShell(b,2,1,true,rules);
  wearPatch(p,contactPatch(p,impact,rules),0,2);
  const remaining=p.shell, stock=b.creatureEnergy;
  depositShell(b,2,2+REPAIR_DELAY,true,rules);
  assert.equal(p.shell,remaining);
  q.localReserve+=p.localReserve;
  p.localReserve=0;
  depositShell(b,2,3+REPAIR_DELAY,true,rules);
  assert.equal(p.shell,remaining);
  assert.equal(b.creatureEnergy,stock);
  p.localReserve=1;
  q.localReserve--;
  depositShell(b,2,4+REPAIR_DELAY,true,rules);
  assert.ok(p.shell>remaining && p.shell<.5);
  near(p.localReserve,1-7*(p.shell-remaining));
  for(let t=5;t<=10;t++) depositShell(b,2,t+REPAIR_DELAY,true,rules);
  near(p.shell,.5);
  near(p.localReserve,1-7*(.5-remaining));
  near(q.localReserve,stock-1);
  near(b.creatureEnergy,p.localReserve+q.localReserve);
  near(b.energyCostFromBaseNodes,7+7*(.5-remaining));
});

test('R178 keeps its degree-based allocation, including changes as links grow',()=>{
  const b=animal(undefined,undefined);
  const [p,q]=b.massPoints;
  b.surfaceGenes.bias=1;
  depositShell(b,1,1,true,rules-1);
  near(p.shell,coverageGoal(b.surfaceGenes,2));
  assert.equal(q.shell,p.shell);
  q.linkCount=4;
  depositShell(b,2,2,true,rules-1);
  near(q.shell,coverageGoal(b.surfaceGenes,4));
  assert.ok(q.shell<p.shell);
});

test('mirrored rows can diverge in one generation and a zero target survives rebuilding',()=>{
  const body={id:16,blueprintPoints:[17,-33,49].map(frameSite=>({frameSite}))};
  seedCoatTargets(body,11);
  const [a,b,c]=values(body.blueprintPoints);
  assert.equal(a,b);
  assert.equal(b,c);
  body.massPoints=structuredClone(body.blueprintPoints);
  const draws=[0,0,0, 0,.999,0, 1];
  mutateCoatTargets(body,1,()=>draws.shift());
  const mutated=values(body.blueprintPoints);
  assert.equal(mutated[0],0);
  assert.ok(mutated[1]>=.998);
  assert.equal(mutated[2],c);
  seedCoatTargets(body,777);
  assert.deepEqual(values(body.blueprintPoints),mutated);
  assert.deepEqual(values(body.massPoints),mutated);
  const channels=organismDraws(415);
  for (const make of [channels.reproduce,channels.fertilize]) {
    const draw=make(19,72);
    const first=draw.coatTarget();
    mutateCoatTargets(body,3,draw.coatTarget);
    const next=[draw(),draw.surface(),draw.touchBias()];
    const same=make(19,72);
    assert.equal(same.coatTarget(),first);
    assert.deepEqual([same(),same.surface(),same.touchBias()],next);
  }
});

test('ordinary births inherit a site’s target, never its paid shell, without changing founder anatomy',async t=>{
  const opts={seed:14,habitat:'archipelago',scale:1,controller:'adaptive',gpu:false};
  const old=await createBasin({...opts,rules:rules-1}),w=await createBasin({...opts,rules});
  t.after(()=>{w.dispose();old.dispose()});
  assert.equal(old.checkpoint.rng.getState(),w.checkpoint.rng.getState());
  w.controls.mutation=0;
  for (const b of w.population) {
    const prior=old.living.get(b.id);
    assert.deepEqual(b.blueprintPoints.map(({coatTarget,...p})=>p),prior.blueprintPoints);
    assert.deepEqual(values(b.blueprintPoints),values(b.massPoints));
    for(const [i,p] of b.massPoints.entries()) {
      b.blueprintPoints[i].coatTarget=p.coatTarget=i%2;
      p.shell=p.coatTarget;
    }
    b.creatureEnergy=b.currentMaxEnergy;
    b.ticksSinceBirth=b.effectiveReproductionCooldown+1;
    b.canReproduce=true;
  }
  w.step();
  const births=w.population.filter(b=>b.generation===1 && b.pollenParentId==null);
  assert.ok(births.some(b=>b.massPoints.length>1));
  for(const b of births) {
    const plan=w.living.get(b.parentBodyId).blueprintPoints;
    assert.deepEqual(values(b.blueprintPoints),values(plan));
    assert.deepEqual(values(b.massPoints),values(plan));
    assert.ok(b.massPoints.every(p=>!p.shell));
  }
});
