// Record a fixed, drifting and slipping hold in a complete native Archipelago.
// The optional census mode counts uninterrupted same-cell, same-rock holds.
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { nodeNames, tissueColor } from '../sim-server/public/observatory/tissues.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';

const census = process.argv[2] === '--census';
const [rules, seed, scale, habitat, ticks] = census ? process.argv.slice(3) : [142, 1321, 4, 'archipelago', 4400];
if (![rules, seed, scale, ticks].every(v => Number.isSafeInteger(+v)) || !(ticks > 0))
  throw new Error('Expected --census RULES SEED SCALE HABITAT TICKS');
const w = await createBasin({ rules:+rules, seed:+seed, scale:+scale, habitat, gpu:await nativeFlowProvider() });
const subjects = [
  [262, 76, 'locus/199/12', 4112, 4375],
  [101, 17, 'locus/101/9', 2938, 3791],
  [244, 20, 'locus/34/2', 3740, 4359],
].map(([id, rock, locus, first, last]) => ({id, rock, locus, first, last, frames:[]}));
const round = x => Math.round(x*1000)/1000;

function capture(job) {
  const b = w.living.get(job.id), rock = w.rocks.find(r => r.id === job.rock);
  assert.ok(b && rock, `Missing subject or rock for #${job.id} at tick ${w.tick}`);
  const points = b.massPoints, p = points.find(q => q.policyOrigin === job.locus);
  assert.ok(p?.canBeGrabber, `Missing grip on #${job.id} at tick ${w.tick}`);
  const brain = b.brain.brainNode?.neuronData;
  const action = brain?.currentFrameActionDetails?.find(a => a.gripThreshold !== undefined &&
    brain.policyLayout.outputs[a.outputIndex].startsWith(job.locus + '/'));
  job.fixed = rock.fixed;
  job.radius = rock.radius;
  const mesh = {
    cells: points.map(q => [round(q.radius), q.nodeType, +(q === p)]),
    links: b.springs.map(s => [points.indexOf(s.p1), points.indexOf(s.p2)]),
  };
  // Store world coordinates so a drifting rock visibly carries its passenger.
  const frame = {
    xy: points.flatMap(q => [round(q.pos.x), round(q.pos.y)]),
    rock: [round(rock.x), round(rock.y)], closed:p.isGrabbing,
    held:p.reefContact?.id === job.rock && !!p.reefContact.gripped,
    sample: action ? action.sampledAction : null,
  };
  const shape = JSON.stringify(mesh);
  if (shape !== job.shape) {
    frame.mesh = mesh;
    job.shape = shape;
  }
  job.frames.push(frame);
}

// Keep a different native trajectory from silently inheriting these captions.
function verifyRecording([ride, slip, release]) {
  const at = (job, t) => job.frames[t - job.first];
  function check(job, start, end, closed, held) {
    for (let t = start; t <= end; t++) {
      const f = at(job, t);
      assert.ok(f.closed === closed && f.held === held, `Unexpected grip on #${job.id} at tick ${t}`);
    }
  }
  assert.ok(!ride.fixed && slip.fixed);
  check(ride, 4157, 4157, false, false);
  check(ride, 4158, 4171, true, false);
  check(ride, 4172, 4295, true, true);
  check(ride, 4296, 4296, false, false);
  assert.ok(at(ride, 4158).sample > 2 && at(ride, 4172).sample === null && at(ride, 4296).sample < -2);
  check(slip, 2997, 2997, true, false);
  check(slip, 2998, 3711, true, true);
  check(slip, 3712, 3742, true, false);
  check(slip, 3743, 3743, true, true);
  assert.equal(slip.frames.filter((f, i) => i + slip.first < 3712 && f.held && f.sample !== null).length, 238);
  check(release, 3799, 3799, true, false);
  check(release, 3800, 4279, true, true);
  check(release, 4280, 4280, false, false);
  assert.equal(round(at(release, 4280).sample), -2.082);
}

const active = new WeakMap(), holds = [];
let evaluations = 0, switches = 0;
function count() {
  for (const b of w.population) for (const p of b.massPoints) {
    if (!p.canBeGrabber) continue;
    if (p.__actuationEvaluatedThisTick & 2) evaluations++;
    const prior = active.get(p), c = p.reefContact;
    if (!!prior?.closed !== p.isGrabbing) switches++;
    const state = prior ?? {};
    state.closed = p.isGrabbing;
    if (!c?.gripped) delete state.hold;
    else {
      if (!state.hold || state.hold.rock !== c.id || state.hold.end !== w.tick-1) {
        state.hold = { body:b.id, cell:p.policyOrigin, rock:c.id, start:w.tick };
        holds.push(state.hold);
      }
      state.hold.end = w.tick;
    }
    if (!prior) active.set(p, state);
  }
}
try {
  while (w.tick < ticks) {
    await advance(w, true);
    if (census) count();
    else for (const job of subjects) if (w.tick >= job.first && w.tick <= job.last) capture(job);
  }
  const hash = await digest(w);
  if (census) {
    const durations = holds.map(h => h.end-h.start+1).sort((a,b) => a-b), n = durations.length;
    const median = n ? (durations[n>>1] + durations[(n-1)>>1])/2 : null;
    console.log(JSON.stringify({rules:w.rules, seed:w.seed, ticks:w.tick, habitat, scale:w.scale,
      evaluations, switches, episodes:n, median, max:durations.at(-1), total:durations.reduce((a,b)=>a+b,0), hash}));
  } else {
    verifyRecording(subjects);
    for (const job of subjects) delete job.shape;
    const data = { subjects, names:nodeNames, colors:nodeNames.map((_, i) => tissueColor(i)), hash };
    const template = await readFile(new URL('grips.html', import.meta.url), 'utf8');
    const file = process.argv[2] || 'docs/rock-grips.html';
    await writeFile(file, file.endsWith('.json') ? JSON.stringify(data) :
      template.replace('/*RECORDING*/', JSON.stringify(data)));
    console.log('Tick', w.tick, hash);
  }
} finally {
  w.dispose();
}
