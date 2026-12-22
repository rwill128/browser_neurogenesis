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
