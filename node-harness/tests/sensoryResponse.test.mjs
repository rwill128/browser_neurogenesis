import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { changedCommand, inheritedCommand, inspectResponses } from '../../sim-server/public/observatory/responses.mjs';
import {
  pinnedResponse,
  pairedPaths,
  responsePanel,
  responseMarks,
  responsePlot,
} from '../../sim-server/public/observatory/responseView.mjs';
import { followCommand } from '../../sim-server/public/observatory/responseFilm.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { ORGAN_LABELS } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { LIGHT, LOCAL_DYE, createTemporal, driveTemporal } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { projectProducts } from '../../sim-server/public/full-sim/js/classes/sensoryProducts.mjs';
import { sigmoid } from '../../sim-server/public/full-sim/js/utils.js';

function specimen() {
  const massPoints = [
    { nodeType: 7, policyOrigin: 'locus/8/0', pos: { x: 8, y: 6 }, radius: 1 },
    { nodeType: 3, policyOrigin: 'locus/8/1', pos: { x: 16, y: 6 }, radius: 1 },
  ];
  const name = 'locus/8/0/7/';
  const outputs = [...'0123']
    .map((i) => name + 'JET/' + i)
    .concat([name + 'GRABBER_TOGGLE/0', name + 'GRABBER_TOGGLE/1', 'muscle/a:b/mean', 'muscle/a:b/scale']);
  const inputs = massPoints.flatMap((p) =>
    ORGAN_LABELS.map((k) => 'organ/' + p.policyOrigin + '/' + p.nodeType + '/' + k),
  );
  const first = ORGAN_LABELS.indexOf('Forward flow');
  const temporal = {
    gene: { mask: 8, halfLife: 4 },
    slots: [first, first + ORGAN_LABELS.length],
    weights: [0, 0, 0, Math.PI / 2, 0, 1, 0, 1],
    senses: [0, 0, 0, 0, 0, 1],
  };
  const d = {
    temporal,
    inputVectorSize: inputs.length,
    policyLayout: { inputs, outputs },
    temporalUpdates: 2,
    inheritedTemporalChanges: 7,
    deferredTemporalChanges: 3,
    hiddenState: [0.5],
    pendingState: inputs.map(() => 0),
    weightsHO: outputs.map(() => [0.5]),
    biasesO: outputs.map(() => -0.25),
    rawOutputs: outputs.map(() => 0),
  };
  d.currentFrameActionDetails = [0, 2, 4, 6].map((outputIndex, i) => {
    const mean = (d.rawOutputs[outputIndex] = temporal.weights[2 * i + 1]);
    return { outputIndex, mean, sampledAction: mean + [0, 0.25, -0.1, -0.25][i] };
  });
  return {
    id: 8,
    massPoints,
    muscles: [{ p1: massPoints[0], p2: massPoints[1] }],
    brain: { brainNode: { neuronData: d }, heading: 0.5 },
  };
}

