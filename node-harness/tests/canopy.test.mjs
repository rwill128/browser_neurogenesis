import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { mulberry32 } from '../../js/engine/random.mjs';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { createCanopy, updateCanopy } from '../../sim-server/public/full-sim/js/engine/canopy.mjs';
import { incidentLight, sampleOrganSenses, sightCandidate } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { gatherOpeningLight } from '../../sim-server/public/observatory/seedOpening.mjs';
import { canopyReport, canopyPanel } from '../../sim-server/public/observatory/canopyView.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const isLeaf = p => p.nodeType === NodeType.PHOTOSYNTHETIC;
const close = (a,b) => assert.ok(Math.abs(a-b) < 1e-10, a + ' != ' + b);
async function basin(t, rules=155) {
  const w = await createBasin({rules, seed:1321, habitat:'archipelago', scale:1, gpu:false});
  t.after(() => w.dispose());
  return w;
}

test('a frozen canopy excludes only the receiver, preserves diffuse sky and refreshes at the next census', () => {
  const cfg = { WORLD_WIDTH:97, WORLD_HEIGHT:71, EVOLUTION_RULES:155 };
  const p = {nodeType:NodeType.PHOTOSYNTHETIC, radius:3, pos:{x:95,y:69}};
  const q = {...p}, fluid = {}, population = [{massPoints:[p,q,{...p,nodeType:NodeType.EYE}]},
    {massPoints:[{...p}],isUnstable:true}];
  updateCanopy(fluid, population, cfg);
  const at = 3 * Math.SQRT2 - 2;
  close(incidentLight(fluid,1,at,at), .4);
  close(incidentLight(fluid,1,at+97,at-71,p), .6);
  close(incidentLight(fluid,1,95,69,p), 1);
  p.detached = true;
  q.pos = {x:22,y:30};
  q.radius = 6;
  close(incidentLight(fluid,1,at,at), .4);
  fluid.reefs = {light:{transmission:()=>.6}};
  close(incidentLight(fluid,1,at,at), .3);
  fluid.reefs.light.transmission = () => .2;
  close(incidentLight(fluid,1,at,at), .2);
  fluid.reefs = null;
  updateCanopy(fluid, population, cfg);
  close(incidentLight(fluid,1,at,at), 1);
  close(incidentLight(fluid,1,31,39), .6);
  updateCanopy(fluid, population, {...cfg,EVOLUTION_RULES:154});
  assert.equal(fluid.canopy,undefined);
});

test('the sparse index agrees with an exhaustive periodic projection across partial bins and in reverse order', () => {
  const rng = mulberry32(4321), w = 133, h = 101, field = createCanopy(w,h);
  const delta = (x,d) => x - d * Math.floor(x/d + .5);
  const leaves = Array.from({length:220}, () => ({x:rng()*w,y:rng()*h,r:1+5*rng()}));
  const probes = Array.from({length:512}, () => [rng()*w,rng()*h]);
  const expected = probes.map(([x,y]) => {
    let depth = 0;
    for (const p of leaves) {
      const dx = delta(x-p.x-Math.SQRT2*p.r,w), dy = delta(y-p.y-Math.SQRT2*p.r,h);
      const d = ((dx+dy)**2/4 + (dx-dy)**2/2) / p.r**2;
      const t = Math.min(1, Math.max(0, (1.35**2-d)/(1.35**2-.65**2)));
      depth += Math.round(65536*t*t*(3-2*t));
    }
    return .2 + .8 * 2**(-depth/65536);
  });
  for (const sources of [leaves, leaves.toReversed()]) {
    field.reset();
    for (const p of sources) field.add(p,p.x,p.y,p.r);
    assert.deepEqual(probes.map(([x,y]) => field.transmission(x+w,y-h)), expected);
  }
});

