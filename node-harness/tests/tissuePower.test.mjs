import assert from 'node:assert/strict';
import test from 'node:test';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { loadFrames, checkpointFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { inspectPower, localPower, powerFraction, prepareTissuePower } from '../../sim-server/public/full-sim/js/classes/tissuePower.mjs';
import { FangPass } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { circulate, debitCell } from '../../sim-server/public/full-sim/js/engine/circulation.mjs';
import { depositShell } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { activateMuscles } from '../../sim-server/public/full-sim/js/classes/muscles.mjs';
import { dyeActivity, tissueActivity } from '../../sim-server/public/full-sim/js/classes/dyeChemistry.mjs';

const settings = { EVOLUTION_RULES: 150, WORLD_WIDTH:600, WORLD_HEIGHT:440, GRID_CELL_SIZE:24,
  PREDATOR_RADIUS_GENE_MAX:10, ENERGY_SAPPED_PER_PREDATION_BASE:2, ENERGY_SAPPED_PER_PREDATION_MAX_BONUS:0 };
function animal(id, x, dir=1) {
  const p = (x, nodeType) => ({ pos:{ x, y:40 }, prevPos:{ x, y:40 }, nodeType, radius:2,
    mass:1, invMass:1, predatorRadiusGene:5, senescenceScale:1, linkCount:1 });
  const p1 = p(x,N.PREDATOR), p2 = p(x-dir*5,N.EYE);
  return { id, massPoints:[p1,p2], springs:[{p1,p2,restLength:5}], creatureEnergy:40, currentMaxEnergy:100,
    energyGainedFromPredation:0, energyCostFromBaseNodes:0, surfaceGenes:{hardness:.5,bias:1,coat:.5},
    _sanitizePredatorRadiusGene:n=>n, _resolveDyeEffectScale:()=>1 };
}

test('supply is local, bounded, recomputed from the last open stock and independent of dye', () => {
  const b = animal(1,20), [p,q] = b.massPoints;
  assert.equal(inspectPower(b,150),undefined);
  assert.equal(powerFraction(0,0),0);
  assert.equal(powerFraction(0.2,1),0);
  assert.equal(powerFraction(0.7,1),1);
  assert.equal(powerFraction(0.45,1),.5);
  prepareTissuePower(b);
  debitCell(b,p,20,20);
  b.creatureEnergy -= 20;
  assert.equal(localPower(p),1,'a simultaneous bite cannot retroactively cancel an attack');
  assert.equal(inspectPower(b,149),undefined);
  assert.deepEqual(inspectPower(b,150),[0,1]);
  const saved = JSON.stringify(b);
  prepareTissuePower(b);
  assert.equal(JSON.stringify(b),saved,'readiness must not leak onto the wire');
  assert.equal(localPower(p),0);
  assert.equal(localPower(q),1);
  p.localReserve = 9; p.dyeLoad = .4;
  prepareTissuePower(b);
  assert.equal(localPower(p),.5);
  assert.equal(dyeActivity(p),.5);
  assert.equal(tissueActivity(p),.25);
  assert.equal(tissueActivity(q),1);
  p.localReserve = 20;
  prepareTissuePower(b);
  assert.equal(localPower(p),1);
  assert.equal(tissueActivity(p),.5);
  assert.deepEqual(inspectPower({ massPoints:[{ localReserve:1 }],currentMaxEnergy:100 },150),[0]);
  assert.deepEqual(inspectPower({ massPoints:[{}],creatureEnergy:1,currentMaxEnergy:100 },150),[0]);
  p.localReserve = q.localReserve = .02;
  assert.equal(inspectPower(b,150),undefined,'matching hunger cannot recreate a past wound');
});

function attempt(local, legacy=false, recoverySteps=0) {
  const a = animal(1,100), b = animal(2,105,-1);
  const [f,s] = a.massPoints, [victim] = b.massPoints;
  victim.nodeType = N.PHOTOSYNTHETIC;
  f.prevPos.x -= .35;
  f.localReserve = local;
  s.localReserve = 40-local;
  victim.shell = .01;
  const contacts = [], gains = [];
  for (let i=0; i<recoverySteps; i++) circulate(a);
  if (!legacy) prepareTissuePower(a);
  const grid = { surfaceTick:1, observeLoad:()=>contacts.push(1), observeExchange:(a,b,n)=>gains.push(n) };
  new FangPass().finish([a,b], { ...settings, EVOLUTION_RULES:legacy ? 149 : 150 }, grid);
  assert.ok(Math.abs(a.creatureEnergy+b.creatureEnergy-80) < 1e-9);
  return { contacts:contacts.length, gain:gains[0]??0, coat:victim.shell };
}

test('in the same closing pose only a supplied tooth can engage, cut and draw energy', () => {
  const old = attempt(0,true), empty = attempt(0), partial = attempt(12), ready = attempt(20);
  assert.deepEqual(empty,{ contacts:0, gain:0, coat:.01 });
  assert.ok(ready.gain>0 && ready.coat>0 && ready.coat<.01);
  assert.deepEqual(old,ready);
  assert.deepEqual(attempt(0,false,20),ready,'circulation restores a real cut and a full withdrawal');
  assert.ok(partial.gain > 0 && partial.gain < ready.gain);
});

test('a depleted fang is still edible and another fang can exploit its downtime', () => {
  const a = animal(1,100), b = animal(2,105,-1), hits=[];
  a.massPoints[0].localReserve = 3;
  a.massPoints[1].localReserve = 37;
  b.massPoints[0].prevPos.x += .35;
  prepareTissuePower(a);
  new FangPass().finish([b,a], settings, {surfaceTick:12,
    observeExchange:(x,y,n,f,t)=>hits.push([x.id,y.id,n,t])});
  assert.equal(hits.length,1);
  assert.deepEqual(hits[0].slice(0,2),[2,1]);
  assert.ok(hits[0][2]>0 && hits[0][3]===a.massPoints[0]);
  assert.equal(localPower(a.massPoints[0]),0);
});

test('the same lost stock refills through real springs, more slowly across a long limb', () => {
  function recover(length) {
    const b = animal(2,0);
    const [p,q] = b.massPoints;
    q.pos.x = -length;
    p.localReserve = 0; q.localReserve = 40;
    prepareTissuePower(b);
    assert.equal(localPower(p),0);
    for (let i=1; i<=200; i++) {
      circulate(b);
      prepareTissuePower(b);
      assert.ok(Math.abs(p.localReserve+q.localReserve-40)<1e-9);
      if (localPower(p)===1) return i;
    }
    assert.fail('the tooth did not recover');
  }
  assert.ok(recover(16)>recover(5));
});

test('grip releases at shutdown, passive armor stays intact, and active repair and tension resume', () => {
  const b = animal(1,50), [p,q] = b.massPoints, [s] = b.springs;
  Object.assign(p,{canBeGrabber:true,isGrabbing:true,localReserve:0,shell:.1});
  Object.assign(q,{localReserve:40,shell:.1});
  Object.assign(s,{activation:1,excitation:1,stiffness:1,contractility:.2});
  b.motionGene = {}; b.muscles = [s];
  prepareTissuePower(b);
  depositShell(b,DT,200);
  assert.equal(p.isGrabbing,false);
  assert.equal(p.shell,.1);
  assert.ok(q.shell>.1);
  assert.equal(activateMuscles(b,DT),0);
  assert.equal(s.muscleTension,0);
  assert.equal(s.stiffness,1);
  p.localReserve=q.localReserve=20;
  prepareTissuePower(b);
  depositShell(b,DT,201);
  assert.ok(p.shell>.1);
  assert.equal(p.isGrabbing,false);
  assert.ok(activateMuscles(b,DT)>0 && s.muscleTension>0);
});

test('continue a natural mid-outage checkpoint with identical state and no hidden timer',async t=>{
  const w=await createBasin({ controller:'adaptive', scale:4, habitat:'archipelago', seed:1321, gpu:false, rules:150 });
  t.after(()=>w.dispose());
  assert.equal(w.rules,150);
  while(w.tick<300 && !w.population.some(b=>inspectPower(b,w.rules)?.includes(0))) w.step();
  assert.ok(w.population.some(b=>inspectPower(b,w.rules)?.includes(0)));
  const copy=await loadFrames(checkpointFrames(w));
  t.after(()=>copy.dispose());
  assert.deepEqual(copy.population.map(b=>inspectPower(b,150)),w.population.map(b=>inspectPower(b,150)));
  for(let i=0;i<60;i++){w.step();copy.step();}
  assert.equal(await digest(copy),await digest(w));
});