test('a turn alone counts, and paired comparisons use the sampled residual of each active motor', () => {
  const b = specimen(),
    d = b.brain.brainNode.neuronData,
    saved = structuredClone(b);
  const info = inspectResponses(b);
  assert.deepEqual(b, saved);
  const [jet, grip, spring] = info.rows;
  assert.equal(jet.sample.actual, 0.5);
  assert.equal(jet.sample.without, 0.5);
  assert.equal(jet.sample.angle, Math.PI / 2 + 0.75);
  assert.equal(jet.sample.turn, Math.PI / 2);
  assert.ok(Math.abs(jet.sample.change - Math.SQRT1_2) < 1e-12);
  assert.equal(jet.sample.source.cell, 1);
  assert.equal(jet.sample.source.sense, 'Forward flow');
  assert.equal(grip.sample.actual, 1);
  assert.equal(grip.sample.without, 0);
  assert.equal(spring.sample.actual, Math.tanh(0.75));
  assert.equal(spring.sample.without, 0);
  assert.deepEqual(spring.cells, [0, 1]);
  assert.match(responsePanel(info, jet.key), /10 changes inherited/);
  assert.doesNotMatch(responsePanel(info, jet.key), /Direct only/);
  assert.equal(jet.sample.direct, undefined);
  const marks = [],
    arrows = [];
  responseMarks(
    {},
    b,
    jet.key,
    4,
    (p, r, t) => marks.push([p, t]),
    (...args) => arrows.push(args),
  );
  assert.deepEqual(
    marks.map(([p, t]) => [b.massPoints.findIndex(cell => cell.pos === p), t]),
    [
      [0, 'actual'],
      [1, 'sensor'],
    ],
  );
  assert.equal(arrows.length, 2);
  assert.ok(Math.abs(arrows[0][2] - Math.cos(0.75)) < 1e-12);
  d.currentFrameActionDetails.length = 2;
  assert.equal(changedCommand(b), true);
  d.rawOutputs = null;
  assert.equal(changedCommand(b), false);
  d.rawOutputs = [];
  d.currentFrameActionDetails = [];
  assert.equal(changedCommand(b), false);
  assert.equal(pinnedResponse({}, b, jet.key).sample, null);
  assert.equal(
    pinnedResponse({ buffers: [], selectedId: 9, development: { responses: info } }, b, jet.key),
    null,
  );
});

test('response classification follows the output layout and reads each current draw', () => {
  const b = specimen(),
    d = b.brain.brainNode.neuronData;
  d.temporal.received = d.temporal.weights.slice();
  d.currentFrameActionDetails.length = 2;
  const turn = d.currentFrameActionDetails[1];
  turn.sampledAction = 10;
  // A quarter-turn changes a jet even under a large residual. The same
  // residual saturates a level control after a same-width reconfiguration.
  assert.equal(changedCommand(b), true);
  assert.equal(inheritedCommand(b), true);
  const outputs = d.policyLayout.outputs.map(key => key.replace('/JET/', '/EMITTER/'));
  d.policyLayout = { ...d.policyLayout, outputs };
  assert.equal(changedCommand(b), false);
  assert.equal(inheritedCommand(b), false);
  turn.sampledAction = turn.mean;
  assert.equal(changedCommand(b), true);
  assert.equal(inheritedCommand(b), true);
});

// Use the live controller's feature plan and two observations. The final
// draw has a known residual so every comparison can be checked directly.
function mixedSpecimen(mask, mix, setWeights) {
  const body = specimen(),
    d = body.brain.brainNode.neuronData;
  const s = (d.temporal = createTemporal(d.policyLayout, { mask, mix, halfLife: 4, rate: 0.1 }));
  driveTemporal(s, d.pendingState, d.rawOutputs);
  for (const slot of s.slots) d.pendingState[slot] = 1;
  setWeights(s, d);
  d.rawOutputs = d.biasesO.map((b, i) => b + d.weightsHO[i][0] * d.hiddenState[0]);
  driveTemporal(s, d.pendingState, d.rawOutputs);
  for (const a of d.currentFrameActionDetails) {
    const residual = a.sampledAction - a.mean;
    a.mean = d.rawOutputs[a.outputIndex];
    a.sampledAction = a.mean + residual;
  }
  return body;
}

