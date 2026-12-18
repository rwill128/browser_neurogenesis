import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { changedCommand, inspectResponses } from '../../sim-server/public/observatory/responses.mjs';
import {
  pinnedResponse,
  pairedPaths,
  responsePanel,
  responseMarks,
  responsePlot,
} from '../../sim-server/public/observatory/responseView.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { ORGAN_LABELS } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';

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
  assert.deepEqual(pairedPaths([{ tick: 2, actual: 1, without: 0 }], 2), {
    actual: 'M177.00 3.00h0',
    muted: 'M177.00 47.00h0',
    bridges: 'M177.00 3.00V47.00',
  });
});
