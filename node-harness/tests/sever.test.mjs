import assert from 'node:assert/strict';
import test from 'node:test';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { validBends } from '../../sim-server/public/full-sim/js/engine/bending.mjs';
import { severSpring } from '../../sim-server/public/full-sim/js/engine/sever.mjs';
import { FilterPass, reindexFilter } from '../../sim-server/public/full-sim/js/engine/filterPass.mjs';
import { ClaspPass } from '../../sim-server/public/full-sim/js/engine/clasps.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';

const config = { EVOLUTION_RULES: 169, WORLD_WIDTH: 100, WORLD_HEIGHT: 100 };
const state = () => ({ spatialGrid: {}, particles: [], simulationStep: 5 });

function mesh(amounts, links) {
  const massPoints = amounts.map((localReserve, i) => ({
    nodeType: N.EATER, pos: { x: 6*i, y: 10 }, prevPos: { x: 6*i, y: 10 },
    radius: 1, invMass: 1, localReserve, tissueEnergy: 3, policyOrigin: 'locus/1/' + i,
    signature: .5, preference: .5, permeability: 0, selectivity: 0, adhesion: .8,
  }));
  return {
    massPoints, id: 1, creatureEnergy: amounts.reduce((a,b)=>a+b), currentMaxEnergy: 100 * amounts.length,
    springs: links.map(([a,b]) => ({ p1: massPoints[a], p2: massPoints[b], restLength: 6 })),
    _recountNodeTypeCaches: SoftBody.prototype._recountNodeTypeCaches,
    calculateCurrentMaxEnergy() { this.currentMaxEnergy = 100 * this.massPoints.length; },
    initializeBrain() { this.inputs = this.springs.slice(); },
  };
}

test('a torn support leaves a live hinge when a second path exists and invalidates its strain input', () => {
  const b = mesh([30,50,5,10], [[0,1],[1,2],[2,3],[3,0]]);
  const p = b.massPoints, s = b.springs;
  b.bends = [0,1,2,3].map(i=>({
    a:p[(i+3)%4], c:p[i], b:p[(i+1)%4], cos:0, sin:1, k:10, count:3,
  }));
  assert.ok(validBends(b, new Set(p)));
  const cut = severSpring(b, s[0], state(), config, assert.fail);
  assert.equal(cut.removed.size, 0);
  assert.equal(cut.energyLost, 0);
  assert.equal(b.massPoints, p);
  assert.equal(cut.lostSprings, s);
  assert.deepEqual(b.inputs, s.slice(1));
  assert.deepEqual(b.bends.map(j => j.c), [p[2],p[3]]);
  assert.ok(validBends(b, new Set(p)));
  assert.equal(b.creatureEnergy, 95);
  assert.deepEqual(p.map(q => q.localReserve), [30,50,5,10]);
  assert.equal(severSpring(b, s[0], state(), config, assert.fail), null);
});

test('branch pays its local liquid and stored tissue once, preserving earlier cells in a tie', () => {
  for (const reverse of [false, true]) {
    const links = [[0,1],[1,2],[2,3]];
    const b = mesh([60,32,0,8], reverse ? links.map(([a,b])=>[b,a]).reverse() : links);
    const p = b.massPoints, edge = b.springs[1];
    const w = state();
    let seen;
    w.spatialGrid.observeSever = (body,result) => { assert.equal(body, b); seen = result; };
    const food = [];
    const cut = severSpring(b, edge, w, config, (q,amount)=>food.push([p.indexOf(q),amount]));
    assert.equal(cut, seen);
    assert.equal(cut.points, p);
    assert.equal(cut.anchor, p[1]);
    assert.equal(cut.tip, p[2]);
    assert.deepEqual([...cut.removed], p.slice(2));
    assert.deepEqual(b.massPoints, p.slice(0,2));
    assert.equal(b.currentMaxEnergy, 200);
    assert.equal(b.creatureEnergy, 92);
    assert.equal(b.energyLostToShedding, 8);
    assert.deepEqual(food, [[2,3],[3,11]]);
    for (const q of cut.removed) {
      assert.equal(q.localReserve, 0);
      assert.equal(q.tissueEnergy, 0);
      assert.equal(q.detached, true);
    }
    assert.equal(severSpring(b, edge, w, config, assert.fail), null);
    assert.equal(b.energyLostToShedding, 8);
  }
});

