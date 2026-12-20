// Compare the current aperture with an omnidirectional eye at the same decision.
// Neither ray replay changes exposure, memory, the sampled actions or the world.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { readWorld } from './run-world.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { compareThrust, previewOutputs } from '../sim-server/public/observatory/foodBearing.mjs';
import config from '../sim-server/public/full-sim/js/config.js';
import { NodeType, EyeTargetType } from '../sim-server/public/full-sim/js/classes/constants.js';
import { DIRECTIONAL_RULES } from '../sim-server/public/full-sim/js/classes/receptorGenes.mjs';
import { receptorGain } from '../sim-server/public/full-sim/js/classes/photoreceptor.mjs';
import { seamSight } from '../sim-server/public/full-sim/js/classes/periodicSenses.mjs';
import { writeImage } from '../sim-server/public/full-sim/js/classes/bodyMap.mjs';
import { ORGAN_INPUTS, sampleOrganSenses } from '../sim-server/public/full-sim/js/classes/organSenses.mjs';

const isEye = p => p.nodeType === NodeType.EYE;
const isFood = p => p.eyeTargetType === EyeTargetType.PARTICLE;
const kind = p => !p.seesTarget ? 'blank' : !isFood(p) ? 'cell' : p.eyeSeedCoat >= 0 ? 'seed' : 'loose';
const isMotor = key => key.endsWith('/JET/0') || key.endsWith('/SWIMMER/0');

// Use the engine's full periodic search, including the live seed index. Both
// projections start with the pigment already adapted by this tick's real scan.
function scan(body, eye, fluid, omni) {
  const p = {
    pos: eye.pos, eyeTargetType: eye.eyeTargetType, senescenceScale: eye.senescenceScale,
    pigmentReady: eye.pigmentReady, eyeAxisX: omni ? 0 : eye.eyeAxisX, eyeAxisY: omni ? 0 : eye.eyeAxisY,
    seesTarget: false, nearestTargetMagnitude: 0, nearestTargetDirection: 0,
    eyeDyeIndex: -1, eyeTransmission: 0, eyeSeedCoat: -1,
  };
  if ((config.globalLightMultiplier ?? 1) > 0)
    seamSight(body, p, isFood(eye), config, fluid, body.lightField, receptorGain(body.surfaceGenes.sensitivity));
  return p;
}

// Do not gather the whole brain twice. Gathering advances the material heading
// and energy history. Settlement can already have changed the energy reference.
function writeEye(out, brain, fluid, center, i, p, core, image) {
  const { heading, softBody: body } = brain;
  let angle = p.nearestTargetDirection - heading;
  if (angle >= Math.PI) angle -= 2 * Math.PI;
  else if (angle < -Math.PI) angle += 2 * Math.PI;
  const signal = p.eyeTransmission;
  out[core] = signal;
  out[core + 1] = signal * p.nearestTargetMagnitude;
  out[core + 2] = signal ? signal * (angle / Math.PI) : 0;
  writeImage(out, image, p, center, Math.cos(heading), Math.sin(heading),
    p.nearestTargetDirection, config.EYE_DETECTION_RADIUS);
  const row = sampleOrganSenses(body, p, fluid, body.lightField, [], 0, heading);
  const offset = out.length - (body.massPoints.length - i) * ORGAN_INPUTS;
  // Target RGB, eye forward/lateral, transmission and proximity only.
  for (const j of [3, 4, 5, 11, 12, 13, 15]) out[offset + j] = row[j];
}

// Count a switch in the observed ray or surface. Coincident targets of
// identical kind, bearing, range and pigment are indistinguishable here.
function transition(actual, omni) {
  if (!actual.seesTarget) return omni.seesTarget ? 'lost' : 'unchanged';
  if (!omni.seesTarget) return 'gained';
  if (kind(actual) !== kind(omni) || actual.nearestTargetDirection !== omni.nearestTargetDirection ||
      actual.nearestTargetMagnitude !== omni.nearestTargetMagnitude || actual.eyeSeedCoat !== omni.eyeSeedCoat)
    return 'switched';
  return actual.eyeTransmission !== omni.eyeTransmission ? 'signalOnly' : 'unchanged';
}

