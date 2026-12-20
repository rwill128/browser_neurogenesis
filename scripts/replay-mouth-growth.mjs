// Recreate the ordinary opening, intervene separately at every mouth,
// then export shorter replays of the same contacts for the browser.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { loadStream, saveStream } from '../sim-server/public/observatory/checkpoints.mjs';
import { trialPage } from '../sim-server/public/observatory/trialExport.mjs';
import { pairedTrial, runArm } from '../sim-server/public/observatory/pairedTrial.mjs';
import { mouthPicker } from '../sim-server/public/observatory/outletPicker.mjs';
import { icon } from '../sim-server/public/observatory/icons.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';

const out = process.argv[2] ?? 'docs';
const gpu = await nativeFlowProvider();
const id = 47,
  seed = 8053,
  scale = 4,
  rules = 145,
  start = 1200,
  split = 1245,
  ticks = 600;
const ref = await createBasin({ seed, scale, rules, habitat: 'archipelago', gpu });
const { width, height } = ref;
const snapshot = (w) => new Response(saveStream(w)).blob();
let opening, clip, hash;
const sites = new Map();
try {
  const body = ref.living.get(id);
  while (ref.tick < start) await advance(ref, true);
  opening = await snapshot(ref);
  for (const [i, p] of body.massPoints.entries())
    if (p.nodeType === N.EATER) {
      sites.set(i + 1, { p, emerged: start - p.ageTicks, early: +(p.deferredRole !== undefined) });
    }
  assert.deepEqual([...sites.keys()], [3, 4, 5, 8, 13, 14]);
  while (ref.tick < split) await advance(ref, true);
  clip = await snapshot(ref);
  for (const [i, s] of sites) {
    assert.equal(body.massPoints[i - 1], s.p);
    s.treatment = mouthPicker(
      body,
      i,
      body.massPoints.map((p) => p.ageTicks),
    ).treatment;
    delete s.p;
  }
  while (ref.tick < start + ticks) await advance(ref, true);
  hash = await digest(ref);
} finally {
  ref.dispose();
}

await mkdir(join(out, 'data'), { recursive: true });
const style = await readFile(new URL('../sim-server/public/observatory/trial.css', import.meta.url), 'utf8');
const rows = [];
for (const [mouth, site] of sites) {
  const arms = [];
  for (const mode of ['ordinary', 'mouth']) {
    const w = await loadStream(opening.stream(), undefined, { gpu });
    try {
      arms.push(await runArm(w, id, ticks, mode, undefined, true, { mouth, referenceArm: arms[0] }));
      const end = await digest(w);
      if (mode === 'ordinary') assert.equal(end, hash);
      else site.end = end;
    } finally {
      w.dispose();
    }
  }
  const [a, b] = arms.map((arm) => arm.frames.at(-1));
  assert.equal(b.mouth.intake, 0);
  assert.equal(b.mouth.blocked, b.mouth.contacts);
  rows.push({
    seed,
    scale,
    rules,
    id,
    start,
    ticks,
    mouth,
    emerged: site.emerged,
    early: site.early,
    intake: a.mouth.intake,
    ordinary: a.loose,
    blocked: b.loose,
    contacts: b.mouth.contacts,
    particles: b.mouth.particles,
    recaptured: b.mouth.recaptured,
    recovered: b.mouth.recovered,
    others: b.mouth.others,
    ordinaryPushTicks: a.pushes,
    blockedPushTicks: b.pushes,
    ordinaryBirths: a.births,
    blockedBirths: b.births,
    control: hash,
    trial: site.end,
  });
  console.log(JSON.stringify(rows.at(-1)));
  const assets = { N, icons: { play: icon('play'), pause: icon('pause') }, treatment: site.treatment };
  if (mouth === 14) {
    const meal = arms[1].frames[1611 - start].mouth.events.find((e) => e.kind === 'other');
    assert.deepEqual([meal.id, meal.offspring, meal.cell], [190, true, 5]);
    assert.ok(meal.peer && !meal.tracked && meal.amount === b.mouth.others);
  }
  if (process.argv.includes('--full')) {
    const result = { mode: 'mouth', id, mouth, start, ticks, arms, seed, width, height, backend: 'WebGPU' };
    await writeFile(join(out, 'full-47-' + mouth + '.html'), trialPage(result, assets, style));
  }
  if (mouth !== 4 && mouth !== 13) continue;
  const result = await pairedTrial(clip, { mode: 'mouth', id, mouth, ticks: 120, start: split }, null, gpu);
  // The block had no effect before the shorter opening. Check both
  // trajectories, the particle identities and all payments in the overlap.
  for (const [i, short] of result.arms.entries()) {
    const full = arms[i];
    assert.deepEqual(short.firstPayment, full.firstPayment);
    for (const [t, f] of short.frames.entries()) {
      const original = full.frames[split - start + t];
      assert.deepEqual(f.pose, original.pose);
      assert.deepEqual(f.mouth, original.mouth);
      assert.equal(f.reserve, original.reserve);
    }
  }
  if (mouth === 4) {
    const contact = result.arms[0].firstPayment.tick;
    const receipt = result.arms[1].frames.findIndex((f) =>
      f.mouth.events?.some((e) => e.tracked && e.kind === 'recovered' && e.cell === 13),
    );
    assert.deepEqual([contact, split + receipt], [1276, 1321]);
  }
  await writeFile(join(out, 'mouth-47-' + mouth + '.html'), trialPage(result, assets, style));
}
const csv =
  [Object.keys(rows[0]), ...rows.map((r) => Object.values(r))].map((fields) => fields.join(',')).join('\n') +
  '\n';
await writeFile(join(out, 'data/mouth-47.csv'), csv);
