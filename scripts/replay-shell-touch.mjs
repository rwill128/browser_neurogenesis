// Is a particular cell's extra touch signal useful? Probe one saved world,
// one cell and one controller. All changes live in this offline process.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { advance, digest } from './replay-world.mjs';
import { trainBatch } from './replay-learning.mjs';
import { readWorld } from './run-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { trackSurface } from '../sim-server/public/observatory/surfaceFilm.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/world.mjs';
import { Brain } from '../sim-server/public/full-sim/js/classes/Brain.js';
import { motorFlow } from '../sim-server/public/full-sim/js/classes/motorFlow.mjs';
import { motorKeys, motorNoise } from '../sim-server/public/full-sim/js/engine/motorNoise.mjs';

// Restore the time before any actuation, shell repair, training or other
// body's turn. Touch due to collision, feeding or rock remains available.
export function readWithoutWear(point, read) {
  const hit = point.shellHit;
  if (hit === undefined) return read();
  point.shellHit = undefined;
  try { return read(); }
  finally { point.shellHit = hit; }
}

function observe(w, b, locus, mute, freeze) {
  const film = trackSurface(w, b, locus);
  const cell = b.massPoints.find(p => p.policyOrigin === locus && !p.detached);
  const proto = Brain.prototype, gather = proto._gatherBrainInputs;
  const train = proto._trainRecurrentPolicy, act = proto._applyBrainActionsToPoints;
  const frames = [], cues = [], strikes = [], changes = [];
  let commands = [], firstBatch = null;
  proto._gatherBrainInputs = function (...args) {
    if (this.softBody !== b || !film.position()) return gather.apply(this, args);
    const age = b.spatialGrid.surfaceTick - cell.shellHit;
    if (age >= 0 && age <= 1 && !cell.feedingContact && !cell.reefContact && cell.impactLoad === undefined)
      cues.push(w.tick);
    const read = () => gather.apply(this, args);
    return mute ? readWithoutWear(cell, read) : read();
  };
  proto._trainRecurrentPolicy = function (nd) {
    if (this.softBody !== b) return train.call(this, nd);
    // Finish the first batch (which may contain earlier decisions) in
    // every arm. Freeze only subsequent writes in this subject.
    if (firstBatch === null) {
      firstBatch = w.tick;
      return train.call(this, nd);
    }
    if (trainBatch(nd, () => train.call(this, nd), freeze)) changes.push(w.tick);
  };
  proto._applyBrainActionsToPoints = function (dt) {
    const result = act.call(this, dt);
    if (this.softBody === b) {
      const nd = this.brainNode.neuronData;
      const keys = motorKeys(nd.policyLayout.outputs);
      for (const d of nd.currentFrameActionDetails) {
        const noise = motorNoise(w.seed, b.id, b.absoluteAgeTicks, keys[d.outputIndex >>> 1]);
        assert.equal(d.sampledAction, noise * d.stdDev + d.mean);
        commands.push({ port: nd.policyLayout.outputs[d.outputIndex], noise, action: d.sampledAction });
      }
    }
    return result;
  };
  return {
    step() {
      const sample = film.sample();
      strikes.push(...sample.events);
      if (w.living.get(b.id) !== b) return;
      const flow = [];
      for (const p of b.massPoints) {
        const f = motorFlow(p);
        if (f && (f.x || f.y)) flow.push({ locus: p.policyOrigin, x: f.x, y: f.y });
      }
      frames.push({ tick: w.tick, energy: b.creatureEnergy, commands, flow, point: sample.point });
      commands = [];
    },
    finish() {
      film.stop();
      proto._gatherBrainInputs = gather;
      proto._trainRecurrentPolicy = train;
      proto._applyBrainActionsToPoints = act;
      return { frames, stats: { mute, freeze, firstBatch, changedBatchesAfterFirst: changes.length,
        firstChange: changes[0] ?? null, cues, strikes: strikes.length, blocked: strikes.filter(e => !e.paid).length,
        firstStrike: strikes[0]?.tick ?? null, lastStrike: strikes.at(-1)?.tick ?? null,
        lost: strikes.reduce((sum, e) => sum + e.paid, 0),
        alive: w.living.get(b.id) === b, finalEnergy: w.living.get(b.id) === b ? b.creatureEnergy : null } };
    },
  };
}

