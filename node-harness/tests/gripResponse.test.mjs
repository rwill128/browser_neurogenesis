import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { GRIP_THRESHOLD, LATCH_RULES } from '../../sim-server/public/full-sim/js/classes/gripLatch.mjs';
import { ORGAN_LABELS } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { CONTACT, LIGHT, createTemporal, driveTemporal } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { createBasin, nodeNames } from '../../sim-server/public/observatory/world.mjs';
import { inspectDevelopment, bodyComparison } from '../../sim-server/public/observatory/development.mjs';
import { loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { changedCommand, inheritedCommand, inspectResponses } from '../../sim-server/public/observatory/responses.mjs';
import { responsePanel, responsePlot } from '../../sim-server/public/observatory/responseView.mjs';
import { followCommand } from '../../sim-server/public/observatory/responseFilm.mjs';
import { sitePanel } from '../../sim-server/public/observatory/growthSites.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';

// Two physical input blocks, one grip output. Use the production history
// calculation for both the direct links and their optional product.
function choice(sign, base, gene, weights, received = weights) {
  const points = [0, 1].map(i => ({ policyOrigin: 'locus/1/' + i, nodeType: 3 }));
  const inputs = points.flatMap(p => ORGAN_LABELS.map(s => 'organ/' + p.policyOrigin + '/3/' + s));
  const outputs = [0,1].map(i => 'locus/1/0/3/GRABBER_TOGGLE/' + i);
  const policyLayout = { inputs, outputs };
  const s = createTemporal(policyLayout, { halfLife: 4, rate: .1, ...gene });
  const state = inputs.map(() => 0);
  const raw = [base, 0];
  driveTemporal(s, state, raw);
  for (let i = 0; i < s.slots.length; i++) {
    const name = inputs[s.slots[i]];
    s.weights[i] = weights(name);
    if (s.weights[i] || received(name)) state[s.slots[i]] = 1;
  }
  if (s.products) s.weights[s.slots.length] = 3 * sign;
  s.received = Float64Array.from(s.weights, (_, i) => i < s.slots.length ? received(inputs[s.slots[i]]) : 0);
  driveTemporal(s, state, raw);
  const action = { outputIndex: 0, mean: raw[0], sampledAction: raw[0], gripThreshold: sign * GRIP_THRESHOLD };
  const neuronData = {
    temporal: s, temporalUpdates: 3, policyLayout, inputVectorSize: inputs.length,
    hiddenState: [0], weightsHO: [[0], [0]], biasesO: [base, 0], pendingState: state,
    rawOutputs: raw, currentFrameActionDetails: [action],
  };
  return { action, body: { id: 1, massPoints: points, brain: { brainNode: { neuronData } } } };
}

test('a sign change inside the neutral band cannot invent a new grip decision or inherited response', () => {
  for (const sign of [1, -1]) {
    const { body, action } = choice(sign, -.25 * sign, { mask: LIGHT }, () => .5 * sign);
    const prior = Number(sign < 0);
    assert.equal(changedCommand(body), false);
    assert.equal(inheritedCommand(body), false);
    assert.ok(action.sampledAction * sign > 0);
    for (const value of [action.sampledAction, -GRIP_THRESHOLD, 0, GRIP_THRESHOLD]) {
      action.sampledAction = value;
      assert.equal(inspectResponses(body).rows[0].sample.actual, prior);
    }
    action.sampledAction = action.mean;
    const info = inspectResponses(body);
    const sample = info.rows[0].sample;
    assert.deepEqual([sample.actual, sample.without, sample.received], [prior, prior, prior]);
    assert.equal(sample.source, null);
    assert.match(responsePanel(info), sign > 0 ? /starts open/ : /starts closed/);
    // Historical actions and recorded summaries do not carry the threshold.
    delete action.gripThreshold;
    const old = inspectResponses(body);
    assert.equal(changedCommand(body), true);
    assert.equal(inheritedCommand(body), true);
    assert.equal(Object.hasOwn(old.rows[0].sample, 'gripWasClosed'), false);
    assert.match(responsePanel(old), /<strong>100.0%<\/strong>/);
  }
});

test('mixed, inherited, muted and build replays share the state before the real switch', () => {
  for (const sign of [1, -1]) {
    const { body, action } = choice(sign, .25 * sign, { mask: LIGHT, mix: 0 },
      name => name.includes('/0/3/') ? .75 * Math.SQRT2 * sign : 0,
      name => name.includes('/1/3/') ? 3 * sign : 0);
    // The direct mean is ±1. The product adds ±1.5. Replacing the
    // build's direct coefficient alone leaves a draw of ±1.75.
    assert.ok(Math.abs(action.mean - 2.5 * sign) < 1e-12);
    const actual = Number(sign > 0);
    body.massPoints[0].isGrabbing = !!actual;
    const prior = structuredClone(body);
    const site = { key: 'growth-site-2-0', built: 1, number: 1, cells: [0], pattern: [[0, 0, 0, 0, 3]] };
    const info = inspectResponses(body, [site]);
    const s = info.rows[0].sample;
    assert.equal(s.gripWasClosed, !actual);
    assert.deepEqual([s.actual, s.received, s.direct, s.without], [actual, actual, 1 - actual, 1 - actual]);
    assert.deepEqual([s.change, s.receivedShift, s.interaction, s.source.effect], [1, 1, 1, 1]);
    assert.ok(changedCommand(body) && inheritedCommand(body));
    const [build] = site.commands;
    assert.deepEqual([build.actual, build.restored, build.gripWasClosed], [actual, 1 - actual, !actual]);
    for (const html of [responsePanel(info), sitePanel([site], site.key + '/1', body)]) {
      assert.match(html, /<strong>Open<\/strong>/);
      assert.match(html, /<strong>Closed<\/strong>/);
    }
    assert.deepEqual(structuredClone(body), prior);
  }
});

test('family and individual cue omissions start from the same unlatched grip', () => {
  const { body } = choice(1, .5, { mask: CONTACT | LIGHT }, name =>
    name.includes('/0/3/') && /\/(Contact|Contact pressure|Local light)$/.test(name) ? 1 : 0);
  const info = inspectResponses(body);
  const s = info.rows[0].sample;
  assert.equal(s.actual, 1);
  assert.deepEqual(s.omissions.map(o => o.value), [0, 0]);
  assert.deepEqual(s.parts.map(o => o.value), [0, 0]);
  assert.equal((responsePanel(info).match(/<strong>Open<\/strong>/g) ?? []).length, 5);
});

test('a real grip sample reaches the pinned plot and recorded detail without a rock hold', async t => {
  const w = await createBasin({ seed: 1321, rules: LATCH_RULES, gpu: false });
  t.after(() => w.dispose());
  const dir = await mkdtemp(join(tmpdir(), 'grip-response-'));
  const path = join(dir, 'test.ngv'), writer = await openReviewWriter(path);
  t.after(async () => { await writer.abort(); await rm(dir, { recursive: true, force: true }); });
  let body, row;
  while (w.tick < 24 && !body) {
    w.step();
    for (const b of w.population) {
      row = inspectResponses(b)?.rows.find(r => r.sample?.gripWasClosed !== undefined &&
        r.sample.actual === 1 && !b.massPoints[r.cells[0]].reefContact?.gripped);
      if (row) { body = b; break; }
    }
  }
  assert.ok(body);
  assert.equal(body.massPoints[row.cells[0]].isGrabbing, true);
  const follow = followCommand(row.label);
  const expected = follow(w, body);
  const view = unpackView(packView(w, body.id).packet);
  assert.deepEqual(follow(view, view.living.get(body.id)), expected);
  await writer.capture(w);
  await writer.finish();
  const film = await openReview(new Blob([await readFile(path)]));
  const frame = await film.frame(0);
  const detail = await frame.detail(body.id);
  const playback = { ...frame.view, selectedId: body.id, development: detail.development };
  const animal = frame.view.living.get(body.id);
  assert.deepEqual(detail.development.grips, view.development.grips);
  assert.ok(detail.development.grips.some(([i, state]) => i === row.cells[0] && state === 1));
  assert.match(bodyComparison(animal, detail.development, nodeNames, true), /closed, free/);
  assert.deepEqual(follow(playback, animal), expected);
  const title = {};
  const plot = responsePlot({ querySelector: k => k === 'strong' ? title : { setAttribute() {} } });
  plot(playback, animal, row.key);
  assert.equal(title.textContent, 'Closed');
});

test('grip cells distinguish open, closed and both rock types without a fresh motor draw', async t => {
  const w = await createBasin({ seed: 1321, rules: LATCH_RULES, gpu: false });
  t.after(() => w.dispose());
  const capable = b => b.massPoints.filter(p => p.canBeGrabber);
  const body = w.population.find(b => capable(b).length === 4);
  const none = w.population.find(b => !capable(b).length);
  const [open, free, fixed, drifting] = capable(body);
  const indices = capable(body).map(p => body.massPoints.indexOf(p));
  const expected = indices.map((i, state) => [i, state]);
  const svg = (b, d, live = true) => bodyComparison(b, d, nodeNames, live);
  const old = inspectDevelopment(body, LATCH_RULES - 1);
  assert.equal(old.grips, undefined);
  assert.doesNotMatch(svg(body, old), /Grip cells/);
  assert.equal(inspectDevelopment(none, w.rules).grips, undefined);

  // Model four post-contact states on the same live body. Touch alone
  // does not imply a hold. A closed grip can also be entirely free.
  function hit(anchored, gripped) {
    const r = w.rocks.find(r => r.fixed === anchored);
    return { id: r.id, nx: 1, ny: 0, gripped, fixed: r.fixed, pressure: .1 };
  }
  open.reefContact = hit(true, false);
  free.isGrabbing = fixed.isGrabbing = drifting.isGrabbing = true;
  fixed.reefContact = hit(true, true);
  drifting.reefContact = hit(false, true);
  body.reefContacts = 3;
  body.reefGrips = 2;
  const d = inspectDevelopment(body, w.rules);
  assert.deepEqual(d.grips, expected);
  const html = svg(body, d);
  const [plan, living] = html.split('</figure>');
  assert.doesNotMatch(plan, / · Grip /);
  for (const [i, name] of ['open', 'closed, free', 'holding a fixed rock', 'holding a drifting rock'].entries())
    assert.ok(living.includes('Grip ' + (indices[i] + 1) + ' · ' + name));
  assert.match(svg(body, d, false), /Grip cells last seen/);
  for (const grips of [[], {}, [null], [[0, '<b>']], [[-1, 1]], [[0, 4]], [[indices[0], 2]],
    [[0, 1], [0, 1]], [[0.5, 0]], [[body.massPoints.length, 0]]]) {
    assert.doesNotMatch(svg(body, { ...d, grips }), /Grip cells/);
  }

  const view = unpackView(packView(w, body.id).packet);
  assert.deepEqual(view.development.grips, expected);
  assert.match(svg(view.living.get(body.id), view.development), /holding a drifting rock/);
  const bytes = await new Response(saveStream(w)).blob();
  const copy = await loadStream(bytes.stream(), undefined, { gpu: false });
  t.after(() => copy.dispose());
  assert.deepEqual(inspectDevelopment(copy.living.get(body.id), copy.rules).grips, expected);
  // The old detail is detached. Switching to an animal with no grippers
  // clears the sparse report, even in a reused display.
  free.isGrabbing = false;
  assert.deepEqual(d.grips, expected);
  unpackView(packView(w, none.id, view.buffers).packet, view);
  assert.equal(view.development.grips, undefined);
});