test('mixed links can cancel a turn, open a grip or change a muscle with one fixed draw', () => {
  const body = mixedSpecimen(LIGHT, 0, (s) => {
    // Two identical light changes normalize to 1 / sqrt(2) each.
    s.weights[2] = 1 / Math.sqrt(2);
    s.weights[9] = -1;
    s.weights[10] = 1;
    s.weights[11] = 1;
  });
  const nd = body.brain.brainNode.neuronData,
    before = structuredClone(nd);
  const info = inspectResponses(body);
  assert.deepEqual(structuredClone(nd), before);
  const [jet, grip, muscle] = info.rows;
  assert.equal(info.products, 1);
  assert.ok(jet.sample.change < 1e-12);
  assert.equal(jet.sample.direct, jet.sample.actual);
  assert.ok(Math.abs(jet.sample.directTurn + 0.5) < 1e-12);
  assert.ok(Math.abs(jet.sample.interaction - Math.sin(0.25)) < 1e-12);
  // The first receptor has both a direct and an opposing mixed effect.
  // Omitting only the second one leaves the direct turn in place.
  assert.equal(jet.sample.source.cell, 1);
  assert.equal(jet.sample.source.sense, 'Local light');
  assert.equal(jet.sample.source.effect, jet.sample.interaction);
  assert.equal(grip.sample.actual, 1);
  assert.equal(grip.sample.direct, 0);
  assert.equal(grip.sample.interaction, 1);
  assert.equal(muscle.sample.direct, 0);
  assert.ok(Math.abs(muscle.sample.interaction - Math.tanh(0.25)) < 1e-12);
  const html = responsePanel(info, jet.key);
  assert.match(html, /Actual.*43°.*Direct only.*72°.*Muted.*43°/);
  assert.ok(html.includes('data-response="' + grip.key + '"'));
  assert.match(html, /cell 2/);
  assert.match(responsePanel(info), /<strong>Grip 1<\/strong>/);
  nd.currentFrameActionDetails.length = 2;
  assert.match(responsePanel(inspectResponses(body)), /Direct only/);
  // The population finder still asks only whether all sensory-history
  // links together changed the sampled command. It never runs omissions.
  nd.temporal = { ...nd.temporal, get products() { throw new Error('unexpected product probe'); } };
  assert.equal(changedCommand(body), false);
});

test('the three bearings on a pinned actuator agree with the sampled decision and both omissions', () => {
  const b = mixedSpecimen(LIGHT, 0, (s) => {
    s.weights[2] = 1 / Math.sqrt(2);
    s.weights[9] = 0.5;
  });
  const [jet] = inspectResponses(b).rows;
  const arrows = [];
  responseMarks({}, b, jet.key, 4, () => {}, (...args) => arrows.push(args));
  assert.deepEqual(arrows.map((a) => a[5]), ['muted', 'direct', 'actual']);
  const { angle, turn, directTurn } = jet.sample;
  for (const [i, expected] of [angle - turn, angle - directTurn, angle].entries()) {
    assert.equal(arrows[i][2], Math.cos(expected));
    assert.equal(arrows[i][3], Math.sin(expected));
  }
});

test('recording identifies one material motor across renumbering, cooldown, loss and replacement', () => {
  const b = specimen();
  const info = inspectResponses(b);
  const [jet] = info.rows;
  const follow = followCommand(jet.label);
  const remote = { buffers: [], selectedId: b.id, development: { responses: info } };
  const initial = follow({}, b);
  assert.deepEqual(initial, follow(remote, b));
  assert.equal(initial.pin, jet.key);
  assert.equal(initial.source.cell, jet.sample.source.cell);
  assert.throws(() => followCommand('Missing')({}, b), /exact label/);
  assert.throws(() => follow({ ...remote, selectedId: b.id + 1 }, b), /Missing command detail/);
  const replacement = { ...jet, key: jet.key + '-new' };
  info.rows = [replacement, jet];
  assert.throws(() => followCommand(jet.label)(remote, b), /exact label/);
  info.rows[1] = { ...jet, label: 'Jet 2', sample: null };
  const cool = follow(remote, b);
  assert.equal(cool.label, 'Jet 2');
  assert.equal(cool.pin, jet.key);
  assert.equal(cool.sample, null);
  info.rows.pop();
  assert.equal(follow(remote, b).lost, true);
  info.rows.push(jet);
  assert.equal(follow(remote, b).lost, true);
  assert.equal(follow(remote, null).alive, false);
});

