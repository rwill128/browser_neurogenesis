import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { FRINGE_RULES } from '../../sim-server/public/full-sim/js/classes/mouthFringe.mjs';
import { expectationPanel, inspectExpectation } from '../../sim-server/public/observatory/expectationView.mjs';
import { packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const reading = (label, value) => label + ' ' + value;
const render = (nd, rules = FRINGE_RULES) => expectationPanel(nd, rules, reading, .5);
const sample = () => ({
  lastForecast: -.5, lastReward: -.25,
  expectation: {
    count: 9, last: -.375, base2: 81, error2: 36, pending: 99,
    fringe: {
      signal: 0, before: -.375, samples: 2, error2: 144, reach: .4, pendingSignal: 1,
      recent: { at: 3, signal: .75, before: -.375, predicted: 1.5, weighted: .75, reward: 3, paid: 4.5 },
    },
  },
});

test('a past mouth reading keeps its own estimates, observed feedback and gross payment through quiet samples', () => {
  const nd = sample(), live = render(nd);
  const [signal, now] = live.split('<h3>Energy feedback');
  assert.match(signal, /6 samples ago/);
  assert.match(signal, /Fringe only · 75\.0%/);
  assert.match(signal, /Without signal.*?−0\.375.*?With signal.*?\+1\.500.*?Actual feedback.*?\+3\.000/s);
  assert.match(signal, /Blended estimate \+0\.750/);
  assert.match(signal, /Gross loose food · all mouths \+4\.500/);
  assert.match(signal, /2 of 9 samples with signal/);
  assert.match(signal, /Fringe reach · 40\.0% of mouth radius/);
  assert.match(now, /Observed.*?−0\.250/s);
  assert.match(now, /RMS error over 9 ticks.*Prior mean 3\.000 · Learned 2\.000.*Without mouth signal 4\.000/);
  const snapshot = inspectExpectation(nd, FRINGE_RULES);
  assert.doesNotMatch(JSON.stringify(snapshot), /pending/);
  nd.expectation.fringe.recent.paid = 0;
  nd.expectation.fringe.reach = 1;
  assert.equal(render({ ...nd, expectation: snapshot }), live);
});

test('touch can precede zero loose intake and positive feedback, and a near touch stays distinct', () => {
  const nd = sample(), e = nd.expectation, f = e.fringe;
  f.signal = 1;
  Object.assign(f.recent, { at: e.count, signal: 1, before: f.before, predicted: e.last, reward: nd.lastReward = .75, paid: 0 });
  delete f.recent.weighted;
  const chart = render(nd).split('<h3>Energy feedback')[0];
  assert.match(chart, /Last settled tick/);
  assert.match(chart, /Touch · 100%/);
  assert.match(chart, /Actual feedback.*?\+0\.750/s);
  assert.match(chart, /Gross loose food · all mouths 0\.000/);
  assert.doesNotMatch(chart, /Blended estimate/);
  // A matched replay may have withheld the extra term from training.
  f.recent.weighted = -.125;
  assert.equal(render(nd).match(/Blended estimate −0\.125/g).length, 2);
  assert.match(render(nd), /Observed − blended \+0\.875/);
  f.signal = f.recent.signal = .999999;
  assert.match(render(nd), /Fringe only · &gt;99.9%/);
});

test('absent and inconsistent mouth records fall back to the existing forecast without repurposing current readings', () => {
  const nd = sample(), f = nd.expectation.fringe;
  const plain = sample();
  delete plain.expectation.fringe;
  assert.equal(render(nd, FRINGE_RULES - 1), render(plain));
  assert.deepEqual(inspectExpectation(nd, FRINGE_RULES - 1), inspectExpectation(plain, FRINGE_RULES));
  for (const bad of [{ paid: null }, { paid: -1 }, { at: 9 }, { at: 10 }, { at: 1 }, { signal: 0 },
    { signal: 1.2 }, { before: NaN }, { predicted: Infinity }, { reward: '<script>' }]) {
    const copy = sample();
    Object.assign(copy.expectation.fringe.recent, bad);
    assert.equal(render(copy), render(plain));
  }
  delete f.recent;
  assert.equal(render(nd), render(plain));
  f.samples = 0;
  assert.match(render(nd), /No mouth signal in settled choices yet/);
});

test('two actual meals settle separately and backward seeks clear a later reading', async t => {
  const w = await createBasin({ rules: FRINGE_RULES, seed: 11, scale: 1, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  const b = w.population.find(b => b.brain?.brainNode?.neuronData?.outputVectorSize &&
    b.massPoints.some(p => p.nodeType === NodeType.EATER));
  const mouth = b.massPoints.find(p => p.nodeType === NodeType.EATER);
  const nd = b.brain.brainNode.neuronData;
  const place = () => Object.assign(w.state.particles.find(p => !p.isEaten && p.life > 0).pos,
    { x: mouth.pos.x, y: mouth.pos.y });
  place();
  w.step();
  const before = packView(w, b.id).packet;
  assert.equal(before.detail.neural.expectation.fringe.recent, undefined);
  w.step();
  const first = packView(w, b.id).packet;
  const one = first.detail.neural.expectation.fringe.recent;
  assert.ok(one.paid > 0);
  assert.equal(one.before, one.predicted);
  place();
  w.step();
  w.step();
  const { packet } = packView(w, b.id);
  const expected = render(nd);
  const data = JSON.parse(JSON.stringify(packet.detail.neural.expectation));
  assert.deepEqual(Object.keys(data.fringe).sort(), ['before', 'error2', 'reach', 'recent', 'samples', 'signal']);
  assert.deepEqual(Object.keys(data.fringe.recent).sort(), ['at','before','paid','predicted','reward','signal','weighted']);
  assert.equal(data.fringe.samples, 2);
  assert.ok(data.fringe.recent.predicted > data.fringe.recent.before);
  assert.notEqual(data.fringe.recent, nd.expectation.fringe.recent);
  assert.match(expected, /id="mouthForecast"/);
  assert.match(expected, /Touch · 100%/);
  w.step();
  assert.match(render(nd), /1 sample ago/);
  assert.deepEqual(packet.detail.neural.expectation, data);
  const view = unpackDisplay(packet);
  const read = v => v.living.get(b.id).brain.brainNode.neuronData;
  assert.equal(render(read(view)), expected);
  assert.deepEqual(read(unpackDisplay(first, view)).expectation.fringe.recent, one);
  assert.doesNotMatch(render(read(unpackDisplay(before, view))), /id="mouthForecast"|Gross loose food|Last mouth signal/);
});
