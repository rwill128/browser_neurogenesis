import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { MassPoint } from '../../sim-server/public/full-sim/js/classes/MassPoint.js';
import { Spring } from '../../sim-server/public/full-sim/js/classes/Spring.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { motorFlow } from '../../sim-server/public/full-sim/js/classes/motorFlow.mjs';
import { applyGeneticMotion } from '../../sim-server/public/full-sim/js/classes/geneticMotion.mjs';
import { activateMuscles, bindMuscles, debitMuscleWork } from '../../sim-server/public/full-sim/js/classes/muscles.mjs';
import { inspectMembrane } from '../../sim-server/public/full-sim/js/classes/membrane.mjs';
import { sampleOrganSenses } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { groundAt, plantedFoot } from '../../sim-server/public/full-sim/js/engine/land.mjs';
import { footing } from '../../sim-server/public/full-sim/js/engine/footing.mjs';

const near = (x,y) => assert.ok(Math.abs(x-y)<1e-9, x+' differs from '+y);
async function fixture(t) {
  const w = await createBasin({ seed:1321, scale:1, gpu:false, habitat:'tidelands', controller:'genetic' });
  t.after(() => w.dispose());
  return w;
}

test('both shores inherit contractile links and offshore worlds gain them at rules 219', async () => {
  for (const [habitat,rules] of [['tidelands',219],['archipelago',218],['archipelago',219]]) {
    const w = await createBasin({ seed:53, scale:2, gpu:false, habitat, rules, controller:'adaptive' });
    try {
      if (rules===218) {
        assert.ok(w.population.every(b => !b.muscles?.length));
        continue;
      }
      const active = w.population.filter(b => b.muscles?.length);
      for (const land of habitat === 'tidelands' ? [0,1] : [0])
        assert.ok(active.some(b => b.massPoints.every(p => groundAt(w.fluid,p.pos.x,p.pos.y) === land)));
      for (const b of active) for (const muscle of b.muscles) {
        assert.ok(!muscle.isRigid && muscle.contractility >= .04 && muscle.contractility <= .22);
        assert.equal(muscle.contractility,b.blueprintSprings[b.springs.indexOf(muscle)].contractility);
      }
    } finally {
      w.dispose();
    }
  }
});

// Isolate the directional effect of timing on a symmetric two-cell limb.
// The inherited oscillator chooses every latch and muscle command.
// No water, clamping of positions or imposed displacement.
function crawl(fluid, lag, pads = true, stiffness = 200) {
  const points = [100,108].map((x,i) => Object.assign(new MassPoint(x,100,.5,1), {
    canBeGrabber:pads, policyOrigin:'p'+i, activationIntervalGene:1, localReserve:500,
  }));
  const edge = new Spring(...points,stiffness,24);
  edge.activationIntervalGene = 1;
  edge.contractility = .2;
  const b = Object.assign(Object.create(SoftBody.prototype), {
    massPoints:points, springs:[edge], creatureEnergy:1000, currentMaxEnergy:1000,
    actuationEvaluationsByNodeType:{}, actuationSkipsByNodeType:{},
    motionGene:{pace:.5, phase:0, drive:.5, pulse:1, lag, bearing:.5, sweep:0, touch:.5, sight:.5, steer:0, tint:0},
  });
  bindMuscles(b,false);
  for (let tick=0; tick<256; tick++) {
    b.absoluteAgeTicks = tick;
    b._prepareActuationStateForTick();
    applyGeneticMotion(b,DT,fluid);
    b.creatureEnergy -= activateMuscles(b,DT)*DT;
    b._performPhysicalUpdates(DT,fluid,null);
    debitMuscleWork(b);
  }
  assert.ok(!b.isUnstable && b.energyCostFromMuscleTension>0 && b.energyCostFromMuscleWork>0);
  return (points[0].pos.x+points[1].pos.x)/2-104;
}

test('a change in rhythm reverses crawling, and motion disappears with synchronous or absent feet', async t => {
  const {fluid} = await fixture(t);
  fluid.land.fill(1);
  assert.ok(crawl(fluid,.95)>3);
  assert.ok(crawl(fluid,.05)<-3);
  near(crawl(fluid,.5),0);
  near(crawl(fluid,.95,false),0);
  // A stiff limb still has traction across mechanical subdivisions.
  assert.ok(Math.abs(crawl(fluid,.95,true,3500))>.01);
  near(crawl(fluid,.95,false,3500),0);
});

