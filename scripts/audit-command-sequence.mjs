// Localize an encounter after audit-strokes.mjs --controls-only. Only the
// focal animal's view or physical motor outputs are changed in these replays.
import assert from 'node:assert/strict';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { encounter } from './audit-acquisition.mjs';
import { blankTarget } from './replay-foraging.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { readWorld } from './run-world.mjs';
import { loadFrames } from '../sim-server/public/observatory/checkpoints.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';

const motor = p => p.nodeType === N.SWIMMER || p.nodeType === N.JET;

// Read only fresh samples. A substituted command persists for the ordinary
// hold interval. Feedback and training still record the recipient's intention.
function commands(brain, tick, script, observed) {
  const b = brain.softBody, nd = brain.brainNode.neuronData;
  for (const a of nd.currentFrameActionDetails) {
    const port = nd.policyLayout.outputs[a.outputIndex];
    const jet = port.endsWith('/JET/0');
    if (!jet && !port.endsWith('/SWIMMER/0')) continue;
    const p = b.massPoints.find(q => motor(q) &&
      port === q.policyOrigin + '/' + q.nodeType + (jet ? '/JET/0' : '/SWIMMER/0'));
    assert.ok(p, 'Missing motor');
    const cell = b.massPoints.indexOf(p) + 1;
    const drive = jet ? p.jetData : p.swimmerActuation;
    observed.push({ tick, cell, port, effort: p.currentExertionLevel,
      angle: jet ? drive.currentAngle : drive.angle, magnitude: jet ? drive.currentMagnitude : drive.magnitude });
    const key = tick + '/' + cell, replacement = script.get(key);
    if (!replacement) continue;
    assert.equal(replacement.port, port, 'Different motor at requested cell');
    p.currentExertionLevel = replacement.effort;
    if (jet) {
      drive.currentMagnitude = replacement.magnitude;
      drive.currentAngle = replacement.angle;
    } else {
      drive.magnitude = replacement.magnitude;
      drive.angle = replacement.angle;
    }
    script.delete(key);
  }
}

async function run(w, h, through, until, hidden, replacements, reference, gpu) {
  assert.equal(!!w.fluid.solver, !!gpu, 'Match solver to save');
  const b = w.living.get(h.id), grid = w.state.spatialGrid, brain = b.brain;
  const gather = brain._gatherBrainInputs;
  const script = new Map(replacements.map(c => [c.tick + '/' + c.cell, c]));
  const recorded = [], payments = [], masked = [], seen = [], poses = [];
  let object, sightTick;
  const eyes = new Set();
  const hook = {
    sight(body, eye, particle) {
      if (body !== b) return;
      if (sightTick !== w.tick) { sightTick = w.tick; eyes.clear(); }
      if (w.tick === h.first.tick && eye === b.massPoints[h.first.cell - 1]) object = particle;
      if (object === particle) eyes.add(eye);
    },
    bite(body, mouth, particle, amount) {
      if (body === b && particle === object)
        payments.push({ tick: w.tick, cell: b.massPoints.indexOf(mouth) + 1, amount });
    },
    decision(controller) {
      if (controller.softBody === b && w.tick <= through)
        return () => commands(controller, w.tick, script, recorded);
    },
  };
  assert.ok(!('observeFood' in grid) && !Object.hasOwn(brain, '_gatherBrainInputs'));
  Object.defineProperty(grid, 'observeFood', { value: hook, configurable: true });
  Object.defineProperty(brain, '_gatherBrainInputs', { configurable: true, value(...args) {
    if (w.tick === h.first.tick) {
      const sight = encounter(w, b, h.first.cell);
      assert.ok(object && sight?.particle === object, 'Different particle at first sight');
      assert.deepEqual(sight.first, h.first);
    }
    if (sightTick === w.tick && eyes.size) {
      seen.push(w.tick);
      if (hidden(w.tick)) {
        masked.push(w.tick);
        return blankTarget([...eyes], () => gather.apply(this, args));
      }
    }
    return gather.apply(this, args);
  } });
  const end = reference ? h.start + h.ticks : until;
  try {
    while (w.tick < end) {
      await advance(w, gpu);
      if (w.tick <= until) {
        assert.ok(object, 'Unobserved particle');
        const living = w.living.get(b.id) === b;
        if (living) assert.equal(b.brain, brain, 'Controller replaced in test window');
        poses.push({ tick: w.tick,
          food: object.life > 0 && !object.isEaten ? [object.pos.x, object.pos.y] : null,
          mouths: living ? b.massPoints.flatMap((p,i) => p.nodeType === N.EATER ? [[i+1,p.pos.x,p.pos.y]] : []) : [] });
      }
    }
  } finally {
    delete grid.observeFood;
    delete brain._gatherBrainInputs;
  }
  assert.equal(script.size, 0, 'A requested motor was not sampled in the recipient');
  const result = { end, seen, masked, payments, poses };
  if (reference) {
    result.commands = recorded;
    result.digest = await digest(w);
    assert.equal(result.digest, reference.stats.endHash, 'Control diverged');
    assert.equal(payments[0]?.tick ?? null, reference.target.caught);
    assert.equal(payments.reduce((s, p) => s + p.amount, 0), reference.target.gained);
  }
  return result;
}

