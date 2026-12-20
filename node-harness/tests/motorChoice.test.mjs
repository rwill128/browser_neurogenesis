import assert from 'node:assert/strict';
import test from 'node:test';
import { sigmoid } from '../../sim-server/public/full-sim/js/utils.js';
import { motorKeys, motorNoise } from '../../sim-server/public/full-sim/js/engine/motorNoise.mjs';
import {
  withinThirty,
  motorChoice,
  retainMotorChoices,
  choicePanel,
} from '../../sim-server/public/observatory/motorChoice.mjs';
import { inspectMotors, motorPanel } from '../../sim-server/public/observatory/motorView.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackRecording, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { encodeBody } from '../../sim-server/public/observatory/specimens.mjs';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, a + ' vs ' + b);
const sigma = (x) => Math.exp(Math.max(-3, Math.min(1, x))) + 1e-6;

function fixture() {
  const point = { nodeType: 5, policyOrigin: 'locus/101/0' };
  const outputs = [0, 1, 2, 3].map((i) => point.policyOrigin + '/5/SWIMMER/' + i);
  const hiddenState = [0.75, -0.5];
  const temporal = {
    slots: [0, 1],
    products: [0],
    weights: [1, -1, 0.25, 1.5, 0.125, -0.5],
    senses: [0, 0, 0, 0, 2, 1, -2],
  };
  // Direct and mixed offsets for effort and direction are +0.75 and +3.
  const innatePolicy = {
    weightsHO: [
      [2, 0.5],
      [8, 0],
      [1, 2],
      [0, 10],
    ],
    biasesO: [0.5, 0, -1, 0],
  };
  const rawOutputs = [2.5, 6, 1.75, -5];
  const currentFrameActionDetails = [0, 2].map((i, j) => {
    const mean = rawOutputs[i],
      stdDev = sigma(rawOutputs[i + 1]);
    return { outputIndex: i, mean, stdDev, sampledAction: mean + [0.5, -1.25][j] * stdDev };
  });
  const nd = {
    policyLayout: { outputs },
    hiddenState,
    temporal,
    innatePolicy,
    rawOutputs,
    pendingState: true,
    currentFrameActionDetails,
  };
  const brainNode = { neuronData: nd };
  const body = { brain: { brainNode, heading: -0.2 }, massPoints: [brainNode, point] };
  point.currentExertionLevel = sigmoid(currentFrameActionDetails[0].sampledAction);
  point.swimmerActuation = { angle: currentFrameActionDetails[1].sampledAction + body.brain.heading };
  return { body, point, nd };
}

test('the genetic projection keeps hidden activity, both sensory paths and the same standardized draw', () => {
  const { body, point, nd } = fixture();
  const live = point.swimmerActuation.angle;
  assert.deepEqual(motorChoice(body, point), [point.currentExertionLevel, live, live]);
  nd.innatePolicy.biasesO = [-0.5, -7, -0.25, 7];
  const prior = structuredClone(body);
  const choice = motorChoice(body, point);
  close(choice[0], sigmoid(1.5 + 0.5 * sigma(-1)));
  close(choice[1], 2.5 - 1.25 * sigma(2) - 0.2);
  assert.equal(choice[2], live);
  assert.deepEqual(body, prior);
  retainMotorChoices(body);
  nd.innatePolicy = null;
  assert.deepEqual(inspectMotors(body)[0].choice, choice);
  assert.equal(motorChoice(body, point), undefined);
});