export function apertureInputs(brain, input, fluid) {
  const body = brain.softBody, names = brain.brainNode.neuronData.policyLayout.inputs;
  const center = body.getAveragePosition(), sham = input.slice(), alternate = input.slice(), eyes = [];
  for (const [i, eye] of body.massPoints.entries()) {
    if (!isEye(eye)) continue;
    const label = eye.policyOrigin + '/' + eye.nodeType + '/' + eye.eyeTargetType;
    const core = names.indexOf('seen/' + label), image = names.indexOf('image/' + label + '/forward');
    assert.ok(core >= 0 && image >= 0, 'Missing eye columns');
    const actual = scan(body, eye, fluid, false), omni = scan(body, eye, fluid, true);
    for (const k of ['seesTarget', 'nearestTargetMagnitude', 'nearestTargetDirection', 'eyeSeedCoat', 'eyeDyeIndex', 'eyeTransmission'])
      assert.equal(actual[k], eye[k], 'Unchanged aperture must reproduce ' + k);
    writeEye(sham, brain, fluid, center, i, actual, core, image);
    writeEye(alternate, brain, fluid, center, i, omni, core, image);
    eyes.push({ cell: i + 1, actual, omni, change: transition(actual, omni) });
  }
  assert.deepEqual(sham, input, 'Unchanged eye inputs must reproduce the observed sample');
  return { sham, alternate, eyes };
}

function ray(p) {
  if (!p.seesTarget) return null;
  const angle = p.nearestTargetDirection, distance = p.nearestTargetMagnitude * config.EYE_DETECTION_RADIUS;
  // Reconstructed endpoint in the eye's local periodic image.
  return { kind: kind(p), angle, distance, signal: p.eyeTransmission,
    x: p.pos.x + distance * Math.cos(angle), y: p.pos.y + distance * Math.sin(angle) };
}

function counter() {
  return { inputs: 0, actual: 0, omni: 0, gained: 0, lost: 0, switched: 0, signalOnly: 0,
    unchanged: 0, transitions: {} };
}

function witness({ cell, change, actual, omni }) {
  return { cell, change, x: actual.pos.x, y: actual.pos.y, axisX: actual.eyeAxisX, axisY: actual.eyeAxisY,
    actual: ray(actual), omni: ray(omni) };
}

function trackFrame(body, tick, eyes) {
  const points = body.massPoints;
  return { tick, eyes: eyes.map(witness), points: points.map(p => [p.pos.x, p.pos.y, p.radius]),
    links: body.springs.filter(s => !s.detached && !s.p1.detached && !s.p2.detached)
      .map(s => [points.indexOf(s.p1), points.indexOf(s.p2)]) };
}

