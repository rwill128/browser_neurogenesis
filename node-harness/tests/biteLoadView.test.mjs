import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { considerSurface, exposed, layerWork, strike, toothAxis } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { contactPatch, RING_RULES } from '../../sim-server/public/full-sim/js/classes/shellRing.mjs';
import { toothLoad } from '../../sim-server/public/full-sim/js/engine/toothLoad.mjs';
import { startBiteFlow, snapshotBiteFlow } from '../../sim-server/public/observatory/biteFlow.mjs';
import { recentBites } from '../../sim-server/public/observatory/exchangePanel.mjs';
import { surfacePanel } from '../../sim-server/public/observatory/surfaceView.mjs';
import { validBiteFlow } from '../../sim-server/public/observatory/viewPacket.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

function contact({ core = false, free = false, shell = .1, closing = .1, rules = 109, fouling = 0, edgeWear = 0 } = {}) {
  const point = (x, radius = 1) => ({ pos: { x, y: 0 }, prevPos: { x, y: 0 }, radius, invMass: 1 });
  const fang = point(0, 2), base = point(-4), target = point(core ? 3.25 : 4.5, 1.5), arm = point(8.5);
  const a = { id: 0, massPoints: [fang, base], springs: core ? [] : [{ p1: fang, p2: base }],
    creatureEnergy: 1, currentMaxEnergy: 100, energyGainedFromPredation: 0 };
  const b = { id: 1, massPoints: [target, arm], springs: free ? [] : [{ p1: target, p2: arm }],
    creatureEnergy: 100, surfaceGenes: { hardness: .25 } };
  const grid = { surfaceTick: 1 };
  const w = { rules, tick: 0, living: new Map([[0, a], [1, b]]), state: { spatialGrid: grid } };
  startBiteFlow(w);
  w.tick++;
  fang.prevPos.x -= closing;
  fang.fouling = fouling;
  fang.edgeWear = edgeWear;
  if (core) fang.prevPos.y -= .5;
  else base.prevPos.y += 1; // only a turning support supplies transverse speed
  target.shell = shell;
  const tooth = toothAxis(a, fang, .5), x = target.pos.x;
  considerSurface(tooth, { bodyRef: b, pointRef: target, originalIndex: 0 }, x, 0, x*x, target.radius);
  assert.ok(exposed(tooth, a, fang));
  const load = toothLoad(tooth, a, fang);
  if (rules >= RING_RULES) load.patch = contactPatch(target, load, rules);
  strike(tooth, a, fang, grid, 2, Infinity, load);
  const snapshot = () => {
    w.biteFlow = snapshotBiteFlow(w);
    assert.equal(validBiteFlow(w.biteFlow, w), true);
    return w.biteFlow.rows[0].contact;
  };
  return { a, b, w, grid, fang, target, tooth, load, snapshot, c: snapshot() };
}

test('the last coated bite preserves measured joint motion, exact work and the no-friction comparison', () => {
  const { w, a, b, c, load, snapshot, grid, fang, target } = contact();
  const { closing, impulse, friction, work, width, normalWork } = load;
  assert.deepEqual(c.load, { closing, impulse, friction, work, width, normalWork });
  assert.equal(c.lateral, .75);
  assert.ok(c.paid > 0 && c.after === 0 && c.stationary > 0 && friction > 0);
  assert.equal(closing, .1);
  assert.equal(width, 1.96);
  const panel = recentBites(w, b);
  assert.match(panel,/Friction made this meal possible.*Closing only.*With friction/s);
  assert.doesNotMatch(panel,/Brain inputs/);
  assert.match(panel, /Closing speed.*0\.1/);
  assert.match(panel, /Normal impulse/);
  assert.match(panel, /Friction impulse/);
  assert.match(panel, /Motion energy lost/);
  assert.ok(panel.includes('Closing ' + (100 * normalWork / work).toFixed(1) + '%'));
  assert.ok(panel.includes('Friction ' + (100 * (work - normalWork) / work).toFixed(1) + '%'));
  assert.ok(panel.includes('aria-label="Closing work"><span title="' + normalWork + ' mass'));
  assert.ok(panel.includes('aria-label="Friction work"><span title="' + (work - normalWork) + ' mass'));
  delete c.load.normalWork;
  assert.ok(validBiteFlow(w.biteFlow, w));
  assert.doesNotMatch(recentBites(w, b), /work-split|Closing work|Friction work|bite-work/);
  assert.match(recentBites(w, b), /Motion energy lost/);
  assert.match(panel, /slip before friction/);
  assert.match(panel, /Without friction, .*would have blocked this bite/);
  // Neither a changed solver scratch object nor a later bare hit can
  // rewrite the stored observation. A later coated event supersedes it.
  load.work = -1;
  c.load.width = -1;
  grid.observeBiteFlow(a, b, fang, target, .1, 0, 0);
  const saved = snapshot();
  assert.equal(saved.load.width, width);
  assert.equal(saved.load.work, work);
  assert.equal(saved.order, 0);
  grid.observeBiteFlow(a, b, fang, target, 0, .2, .1, 0, 1, 0, 0, .1);
  assert.equal(snapshot().load, undefined);
  assert.doesNotMatch(recentBites(w, a), /Closing speed|Motion energy|no sideways motion|Without friction|Work to clear/);
  assert.equal(contact({ shell: 0 }).c, undefined);
});

