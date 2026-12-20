import assert from 'node:assert/strict';
import test from 'node:test';
import { CONTACT, FLOW, IMAGE, LIGHT, LOCAL_DYE, MEMBRANE, POSE, RAY_DYE, SIGHT,
  createTemporal, expressedFamilies, temporalFamily } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { filterGroups, observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { inspectResponses, hasMultipleSenses } from '../../sim-server/public/observatory/responses.mjs';
import { responsePanel } from '../../sim-server/public/observatory/responseView.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const find = w => observeLife(w, 'multiSense');
const gene = mask => ({ mask, halfLife: 5, rate: .08 });
const outputs = ['locus/1/0/7/JET/0', 'locus/1/0/7/JET/1'];
function brain(mask, inputs, ports = outputs) {
  const policyLayout = { inputs, outputs: ports };
  return { policyLayout, temporal: createTemporal(policyLayout, gene(mask)), temporalUpdates: 0 };
}

test('one family can have several signals, repeated sensors and inactive gene bits', () => {
  for (const [family, names] of [
    [LOCAL_DYE, ['Local R', 'Local B']], [RAY_DYE, ['Target G', 'Target B']],
    [CONTACT, ['Contact', 'Contact pressure', 'Uptake', 'Mouth fringe', 'Pressure lateral']],
    [FLOW, ['Forward flow', 'Lateral flow']], [LIGHT, ['Local light']],
    [MEMBRANE, ['Membrane response', 'Food trace', 'Trace change']],
    [SIGHT, ['Eye forward', 'Eye proximity', 'Transmittance']],
  ]) for (const name of names) assert.equal(temporalFamily('organ/visit/nested/6/0/' + name), family, name);
  assert.equal(temporalFamily('image/visit/0/6/0/forward'), IMAGE);
  assert.equal(temporalFamily('slip/visit/0/6/0/approach'), SIGHT);
  assert.equal(temporalFamily('pose/visit/0/6/lateral'), POSE);
  assert.equal(temporalFamily('seen/visit/0/6/0'), 0);
  assert.equal(temporalFamily('organ/cell/1/Energy change'), 0);
  const inputs = ['organ/a/1/Local light', 'organ/b/7/Local light', 'organ/a/1/Eye forward'];
  const nd = brain(LIGHT | SIGHT | IMAGE, inputs);
  assert.equal(expressedFamilies(nd), LIGHT);
  assert.equal(hasMultipleSenses(nd), false);
  const info = inspectResponses({ massPoints: [], brain:{brainNode:{neuronData:nd}} });
  assert.deepEqual(info.families, ['Light']);
  assert.deepEqual(info.unwired, ['Sight', 'Target position']);
  assert.match(responsePanel(info), /Not wired here · Sight · Target position/);
  assert.equal(expressedFamilies(brain(LIGHT | FLOW, [...inputs, 'organ/b/7/Forward flow'], [])), 0);
  assert.equal(expressedFamilies({ pendingGrowth:{temporal:nd.temporal} }), 0);
});

test('the finder follows current wiring through growth and loss, without requiring a response', () => {
  const labels = filterGroups.find(([key]) => key === 'Learning')[1];
  assert.ok(labels.some(([key]) => key === 'multiSense'));
  const mask = FLOW | SIGHT;
  const inputs = ['organ/cell/7/Forward flow', 'organ/cell/7/Lateral flow'];
  const nd = brain(mask, inputs);
  const b = { id: 1, generation: 0, massPoints: [], brain: {brainNode:{neuronData:nd}}, observation:{regionId:2} };
  const world = { population:[b], tick:1 };
  assert.equal(find(world).count, 0);
  Object.assign(nd, brain(mask, [...inputs, 'seen/new/6/0', 'organ/new/6/0/Eye forward', 'slip/new/6/0/approach']));
  assert.equal(expressedFamilies(nd), mask);
  assert.equal(find(world).body, b);
  assert.equal(observeLife(world, 'all', 2, null, false, 'multiSense').count, 1);
  assert.equal(observeLife(world, 'multiSense', 3).count, 0);
  assert.equal(observeLife(world, 'response').count, 0);
  const info = inspectResponses(b), html = responsePanel(info);
  assert.match(html, /id="sensoryHistory"/);
  assert.match(html, /Flow · Sight/);
  assert.match(html, /2 kinds of input/);
  assert.match(html, /No sensory history links have changed/);
  const { unwired, ...legacy } = info;
  assert.doesNotMatch(responsePanel(legacy), /2 kinds of input/);
  Object.assign(nd, brain(mask, inputs));
  assert.equal(find(world).count, 0);
});

test('worker and lazy playback agree, reject bad rosters and clear stale matches on old frames', async t => {
  const w = await createBasin({ scale:1, rules:138, seed:15, habitat:'basin', gpu:false });
  t.after(() => w.dispose());
  const i = w.population.findIndex(b => b.brain?.brainNode?.neuronData?.outputVectorSize > 0);
  const b = w.population[i], nd = b.brain.brainNode.neuronData;
  nd.temporal = createTemporal(nd.policyLayout, gene(FLOW | LIGHT));
  assert.equal(find(w).count, 1);
  const { packet } = packView(w, b.id);
  assert.deepEqual(packet.multiSense, [i]);
  const display = unpackDisplay(packet), movie = unpackRecording(packet);
  for (const view of [display, movie]) {
    assert.equal(view.hasMultiSense, true);
    assert.equal(find(view).body.id, b.id);
    assert.deepEqual(view.development.responses.families, ['Flow', 'Light']);
  }
  assert.ok(movie.population.every(b => b.shape === null));
  for (const multiSense of [[i,i], [w.population.length], [-1], [1,0], [.5], {}])
    assert.throws(() => unpackRecording({...packet, multiSense}), /sensory history roster/);
  unpackDisplay({...packet, multiSense:undefined}, display);
  assert.equal(display.hasMultiSense, false);
  assert.equal(find(display).count, 0);
  nd.temporal = createTemporal(nd.policyLayout, gene(FLOW));
  unpackDisplay(packView(w, b.id).packet, display);
  assert.equal(display.hasMultiSense, true);
  assert.equal(find(display).count, 0);
});

test('a new founder can have several wired senses before its first observation', async t => {
  const w = await createBasin({ scale:1, rules:139, seed:15, habitat:'basin', gpu:false });
  t.after(() => w.dispose());
  const { count, body } = find(w);
  assert.ok(count > 0 && count < w.population.length);
  const { packet } = packView(w, body.id);
  assert.equal(packet.multiSense.length, count);
  assert.equal(find(unpackDisplay(packet)).count, count);
  assert.equal(find(unpackRecording(packet)).count, count);
  assert.ok(packet.detail.development.responses.families.length >= 2);
  assert.equal(packet.detail.development.responses.updates, 0);
  assert.equal(observeLife(w, 'multiSense', null, null, false, 'response').count, 0);
});
