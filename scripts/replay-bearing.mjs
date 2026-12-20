// Follow a particular observed first sight, not a nearby or similarly labelled
// particle. A fresh observer begins at the save. Each branch reruns the whole
// ocean, with learning and all later interactions left on.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { motorKeys, motorNoise } from '../sim-server/public/full-sim/js/engine/motorNoise.mjs';
import { RECEPTOR_RULES } from '../sim-server/public/full-sim/js/classes/receptorGenes.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { reversedInput } from '../sim-server/public/observatory/foodBearing.mjs';
import { foodDetail, startFoodHistory, stopFoodHistory } from '../sim-server/public/observatory/foodHistory.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { blankTarget, gatherWithRotation } from './replay-foraging.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

// Check fresh samples against the addressed noise and read the commands
// written to the physical points before growth or integration can move them.
export function issued(brain, seed) {
  const b = brain.softBody, nd = brain.brainNode.neuronData;
  const keys = motorKeys(nd.policyLayout.outputs), noise = [], motors = [];
  for (const a of nd.currentFrameActionDetails) {
    const z = motorNoise(seed, b.id, b.absoluteAgeTicks, keys[a.outputIndex >>> 1]);
    assert.equal(a.sampledAction, z * a.stdDev + a.mean, 'Unmatched exploration draw');
    noise.push([a.outputIndex, z]);
    const m = /^(Jet|Swimmer) @P(\d+) Magnitude$/.exec(a.label);
    if (!m) continue;
    const i = Number(m[2]), p = b.massPoints[i], jet = m[1] === 'Jet';
    motors.push({ cell: i + 1, jet, effort: p.currentExertionLevel,
      angle: jet ? p.jetData.currentAngle : p.swimmerActuation.angle });
  }
  return { noise, motors };
}

function checkCommand(row, brain, control) {
  const { motors, noise } = issued(brain, row.seed);
  const r = control?.bearing ?? row.bearing;
  assert.equal(r?.tick, row.sight, 'No fresh bearing comparison on the requested tick');
  assert.equal(r.eye, row.eyes[0]);
  assert.equal(r.eyes, row.eyes.length);
  assert.equal(r.motors, motors.length);
  assert.equal(r.direction, row.direction);
  assert.equal(r.detritus, row.particle.detritus);
  const command = motors.find(m => m.cell === r.cell && m.jet === r.jet);
  assert.ok(command, 'The observed motor did not sample a fresh command');
  if (control) {
    assert.deepEqual(noise, control.noise);
    assert.deepEqual(row.eyes, control.eyes);
    assert.deepEqual(row.particle, control.particle);
  }
  if (row.mode !== 'hide') {
    assert.equal(command.effort, control ? r.reversed : r.actual);
    assert.equal(command.angle, control ? r.reversedAngle : r.angle);
  }
  row.command = command;
  row.noise = noise;
}

function follow(w, row, control) {
  const { id, sight, mode } = row;
  const grid = w.state.spatialGrid;
  assert.ok(startFoodHistory(w), 'Food observer unavailable');
  const observer = grid.observeFood, known = new WeakSet();
  let target, eyes, altered, pending;
  // Shadow only this animal's next gather. The array fills in eye order
  // before the controller runs. No prototype or other brain is patched.
  function redirect(brain) {
    assert.ok(!pending && !Object.hasOwn(brain, '_gatherBrainInputs'));
    const gather = brain._gatherBrainInputs;
    pending = brain;
    Object.defineProperty(brain, '_gatherBrainInputs', { configurable: true, value(...args) {
      delete brain._gatherBrainInputs;
      pending = null;
      const read = () => gather.apply(this, args);
      row.changedTicks++;
      if (mode === 'hide') return blankTarget(eyes, read);
      return gatherWithRotation(eyes, Math.PI, n => {
        assert.equal(n, eyes.length, 'A selected eye was no longer seeing loose food');
        return read();
      });
    } });
  }
  // The underlying food history remains shared with the real inspector.
  // Delegate unmodified observations for all other organisms.
  const hook = {
    sight(b, eye, particle) {
      observer.sight(b, eye, particle);
      if (b.id !== id) return;
      if (w.tick === sight && !target && !known.has(particle)) target = particle;
      known.add(particle);
      if (particle !== target) return;
      if (row.lastSight !== w.tick) {
        eyes = [];
        row.lastSight = w.tick;
        row.sightTicks++;
        altered = mode === 'hide' || (mode === 'reverseOnce' && w.tick === sight) ||
          (mode === 'reverseUntilBite' && row.firstBite === null);
        if (altered) redirect(b.brain);
      }
      eyes.push(eye);
    },
    bite(b, mouth, particle, amount) {
      observer.bite(b, mouth, particle, amount);
      if (b.id !== id || !(amount > 0)) return;
      known.add(particle); // An earlier, unseen partial meal also disqualifies a first sight.
      if (w.tick < sight) return;
      row.looseIncome += amount;
      if (particle !== target) return;
      row.firstBite ??= w.tick;
      row.receipts.push({ tick: w.tick, cell: b.massPoints.indexOf(mouth) + 1, amount });
      row.particleIncome += amount;
    },
    decision(brain, input) {
      const b = brain.softBody;
      if (b.id !== id || row.lastSight !== w.tick) return observer.decision(brain, input);
      // Never publish a simulated second reversal as a real observation.
      const publish = !altered && observer.decision(brain, input);
      if (w.tick !== sight) return publish || undefined;
      row.eyes = eyes.map(p => b.massPoints.indexOf(p) + 1);
      row.direction = eyes[0].nearestTargetDirection;
      row.particle = { walkKey: target.walkKey, x: target.pos.x, y: target.pos.y,
        detritus: target.detritusEnergy !== undefined };
      if (!control) row.reversed = reversedInput(brain, input, eyes);
      else if (mode !== 'hide') assert.deepEqual(input, control.reversed, 'Input differs from the preview');
      return () => {
        if (publish) publish();
        // The viewer may continue highlighting a larger, older shift.
        if (!control) row.bearing = foodDetail(w, b, { latest: true })?.bearing;
        checkCommand(row, brain, control);
      };
    },
  };
  Object.defineProperty(grid, 'observeFood', { configurable: true, value: hook });
  return () => {
    if (pending) delete pending._gatherBrainInputs;
    Object.defineProperty(grid, 'observeFood', { configurable: true, value: observer });
    stopFoodHistory(w);
  };
}