test('closing can exactly clear the coating while friction alone makes a meal possible', () => {
  const { normalWork, width } = contact().load;
  const shell = normalWork / layerWork(width, .25);
  const { w, a, c } = contact({ shell });
  assert.equal(c.load.normalWork, c.before * layerWork(width, c.hardness));
  assert.equal(c.stationary, 0);
  assert.ok(c.paid > 0);
  assert.match(recentBites(w, a), /Only friction left work for feeding/);
  assert.match(recentBites(w, a), /Closing only.*<b>100%<\/b>.*With friction/s);
});

test('a worn, fouled edge can be blocked where a clean one would clear the coating', () => {
  const { width, work } = contact({ free: true }).load;
  const price = layerWork(width, .25), shell = .75 * work / price;
  const { w, a, c, fang, load, snapshot } = contact({ rules: 177, free: true, shell, fouling: .25, edgeWear: .5 });
  assert.ok(work > c.before * price && c.after > 0 && c.paid === 0);
  assert.equal(c.load.sharpness, .375);
  const panel = recentBites(w, a);
  assert.match(panel, /Some coating remained.*Fang sharpness at impact.*37\.5%.*Work shortfall/s);
  assert.ok(panel.includes('title="' + (shell * (price / .375)) + ' mass'));
  assert.doesNotMatch(panel, /Closing alone cleared|Work left after wear/);
  for (const bad of [0, -1, 1.1, NaN, Number.MIN_VALUE, '1', null]) {
    c.load.sharpness = bad;
    assert.equal(validBiteFlow(w.biteFlow, w), false);
  }
  // Earlier films have measured wear but no observation of the cutting edge.
  delete c.load.sharpness;
  assert.ok(validBiteFlow(w.biteFlow, w));
  assert.match(recentBites(w, a), /Some coating remained.*lacks the fang’s sharpness/s);
  assert.doesNotMatch(recentBites(w, a), /bite-work|Work to clear|Closing alone cleared|Work left after wear/);
  fang.fouling = fang.edgeWear = load.sharpness = 1;
  assert.equal(snapshot().load.sharpness, .375);
});

test('the same dulled edge is used for the no-friction and opposite-side comparisons', () => {
  const { normalWork, width } = contact().load;
  const price = layerWork(width, .25);
  const held = contact({ rules: 177, shell: normalWork / (price / .5), edgeWear: .5 });
  assert.ok(held.c.paid > 0 && !held.c.stationary);
  assert.match(recentBites(held.w, held.a), /Only friction left work for feeding/);
  // A clean edge first clears this side. A worn one can feed through the
  // gap with less work than it would need across the cell.
  const shell = .75 * normalWork / price;
  const { w, a, target, fang, tooth, grid, load: first, snapshot } = contact({ rules: 177, free: true, shell });
  fang.edgeWear = .5;
  const load = { ...first };
  load.patch = contactPatch(target, load, w.rules);
  assert.equal(load.patch.before, 0);
  assert.ok(strike(tooth, a, fang, grid, 2, Infinity, load) > 0);
  assert.equal(snapshot().load.sharpness, 1);
  const side = w.biteFlow.rows[0].side;
  assert.ok(side.opposite * price < side.work && side.work <= side.opposite * side.unit);
  assert.equal(side.unit, price / .5);
  assert.match(recentBites(w, a), /Through a thin spot/);
});

test('the coating threshold separates holding, clearing and surplus even near equality',()=>{
  const {normalWork,width}=contact({free:true}).load;
  const price=layerWork(width,.25);
  for(const [ratio,text] of [[.99999,/Some coating remained.*&lt;100%/s],
      [1,/No work left for feeding.*<b>100%/s],[1.00001,/Closing alone cleared.*&gt;100%/s]]){
    const {w,a}=contact({free:true,shell:normalWork/price/ratio});
    const panel=recentBites(w,a);
    assert.match(panel,text);
    assert.doesNotMatch(panel,/With friction|Friction made/);
  }
});

