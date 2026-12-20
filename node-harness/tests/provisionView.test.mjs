import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { emptyProvisions, packMeal, CAPACITY } from '../../sim-server/public/full-sim/js/classes/provisions.mjs';
import { provisionPanel } from '../../sim-server/public/observatory/provisionView.mjs';
import { details } from '../../sim-server/public/observatory/panels.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { applyViewDetail, inspectView, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const row = (label, value) => label + ' ' + value;
const show = data => provisionPanel(data, row, row, n => 'fill ' + n);
const sample = { ...emptyProvisions(3), capacity: CAPACITY, fraction: .125, needed: 4 };

test('an empty store can have a parent receipt, and local need is for one child only', () => {
  const html = show(sample);
  assert.match(html, /0 \/ 17.36 held/);
  assert.match(html, /Per direct child 4 · 4 short/);
  assert.match(html, /Parent spent at this birth 3.*Newborns start with an empty store/);
  assert.doesNotMatch(html, /Spent on|Energy set aside/);
  assert.match(show({ ...sample, needed: 0 }), /No supplement/);
  assert.match(show({ ...sample, held: 3.999, particles: 3.999 }), /&lt;0.01 short/);
  assert.match(show({ ...sample, held: 4, particles: 4 }), /4 · covered/);
});

test('a parent minimum does not guarantee an affordable site in new worlds', () => {
  const panel = (rules, needed) => provisionPanel({ ...sample, needed, held: 4 }, row, row, () => '', rules);
  assert.match(panel(128, 0), /Per direct child No supplement/);
  assert.doesNotMatch(panel(128, 4), /poorer birth site/);
  assert.match(panel(129, 0), /Parent minimum None here/);
  assert.match(panel(129, 4), /Parent minimum 4 · covered[\s\S]*poorer birth site may require more/);
  assert.doesNotMatch(panel(129, 0), /No supplement/);
});

test('source amounts are lifetime allocations, and spending counts supplemented children', () => {
  const data = { ...sample, held: 2, particles: 3, seeds: 5, prey: 1, spent: 7, births: 2 };
  const html = show(data);
  assert.match(html, /Inherited share of meals 12.5%/);
  assert.match(html, /Energy set aside over this lifetime[\s\S]*Particles 3Seeds 5Prey 1/);
  assert.match(html, /Spent on 2 children 7/);
  assert.match(show({ ...data, births: 1 }), /Spent on 1 child 7/);
  assert.equal(show(null), '');
  for (const k of Object.keys(data))
    for (const bad of [undefined, -1, Infinity, NaN, '<svg>', '1']) assert.equal(show({ ...data, [k]: bad }), '');
  for (const bad of [{ fraction: .251 }, { held: 18 }, { capacity: 0 }, { births: .5 }, { needed: 18 }])
    assert.equal(show({ ...data, ...bad }), '');
});

function inspector(t) {
  const pane = {};
  globalThis.document = { getElementById: id => id === 'details' ? pane : null };
  t.after(() => { delete globalThis.document; });
  return (w, id) => {
    details(w, w.living.get(id), false);
    return pane.innerHTML;
  };
}

test('older rules and pending selections never show another animal’s provisions', async t => {
  const w = await createBasin({ rules: 106, seed: 11, scale: 1, gpu: false });
  t.after(() => w.dispose());
  const render = inspector(t), [a, b] = w.population;
  const packet = packView(w, a.id).packet, view = unpackDisplay(packet);
  assert.equal(view.development.provisions, undefined);
  view.development = { ...view.development, provisions: sample };
  assert.doesNotMatch(render(view, a.id), /Birth provisions|Gross lifetime intake/);
  view.rules = 107;
  assert.doesNotMatch(render(view, b.id), /Birth provisions/);
  assert.doesNotMatch(render(unpackDisplay(packet, view), a.id), /Birth provisions/);
});

test('a paused inspector samples its own wrapped cell even after another basin is disposed', async t => {
  const opts = { rules: 107, seed: 11, habitat: 'archipelago', gpu: false };
  const w = await createBasin({ ...opts, scale: 1 });
  t.after(() => w.dispose());
  const b = w.population[0], p = b.getAveragePosition();
  b.translateBody(-.1 - p.x, w.height + .1 - p.y);
  const center = b.getAveragePosition();
  w.state.nutrientField.fill(1);
  w.state.nutrientField[w.fluid.IX(-1, w.fluid.size)] = .25;
  const real = b._sampleReproductionResourcesAt(center.x, center.y);
  assert.equal(real.nutrient, .25);
  const expected = CAPACITY * (1 - real.nutrient / .58);
  const cost = () => inspectView(w, b.id).development.provisions.needed;
  assert.equal(cost(), expected);
  const other = await createBasin({ ...opts, scale: 2 });
  try {
    assert.equal(cost(), expected);
  } finally {
    other.dispose();
  }
  assert.equal(cost(), expected);
});

test('direct, worker and recorded views agree on the current store and local cost after seeking', async t => {
  const w = await createBasin({ rules: 107, seed: 11, scale: 1, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  const dir = await mkdtemp(join(tmpdir(), 'ng-provisions-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const path = join(dir, 'meals.ngv'), writer = await openReviewWriter(path);
  t.after(() => writer.abort());
  const render = inspector(t), b = w.population[0], frames = [];
  const panel = world => render(world, b.id).match(/<h2>Birth provisions<\/h2>[\s\S]*?<\/section>/)?.[0];
  b.surfaceGenes.packing = .5;
  for (const n of [0, 1]) {
    if (n) {
      await w.step();
      b.creatureEnergy += 40;
      b.energyGainedFromEating += 40;
      packMeal(b, 'particles', 40);
    }
    w.state.nutrientField.fill(n);
    const html = panel(w);
    assert.match(html, n ? /No supplement/ : /17.36 short/);
    if (n) {
      assert.match(html, /Particles<b>5<\/b>/);
      assert.match(render(w, b.id), /Gross lifetime intake[\s\S]*Loose food[\s\S]*Seeds[\s\S]*Live prey/);
    }
    assert.equal(panel(unpackDisplay(packView(w, b.id).packet)), html);
    frames.push(html);
    await writer.capture(w);
  }
  await writer.finish();
  const movie = await openReview(new Blob([await readFile(path)]));
  for (const i of [1, 0, 1]) {
    const { view, detail } = await movie.frame(i);
    applyViewDetail(view, await detail(b.id));
    assert.equal(panel(view), frames[i]);
  }
});
