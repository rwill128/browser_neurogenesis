// Revisit one particular visible particle. A world is stepped to just
// before the encounter, then each arm reloads those exact checkpoint bytes.
import assert from 'node:assert/strict';
import { advance, digest } from './replay-world.mjs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { readWorld } from './run-world.mjs';
import { openReviewWriter } from './review-writer.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { identify } from './audit-particle-encounters.mjs';
import { blankTarget, gatherWithRotation } from './replay-foraging.mjs';
import { loadFrames } from '../sim-server/public/observatory/checkpoints.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import config from '../sim-server/public/full-sim/js/config.js';
import { Brain } from '../sim-server/public/full-sim/js/classes/Brain.js';
import { NodeType, EyeTargetType } from '../sim-server/public/full-sim/js/classes/constants.js';
import { Propulsion } from '../sim-server/public/full-sim/js/classes/propulsion.mjs';

const angles = { accurate: 0, reverse: Math.PI, left: -Math.PI / 2, right: Math.PI / 2, noRecoil: 0 };
const point = p => [p.pos.x, p.pos.y, p.radius];

async function observe(w, { id, particle, ticks, gpu, recording }, mode, reference) {
  const b = w.living.get(id);
  assert.ok(b?.brain?.brainNode?.neuronData?.weightsHH, 'Missing recurrent controller');
  const targets = w.state.particles.filter(p => p.walkKey === particle && p.life > 0);
  assert.equal(targets.length, 1, 'Identify a unique live particle at the start of the encounter');
  const target = targets[0];
  const frames = [], tags = new Map();
  let seen = [], bites = [], kicks = 0;
  function tag(p) {
    if (!tags.has(p)) tags.set(p, tags.size);
    return tags.get(p);
  }
  function sample() {
    const alive = w.living.has(id);
    // Positions are post-step. "seen" identifies optical hits before the
    // neural intervention and before integration, even in the blank arm.
    frames.push({ tick: w.tick, seen, bites, kicks,
      food: (target.life > 0 && !target.isEaten) || bites.length ? point(target) : null,
      cells: alive ? b.massPoints.map(p => [tag(p), p.nodeType, ...point(p)]) : [],
      springs: alive ? b.springs.map(s => [tag(s.p1), tag(s.p2)]) : [] });
    seen = [];
    bites = [];
    kicks = 0;
  }
  const gather = Brain.prototype._gatherBrainInputs, kick = Propulsion.prototype.recoil;
  assert.ok(!('onParticleBite' in b));
  Object.defineProperty(b, 'onParticleBite', { configurable: true, value(mouth, p, amount) {
    if (p === target) bites.push([tag(mouth), amount]);
  } });
  Brain.prototype._gatherBrainInputs = function (...args) {
    if (this.softBody !== b || !(target.life > 0)) return gather.apply(this, args);
    const eyes = b.massPoints.filter(p => p.nodeType === NodeType.EYE &&
      p.eyeTargetType === EyeTargetType.PARTICLE && p.seesTarget && p.eyeSeedCoat === -1 &&
      identify(p, w.state.particles, w, config.EYE_DETECTION_RADIUS) === target);
    seen = eyes.map(tag);
    const read = () => gather.apply(this, args);
    return mode === 'blank' ? blankTarget(eyes, read) : gatherWithRotation(eyes, angles[mode], read);
  };
  Propulsion.prototype.recoil = function (p, out, dt) {
    if (this.points === b.massPoints && !p.isFixed && p.invMass > 0) {
      if (mode === 'noRecoil') return;
      kicks++;
    }
    return kick.call(this, p, out, dt);
  };
  let movie, firstBite;
  try {
    sample();
    if (recording) {
      movie = await openReviewWriter(join(recording.dir, mode + '.ngv'));
      await movie.capture(w);
    }
    for (let i = 0; i < ticks; i++) {
      await advance(w, gpu);
      if (bites.length) firstBite ??= w.tick;
      sample();
      if (movie && (w.tick === firstBite || (i + 1) % recording.every === 0 || i + 1 === ticks))
        await movie.capture(w);
    }
    const end = await digest(w);
    if (mode === 'accurate') assert.equal(end, reference, 'Observer changed trajectory');
    return { mode, frames, end, video: await movie?.finish() };
  } finally {
    Brain.prototype._gatherBrainInputs = gather;
    Propulsion.prototype.recoil = kick;
    delete b.onParticleBite;
    await movie?.abort();
  }
}

export async function replayParticle(options) {
  const { source, gpu = false, id, particle, start, ticks } = options;
  assert.ok([id, particle, start, ticks].every(x => Number.isSafeInteger(x) && x >= 0) && ticks > 0);
  if (options.recording) {
    assert.ok(Number.isSafeInteger(options.recording.every) && options.recording.every > 0);
    await mkdir(options.recording.dir);
  }
  const settings = { gpu, maxScale: MAX_HEADLESS_SCALE };
  const w = await readWorld(source, undefined, settings);
  const blocks = [], runs = [];
  let reference, initial;
  try {
    assert.equal(!!w.fluid.solver, !!gpu, 'Match --native-gpu to the save');
    assert.ok(w.tick <= start && w.rules >= 99 && Number.isSafeInteger(start + ticks));
    while (w.tick < start) await advance(w, gpu);
    initial = await digest(w, blocks);
    for (let i = 0; i < ticks; i++) await advance(w, gpu);
    reference = await digest(w);
  } finally { w.dispose(); }
  for (const mode of ['accurate', 'reverse', 'left', 'right', 'blank', 'noRecoil']) {
    const fork = await loadFrames(ReadableStream.from(blocks), undefined, settings);
    try {
      assert.equal(await digest(fork), initial);
      runs.push(await observe(fork, options, mode, reference));
    } finally { fork.dispose(); }
  }
  return { id, particle, start, ticks, initial, reference, runs };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    resume: { type: 'string' }, id: { type: 'string' }, particle: { type: 'string' },
    'record-dir': { type: 'string' }, every: { type: 'string' },
    start: { type: 'string' }, ticks: { type: 'string' }, 'native-gpu': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (v.help || !v.resume || !v.id || !v.particle || !v.start) {
    console.error('node scripts/replay-particle.mjs --resume WORLD.ngz --id ID --particle WALK_KEY --start TICK [--ticks 60] [--native-gpu] [--record-dir NEW_DIR [--every 10]]');
    if (!v.help) process.exitCode = 1;
  } else {
    if (v.every && !v['record-dir']) throw new Error('--every requires --record-dir');
    console.log(JSON.stringify(await replayParticle({ source: v.resume, id: Number(v.id),
      particle: Number(v.particle), start: Number(v.start), ticks: Number(v.ticks ?? 60),
      recording: v['record-dir'] ? { dir: v['record-dir'], every: Number(v.every ?? 10) } : undefined,
      gpu: v['native-gpu'] ? await nativeFlowProvider() : false })));
  }
}