test('a held, ambiguous, stale or incomplete decision cannot be a fresh pair', () => {
  for (const edit of [
    (n) => (n.currentFrameActionDetails = []),
    (n) => n.currentFrameActionDetails.splice(1),
    (n) => n.currentFrameActionDetails.push(n.currentFrameActionDetails[1]),
    (n) => n.currentFrameActionDetails.unshift(n.currentFrameActionDetails[1]),
    (n) => (n.rawOutputs = null),
    (n) => (n.pendingState = null),
    (n) => n.rawOutputs[0]++,
    (n) => (n.rawOutputs[3] = 0),
    (n) => (n.policyLayout.outputs[2] = 'other/5/SWIMMER/2'),
    (n) => n.policyLayout.outputs.push(...n.policyLayout.outputs),
    (n) => (n.innatePolicy.weightsHO[1] = []),
    (n) => (n.innatePolicy.biasesO[2] = NaN),
    (_, p) => (p.currentExertionLevel = 0.5),
    (_, p) => p.swimmerActuation.angle++,
    (_, p, b) => b.massPoints.shift(),
  ]) {
    const { body, point, nd } = fixture();
    edit(nd, point, body);
    assert.equal(motorChoice(body, point), null, edit.toString());
  }
  const { body, nd } = fixture();
  nd.rawOutputs = null;
  retainMotorChoices(body);
  nd.innatePolicy = null;
  assert.equal(inspectMotors(body)[0].choice, null);
});

test('motor plot uses the shortest turn across zero and tolerates older recordings', () => {
  const row = { command: 0.16, choice: [0.175, (10.7 * Math.PI) / 180, (-2.5 * Math.PI) / 180] };
  const html = choicePanel(row);
  assert.match(html, /357.5°/);
  assert.match(html, /Turn -13.2°/);
  assert.match(html, /opposite/);
  assert.match(choicePanel({ ...row, jet: true }), /jet aims/);
  assert.match(choicePanel({ ...row, choice: null }), /No fresh/);
  assert.match(choicePanel({ ...row, choice: [0, NaN] }), /No fresh/);
  assert.equal(choicePanel({ command: 0.17 }), '');
});

test('real jet and swimmer projections agree with the original motor noise stream in live and recorded views', async (t) => {
  const w = await createBasin({ gpu: false, seed: 7319, rules: 55 });
  t.after(() => w.dispose());
  const types = new Set();
  for (let tick = 0; tick < 50 && types.size < 2; tick++) {
    w.step();
    for (const b of w.population) {
      const n = b.brain.brainNode?.neuronData;
      if (!n?.innatePolicy) continue;
      const before = encodeBody(b);
      const rows = inspectMotors(b);
      for (const row of rows) {
        if (!row.choice || types.has(row.jet)) continue;
        const keys = n.policyLayout.outputs;
        const p = b.massPoints[row.index];
        const i = keys.indexOf(p.policyOrigin + (row.jet ? '/7/JET/0' : '/5/SWIMMER/0'));
        assert.ok(i >= 0);
        // Recompute from the seed, without reading any stored sampled action.
        const core = (k) =>
          n.innatePolicy.weightsHO[k].reduce((s, v, h) => s + v * n.hiddenState[h], 0) +
          n.innatePolicy.biasesO[k];
        function project(k) {
          const s = n.temporal,
            count = s?.slots.length ?? 0,
            extra = s?.products?.length ?? 0;
          let direct = 0,
            mixed = 0;
          for (let j = 0; j < count; j++) direct += s.weights[(count * k) / 2 + j] * s.senses[2 * count + j];
          for (let j = 0; j < extra; j++)
            mixed += s.weights[(keys.length / 2) * count + (extra * k) / 2 + j] * s.senses[3 * count + j];
          const z = motorNoise(w.seed, b.id, b.absoluteAgeTicks - 1, motorKeys(keys)[k / 2]);
          return core(k) + direct + mixed + z * sigma(core(k + 1));
        }
        close(row.choice[0], sigmoid(project(i)));
        close(row.choice[1], project(i + 2) + b.brain.heading);
        assert.equal(row.choice[2], row.jet ? p.jetData.currentAngle : p.swimmerActuation.angle);
        const { packet } = packView(w, b.id);
        for (const view of [unpackView(packet), unpackRecording(packet)]) {
          assert.deepEqual(view.development.motors, rows);
          assert.match(motorPanel(view.development.motors, row.key), /Genetic weights/);
        }
        assert.deepEqual(encodeBody(b), before);
        types.add(row.jet);
      }
      if (types.size === 2) break;
    }
  }
  assert.equal(types.size, 2);
});