test('omitting one normalized signal recomputes even the shared gain of all mixed projections', () => {
  const body = mixedSpecimen(LOCAL_DYE, 36, (s, d) => {
    d.biasesO[0] = 0.125;
    // Pure product response. All direct weights are zero.
    s.weights[4 * s.slots.length] = 1;
  });
  const d = body.brain.brainNode.neuronData,
    s = d.temporal,
    a = d.currentFrameActionDetails[0];
  const { sample } = inspectResponses(body).rows[0];
  assert.equal(s.products.length, 8);
  assert.equal(sample.source.cell, 0);
  assert.equal(sample.source.sense, 'Local G');
  // Keep the other five normalized values exactly as observed. This seed
  // also clips the eight products jointly, even after green goes silent.
  const reduced = s.senses.slice();
  reduced[13] = 0;
  projectProducts(s.products, reduced, 6, reduced, 18);
  assert.ok(Math.abs(Math.hypot(...reduced.slice(18)) - 1) < 1e-12);
  const base = 0.375;
  assert.equal(sample.direct, sigmoid(a.sampledAction + (base - a.mean)));
  const omitted = sigmoid(a.sampledAction + (base + reduced[18] - a.mean));
  assert.equal(sample.source.effect, Math.abs(sample.actual - omitted));
  assert.ok(sample.interaction > 0.05);
  assert.equal(changedCommand(body), true);
  const grip = inspectResponses(body).rows[1];
  assert.equal(grip.sample.interaction, 0);
  assert.doesNotMatch(responsePanel(inspectResponses(body), grip.key), /Direct only/);
});

test('rules 39 transmits interaction comparisons only for the selected animal without changing its state', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 1, gpu: false, rules: 39 });
  t.after(() => w.dispose());
  for (let i = 0; i < 115; i++) w.step();
  const b = w.population.find((b) => inspectResponses(b)?.rows.some((r) => r.sample?.interaction > 0.001));
  assert.ok(b);
  const before = encodeBody(b);
  const { packet, transfer } = packView(w, b.id);
  const remote = unpackView(structuredClone(packet, { transfer }));
  assert.deepEqual(remote.development.responses, inspectResponses(b));
  assert.match(responsePanel(remote.development.responses), /Direct only/);
  for (const a of w.population) {
    assert.equal(remote.living.get(a.id).changedCommand, changedCommand(a));
    assert.equal(remote.living.get(a.id).brain?.brainNode?.neuronData?.temporal, undefined);
  }
  assert.deepEqual(encodeBody(b), before);
});

test('the finder sends one bit per body and the selected snapshot agrees with live decisions without advancing learning', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 1, gpu: false, rules: 33 });
  t.after(() => w.dispose());
  for (let i = 0; i < 115; i++) w.step();
  const hit = observeLife(w, 'response');
  assert.ok(hit.count > 0 && hit.count < w.population.length);
  const b = hit.body,
    before = encodeBody(b);
  const { packet, transfer } = packView(w, b.id);
  assert.equal(packet.counts.activities, w.population.length + 3 * Math.ceil(w.population.length / 8));
  const remote = unpackView(structuredClone(packet, { transfer }));
  assert.equal(hit.count, observeLife(remote, 'response').count);
  assert.deepEqual(remote.development.responses, inspectResponses(b));
  assert.ok(remote.development.responses.rows.some((r) => r.sample?.change >= 0.05));
  for (const a of w.population) {
    const view = remote.living.get(a.id);
    assert.equal(view.changedCommand, changedCommand(a));
    assert.equal(view.changedCommand, !!inspectResponses(a)?.rows.some((r) => r.sample?.change >= 0.05));
    assert.equal(view.brain?.brainNode?.neuronData?.temporal, undefined);
  }
  assert.deepEqual(encodeBody(b), before);
  for (const a of w.population) {
    const nd = a.brain.brainNode?.neuronData;
    if (nd) nd.currentFrameActionDetails = [];
  }
  const next = unpackView(packView(w, null, remote.buffers).packet, remote);
  assert.equal(observeLife(next, 'response').count, 0);
  assert.equal(next.development, null);
});

