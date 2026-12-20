// Record two distinct growth events. Fork separately from the original
// ocean each time so a changed parent cannot contaminate the child trial.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { tissueColor, nodeNames } from '../sim-server/public/observatory/tissues.mjs';
import { loadFrames, checkpointFrames } from '../sim-server/public/observatory/checkpoints.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { readWorld } from './run-world.mjs';

const gpu = await nativeFlowProvider();
const seed = 1321,
  scale = 4;
const jobs = [
  {
    id: 341,
    tick: 4717,
    stop: 5200,
    focus: 5060,
    title: 'An earlier start, the same count',
    note: 'The seventh bud never finds room. Its two neighbors start 59 ticks sooner, but both copies finish with eight of the nine cells.',
  },
  {
    id: 390,
    tick: 5690,
    stop: 6190,
    focus: 6148,
    title: 'Three cells depend on one opening',
    note: 'A fang fails to fit at tick 5,794. Four other cells grow while it waits. At tick 5,984 the fang finds room, letting cells 6 and 9 grow on that branch.',
  },
];
const round = (x) => +x.toFixed(4);
function pose(tick, b, points, state, program) {
  const center = b.getAveragePosition(),
    mesh = b.massPoints,
    active = points.indexOf(program.active?.point);
  for (const [i, p] of points.entries()) {
    if (mesh.includes(p)) state[i] = active === i ? 'growing' : 'grown';
    else if (state[i] === 'growing' || state[i] === 'grown') state[i] = 'lost';
  }
  return {
    tick,
    cells: mesh.map((p) => [
      round(p.pos.x - center.x),
      round(p.pos.y - center.y),
      round(p.radius),
      p.nodeType,
      points.indexOf(p),
    ]),
    links: b.springs.map((s) => [mesh.indexOf(s.p1), mesh.indexOf(s.p2)]),
    status: state.slice(),
    active,
  };
}
async function record(w, { id, tick, stop }, change) {
  const b = w.living.get(id),
    grid = w.state.spatialGrid;
  const start = b.totalGrowthEnergySpent ?? 0;
  await advance(w, true);
  assert.equal(w.tick, tick);
  const program = b.maturation;
  const points = [program.active.point, ...program.pending.map((item) => item.point)];
  const state = points.map(() => 'pending'),
    frames = [];
  const bill = b.totalGrowthEnergySpent - start;
  assert.equal(points.length, 9);
  assert.ok(Math.abs(bill - program.perCell * points.length) < 1e-8);
  if (change)
    Object.defineProperty(grid, 'allowSiblingBud', {
      value: (body) => body === b && body.maturation === program,
    });
  Object.defineProperty(grid, 'observeBudWait', {
    value: (body, item, status) => {
      if (body === b && body.maturation === program) state[points.indexOf(item.point)] = status;
    },
  });
  for (;;) {
    assert.equal(w.living.get(id), b);
    frames.push(pose(w.tick, b, points, state, program));
    if (w.tick === stop) break;
    await advance(w, true);
  }
  assert.ok(state.every((s) => ['grown', 'expired', 'unsupported'].includes(s)));
  return {
    bill,
    parent: b.parentBodyId,
    roles: points.map((p) => p.nodeType),
    origins: points.map((p) => p.policyOrigin),
    frames,
  };
}
function thin(base, trial, focus) {
  const keep = new Set([focus, base.frames.at(-1).tick]);
  for (const { frames } of [base, trial]) {
    for (const [i, f] of frames.entries()) {
      if (i % 4 === 0) keep.add(f.tick);
      if (i && f.status.some((s, j) => s !== frames[i - 1].status[j])) {
        keep.add(f.tick - 1);
        keep.add(f.tick);
      }
    }
  }
  for (const r of [base, trial]) r.frames = r.frames.filter((f) => keep.has(f.tick));
}
const cases = [];
const [out = 'docs/bud-order.html', resume] = process.argv.slice(2);
const ref = resume
  ? await readWorld(resume, undefined, { gpu })
  : await createBasin({ seed, scale, gpu, habitat: 'archipelago', rules: 143 });
try {
  async function runTo(t) {
    while (ref.tick < t) await advance(ref, true);
  }
  for (const job of jobs) {
    const { id, tick, stop, focus, title, note } = job;
    await runTo(tick - 1);
    const opening = await digest(ref),
      snapshot = await new Response(checkpointFrames(ref)).blob();
    const pair = [];
    for (const change of [false, true]) {
      const w = await loadFrames(snapshot.stream(), undefined, { gpu });
      try {
        assert.equal(await digest(w), opening);
        const r = await record(w, job, change);
        if (!change) {
          await runTo(stop);
          assert.equal(await digest(w), await digest(ref));
        }
        console.log({
          id,
          change,
          bill: r.bill,
          parent: r.parent,
          end: r.frames.at(-1).status,
          starts: r.roles.map((_, i) => r.frames.find((f) => f.active === i)?.tick),
        });
        pair.push(r);
      } finally {
        w.dispose();
      }
    }
    const [base, trial] = pair;
    for (const k of ['roles', 'origins', 'bill', 'parent']) assert.deepEqual(base[k], trial[k]);
    assert.deepEqual(base.frames[0], trial.frames[0]);
    // Refuse stale captions if a timing, tissue or parent changes.
    const at = (r, tick) => r.frames[tick - job.tick];
    if (id === 390) {
      assert.equal(base.parent, 341);
      assert.equal(nodeNames[base.roles[2]], 'Fang');
      assert.equal(at(base, 5794).status[2], 'blocked');
      assert.equal(at(base, 5853).status[2], 'expired');
      assert.equal(at(trial, 5983).status[2], 'blocked');
      assert.equal(at(trial, 5984).active, 2);
      for (const i of [5, 8]) assert.equal(base.frames.at(-1).status[i], 'unsupported');
    } else {
      for (const i of [7, 8]) {
        const onset = (r) => r.frames.find((f) => f.active === i).tick;
        assert.equal(onset(base) - onset(trial), 59);
      }
    }
    assert.deepEqual(
      pair.map((r) => r.frames.at(-1).status.filter((s) => s === 'grown').length),
      id === 390 ? [6, 9] : [8, 8],
    );
    thin(base, trial, focus);
    cases.unshift({
      id,
      seed,
      scale,
      focus,
      title,
      note,
      roles: base.roles,
      base: { frames: base.frames },
      trial: { frames: trial.frames },
    });
  }
  await runTo(6500);
  assert.equal(await digest(ref), 'd08a16a9fe548983ac21d71c7c22c15432b3524b37116931df23fd62cfbbd9f7');
} finally {
  ref.dispose();
}
const data = JSON.stringify({
  colors: nodeNames.map((_, i) => tissueColor(i)),
  names: nodeNames,
  cases,
}).replaceAll('<', '\\u003c');
if (out.endsWith('.json')) await writeFile(out, data);
else {
  const template = await readFile(new URL('bud-order.html', import.meta.url), 'utf8');
  assert.equal(template.split('__RECORDING__').length, 2);
  await writeFile(
    out,
    template.replace('__RECORDING__', () => data),
  );
}