export async function auditAperture(w, ticks = 240, id) {
  assert.ok(w.rules >= DIRECTIONAL_RULES, 'Expected a directional-eye world');
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0 && Number.isSafeInteger(ticks + w.tick), 'Expected positive ticks');
  if (id !== undefined) assert.ok(Number.isSafeInteger(id) && id >= 0, 'Expected a nonnegative animal ID');
  const grid = w.state.spatialGrid, gpu = !!w.fluid.solver;
  assert.ok(!('observeFood' in grid), 'Use a dedicated world without another food observer');
  const eyes = { food: counter(), body: counter() }, examples = [];
  const thrust = { decisions: 0, motors: 0, changed: 0, substantial: 0, sum: 0, byInput: {} };
  const result = { seed: w.seed, scale: w.scale, rules: w.rules, backend: gpu ? 'native-gpu' : 'cpu',
    start: w.tick, initial: await digest(w), samples: 0, eyes, thrust, examples };
  if (id !== undefined) result.track = { id, frames: [] };

  function decision(brain, input) {
    const body = brain.softBody, nd = brain.brainNode.neuronData;
    const follow = result.track && body.id === id;
    if (!follow && !body.massPoints.some(isEye)) return;
    const pair = apertureInputs(brain, input, w.fluid);
    // Preserve the measured pose before actuation, even if the last eye was
    // lost. Aggregate statistics still describe only bodies with eyes.
    const frame = follow && trackFrame(body, w.tick, pair.eyes);
    if (frame) result.track.frames.push(frame);
    if (pair.eyes.length) result.samples++;
    for (const { actual, omni, change } of pair.eyes) {
      const r = isFood(actual) ? eyes.food : eyes.body;
      const key = kind(omni) + '-' + kind(actual);
      r.inputs++;
      r.actual += actual.seesTarget;
      r.omni += omni.seesTarget;
      r[change]++;
      r.transitions[key] = (r.transitions[key] ?? 0) + 1;
    }
    const original = previewOutputs(nd, pair.sham);
    let checked = 0;
    const finish = compareThrust(brain, pair.alternate, event => {
      const { motors, shift, reversed: omni, reversedAngle: omniAngle, ...command } = event;
      checked = motors;
      if (frame) frame.command = { ...command, omni, omniAngle, shift };
      if (!pair.eyes.length) return;
      const changes = pair.eyes.filter(e => e.change !== 'unchanged');
      const types = new Set(changes.map(e => e.change));
      const group = !types.size ? 'unchanged' : types.size > 1 ? 'mixed' : changes[0].change;
      const bucket = thrust.byInput[group] ??= { decisions: 0, substantial: 0 };
      bucket.decisions++;
      bucket.substantial += shift >= .05;
      thrust.decisions++;
      thrust.motors += motors;
      thrust.changed += shift > 1e-9;
      thrust.substantial += shift >= .05;
      thrust.sum += shift;
      if (!changes.length) assert.equal(shift, 0);
      if (!shift || (examples.length === 5 && shift <= examples.at(-1).shift)) return;
      const old = examples.findIndex(e => e.id === body.id);
      if (old >= 0) {
        if (shift <= examples[old].shift) return;
        examples.splice(old, 1);
      }
      examples.push({ id: body.id, tick: w.tick, ...command, motors, omni, omniAngle, shift, eyes: changes.map(witness) });
      examples.sort((a, b) => b.shift - a.shift);
      if (examples.length > 5) examples.pop();
    });
    return () => {
      assert.deepEqual(original, nd.rawOutputs, 'Unchanged preview must reproduce the real forward pass');
      finish();
      // compareThrust verifies both actual Gaussian draws before accepting a
      // pair. No fresh active or resting motor may silently drop out.
      const actions = nd.currentFrameActionDetails;
      assert.equal(checked, actions.filter(a => isMotor(nd.policyLayout.outputs[a.outputIndex])).length);
    };
  }
  const hook = { sight() {}, bite() {}, decision };
  Object.defineProperty(grid, 'observeFood', { value: hook, configurable: true });
  try {
    for (let i = 0; i < ticks; i++) await advance(w, gpu);
  } finally { delete grid.observeFood; }
  return { ...result, tick: w.tick, end: await digest(w) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    resume: { type: 'string' }, ticks: { type: 'string' }, 'native-gpu': { type: 'boolean' },
    track: { type: 'string' }, expect: { type: 'string' }, help: { type: 'boolean' },
  }});
  if (!v.resume || v.help) {
    console.log('node scripts/audit-aperture.mjs --resume WORLD.ngz [--ticks 240 --native-gpu --expect END_SHA256 --track ID]');
    console.log('Gained and lost compare actual against omni. Transitions run from omni to actual.');
    console.log('Among bodies with eyes, switch all eyes together. Count the largest fresh jet or swimmer effort-vector shift per body-tick. Substantial means at least .05.');
    console.log('Examples use one-based cells, world angles in radians and ray endpoints in the nearest periodic image.');
    console.log('Track records pre-action poses at decisions. Links use zero-based point indices. Commands are fresh samples only.');
    if (!v.help) process.exitCode = 1;
  } else {
    const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
    const w = await readWorld(v.resume, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
    try {
      assert.equal(!!w.fluid.solver, !!gpu, 'Match the solver to the save');
      const report = await auditAperture(w, Number(v.ticks ?? 240), v.track === undefined ? undefined : Number(v.track));
      if (v.expect) assert.equal(report.end, v.expect);
      console.log(JSON.stringify(report, null, 2));
    } finally { w.dispose(); }
  }
}