test('core hits and unsupported targets can slide without friction, and earlier rules keep their explanation', () => {
  for (const core of [false, true]) {
    const { w, a, c } = contact({ core, free: !core });
    assert.ok(c.lateral > 0 && c.load.friction === 0);
    assert.equal(c.stationary, c.after);
    assert.equal(c.load.width, core ? 4 : 1.96);
    const panel = recentBites(w, a);
    if (core) {
      assert.match(panel, /sideways motion of the cell centers/);
      assert.match(panel, /no friction to a core hit/);
      assert.doesNotMatch(panel, /slid|sliding|slip/);
    } else assert.match(panel, /slid without friction/);
    assert.match(recentBites(w, a), /Friction 0.0%/);
    assert.ok(panel.includes('aria-label="Friction work"><span title="0 mass'));
  }
  const light = contact({ closing: 1e-9, shell: 1, free: true });
  assert.equal(light.c.after, light.c.before);
  assert.match(recentBites(light.w, light.a), /No measurable coating loss/);
  assert.match(recentBites(light.w, light.a), /Work shortfall/);
  assert.doesNotMatch(recentBites(light.w, light.a), /Work left after wear/);
  const { w, a, c } = contact();
  w.rules = 108;
  assert.equal(validBiteFlow(w.biteFlow, w), false);
  assert.doesNotMatch(recentBites(w, a), /Normal impulse/);
  delete c.load;
  assert.ok(validBiteFlow(w.biteFlow, w));
  assert.match(recentBites(w, a), /With no sideways motion/);
  const surface = rules => surfacePanel({ coat: 1, bias: .5, hardness: .25, mean: .4, coated: 1 }, 2, 1, () => '', rules);
  assert.match(surface(108), /depends on hardness, fang width/);
  assert.match(surface(109), /Joints aim and turn.*Closing motion.*Friction can add wear when a projecting tip slides.*harder coating resists/);
  assert.match(surface(109), /same thickness and hardness, a tip half as wide needs half the work/);
  assert.match(surface(108), /older rules give narrow tips extra wear/);
  assert.doesNotMatch(surface(109), /extra wear against/);
  assert.match(surface(109), /Sliding alone causes no wear/);
  assert.match(surface(109), /Wear on one side thins the whole layer/);
  assert.doesNotMatch(surface(109), /pierc|scrap|punctur/i);
  assert.match(surface(109), /no tip width or attack type/);
  assert.match(surfacePanel({ coat: 1, bias: .5, hardness: .9, mean: .4, coated: 1, hit: 1, cell: 1 },
    2, 1, label => label, 120), /Last coating loss on live cells/);
  assert.doesNotMatch(surface(109), /pierce|puncture|scrape/);
  assert.doesNotMatch(recentBites(w, a), /no tip width/);
  const fresh = contact();
  assert.match(recentBites(fresh.w, fresh.b), /touch and impact.*no tip width or attack type/);
  assert.doesNotMatch(surface(125), /direction of pressure/);
  assert.doesNotMatch(recentBites(fresh.w, fresh.b), /direction of pressure/);
  fresh.w.rules = 126;
  for (const panel of [surface(126), recentBites(fresh.w, fresh.b)]) {
    assert.match(panel, /Non-eye cells.*combined direction of pressure from fangs, bodies and rocks/);
    assert.match(panel, /no tip width or attack type.*no direct reading of friction/);
  }
});

test('reject invalid loads, including impossible geometry and excessive friction, before presentation', () => {
  const { w, a, c } = contact();
  const original = c.load;
  for (const bad of [null, {}, ...[{ closing: 0 }, { work: NaN }, { impulse: -1 }, { friction: -.01 },
    { normalWork: NaN }, { normalWork: 0 }, { normalWork: original.work * 1.1 }, { normalWork: '1' },
    { friction: .46 * original.impulse }, { width: 4 }, { width: '<svg>' }, { friction: 0 }]
    .map(patch => ({ ...original, ...patch }))]) {
    c.load = bad;
    assert.equal(validBiteFlow(w.biteFlow, w), false);
    assert.doesNotMatch(recentBites(w, a), /Last bite on coating|<svg>/);
  }
  c.load = { ...original, friction: (.45 + Number.EPSILON) * original.impulse };
  assert.ok(validBiteFlow(w.biteFlow, w));
});

for (const rules of [109, 177]) test(`a live R${rules} recording round-trips observed load through seeks without filling the initial gap`, async t => {
  const w = await createBasin({ rules, scale: 1, seed: 13, habitat: 'basin', gpu: false });
  t.after(() => w.dispose());
  const dir = await mkdtemp(join(tmpdir(), 'ng-bite-load-'));
  const path = join(dir, 'loads.ngv');
  const movie = await openReviewWriter(path);
  t.after(async () => { await movie.abort(); await rm(dir, { recursive: true, force: true }); });
  await movie.capture(w);
  while (w.tick < (rules === 109 ? 34 : 40)) w.step();
  const observed = snapshotBiteFlow(w);
  const load = observed.rows.find(row => row.a === 39 && row.b === 26).contact.load;
  if (rules === 109) assert.ok(load.friction > 0 && load.sharpness === undefined);
  else assert.ok(load.sharpness > 0 && load.sharpness < 1);
  await movie.capture(w);
  await movie.finish();
  const r = await openReview(new Blob([await readFile(path)]));
  for (const i of [1, 0, 1]) {
    const { view } = await r.frame(i);
    assert.deepEqual(view.biteFlow, i ? observed : null);
    assert.ok(view.population.every(body => body.shape === null));
  }
});
