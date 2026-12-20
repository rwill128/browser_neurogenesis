#!/usr/bin/env node
// Controlled direction learning, detached from swimming physics. A single
// sensor carries an independent sign each tick. The favorable axis is random
// per seed and unknown to the brain. No travel, food or fitness is measured.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import config from '../sim-server/public/full-sim/js/config.js';
import { Brain } from '../sim-server/public/full-sim/js/classes/Brain.js';
import { NodeType as N, RLRewardStrategy } from '../sim-server/public/full-sim/js/classes/constants.js';
import { STANDARD_DISCOUNT } from '../sim-server/public/full-sim/js/classes/creditTime.mjs';
import { DIRECTION_SCORE_RULES, directionConcentration } from '../sim-server/public/full-sim/js/classes/directionScore.mjs';
import { idleChance } from '../sim-server/public/full-sim/js/classes/motorScore.mjs';
import { mulberry32 } from '../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { previewOutputs } from '../sim-server/public/observatory/foodBearing.mjs';

const stream = (id, lane) => mulberry32(Math.imul(id+1, 0x9e3779b1) ^ Math.imul(lane, 0x85ebca6b));
const sign = rng => rng() < .5 ? -1 : 1;
const sigma = raw => Math.exp(Math.max(-3, Math.min(1,raw))) + 1e-6;
const previous = 122, current = DIRECTION_SCORE_RULES;

// The effort and angle have independent Gaussian draws. Idle strokes
// pay zero. Integrate over both draws, including all turns of the angle.
export function expectedDirection(output, cue, axis) {
  const active = 1 - idleChance(output[0],sigma(output[1]));
  return active * directionConcentration(sigma(output[3])) * cue * Math.cos(output[2] - axis);
}

function fixture(id, scale) {
  const motor = { nodeType:N.SWIMMER, policyOrigin:'locus/1/0' };
  const core = { nodeType:N.NEURON, policyOrigin:'locus/1/1', neuronData:{ hiddenLayerSize:12 } };
  const body = {
    id, absoluteAgeTicks:0, creatureEnergy:2e6, currentMaxEnergy:4e6,
    massPoints:[motor,core], springs:[{p1:motor,p2:core}],
    numSwimmerNodes:1, numEyeNodes:0, numJetNodes:0, numEmitterNodes:0,
    numAttractorNodes:0, numRepulsorNodes:0, numPotentialGrabberNodes:0,
    rewardStrategy:RLRewardStrategy.ENERGY_CHANGE,
    temporalGene:{mask:0, halfLife:4, rate:.12, creditDecay:STANDARD_DISCOUNT, anticipation:1},
    _shouldEvaluatePointActuation() { return this.enabled; },
  };
  const brain = body.brain = withRandomSource(stream(id,1), () => new Brain(body));
  const d = brain.brainNode.neuronData;
  assert.ok(d.restingThrust && !d.localMemory && !d.temporal.weights.length);
  assert.ok(d.policyLayout.outputs[2].endsWith('/SWIMMER/2'));
  // Start with an active motor and a known angular spread, independent of
  // the cue. All outputs, including effort and both scales, remain trainable.
  for (const i of [0,1,3]) d.weightsHO[i].fill(0);
  d.biasesO[0] = 1;
  d.biasesO[1] = Math.log(.2 - 1e-6);
  d.biasesO[3] = Math.log(scale - 1e-6);
  const slot = d.policyLayout.inputs.findIndex(s => s.startsWith('vx/'));
  assert.ok(slot >= 0);
  const inputs = {};
  for (const cue of [-1,0,1]) {
    const input = Array(d.inputVectorSize).fill(0);
    input[slot] = cue;
    inputs[cue] = input;
  }
  brain.heading = 0;
  brain._gatherBrainInputs = () => inputs[body.cue];
  return { brain, body, motor, inputs, d };
}

// Fresh held-out histories start at rest. Evaluate both signs from each
// same pre-choice state, advancing memory with just one randomly chosen sign.
function evaluate({d, inputs}, axis, id, held) {
  const rng = stream(id,5);
  const shadow = { ...d, hiddenState:Array(d.hiddenLayerSize).fill(0), temporal:null };
  const brain = { brainNode:{neuronData:shadow} };
  let reward = 0, spread = 0, active = 0;
  for (let i=0; i<held; i++) {
    const cue = sign(rng);
    const other = previewOutputs(shadow,inputs[-cue]);
    Brain.prototype._propagateBrainOutputs.call(brain,inputs[cue]);
    reward += expectedDirection(other,-cue,axis);
    reward += expectedDirection(shadow.rawOutputs,cue,axis);
    for (const output of [other,shadow.rawOutputs]) {
      spread += sigma(output[3]);
      active += 1 - idleChance(output[0],sigma(output[1]));
    }
  }
  return { reward:reward/(2*held), spread:spread/(2*held), active:active/(2*held) };
}