function compare(a, b) {
  const first = {};
  for (let i = 0; i < Math.min(a.frames.length, b.frames.length); i++) {
    const f = a.frames[i], g = b.frames[i];
    assert.equal(f.tick, g.tick);
    for (const key of ['commands', 'flow', 'point', 'energy']) {
      if (first[key] || isDeepStrictEqual(f[key], g[key])) continue;
      if (key === 'commands' || key === 'flow') {
        const j = Math.max(f[key].length, g[key].length);
        for (let k = 0; k < j; k++) if (!isDeepStrictEqual(f[key][k], g[key][k])) {
          first[key] = { tick: f.tick, ordinary: f[key][k] ?? null, altered: g[key][k] ?? null };
          break;
        }
      } else first[key] = { tick: f.tick, ordinary: f[key], altered: g[key] };
    }
  }
  return first;
}

export async function replayShellTouch({ source, id, locus, ticks, gpu = false }) {
  assert.ok(locus && Number.isSafeInteger(id) && id >= 0 && Number.isSafeInteger(ticks) && ticks > 0);
  let start, initial, reference;
  const runs = [];
  for (const mode of ['reference', 'ordinary', 'muted', 'frozen', 'both']) {
    const w = await readWorld(source, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
    try {
      const body = w.living.get(id);
      assert.equal(!!w.fluid.solver, !!gpu, 'Match the water solver to the save');
      assert.ok([104, 105].includes(w.rules) && body?.brain?.brainNode?.neuronData?.weightsHH, 'Expected a living R104 or R105 recurrent controller');
      const hash = await digest(w);
      if (!initial) { initial = hash; start = w.tick; }
      assert.equal(hash, initial);
      const probe = mode === 'reference' ? null :
        observe(w, body, locus, mode === 'muted' || mode === 'both', mode === 'frozen' || mode === 'both');
      let run;
      try {
        for (let i = 0; i < ticks; i++) {
          await advance(w, gpu);
          probe?.step();
        }
      } finally { run = probe?.finish(); }
      const end = await digest(w);
      if (!probe) { reference = end; continue; }
      if (mode === 'ordinary') assert.equal(end, reference, 'Observation changed the world');
      run.stats.end = end;
      runs.push(run);
    } finally { w.dispose(); }
  }
  const [ordinary, muted, frozen, both] = runs;
  if (!ordinary.stats.cues.length) assert.equal(ordinary.stats.end, muted.stats.end);
  if (!frozen.stats.cues.length) assert.equal(frozen.stats.end, both.stats.end);
  if (!ordinary.stats.changedBatchesAfterFirst) assert.equal(ordinary.stats.end, frozen.stats.end);
  if (!muted.stats.changedBatchesAfterFirst) assert.equal(muted.stats.end, both.stats.end);
  return { id, locus, start, ticks, initial, reference, runs: runs.map(r => r.stats),
    firstDifferences: { mute: compare(ordinary, muted), freeze: compare(ordinary, frozen),
      muteWhileFrozen: compare(frozen, both) } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    resume: { type: 'string' }, id: { type: 'string' }, locus: { type: 'string' },
    ticks: { type: 'string' }, 'native-gpu': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (v.help || !v.resume || !v.id || !v.locus) {
    console.error('node scripts/replay-shell-touch.mjs --resume FILE.ngz --id ID --locus LOCUS [--ticks 120] [--native-gpu]');
    if (!v.help) process.exitCode = 1;
  } else {
    console.log(JSON.stringify(await replayShellTouch({ source: v.resume, id: Number(v.id), locus: v.locus,
      ticks: Number(v.ticks ?? 120), gpu: v['native-gpu'] ? await nativeFlowProvider() : false })));
  }
}