test('a pinned trace records a pair per observed decision and never joins missed or cooling ticks', () => {
  const b = specimen(),
    key = inspectResponses(b).rows[0].key;
  const nodes = new Map();
  const panel = {
    hidden: true,
    querySelector(k) {
      if (!nodes.has(k))
        nodes.set(k, {
          setAttribute(name, value) {
            this[name] = value;
          },
        });
      return nodes.get(k);
    },
  };
  const plot = responsePlot(panel);
  plot({ tick: 20 }, b, key);
  plot({ tick: 20 }, b, key);
  assert.equal(nodes.get('.actual').d, 'M177.00 25.00h0');
  b.brain.brainNode.neuronData.currentFrameActionDetails = [];
  plot({ tick: 21 }, b, key);
  assert.equal(nodes.get('strong').textContent, '—');
  assert.equal(nodes.get('.actual').d, 'M176.52 25.00h0');
  plot({ tick: 381 }, b, key);
  assert.equal(nodes.get('.actual').d, '');
  plot({ tick: 382 }, null, key);
  assert.equal(panel.hidden, true);
  const mixed = mixedSpecimen(LIGHT, 0, (s) => { s.weights[8] = 1; });
  const [jet] = inspectResponses(mixed).rows;
  plot({ tick: 400 }, mixed, jet.key);
  assert.equal(nodes.get('em').hidden, false);
  assert.equal(nodes.get('.direct').d, 'M177.00 25.00h0');
  assert.notEqual(nodes.get('.actual').d, nodes.get('.direct').d);
  plot({ tick: 401 }, specimen(), key);
  assert.equal(nodes.get('em').hidden, true);
  assert.equal(nodes.get('.direct').d, '');
  // New proxy per sample, same selected animal until an ID change or rewind.
  plot({ tick: 500 }, specimen(), key, 0);
  plot({ tick: 502 }, specimen(), key, 0);
  assert.equal(nodes.get('.actual').d.match(/M/g).length, 2);
  plot({ tick: 504 }, specimen(), key, 1);
  assert.equal(nodes.get('.actual').d.match(/M/g).length, 1);
  plot({ tick: 498 }, specimen(), key, 1);
  assert.equal(nodes.get('.actual').d.match(/M/g).length, 1);
  assert.deepEqual(pairedPaths([{ tick: 2, actual: 1, without: 0 }], 2), {
    actual: 'M177.00 3.00h0',
    muted: 'M177.00 47.00h0',
    direct: '',
    received: '',
    bridges: 'M177.00 3.00V47.00',
  });
});

test('dormant combinations stay separate from active links and never affect the sampled command', () => {
  const b = specimen();
  const nd = b.brain.brainNode.neuronData;
  const original = inspectResponses(b);
  nd.pendingGrowth = { temporal: {
    inputs: ['a', 'b'], groups: [[-1, 0, 1]], links: [0, 1, 0.4, 0, 2, -0.1, 2, 2, 0.1],
  }};
  const { waiting, ...after } = inspectResponses(b);
  assert.deepEqual(after, original);
  assert.deepEqual(waiting, { links: 3, mixed: 2 });
  assert.match(responsePanel({ ...after, waiting }), /3 inherited links are dormant \(2 from combined signals\)/);
  nd.temporal.weights = [];
  nd.pendingGrowth.temporal.links.length = 3;
  const silent = inspectResponses(b);
  assert.equal(silent.links, 0);
  assert.match(responsePanel(silent), /1 inherited link is dormant/);
  delete nd.pendingGrowth;
  assert.doesNotMatch(responsePanel(inspectResponses(b)), /dormant/);
});