function trial(id, scale, rules, sham, ticks, held) {
  config.EVOLUTION_RULES = rules;
  const actor = fixture(id,scale), { brain, body, d, motor } = actor;
  const axis = stream(id,2)()*2*Math.PI, cues = stream(id,3), control = stream(id,4);
  const initial = evaluate(actor,axis,id,held);
  assert.ok(Math.abs(initial.spread-scale)<1e-8);
  let sampled = 0;
  for (let t=0; t<=ticks; t++) {
    body.absoluteAgeTicks = t; // Motor noise is keyed by subject, port and age.
    body.enabled = t<ticks;
    body.cue = body.enabled ? sign(cues) : 0;
    brain.process(1/60,null,null,null);
    if (!body.enabled) break; // Settle the final reward without another draw.
    const { angle, magnitude } = motor.swimmerActuation;
    const alignment = magnitude > 0 ? body.cue * Math.cos(angle-axis) : 0;
    sampled += alignment;
    // Same challenge and exploration streams. Under the control the
    // conditional mean payoff is zero for every cue and sampled direction.
    body.creatureEnergy += sham ? sign(control)*alignment : alignment;
  }
  assert.equal(d.experienceBuffer.length,0);
  assert.equal(d.expectation.count,ticks);
  const final = evaluate(actor,axis,id,held);
  return { before:initial.reward, after:final.reward, sampled:sampled/ticks,
    spread:final.spread, active:final.active, updates:d.learningUpdates };
}

function estimate(values) {
  const n = values.length;
  const mean = values.reduce((s,x) => s+x,0)/n;
  return { mean, se:Math.sqrt(values.reduce((s,x) => s+(x-mean)**2,0)/(n*(n-1))) };
}

export function runDirectionLearning({ start=400, seeds=128, ticks=1200, held=64, json=false }={}) {
  assert.ok([start,seeds,ticks,held].every(Number.isSafeInteger) && start>=0 && seeds>=2 &&
    start+seeds<=2**32 && ticks>0 && ticks<=1e6 && ticks%config.TRAINING_INTERVAL_FRAMES===0 &&
    held>0 && held<=1e6, 'Use two or more seeds and a whole number of training windows');
  const settings = { EVOLUTION_RULES:previous, RECURRENT_LEARNING:true, TRANSMIT_LEARNING:true,
    NUMERIC_POLICY_INPUTS:true, SENSORY_CONTROL:true, CONTRACTILE_SPRINGS:false, EXPLORATION_SEED:1321,
    MAX_SWIMMER_OUTPUT_MAGNITUDE:6, LEARNING_RATE:.01, DISCOUNT_FACTOR_GAMMA:STANDARD_DISCOUNT };
  const prior = { ...config };
  try {
    Object.assign(config,settings);
    const results = [1,2.4].map(scale => {
      const rows = Array.from({length:seeds},(_,i)=>{
        const id = start+i;
        const row = { id };
        for (const rules of [previous,current]) {
          const live = trial(id,scale,rules,false,ticks,held);
          const control = trial(id,scale,rules,true,ticks,held);
          assert.equal(live.before,control.before);
          row[rules] = { ...live, gain:live.after-live.before, control:control.after,
            overControl:live.after-control.after };
        }
        assert.equal(row[current].before,row[previous].before);
        return row;
      });
      const summaries = {};
      for (const rules of [previous,current]) {
        summaries[rules] = Object.fromEntries(Object.keys(rows[0][rules]).map(k=>
          [k,estimate(rows.map(r=>r[rules][k]))]));
      }
      const delta = key => estimate(rows.map(r=>r[current][key]-r[previous][key]));
      return { initialSigma:scale, summaries, paired:{ after:delta('after'), control:delta('control'),
        overControl:delta('overControl'), wins:rows.filter(r=>r[current].after>r[previous].after).length,
        ties:rows.filter(r=>r[current].after===r[previous].after).length }, ...(json && {rows}) };
    });
    return {start,seeds,ticks,held,previous,current,results};
  } finally {
    for (const key of Object.keys(settings)) if (!Object.hasOwn(prior,key)) delete config[key];
    Object.assign(config,prior);
  }
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const numeric = ['start','seeds','ticks','held'];
  const { values } = parseArgs({ options:{ json:{type:'boolean'},
    ...Object.fromEntries(numeric.map(key=>[key,{type:'string'}])) } });
  for (const k of numeric) if (values[k] !== undefined) values[k] = Number(values[k]);
  console.log(JSON.stringify(runDirectionLearning(values),null,2));
}
