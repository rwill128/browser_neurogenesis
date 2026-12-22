// Replay one contact twice from an identical full-world checkpoint. Follow
// the actual tissue into the next sensory pass, even if cell indices shift.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { NodeType } from '../sim-server/public/full-sim/js/classes/constants.js';
import { layerWork } from '../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { ORGAN_INPUTS, organLabels } from '../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { LOAD_RULES } from '../sim-server/public/full-sim/js/engine/toothLoad.mjs';
import { captureRngSnapshot } from '../sim-server/public/full-sim/js/engine/rngState.mjs';
import { loadFrames } from '../sim-server/public/observatory/checkpoints.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

const pose = b => b.massPoints.map(p => [p.pos.x, p.pos.y, p.prevPos.x, p.prevPos.y, p.mass, p.radius]);
const velocity = p => [p.pos.x - p.prevPos.x, p.pos.y - p.prevPos.y];

function sample(w, brain, point, input) {
  const b = brain.softBody, i = b.massPoints.indexOf(point);
  if (i < 0) return null;
  const names = brain.brainNode.neuronData.policyLayout.inputs;
  const labels = organLabels(point, w.rules);
  const start = input.length - (b.massPoints.length - i) * ORGAN_INPUTS;
  const eye = point.nodeType === NodeType.EYE ? '/' + point.eyeTargetType : '';
  const prefix = 'organ/' + point.policyOrigin + '/' + point.nodeType + eye + '/';
  assert.deepEqual(names.slice(start, start + ORGAN_INPUTS), labels.map(name => prefix + name));
  const read = name => labels.includes(name) ? input[start + labels.indexOf(name)] : null;
  assert.equal(names[3], 'body/3');
  assert.equal(input[3], b.creatureEnergy / b.currentMaxEnergy);
  return { tick: w.tick, id: b.id, cell: i + 1, type: point.nodeType, reserve: b.creatureEnergy,
    energyRatio: input[3], energyChange: read('Energy change'), contact: read('Contact'),
    pressure: read('Contact pressure'), forward: read('Pressure forward'), lateral: read('Pressure lateral'),
    uptake: read('Uptake'), trace: read('Food trace') };
}

function select(w, { attacker, fang, prey, target }) {
  const a = w.living.get(attacker), b = w.living.get(prey);
  const f = a?.massPoints[fang - 1], p = b?.massPoints[target - 1];
  assert.ok(f?.nodeType === NodeType.PREDATOR && p, 'Choose a living fang and target cell');
  return { a, b, f, p };
}

async function observe(w, options, omit) {
  const { a, b, f, p } = select(w, options);
  const grid = w.state.spatialGrid, at = w.tick + 1;
  const matches = (body, victim, tip, cell) => body === a && victim === b && tip === f && cell === p;
  const decisions = [], next = { attacker: null, prey: null };
  let initial, contact, result;
  function decision(brain, input) {
    const body = brain.softBody;
    if (body !== a && body !== b) return;
    if (w.tick > at) {
      next[body === a ? 'attacker' : 'prey'] = sample(w, brain, body === a ? f : p, input);
      return;
    }
    const d = { id: body.id, input: input.slice() };
    decisions.push(d);
    return () => { d.actions = structuredClone(brain.brainNode.neuronData.currentFrameActionDetails); };
  }
  function omitFangFriction(body, victim, tip, cell) {
    if (!matches(body, victim, tip, cell)) return false;
    assert.ok(!initial && w.tick === at && a.massPoints[options.fang-1] === f && b.massPoints[options.target-1] === p,
      'Unexpected repeat or change of contact identity');
    initial = { attacker: pose(a), prey: pose(b), ring: structuredClone(p.ring),
      reserves: [a.creatureEnergy, b.creatureEnergy], rng: captureRngSnapshot(w.checkpoint.rng) };
    return omit;
  }
  function observeLoad(body, victim, tip, cell, tooth, load, before, after, paid) {
    if (!matches(body, victim, tip, cell)) return;
    assert.ok(initial && load, 'Expected positive closing work');
    const { width, normalWork, closing, signed, nx, ny, available, patch } = load;
    const hardness = b.surfaceGenes.hardness;
    contact = { width, normalWork, closing, signed, nx, ny, available, hardness, sharpness: load.sharpness,
      start: patch?.start, count: patch?.count, before,
      cost: load.sharpness === 0 ? null : before * layerWork(width, hardness, load.sharpness) };
    result = { impulse: load.impulse, friction: load.friction, work: load.work,
      frictionWork: load.work - normalWork, remaining: after, paid,
      fangVelocity: velocity(f), targetVelocity: velocity(p), next };
  }
  for (const key of ['omitFangFriction', 'observeLoad', 'observeFood']) assert.ok(!(key in grid));
  Object.defineProperties(grid, {
    omitFangFriction: { value: omitFangFriction, configurable: true },
    observeLoad: { value: observeLoad, configurable: true },
    observeFood: { value: { decision, sight() {}, bite() {} }, configurable: true },
  });
  try {
    await advance(w, options.gpu);
    delete grid.omitFangFriction;
    delete grid.observeLoad;
    assert.ok(result, 'No matching contact on the first tick after the checkpoint');
    result.impact = await digest(w);
    await advance(w, options.gpu);
  } finally {
    delete grid.omitFangFriction;
    delete grid.observeLoad;
    delete grid.observeFood;
  }
  result.end = await digest(w);
  return { initial, decisions, contact, result };
}