test('the same five collectors earn more light spread out or facing across the sun, and shade reaches eyes and seeds', async t => {
  async function measure(spacing, direction) {
    const w = await basin(t), b = w.population[0], leaves = b.massPoints.filter(isLeaf);
    assert.equal(leaves.length,5);
    for (const [i,p] of leaves.entries()) Object.assign(p.pos,{x:100+i*spacing,y:100+i*spacing*direction});
    b.lightField.fill(.5);
    w.fluid.reefs.light = null;
    updateCanopy(w.fluid,[b],config);
    const tip = leaves[1], eye = {pos:{x:102,y:102}};
    const m = {...tip.pos, embryo:b, solarWork:0};
    gatherOpeningLight(m, {fluidField:w.fluid,lightField:b.lightField}, config, 0, DT);
    assert.ok(sightCandidate(eye,tip,w.fluid,[],b.lightField));
    const signal = sampleOrganSenses(b,tip,w.fluid,b.lightField)[10];
    close(signal, eye.eyeTransmission);
    close(signal, b._sampleReproductionResourcesAt(m.x,m.y).light);
    b._updateEnergyBudget(DT,w.fluid,b.nutrientField,b.lightField);
    return {signal, work:m.solarWork, gain:b.energyGainedFromPhotosynthesisThisTick};
  }
  const clump = await measure(4,1), spread = await measure(8,1), across = await measure(4,-1);
  close(clump.signal, .3);
  close(spread.signal, .5);
  close(clump.work / spread.work, .6);
  assert.ok(spread.gain > clump.gain * 1.4);
  close(across.gain,spread.gain);
});

test('inspector attributes own and extra neighbor shade in live, worker and lazy recording poses', async t => {
  const w = await basin(t), b = w.population[0], own = b.massPoints.filter(isLeaf);
  const other = w.population.slice(1).flatMap(b=>b.massPoints).filter(isLeaf);
  for (const p of other) Object.assign(p.pos,{x:21,y:21});
  for (const [i,p] of own.entries()) Object.assign(p.pos,{x:1+i*4,y:1+i*4});
  const shift = other[0].radius * Math.SQRT2;
  Object.assign(other[0].pos,{x:w.width+1-shift,y:w.height+1-shift});
  const {packet} = packView(w,b.id);
  for (const view of [w,unpackDisplay(packet),unpackRecording(packet)]) {
    const report = canopyReport(view,view.living.get(b.id));
    assert.equal(report.shaded,5);
    close(report.own, .32);
    close(report.neighbors, .08);
    const panel = canopyPanel(report);
    assert.equal(panel.summary,'40% blocked');
    assert.match(panel.html,/id="canopy"/);
    assert.equal(report.loss.filter(x=>x!==null).length,5);
    if (view.population[0].source) assert.ok(view.population.every(b=>!b.shape));
  }
});

test('normal steps recreate the index after loading without changing replay or earlier rules', async t => {
  const old = await basin(t,154);
  old.step();
  assert.equal(old.fluid.canopy,undefined);
  assert.equal(canopyPanel(canopyReport(old,old.population[0])),undefined);
  const w = await basin(t);
  w.step();
  assert.ok(w.fluid.canopy);
  const copy = await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(() => copy.dispose());
  for (let n=0;n<24;n++) { w.step(); copy.step(); }
  assert.ok(copy.fluid.canopy);
  assert.equal(await digest(w),await digest(copy));
});

test('interior corners, wrapped corners and world-sized shadows each attenuate once', () => {
  const field = createCanopy(59, 43);
  const point = {};
  for (const [x, y, r] of [[24, 16, 2], [0, 0, 2], [58.9, 42.9, 2], [27, 20, 90], [16, 8, 0.4]]) {
    field.add(point, x - Math.SQRT2 * r, y - Math.SQRT2 * r, r);
    for (const dx of [-.125, .125]) for (const dy of [-.125, .125]) {
      assert.equal(field.transmission(x + dx, y + dy), .2 + .8 * .5);
      assert.equal(field.transmission(x + dx, y + dy, point), 1);
    }
    field.reset();
    assert.equal(field.transmission(x, y), 1);
  }
});