test('received sensory weights show an inherited turn even when later learning cancels it', () => {
  const body = specimen(), d = body.brain.brainNode.neuronData;
  d.temporal.received = Float64Array.from(d.temporal.weights);
  d.temporal.weights.fill(0);
  d.currentFrameActionDetails = d.currentFrameActionDetails.slice(0, 2);
  d.currentFrameActionDetails[1].mean = d.rawOutputs[2] = 0;
  d.currentFrameActionDetails[1].sampledAction = 0.25;
  const before = structuredClone(body);
  const info = inspectResponses(body);
  const row = info.rows[0];
  assert.equal(info.retained, 3);
  assert.equal(row.sample.actual, row.sample.without);
  assert.equal(row.sample.received, row.sample.actual);
  assert.equal(row.sample.receivedTurn, -Math.PI / 2);
  assert.ok(Math.abs(row.sample.receivedShift - Math.SQRT1_2) < 1e-12);
  assert.equal(row.sample.lifetimeShift, row.sample.receivedShift);
  assert.equal(changedCommand(body), false);
  assert.equal(observeLife({ population: [body], tick: 80 }, 'received').count, 1);
  assert.match(responsePanel(info), /Inherited.*133°/s);
  const arrows = [];
  responseMarks({}, body, row.key, 1, () => {}, (...args) => arrows.push(args));
  assert.deepEqual(arrows.map(a => a.at(-1)), ['muted', 'received', 'actual']);
  assert.deepEqual(before, body);
});

test('the inherited response finder and paired inspector agree before and after a buffer is reused', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 1, gpu: false, rules: 45 });
  t.after(() => w.dispose());
  for (let i = 0; i < 600; i++) w.step();
  const hit = observeLife(w, 'received');
  assert.ok(hit.count > 0 && hit.count < w.population.length);
  const b = hit.body, before = encodeBody(b);
  const { packet, transfer } = packView(w, b.id);
  const n = w.population.length;
  assert.equal(packet.counts.activities, n + 8 * Math.ceil(n / 8));
  const remote = unpackView(structuredClone(packet, { transfer }));
  assert.equal(hit.count, observeLife(remote, 'received').count);
  assert.deepEqual(remote.development.responses, inspectResponses(b));
  assert.ok(remote.development.responses.rows.some((r) => r.sample?.receivedShift >= 0.05));
  for (const a of w.population) {
    const view = remote.living.get(a.id);
    assert.equal(view.inheritedCommand, inheritedCommand(a));
    assert.equal(view.inheritedCommand, !!inspectResponses(a)?.rows.some((r) => r.sample?.receivedShift >= 0.05));
    assert.equal(view.brain?.brainNode?.neuronData?.temporal, undefined);
  }
  assert.deepEqual(encodeBody(b), before);
  for (const a of w.population) {
    const nd = a.brain.brainNode?.neuronData;
    if (nd) nd.currentFrameActionDetails = [];
  }
  assert.equal(observeLife(unpackView(packView(w, null, remote.buffers).packet, remote), 'received').count, 0);
});

test('a direction alone cannot turn an idle jet, but a prior projection can supply thrust', () => {
  const body = specimen(), d = body.brain.brainNode.neuronData;
  d.restingThrust = true;
  d.currentFrameActionDetails.length = 2;
  d.currentFrameActionDetails[0].sampledAction = -0.25;
  d.temporal.received = Float64Array.from(d.temporal.weights);
  assert.equal(changedCommand(body), false);
  assert.equal(inheritedCommand(body), false);
  const idle = inspectResponses(body);
  assert.equal(idle.rows[0].sample.change, 0);
  assert.doesNotMatch(responsePanel(idle), /°/);
  d.temporal.received[1] = 0.75;
  const info = inspectResponses(body), row = info.rows[0];
  assert.equal(inheritedCommand(body), true);
  assert.equal(row.sample.without, 0);
  assert.equal(row.sample.actual, 0);
  assert.equal(row.sample.received, Math.tanh(0.5));
  assert.equal(row.sample.receivedShift, row.sample.received);
  const arrows = [];
  responseMarks({}, body, row.key, 1, () => {}, (...args) => arrows.push(args.at(-1)));
  assert.deepEqual(arrows, ['received']);
  assert.deepEqual(followCommand(row.label)({}, body).sample, row.sample);
});