async function branch({ source, id, sight, ticks, gpu }, mode, reference, control) {
  const w = await readWorld(source, undefined, { gpu, maxScale: MAX_HEADLESS_SCALE });
  let stop;
  try {
    assert.equal(!!w.fluid.solver, !!gpu, 'Match --native-gpu to the save');
    assert.ok(w.rules >= RECEPTOR_RULES && w.tick < sight, 'Use a rules 111+ checkpoint before the sighting');
    const row = { mode, seed: w.seed, scale: w.scale, habitat: w.habitat, rules: w.rules, backend: w.fluid.backend,
      id, start: w.tick, sight, ticks, initial: await digest(w), sightTicks: 0, changedTicks: 0,
      firstBite: null, particleIncome: 0, receipts: [], looseIncome: 0, death: null };
    if (reference) {
      assert.equal(row.initial, reference.initial, 'The starting world changed');
      stop = follow(w, row, control);
    }
    while (w.tick < sight - 1) await advance(w, gpu);
    row.before = w.tick === row.start ? row.initial : await digest(w);
    if (reference) assert.equal(row.before, reference.before, 'Replay diverged before the selected sighting');
    const b = w.living.get(id);
    assert.ok(b, 'Subject not alive before the sighting');
    const jet = b.energyCostFromJetNodes, swimmer = b.energyCostFromSwimmerNodes;
    const eating = b.energyGainedFromEating, seeds = b.observation.seedIntake ?? 0;
    for (let i = 0; i < ticks; i++) {
      await advance(w, gpu);
      if (!i && reference) assert.ok(row.command, 'No first sight of a new loose particle on the requested tick');
      if (!w.living.has(id)) row.death ??= w.tick;
    }
    row.end = w.tick;
    row.endHash = await digest(w);
    if (!reference) return row;
    row.reference = reference.endHash;
    if (!control) assert.equal(row.endHash, row.reference, 'Observer changed the ordinary continuation');
    row.jetCost = b.energyCostFromJetNodes - jet;
    row.swimmerCost = b.energyCostFromSwimmerNodes - swimmer;
    row.propulsionCost = row.jetCost + row.swimmerCost;
    row.seedIncome = (b.observation.seedIntake ?? 0) - seeds;
    const gain = b.energyGainedFromEating - eating;
    assert.ok(Math.abs(gain - row.seedIncome - row.looseIncome) <= 1e-8 * Math.max(1, gain), 'Unreconciled eating');
    return row;
  } finally {
    stop?.();
    w.dispose();
  }
}

export async function replayBearing(options, report) {
  const { id, sight, ticks } = options;
  assert.ok(Number.isSafeInteger(id) && id >= 0 && Number.isSafeInteger(sight) && sight > 0 &&
    Number.isSafeInteger(ticks) && ticks > 0 && Number.isSafeInteger(sight + ticks - 1));
  const reference = await branch(options, 'unobserved');
  const control = await branch(options, 'normal', reference);
  const { reversed, ...normal } = control;
  report(normal);
  for (const mode of ['reverseOnce', 'reverseUntilBite', ...(options.hide ? ['hide'] : [])])
    report(await branch(options, mode, reference, control));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    resume: { type: 'string' }, id: { type: 'string' }, sight: { type: 'string' }, ticks: { type: 'string' },
    'native-gpu': { type: 'boolean' }, hide: { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (v.help || !v.resume || !v.id || !v.sight) {
    console.error('node scripts/replay-bearing.mjs --resume WORLD.ngz --id N --sight TICK [--ticks 100] [--native-gpu] [--hide]');
    console.error('Observe from the save. Count ticks and income from the sighting tick inclusive. --hide adds a branch blanking every view of that particle.');
    if (!v.help) process.exitCode = 1;
  } else {
    await replayBearing({ source: v.resume, id: Number(v.id), sight: Number(v.sight), ticks: Number(v.ticks ?? 100),
      gpu: v['native-gpu'] ? await nativeFlowProvider() : false, hide: v.hide }, row => console.log(JSON.stringify(row)));
  }
}
