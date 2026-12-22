import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { extractTissue } from '../../sim-server/public/observatory/recordedTissue.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { details } from '../../sim-server/public/observatory/panels.mjs';
import { applyViewDetail, inspectView, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { receiverClock, receiverEnergy, seedGrant, seedCharge, pollenPanel } from '../../sim-server/public/observatory/pollenReception.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';

const sample = { allocation: .7327885726539826, enabled: true, share: .39, overhead: .1 };
const life = { age: 1019, elapsed: 1019, maturity: 777 };
const show = (energy, elapsed = life.elapsed, patch) => pollenPanel(
  { creatureEnergy: energy, currentMaxEnergy: 800, absoluteAgeTicks: life.age },
  { experience: { ...life, elapsed }, pollen: { ...sample, ...patch } }, 168, (k,v) => k + ' ' + v);
const opts = {rules: 168, seed: 1341, scale: 1, gpu: false, controller: 'adaptive'};

test('the pollen gates use the cycle clock and the full precision reserve before charging', () => {
  // #23246 at the end of 14739. Both balances cover a seed.
  const min = receiverEnergy(800, sample.allocation);
  assert.equal(min, 619.5938745994196);
  assert.equal(receiverClock(776, sample.allocation), 651.1155268659503);
  assert.equal(seedCharge(seedGrant(800, sample.allocation, sample.share), sample.overhead), 289.4974366528037);
  const low = show(614.1621439461544);
  assert.match(low, /title="614.1621439461544">614\.16<.*title="619.5938745994196">619\.59</);
  assert.match(low, /Cycle ticks<\/span> 1,019 \/ 652/);
  assert.match(low, /Cost per seed .*289\.50</);
  assert.match(low, /Needs 5.43 more energy/);
  assert.match(show(621.6106550263894), /requirements met/);
  assert.match(show(min-.0001, 651), /&lt;0.01 more energy and 1 more tick/);
  assert.match(show(min, 652), /requirements met/);
  assert.match(show(min, 0), /652 more ticks/);
  assert.match(show(799, 990, {allocation:1}), /cannot accept pollen/);
  assert.doesNotMatch(show(799, 990, {enabled:false}), /requirements met/);
  assert.equal(show(NaN), '');
});

test('retain the solver order across the allocation and capacity range', () => {
  for (const a of [0, 1e-8, .199999999999, sample.allocation, 1]) {
    for (const n of [1, 6, 17, 24]) {
      const capacity = 100*n, share = .39 * (1.1 - .35 * a), grant = share * capacity;
      assert.equal(receiverEnergy(capacity, a), capacity * (.54 + .32 * a));
      assert.equal(receiverClock(123*n, a), (123*n) * (.48 + .49 * a));
      assert.equal(seedGrant(capacity, a, .39), grant);
      assert.equal(seedCharge(grant, .1), grant * 1.1);
    }
  }
});

test('the same boundaries actually put a cell into the pollen contact search', async t => {
  const w = await createBasin(opts);
  t.after(() => w.dispose());
  const b = w.population[0], d = w.dispersal, point = b.massPoints[0];
  b.currentMaxEnergy = 800;
  b.effectiveReproductionCooldown = 776;
  b.dispersalGenes.allocation = sample.allocation;
  b.canReproduce = true; // Suppress unrelated pollen release.
  let tested = false;
  d.motes.push({kind:'pollen', x:point.pos.x, y:point.pos.y, vx:0, vy:0, age:0, life:3,
    donor:{record:{id:b.id + 1}, genes:b.dispersalGenes},
    get threshold() { tested = true; return 1; } // Reach compatibility, then decline the match.
  });
  for (const [ticks, energy, included] of [[651, 700, false], [652, 619.59, false], [652, 619.5938745994196, true]]) {
    tested = false;
    b.ticksSinceBirth = ticks;
    b.creatureEnergy = energy;
    const index = d.prepareReceivers();
    index(b);
    d.step(1/60, 0, null, null, index);
    assert.equal(tested, included);
  }
});

function render(t) {
  const pane = {};
  globalThis.document = { getElementById: id => id === 'details' ? pane : null };
  t.after(() => { delete globalThis.document; });
  return (world,id) => {
    details(world, world.living.get(id), false);
    return pane.innerHTML.match(/<h2>Receiving pollen<\/h2>[\s\S]*?<\/section>/)?.[0];
  };
}
async function digest(w) {
  const h = createHash('sha256');
  for await (const chunk of checkpointFrames(w)) h.update(chunk);
  return h.digest('hex');
}

test('only the selected living animal reports a detached reading and inspection leaves saves unchanged', async t => {
  const w = await createBasin(opts);
  t.after(() => w.dispose());
  const panel = render(t), [a,b] = w.population, id = a.id;
  const before = await digest(w);
  const view = unpackDisplay(packView(w,id).packet);
  assert.match(panel(w,id), /Cycle ticks/);
  assert.equal(panel(w,id), panel(view,id));
  assert.equal(panel(view,b.id), undefined);
  const earlier = inspectView(w,id);
  const old = config.canCreaturesReproduceGlobally;
  try {
    config.canCreaturesReproduceGlobally = false;
    assert.match(panel(w,id), /Reproduction is off/);
    assert.equal(earlier.development.pollen.enabled, true);
  } finally {
    config.canCreaturesReproduceGlobally = old;
  }
  assert.equal(await digest(w), before);
  const resumed = await loadFrames(checkpointFrames(w), undefined, {gpu:false});
  t.after(() => resumed.dispose());
  assert.equal(panel(resumed,id), panel(w,id));
  assert.equal(await digest(resumed), before);
  w.step(); resumed.step();
  assert.equal(await digest(resumed), await digest(w));
  for (const patch of [{enabled:1},{share:0},{overhead:-1},{allocation:1.1},{unknown:true}]) {
    const detail = structuredClone(earlier);
    Object.assign(detail.development.pollen, patch);
    assert.throws(() => applyViewDetail(view,detail), /pollen reception/);
  }
  delete earlier.development.pollen;
  applyViewDetail(view, earlier);
  assert.equal(panel(view,id), undefined);
});

test('a body aged ahead of the world can be inspected without reporting pollen readiness', async t => {
  const w = await createBasin(opts);
  t.after(() => w.dispose());
  const b = w.population[0];
  b.absoluteAgeTicks = w.tick + 1;
  const view = unpackDisplay(packView(w,b.id).packet);
  assert.equal(view.development.experience.age, b.absoluteAgeTicks);
  assert.equal(view.development.pollen, undefined);
  const future = inspectView(w,b.id);
  future.development.pollen = { ...sample };
  assert.throws(() => applyViewDetail(view,future), /pollen reception/);
});

test('NGV seek restores recorded settings, supports absent data and rejects malformed details', async t => {
  const w = await createBasin(opts);
  t.after(() => w.dispose());
  const panel = render(t), [a,b,c,d] = w.population;
  const dir = await mkdtemp(join(tmpdir(), 'ng-pollen-'));
  t.after(() => rm(dir,{force:true,recursive:true}));
  const path = join(dir,'pollination.ngv'), writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  const source = {
    get tick() { return w.tick; },
    snapshot: () => packView(w,null,undefined,{exactGeometry:true}).packet,
    recordedTissue: () => Buffer.from(extractTissue(w.population,w.rules)).toString('base64'),
    inspectGroup: (i,j) => w.population.slice(i,j).map(body => {
      const detail = inspectView(w,body.id,false);
      if (body === b) delete detail.development.pollen;
      if (body === c) detail.development.pollen.allocation = '0.5';
      if (body === d) detail.development.experience.elapsed = body.absoluteAgeTicks + 1;
      return detail;
    })
  };
  const expected = [];
  for (const enabled of [true,false]) {
    if (!enabled) w.step();
    const original = config.canCreaturesReproduceGlobally;
    try {
      config.canCreaturesReproduceGlobally = enabled;
      expected.push(panel(w,a.id));
      await writer.capture(source);
    } finally {
      config.canCreaturesReproduceGlobally = original;
    }
  }
  await writer.finish();
  const movie = await openReview(new Blob([await readFile(path)]));
  for (const i of [1,0,1]) {
    const {view,detail} = await movie.frame(i);
    applyViewDetail(view, await detail(a.id));
    assert.equal(panel(view,a.id),expected[i]);
    applyViewDetail(view, await detail(b.id));
    assert.equal(panel(view,b.id),undefined);
    await assert.rejects(detail(c.id), /pollen reception/);
    await assert.rejects(detail(d.id), /pollen reception/);
  }
});