export async function auditSequence({ source, controls, through, until, swaps = [], gpu = false }, report) {
  const [h, live, hidden] = controls;
  assert.ok(h.controlsOnly && h.first?.tick === h.start + 1 && h.rules >= 111 &&
    live.mode === 'live' && hidden.mode === 'hidden' && live.stats.endHash === h.end &&
    [live, hidden].every(r => r.stats.id === h.id && r.stats.initial === h.initial &&
      r.stats.start === h.start && r.stats.ticks === h.ticks), 'Expected matched audit-strokes controls');
  assert.ok(Number.isSafeInteger(through) && Number.isSafeInteger(until) &&
    h.start < through && through <= until && until <= h.start + h.ticks, 'Invalid replay window');
  const settings = { gpu, maxScale: MAX_HEADLESS_SCALE }, blocks = [];
  const sourceWorld = await readWorld(source, undefined, settings);
  try {
    assert.equal(!!sourceWorld.fluid.solver, !!gpu, 'Match solver to save');
    assert.deepEqual([sourceWorld.seed,sourceWorld.rules,sourceWorld.scale], [h.seed,h.rules,h.scale]);
    assert.ok(sourceWorld.tick <= h.start, 'Source is too late');
    while (sourceWorld.tick < h.start) await advance(sourceWorld, gpu);
    assert.equal(await digest(sourceWorld,blocks), h.initial, 'Different world at first sight');
  } finally { sourceWorld.dispose(); }

  async function fork(mode, mask, replace = [], check) {
    const w = await loadFrames(ReadableStream.from(blocks), undefined, settings);
    try {
      const row = await run(w, h, through, until, mask, replace, check, gpu);
      await report({ mode, ...row, ...(replace.length && { replace }) });
      return row;
    } finally { w.dispose(); }
  }

  await report({ ...h, through, until });
  const visible = await fork('live', () => false, [], live);
  const obscured = await fork('hidden', () => true, [], hidden);
  for (let k = h.start+1; k <= through; k++) {
    await fork('hide-' + k, t => t === k);
    await fork('hide-through-' + k, t => t <= k);
  }
  for (const [mode, donor, mask] of [
    ['visible', obscured, () => false], ['masked', visible, t => t <= through],
  ]) {
    for (const c of donor.commands)
      await fork(mode + '-single', mask, [c]);
    // A shed point can renumber living cells. Group by the inherited port.
    for (const port of new Set(donor.commands.map(c => c.port)))
      await fork(mode + '-cell', mask, donor.commands.filter(c => c.port === port));
    for (const { cell, ticks } of swaps) {
      const chosen = donor.commands.filter(c => c.cell === cell && ticks.includes(c.tick));
      assert.ok(ticks.length && chosen.length === ticks.length, 'Expected distinct fresh donor commands');
      assert.ok(chosen.every(c => c.port === chosen[0].port), 'Motor changed within group');
      await fork(mode + '-group', mask, chosen);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values:v } = parseArgs({ options: { resume:{type:'string'}, controls:{type:'string'},
    through:{type:'string'}, until:{type:'string'}, swap:{type:'string',multiple:true},
    'native-gpu':{type:'boolean'}, help:{type:'boolean'} } });
  if (v.help || !v.resume || !v.controls || !v.through || !v.until) {
    console.error('node scripts/audit-command-sequence.mjs --resume WORLD.ngz --controls CONTROLS.jsonl --through LAST_COMMAND_TICK --until LAST_MEAL_TICK [--swap CELL:TICK,TICK ...] [--native-gpu]');
    if (!v.help) process.exitCode = 1;
  } else {
    const input = createReadStream(v.controls), controls = [];
    try {
      for await (const line of createInterface({ input })) {
        controls.push(JSON.parse(line));
        if (controls.length === 3) break;
      }
    } finally { input.destroy(); }
    const swaps = (v.swap ?? []).map(s => {
      assert.ok(/^\d+:\d+(,\d+)*$/.test(s), 'Expected CELL:TICK,TICK');
      const [cell,list] = s.split(':');
      return { cell:Number(cell), ticks:list.split(',').map(Number) };
    });
    await auditSequence({ source:v.resume, controls, through:Number(v.through), until:Number(v.until),
      swaps, gpu:v['native-gpu'] ? await nativeFlowProvider() : false }, row => console.log(JSON.stringify(row)));
  }
}
