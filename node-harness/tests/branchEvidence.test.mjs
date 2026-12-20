import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { gzipSync } from 'node:zlib';
import { branchEvidence } from '../branchEvidence.mjs';

// Small archive fixture. The six opaque body records deliberately contain no
// decodable specimens. Only the complete descent tables carry observations.
function archive({ tick = 120, next = false, gpu = false, policy = false, outlier = false, stale = false, seed = 23,
  extended = false, rules = 16, trace = false } = {}) {
  const live = [], forms = [];
  for (const id of [5, 6]) {
    const other = 11 - id;
    const members = [id, id + 2, id + (next ? 6 : 4)];
    for (const i of members) {
      const traits = Array(extended ? 56 : 40).fill(0);
      if (extended) {
        traits[49] = traits[54] = 1;
        if (id === 6) traits[40] = traits[55] = 1.25;
      } else if (id === 6) traits[0] = traits[33] = outlier ? (i === 6 ? 3 : 0) : 1.25;
      live.push([i, { id: i, form: id, root: 1, traits, depth: 2, maternalRoot: 1, parents: i === 11 ? [9, 10] : [] }]);
    }
    forms.push([id, {
      alive: 3, root: 1, births: 2 + Number(next), history: [{ status: 'branch' }],
      evidence: { status: 'branch', comparison: { id: other } },
      window: { mode: other, tick: 0, births: 1, other: 1 },
    }]);
  }
  const h = {
    version: 'Neurogenesis/1', seed, backend: gpu ? 'WebGPU' : 'CPU', habitat: 'basin', scale: 1,
    bodies: 6, donors: 0, particles: 0, motes: 0, state: { simulationStep: tick },
    world: { tick, births: 8, deaths: 60 }, divergence: { tick: stale ? 0 : tick, living: 6, branches: next ? 1 : 2 },
  };
  if (extended) {
    Object.assign(h, { rules, policyTemplates: 0 });
    if (rules >= 58) h.dormantTemplates = 0;
    h.world.deaths = 46;
  }
  if (policy) Object.assign(h, { rules: 3, policyTemplates: 1, motes: 3, donors: 1 });
  if (next) h.descent = { version: 1, live: 6, forms: 2, recent: 0, frames: 2 };
  const blocks = [];
  function frame(value) {
    const size = Buffer.alloc(4);
    const contents = Buffer.isBuffer(value) ? value : Buffer.from(JSON.stringify(value));
    size.writeUInt32LE(contents.length);
    blocks.push(size, contents);
  }
  frame(h);
  for (let i = 0; i < (gpu ? 10 : 15) + Number(trace); i++) frame(Buffer.alloc(96 ** 2 * 4));
  frame(Buffer.alloc(0));
  for (let i = 0; i < 6; i++) frame(Buffer.of(i));
  if (policy) {
    frame(Buffer.of(7)); // One donor, one shared policy template and its weights.
    frame({ inputs: 1, outputs: 1, hidden: 1 });
    frame(Buffer.alloc(16));
    frame([{ kind: 'pollen', template: 0 }, { kind: 'seed' }, { kind: 'pollen' }]);
    frame(Buffer.alloc(16));
    frame(Buffer.of(8));
  }
  if (next) {
    frame(live);
    frame(forms);
  } else frame({ version: 1, live, forms, recent: [] });
  frame(Buffer.from(h.version));
  return Readable.from([gzipSync(Buffer.concat(blocks))]);
}

test('counts reciprocal directions once, even when only the archived aggregate is deduplicated', async () => {
  for (const next of [false, true]) {
    const { samples: [s] } = await branchEvidence([archive({ next, gpu: next })], { details: true });
    assert.equal(s.labeledForms, 2);
    assert.equal(s.contrasts, 1);
    assert.equal(s.reciprocalDuplicates, 1);
    assert.equal(s.referenceFamilies, 1);
    assert.equal(s.stricterGap, 1);
    assert.equal(s.stableAfterDeletion, 1);
    assert.deepEqual(s.comparisons[0].gaps, [1.25, 0, 0, 1.25]);
  }
});

test('detects a contrast that depends on one individual', async () => {
  const { samples: [s] } = await branchEvidence([archive({ outlier: true })]);
  assert.equal(s.contrasts, 1);
  assert.equal(s.stricterGap, 0);
  assert.equal(s.stableAfterDeletion, 0);
});

test('joins parents across samples and distinguishes new members from the same individuals', async () => {
  const { samples, intervals: [i] } = await branchEvidence([archive(), archive({ next: true, tick: 240 })]);
  assert.equal(i.sameContrast, 1);
  assert.equal(i.bothAddedBirths, 1);
  assert.equal(i.sameIndividuals, 4);
  assert.equal(i.newIndividuals, 2);
  assert.equal(samples[1].withPairedChildren, 1);
  assert.equal(samples[1].pairedChildrenSeen, 1);
});

test('rejects stale observations, repeated ticks and mixed runs', async () => {
  await assert.rejects(branchEvidence([archive({ stale: true })]), /observation tick/);
  await assert.rejects(branchEvidence([archive(), archive()]), /increasing/);
  await assert.rejects(branchEvidence([archive(), archive({ tick: 240, seed: 1 })]), /one run/);
});

test('skips shared policy templates, learned pollen and dormant embryos', async () => {
  const result = await branchEvidence([archive({ next: true, policy: true })]);
  assert.equal(result.run.rules, 3);
  assert.equal(result.samples[0].contrasts, 1);
});

test('the food trace occupies exactly one additional plane from R131 on either backend', async () => {
  for (const gpu of [false, true]) for (const rules of [130, 131]) {
    const fixture = trace => archive({ gpu, rules, extended: true, next: true, trace });
    const r = await branchEvidence([fixture(rules === 131)]);
    assert.equal(r.samples[0].contrasts, 1);
    // An unexpected plane can also shift a body into the first JSON slot.
    await assert.rejects(branchEvidence([fixture(rules !== 131)]),
      error => error instanceof SyntaxError || /Invalid or incomplete/.test(error.message));
  }
});

test('the audit scores size and inherited muscle capacity in separate domains on rules 16', async () => {
  for (const next of [false, true]) {
    const { samples: [s] } = await branchEvidence([archive({ next, extended: true })], { details: true });
    assert.equal(s.contrasts, 1);
    assert.equal(s.stableAfterDeletion, 1);
    assert.deepEqual(s.comparisons[0].gaps, [1.25, 0, 0, 1.25]);
  }
});