test('a mixed cue can cancel direct thrust without changing the fully muted decision', () => {
  const body = mixedSpecimen(LIGHT, 0, (s) => {
    s.weights[0] = 1 / Math.sqrt(2);
    s.weights[8] = -1;
  });
  const d = body.brain.brainNode.neuronData;
  d.restingThrust = true;
  d.currentFrameActionDetails.length = 2;
  d.currentFrameActionDetails[0].sampledAction -= 0.125;
  const { sample } = inspectResponses(body).rows[0];
  assert.equal(sample.without, 0);
  assert.equal(sample.actual, 0);
  assert.ok(Math.abs(sample.direct - Math.tanh(0.375)) < 1e-12);
  assert.equal(sample.interaction, sample.direct);
  assert.equal(changedCommand(body), false);
});

test('two families drive opposite turns that disappear when muted together', () => {
  const b = mixedSpecimen(LOCAL_DYE | LIGHT, undefined, (s,nd) => {
    for (const [j,i] of s.slots.entries()) {
      const key = nd.policyLayout.inputs[i];
      if (key.endsWith('Local R')) s.weights[s.slots.length+j] = Math.SQRT2;
      if (key.endsWith('Local light')) s.weights[s.slots.length+j] = -Math.SQRT2;
    }
  });
  const before = structuredClone(b);
  const info = inspectResponses(b);
  const jet = info.rows[0].sample;
  assert.deepEqual(info.families, ['Local pigment','Light']);
  assert.equal(jet.change,0);
  assert.deepEqual(jet.omissions.map(r => r.value),[.5,.5]);
  assert.ok(Math.abs(jet.omissions[0].turn-1) < 1e-12);
  assert.ok(Math.abs(jet.omissions[1].turn+1) < 1e-12);
  for (const o of jet.omissions) assert.ok(Math.abs(o.shift - Math.sin(.5)) < 1e-12);
  assert.deepEqual(structuredClone(b),before);
  const panel = responsePanel(info);
  assert.match(panel, /Mute one history group at a time/);
  assert.match(panel, /<strong>Jet 1<\/strong>/);
  assert.match(panel, /346°/);
  assert.match(panel, /100°/);
});

test('family omissions recompute products and keep other sensor amplitudes fixed', () => {
  const b = mixedSpecimen(LOCAL_DYE | LIGHT, 36, s => {
    s.weights.fill(.125,4*s.slots.length);
  });
  const nd = b.brain.brainNode.neuronData, s = nd.temporal;
  const original = structuredClone(b);
  const {sample} = inspectResponses(b).rows[0];
  for (const [i,omission] of sample.omissions.entries()) {
    const reduced = s.senses.slice(), n = s.slots.length;
    for (const [j,slot] of s.slots.entries()) {
      const isLight=nd.policyLayout.inputs[slot].endsWith('Local light');
      if (isLight===!!i) reduced[2*n+j]=0;
    }
    const products = new Float64Array(s.products.length);
    projectProducts(s.products,reduced,n,products,0);
    const drive = products.reduce((sum,x)=>sum+.125*x,0);
    assert.ok(Math.abs(omission.value-sigmoid(drive))<1e-12);
    assert.ok(Math.abs(sample.angle-omission.turn-(.75+drive))<1e-12);
  }
  assert.notEqual(sample.omissions[0].value,sample.omissions[1].value);
  assert.deepEqual(structuredClone(b),original);
});