test('a planted foot resists a finite impulse, slips without reversal and yields to a rock grip', async t => {
  const {fluid} = await fixture(t);
  fluid.land.fill(1);
  function slip(incoming, power=1, rock=false) {
    const p = new MassPoint(12,34,.5,1);
    p.canBeGrabber = p.isGrabbing = true;
    p.localPower = power;
    if (rock) p.reefContact = { gripped:true };
    assert.equal(plantedFoot(fluid,p),!rock && power>0);
    p.prevPos.x -= incoming;
    footing([p],fluid,DT);
    p.update(DT);
    return p.pos.x-12;
  }
  near(slip(.09),0);
  const lost = slip(.09,0), weak = slip(.09,.2);
  assert.ok(lost<.09 && lost>weak && weak>0);
  near(slip(.09,1,true),lost);
  assert.ok(slip(1)>0 && slip(1)<1);
  near(slip(-1),-slip(1));
});

test('a dry cell cannot discharge a jet or swim, even while another motor of its body is submerged', async t => {
  const {fluid:f,population} = await fixture(t);
  for (const type of [NodeType.JET,NodeType.SWIMMER]) {
    const b = population[0];
    const [a,c] = b.massPoints;
    b.massPoints = [a,c];
    b.springs = [];
    b.bends = null;
    b.numSwimmerNodes = Number(type===NodeType.SWIMMER)*2;
    b.numJetNodes = 2-b.numSwimmerNodes;
    f.land.fill(0);
    f.clear();
    for(const [i,p] of b.massPoints.entries()) {
      p.pos.x = (5.5+2*i)*f.scaleX;
      p.pos.y = 5.5*f.scaleY;
      p.prevPos.copyFrom(p.pos);
      p.nodeType = type;
      p.canBeGrabber = true;
      p.currentExertionLevel = .5;
      p.swimmerActuation = { magnitude:3, angle:0 };
      p.jetData = { currentMagnitude:.09, currentAngle:0 };
      p.maxEffectiveJetVelocity = 2;
    }
    f.land[f.IX(5,5)] = 1;
    f.Vx[f.IX(5,5)] = f.Vx[f.IX(7,5)] = .3;
    const senses = p => sampleOrganSenses(b,p,f,b.lightField,[],0,0);
    assert.equal(senses(a)[6],1);
    near(senses(a)[7],0);
    assert.equal(senses(c)[6],0);
    assert.ok(senses(c)[7]>0);
    b._performPhysicalUpdates(DT,f);
    assert.equal(b.fluidCouplingSamples,1);
    near(motorFlow(a).x,0);
    assert.ok(Math.abs(motorFlow(c).x)>0);
    // The wet outlet above can transmit recoil through the body. With
    // both outlets dry there is no fluid force or shared recoil at all.
    f.land.fill(1);
    for (const p of b.massPoints) p.prevPos.copyFrom(p.pos);
    b._performPhysicalUpdates(DT,f);
    near(motorFlow(c).x,0);
    assert.equal(b.fluidCouplingSamples,0);
    for (const p of b.massPoints) near(p.pos.x,p.prevPos.x);
  }
});

test('a local coat protects only its own exposed cell and the inspector agrees with the energy bill', async t => {
  const w = await fixture(t);
  const f = w.fluid, b = w.population[0];
  const quote = () => inspectMembrane(b,w.rules,f).basal;
  f.land.fill(0);
  const wet = quote();
  for(const p of b.massPoints) p.shell = 0;
  f.land.fill(.5);
  near(quote().current,wet.current*1.25);
  f.land.fill(1);
  const dry = quote();
  for(const k of ['current','matched','reference']) near(dry[k],wet[k]*1.5);
  b.massPoints[0].shell = 1;
  b.massPoints[1].shell = .5;
  const protectedCells = quote();
  near(protectedCells.cells[0],wet.cells[0]);
  near(protectedCells.cells[1],wet.cells[1]*1.25);
  near(protectedCells.cells[2],dry.cells[2]);
  const charges = [];
  b.spatialGrid.observeRecycling = (body,p,trait,before,after,dt,reused,price,billed) => charges.push(billed);
  b._updateEnergyBudget(DT,f);
  assert.deepEqual(charges,protectedCells.cells);
});