test('a same-draw genetic comparison crosses zero with a different motor variance', () => {
  const { body, point, nd } = fixture();
  nd.restingThrust = true;
  point.currentExertionLevel = Math.tanh(nd.currentFrameActionDetails[0].sampledAction);
  // The new reference has mean -0.5 and the same +0.5 standard-normal draw.
  // Holding the additive residual instead would produce the wrong sign.
  nd.innatePolicy.biasesO = [-2.5, -7, -0.25, 7];
  const choice = motorChoice(body, point);
  assert.equal(choice[0], 0);
  const html = choicePanel({ choice, command: point.currentExertionLevel });
  assert.match(html, /Idle/);
  assert.doesNotMatch(html, /Turn /);
  nd.innatePolicy.biasesO[0] = -1.5;
  close(motorChoice(body, point)[0], Math.tanh(0.5 + 0.5 * sigma(-1)));
});

test('resting odds use each final motor distribution before the draw and survive recording', () => {
  const { body, point, nd } = fixture();
  nd.restingThrust = true;
  const action = nd.currentFrameActionDetails[0];
  // Zero the reference mean, retain its scale, then switch only the draw.
  nd.innatePolicy.biasesO[0] -= action.mean;
  action.sampledAction = -1;
  point.currentExertionLevel = 0;
  const choice = motorChoice(body, point);
  assert.equal(choice.length, 5);
  assert.equal(choice[3], .5);
  assert.ok(choice[4] > .17 && choice[4] < .19);
  assert.equal(choice[0], 0);
  action.sampledAction = 3;
  point.currentExertionLevel = Math.tanh(3);
  assert.deepEqual(motorChoice(body, point).slice(3), choice.slice(3));
  retainMotorChoices(body);
  nd.innatePolicy = null;
  const row = inspectMotors(body)[0];
  assert.deepEqual(row.choice.slice(3), choice.slice(3));
  assert.match(choicePanel(row), /Chance of zero effort/);
  assert.match(choicePanel(row), /50\.0%/);
  for (const values of [choice.slice(0, 3), choice.slice(0, 4), [...choice.slice(0, 3), 1.2, 0],
    [...choice.slice(0, 3), NaN, .5], [...choice.slice(0, 3), .2, undefined]]) {
    assert.doesNotMatch(choicePanel({ ...row, choice: values }), /Chance of zero effort/);
  }
});

test('the directional display integrates a wrapped arc and follows a fresh active sample through review', () => {
  // Independent Fourier series for the integral of the wrapped density.
  for (const s of [Math.exp(-3)+1e-6,.1,.5,1,2,Math.E+1e-6]) {
    let mass=1/6;
    for(let k=1;k<=240;k++) mass+= 2/Math.PI*Math.exp(-k*k*s*s/2)*Math.sin(k*Math.PI/6)/k;
    assert.ok(Math.abs(withinThirty(s)-mass)<2e-14);
  }
  const {body,point,nd}=fixture();
  nd.restingThrust=true;
  point.currentExertionLevel=Math.tanh(nd.currentFrameActionDetails[0].sampledAction);
  const row=inspectMotors(body)[0];
  assert.equal(row.direction.mean,nd.currentFrameActionDetails[1].mean+body.brain.heading);
  assert.equal(row.direction.sigma,nd.currentFrameActionDetails[1].stdDev);
  assert.match(choicePanel(row),/within ±30°/);
  for (const direction of [null,{}, {mean:0,sigma:1e12}, {mean:'<svg>',sigma:1}, {mean:0,sigma:'1'}])
    assert.doesNotMatch(choicePanel({...row,direction}),/direction-spread/);
  assert.doesNotMatch(choicePanel({...row,command:0}),/Issued direction/);
  retainMotorChoices(body);
  nd.innatePolicy=null;
  const captured=inspectMotors(body)[0];
  assert.deepEqual(captured,row);
  captured.direction.sigma=-1;
  assert.deepEqual(inspectMotors(body)[0],row);
});