test('a full detritus pool cannot preserve tissue claims and prior surplus dissipates', () => {
  const b = mesh([175,175], [[0,1]]);
  const result = severSpring(b, b.springs[0], state(), config, null);
  assert.equal(result.tip.tissueEnergy, 0);
  assert.equal(result.energyLost, 250);
  assert.equal(result.anchor.localReserve, 100);
  assert.equal(b.creatureEnergy, 100);
});

test('after a severed mouth disappears, the web spills once and the lost grip cannot occupy its replacement', () => {
  const b = mesh([12,27,19], [[0,1],[1,2]]);
  const p = b.massPoints;
  const other = mesh([30], []);
  other.id = 2;
  const q = other.massPoints[0];
  q.pos.x = q.prevPos.x = 2;
  const w = state(), pass = new ClaspPass();
  pass.consider(b, p[0], other, q);
  pass.finish(w, config, 1/60);
  assert.equal(pass.rows.length, 1);
  const web = b.filterWeb = { a:0, b:2, load:15, integrity:1, rest:12, bow:0, tears:0, spilled:0 };
  const food = [], scatter = (_, amount) => food.push(amount);
  const filters = new FilterPass(w, config, 1/60, scatter);
  p[2].neuronData = { sensorPointIndex:0, effectorPointIndex:1 };
  const cut = severSpring(b, b.springs[0], w, config, scatter);
  reindexFilter(b, p, filters);
  pass.finish(w, config, 1/60);
  assert.equal(cut.anchor, p[1]);
  assert.deepEqual(p[2].neuronData, { sensorPointIndex:-1, effectorPointIndex:0 });
  assert.equal(b.numEaterNodes, 2);
  assert.equal(web.a, -1);
  assert.equal(web.load, 0);
  assert.equal(web.spilled, 15);
  assert.deepEqual(food, [15,15]);
  assert.equal(pass.rows.length, 0);
  assert.equal(pass.busy.size, 0);
});

test('a growing brace keeps its surviving rod and releases the lost one at its purchased length', () => {
  const b = mesh([20,15,10], [[0,1],[0,2],[1,2]]);
  const [base, left, right] = b.springs;
  const active = { point: b.massPoints[2], rods: [{s:left,end:12},{s:right,end:10}] };
  b.maturation = { active, pending: [] };
  severSpring(b, left, state(), config);
  assert.deepEqual(b.springs, [base,right]);
  assert.equal(left.restLength, 6);
  assert.equal(left.matureLength, 12);
  assert.deepEqual(active.rods, [{s:right,end:10}]);
});

for (const controller of ['adaptive','neural']) {
  test(controller + ' Archipelago retains controller bindings and identical continuation after a cut', async t => {
    const w = await createBasin({ scale:1, seed:1321, habitat:'archipelago', gpu:false, controller });
    t.after(()=>w.dispose());
    const rng = mulberry32(7);
    let torn = 0, shed = 0;
    for (const b of w.population) {
      const edge = b.springs[0];
      if (!edge) continue;
      const cut = withRandomSource(rng, ()=>severSpring(b,edge,w.state,w.fluid.config));
      if (cut.removed.size) shed++;
      else torn++;
      assert.ok(!b.muscles || b.muscles.every(s=>b.springs.includes(s)));
      assert.ok(!b.brain.brainNode || b.massPoints.includes(b.brain.brainNode));
      assert.ok(!b.bends || validBends(b,new Set(b.massPoints)));
    }
    assert.ok(torn > 0 && shed > 0);
    w.step();
    const restored = await loadFrames(checkpointFrames(w), undefined, { gpu:false });
    t.after(()=>restored.dispose());
    assert.equal(await digest(w), await digest(restored));
    for (let i=0; i<5; i++) { w.step(); restored.step(); }
    assert.equal(await digest(w), await digest(restored));
  });
}