test('own leaves and neighbors compete without casting a shadow, even across a seam', () => {
  const leaf = x => ({ nodeType: NodeType.PHOTOSYNTHETIC, pos: { x, y: 40 }, radius: 5 });
  const b = { id: 1, massPoints: [leaf(0), leaf(20), { ...leaf(1), nodeType: NodeType.EYE }] };
  const neighbor = { id: 2, massPoints: [leaf(220), { ...leaf(220), detached: true }] };
  const w = { rules: 176, tick: 4000, width: 240, height: 160, population: [b, neighbor] };
  const report = canopyReport(w, b);
  assert.equal(report.shaded, 0);
  assert.deepEqual(report.budget, { available: .625, own: .25, neighbors: .125 });
  assert.equal(canopyPanel(report).summary, '62.5% of demand');
  // An upgraded save is only halfway to the finite budget.
  const open = { available: 1, own: 0, neighbors: 0 };
  assert.deepEqual(canopyReport({ ...w, epochOrigin: 2500 }, b).budget, open);
  assert.equal(canopyReport({ ...w, rules: 174 }, b).budget, undefined);
  assert.deepEqual(canopyReport(w, b).budget, report.budget);
  b.massPoints[1].pos.x = 40;
  assert.deepEqual(canopyReport({ ...w, population: [b] }, b).budget, open);
});

test('live, worker and recorded sunlight shares agree with the solver for the same pose', async t => {
  const w = await basin(t, 176);
  const b = w.population.find(b => b.massPoints.filter(isLeaf).length >= 2);
  const own = b.massPoints.filter(isLeaf);
  for (const [i,p] of own.entries()) Object.assign(p.pos, { x: 80 + i * 10, y: 80 });
  const other = w.population.find(q => q !== b && q.massPoints.some(isLeaf));
  Object.assign(other.massPoints.find(isLeaf).pos, { x: 60, y: 80 });
  const f = createCanopy(w.width, w.height, true);
  const add = q => {
    for (const p of q.massPoints) if (isLeaf(p)) f.add(p, p.pos.x, p.pos.y, p.radius);
  };
  const demand = own.reduce((s,p) => s + p.radius / 5, 0);
  const share = () => own.reduce((s,p) => s + f.solar.collect(p), 0) / demand;
  add(b);
  const alone = share();
  w.population.forEach(q => { if (q !== b) add(q); });
  const together = share();
  const {packet} = packView(w,b.id);
  for (const view of [w, unpackDisplay(packet), unpackRecording(packet)]) {
    const budget = canopyReport(view, view.living.get(b.id)).budget;
    assert.ok(Math.abs(budget.available - together) < 1e-5);
    assert.ok(Math.abs(budget.own - (1 - alone)) < 1e-5);
    assert.ok(Math.abs(budget.neighbors - (alone - together)) < 1e-5);
    if (view.population[0].source) assert.ok(view.population.every(b => !b.shape));
  }
});

test('four leaves earn more when spread out, irrespective of how many bodies own them', () => {
  const cfg = { WORLD_WIDTH: 240, WORLD_HEIGHT: 240, EVOLUTION_RULES: 176 };
  const fluid = {};
  function trial(spacing, split) {
    const cells = [0,1,2,3].map(i => ({ nodeType: NodeType.PHOTOSYNTHETIC, radius: 5,
      pos: { x: (i%2)*spacing, y: Math.floor(i/2)*spacing } }));
    const population = split ? cells.map(p => ({ massPoints: [p] })) : [{ massPoints: cells }];
    let sum = 0;
    // Sweep a whole budget period in uniform light to control for placement.
    for (let x=0; x<40; x++) for (let y=0; y<40; y++) {
      for (const [i,p] of cells.entries()) {
        p.pos.x = x + (i%2)*spacing;
        p.pos.y = y + Math.floor(i/2)*spacing;
      }
      updateCanopy(fluid, population, cfg);
      const field = fluid.canopy;
      for (const p of cells) sum += field.solar.collect(p) * field.transmission(p.pos.x, p.pos.y, p);
    }
    return sum / (1600 * cells.length);
  }
  const compact = trial(10, false);
  close(compact, trial(10, true));
  assert.ok(compact > .60 && compact < .61);
  assert.ok(trial(20, false) > compact);
  // The solver rounds up each of the four site claims to 1/65,536.
  const wide = trial(40, false);
  assert.ok(wide <= 1 && wide >= 1 - 4 / 65536);
});