export async function replayFangFriction(options) {
  const { source, attacker, fang, prey, target, gpu = false } = options;
  assert.ok([attacker, fang, prey, target].every(Number.isSafeInteger) &&
    attacker >= 0 && prey >= 0 && attacker !== prey && fang >= 1 && target >= 1,
    'Use distinct body IDs and one-based cell numbers');
  const settings = { gpu, maxScale: MAX_HEADLESS_SCALE };
  const w = await readWorld(source, undefined, settings);
  const blocks = [], report = { seed: w.seed, rules: w.rules, habitat: w.habitat, scale: w.scale,
    start: w.tick, at: w.tick + 1, attacker, fang, prey, target };
  try {
    assert.ok(w.rules >= LOAD_RULES, 'The checkpoint predates physical tooth loading');
    assert.equal(!!w.fluid.solver, !!gpu, 'Match --native-gpu to the save');
    select(w, options);
    report.initial = await digest(w, blocks);
    await advance(w, gpu);
    report.referenceImpact = await digest(w);
    await advance(w, gpu);
    report.referenceEnd = await digest(w);
  } finally { w.dispose(); }

  async function fork(omit) {
    const copy = await loadFrames(ReadableStream.from(blocks), undefined, settings);
    try {
      assert.equal(await digest(copy), report.initial, 'Different pre-contact checkpoint');
      return await observe(copy, options, omit);
    } finally { copy.dispose(); }
  }
  const original = await fork(false);
  assert.equal(original.result.impact, report.referenceImpact, 'Observed contact diverged from untouched world');
  assert.equal(original.result.end, report.referenceEnd, 'Observed next tick diverged from untouched world');
  assert.ok(original.result.friction > 0, 'The selected contact had no friction to remove');
  const altered = await fork(true);
  assert.deepEqual(altered.decisions, original.decisions, 'Different inputs or motor draws before contact');
  assert.deepEqual(altered.initial, original.initial, 'Different pose, reserve, coating or RNG at contact');
  assert.deepEqual(altered.contact, original.contact, 'Different approach, available stock or coating cost');
  assert.equal(altered.result.friction, 0);
  assert.equal(altered.result.work, original.contact.normalWork);
  return { ...report, contact: original.contact, decisions: original.decisions.map(d =>
    ({ id: d.id, inputs: d.input.length, actions: d.actions.length })),
    original: original.result, frictionless: altered.result };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const fields = ['attacker', 'fang', 'prey', 'target'];
  const { values: v } = parseArgs({ options: { resume: { type: 'string' }, 'native-gpu': { type: 'boolean' },
    help: { type: 'boolean' }, ...Object.fromEntries(fields.map(k => [k, { type: 'string' }])) } });
  if (v.help || !v.resume || fields.some(k => !v[k])) {
    console.error('Usage: node scripts/replay-fang-friction.mjs --resume PREVIOUS.ngz --attacker ID --fang N --prey ID --target N [--native-gpu]');
    if (!v.help) process.exitCode = 1;
  } else {
    const ids = Object.fromEntries(fields.map(k => [k, Number(v[k])]));
    console.log(JSON.stringify(await replayFangFriction({ source: v.resume, ...ids,
      gpu: v['native-gpu'] ? await nativeFlowProvider() : false })));
  }
}
