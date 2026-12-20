// Re-run the original world to the same decision boundary in both copies.
// Only the opening branch's motor outlets are blocked, after command cost.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { readWorld } from './run-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';
import { supportPair } from './replay-support.mjs';
import { limbFunction } from './limb-function.mjs';
import { TRIAL } from '../sim-server/public/full-sim/js/classes/trialControl.mjs';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';

const round = n => Math.round(n * 1e4) / 1e4;
const motor = p => p.nodeType === N.SWIMMER || p.nodeType === N.JET;

// Use the same surviving points throughout. A sudden change in the mean
// of all remaining cells on the tick of a break would look like swimming.
export function separation(a, b, outlets) {
  assert.ok(a.length && a.length === b.length);
  const tracked = a[0].cells.map(c => c[0]).filter(id => !outlets.includes(id) &&
    [a,b].every(series => series.every(f => f.cells.some(c => c[0] === id))));
  assert.ok(tracked.length, 'No common cells outside tested motors');
  function center(f) {
    const cells = f.cells.filter(c => tracked.includes(c[0]));
    return [1,2].map(i => cells.reduce((sum, c) => sum + c[i], 0) / tracked.length);
  }
  const diam = 2 * a[0].cells.reduce((s, c) => s + c[3], 0) / a[0].cells.length;
  const delta = a.map((f,i) => {
    assert.equal(f.tick, b[i].tick);
    const [x,y] = center(f), [u,v] = center(b[i]);
    return [round(x),round(y),round(u),round(v),round(Math.hypot(x-u, y-v) / diam)];
  });
  return { tracked, diameter: round(diam), delta };
}

export async function branchMotion(open, row, gpu) {
  const { plan, normal, original, seed, scale } = row;
  assert.ok(normal.branch?.pushTicks > 0 && !normal.death, 'Expected a surviving case with observed thrust');
  async function replay(block) {
    const w = await open();
    try {
      assert.equal(await digest(w), original);
      const body = w.living.get(plan.id);
      assert.deepEqual(supportPair(body), plan);
      const ids = new Map(body.massPoints.map((p,i) => [p,i+1]));
      const roles = Object.fromEntries(body.massPoints.map((p,i) => [i+1,p.nodeType]));
      function identify() {
        for (const p of body.massPoints) if (!ids.has(p)) {
          ids.set(p, ids.size+1);
          roles[ids.get(p)] = p.nodeType;
        }
      }
      assert.equal(normal.due, w.tick + plan.support.due);
      while (w.tick < normal.due) { await advance(w, gpu); identify(); }
      const start = await digest(w);
      const branch = new Set(body.massPoints.filter(p => plan.branch.includes(ids.get(p))));
      const targets = new Set([...branch].filter(motor));
      const outlets = [...targets].map(p => ids.get(p));
      const activity = limbFunction(w, body, branch);
      assert.ok(outlets.length && !body[TRIAL]);
      let requests = 0;
      if (block) body[TRIAL] = { blockPoints: targets, block(x,y) { if (x || y) requests++; } };
      const {x: ox, y: oy} = body.getAveragePosition();
      const frames = [];
      let impulses = [];
      Object.defineProperty(w.state.spatialGrid, 'observeRecoil', {
        value(b,p,x,y) {
          if (b === body && targets.has(p) && (x || y)) impulses.push([ids.get(p),round(x),round(y)]);
        },
      });
      function sample() {
        assert.equal(w.living.get(plan.id), body, 'Subject died during the comparison');
        identify();
        const cells = body.massPoints.map(p => [ids.get(p), round(wrapDelta(p.pos.x-ox,w.width)),
          round(wrapDelta(p.pos.y-oy,w.height)), round(p.radius)]);
        const links = body.springs.map(s => [ids.get(s.p1), ids.get(s.p2)]);
        frames.push({ tick: w.tick, cells, links, impulses, energy: round(body.creatureEnergy) });
        impulses = [];
      }
      sample();
      while (w.tick < normal.stop) {
        await advance(w,gpu);
        activity.sample(w);
        sample();
      }
      const sum = activity.summary();
      assert.equal(sum.pushTicks, frames.reduce((s,f) => s+f.impulses.length,0));
      if (block) {
        assert.equal(sum.pushTicks, 0);
        assert.ok(requests > 0);
      } else {
        assert.deepEqual(sum, normal.branch);
        assert.equal(body.creatureEnergy, normal.energyAtEnd);
      }
      return { frames, start, outlets, roles, requests, sum };
    } finally { w.dispose(); }
  }
  const a = await replay(false), b = await replay(true);
  assert.equal(a.start, b.start);
  assert.deepEqual(a.frames[0],b.frames[0]);
  assert.deepEqual(a.outlets,b.outlets);
  return { seed, scale, id: plan.id, support: plan.support.cell, branch: plan.branch, start: a.start,
    outlets: a.outlets, roles: [a.roles,b.roles], active: a.frames, closed: b.frames,
    pushes: a.sum.pushTicks, requests: b.requests, ...separation(a.frames,b.frames,a.outlets) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    'native-gpu': { type: 'boolean' }, out: { type:'string' },
  } });
  const [file, trial] = positionals;
  assert.ok(file && trial && values.out, 'Supply [--native-gpu] --out FILE.json SAVE.ngz TRIAL.json');
  const gpu = values['native-gpu'] ? await nativeFlowProvider() : false;
  const row = JSON.parse(await readFile(trial,'utf8'));
  const result = await branchMotion(() => readWorld(file, undefined, { gpu }), row, gpu);
  await writeFile(values.out,JSON.stringify(result));
  const d = result.delta.map(x => x[4]), peak = Math.max(...d);
  console.log({ id:result.id, pushes: result.pushes, requests:result.requests, tracked:result.tracked,
    diameter:result.diameter, peak, tick:result.active[d.indexOf(peak)].tick, end:d.at(-1) });
}
