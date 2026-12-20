// Turn the material around one living cell, leaving the body and tooth alone.
// Compare one actual solver contact, including its normal and friction work.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { RING_RULES, SECTORS, SECTOR_ANGLE } from '../sim-server/public/full-sim/js/classes/shellRing.mjs';
import { layerWork } from '../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { captureRngSnapshot } from '../sim-server/public/full-sim/js/engine/rngState.mjs';
import { loadFrames } from '../sim-server/public/observatory/checkpoints.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { readWorld } from './run-world.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';

const pose = body => body.massPoints.map(p =>
  [p.pos.x, p.pos.y, p.prevPos.x, p.prevPos.y, p.radius, p.mass]);

async function measure(w, { attacker, fang, prey, target, at, gpu, sweep }, steps) {
  const a = w.living.get(attacker), b = w.living.get(prey);
  const tip = a?.massPoints[fang - 1], cell = b?.massPoints[target - 1];
  assert.ok(tip && cell?.ring, 'Choose a living fang and a cell with a nonuniform coating before this tick');
  const grid = w.state.spatialGrid;
  assert.ok(!('observeLoad' in grid) && !('observeStrike' in grid));
  // At the preceding checkpoint boundary nothing else reads the direction
  // before the ordinary turn of the joints. Reject any earlier contact on
  // this cell. Later contacts do not contribute to the measured payment.
  const angle = cell.ring.angle;
  if (steps) {
    const next = angle + steps*SECTOR_ANGLE;
    cell.ring.angle = next > Math.PI ? next - 2*Math.PI : next;
  }
  const orientation = cell.ring.angle;
  let hit, potential;
  function strike(body, victim, f, p, paid, before, after, bare) {
    if (body === a && victim === b && f === tip && p === cell) potential = bare;
  }
  function observe(body, victim, f, p, tooth, load, before, after, paid) {
    if (p !== cell || hit) return;
    assert.ok(body === a && victim === b && f === tip, 'A different fang reached this cell first');
    assert.ok(w.tick === at && a.massPoints[fang - 1] === f && b.massPoints[target - 1] === p,
      'The contact changed tick or cell index');
    assert.ok(load?.patch && potential > 0, 'Expected a closing contact with room to feed');
    const { patch, ...reaction } = load;
    const hardness = victim.surfaceGenes.hardness;
    hit = {
      poses: [pose(a), pose(b)],
      contact: {
        fangLocus: f.policyOrigin, targetLocus: p.policyOrigin, hardness,
        fangCenter: [f.pos.x, f.pos.y], targetCenter: [p.pos.x, p.pos.y],
        location: [p.pos.x - load.nx * p.radius, p.pos.y - load.ny * p.radius],
        bearing: patch.angle, count: patch.count, mean: patch.meanBefore,
        bareGain: potential, ...reaction,
      },
      result: { orientation, start: patch.start, contacted: before, opposite: patch.opposite,
        ...(sweep && { angleAfter:cell.ring?.angle, thicknessAfter:cell.ring?.thickness.slice() }),
        cost: before * layerWork(load.width, hardness), gain: paid, remaining: after, meanAfter: patch.meanAfter },
    };
  }
  Object.defineProperties(grid, {
    observeStrike: { configurable: true, value: strike },
    observeLoad: { configurable: true, value: observe },
  });
  try { await advance(w, gpu); }
  finally { delete grid.observeStrike; delete grid.observeLoad; }
  assert.ok(hit, 'No matching strike on the requested tick');
  hit.result.end = await digest(w);
  hit.cursor = captureRngSnapshot(w.checkpoint.rng);
  return hit;
}

export async function replayCoating(options) {
  const { source, attacker, prey, fang, target, at, gpu = false } = options;
  assert.ok([attacker, prey, fang, target, at].every(Number.isSafeInteger) &&
    attacker >= 0 && prey >= 0 && attacker !== prey && fang >= 1 && target >= 1 && at > 0,
    'Use distinct body IDs, one-based cell numbers and a positive contact tick');
  const settings = { gpu, maxScale: MAX_HEADLESS_SCALE };
  const w = await readWorld(source, undefined, settings);
  const blocks = [], report = { seed: w.seed, habitat: w.habitat, scale: w.scale, rules: w.rules,
    start: w.tick, at, attacker, fang, prey, target };
  try {
    assert.ok(w.rules >= RING_RULES, 'The checkpoint predates directional coating');
    assert.equal(!!w.fluid.solver, !!gpu, 'Match --native-gpu to the save');
    assert.ok(w.tick < at, 'Start from a checkpoint before the contact');
    while (w.tick < at - 1) await advance(w, gpu);
    report.initial = await digest(w, blocks);
    await advance(w, gpu);
    report.reference = await digest(w);
  } finally { w.dispose(); }

  async function fork(rotate) {
    const copy = await loadFrames(ReadableStream.from(blocks), undefined, settings);
    try {
      assert.equal(await digest(copy), report.initial, 'Different pre-contact checkpoint');
      return await measure(copy, options, rotate);
    } finally { copy.dispose(); }
  }
  const normal = await fork(0);
  assert.equal(normal.result.end, report.reference, 'The observed tick diverged from the untouched world');
  const original = normal.result;
  async function turn(steps) {
    const turned = await fork(steps);
    assert.deepEqual(turned.poses, normal.poses, 'Changed physical pose or mass');
    assert.deepEqual(turned.contact, normal.contact, 'Changed contact geometry, loading, material mean or bare payout');
    assert.deepEqual(turned.cursor, normal.cursor, 'Changed random draws');
    assert.equal(turned.result.start, (original.start-steps+SECTORS)%SECTORS, 'Did not reach the intended patch');
    return turned.result;
  }
  const rotated = await turn(SECTORS/2);
  assert.equal(original.contacted, rotated.opposite);
  assert.equal(rotated.contacted, original.opposite);
  if (options.sweep) {
    // At opposite orientations the touched sets are disjoint. Each
    // untouched half preserves the other's pre-strike material, including
    // any repair or dilution between the checkpoint and the impact.
    const rows = [original];
    for (let i=1;i<SECTORS;i++) rows.push(i===SECTORS/2 ? rotated : await turn(i));
    const count = normal.contact.count;
    const inside = (i,r) => (i-r.start+SECTORS)%SECTORS < count;
    assert.ok(rows.every(r=>r.thicknessAfter), 'This contact collapses a ring. Use the two-orientation comparison.');
    const prior = original.thicknessAfter.map((v,i)=>inside(i,original) ? rotated.thicknessAfter[i] : v);
    for (const r of rows) {
      let sum=0;
      for (let i=0;i<SECTORS;i++) {
        if (inside(i,r)) sum+=prior[i];
        else assert.equal(r.thicknessAfter[i],prior[i]);
      }
      assert.ok(Math.abs(sum/count-r.contacted)<1e-12);
    }
    report.sweep = {prior,rows};
  }
  return { ...report, contact: normal.contact, original, rotated, gainDifference: original.gain - rotated.gain };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const numbers = ['at', 'attacker', 'fang', 'prey', 'target'];
  const { values: v } = parseArgs({ options: {
    ...Object.fromEntries(['resume', ...numbers].map(key => [key, { type: 'string' }])),
    'native-gpu': { type: 'boolean' }, sweep: {type:'boolean'}, help: { type: 'boolean' },
  } });
  if (v.help || !v.resume || !numbers.every(k => /^\d+$/.test(v[k]))) {
    console.error('node scripts/replay-coating.mjs --resume WORLD.ngz --at TICK --attacker ID --fang CELL --prey ID --target CELL [--native-gpu] [--sweep]');
    console.error('Cells are one-based. This must be the first contact on the wounded cell during that tick.');
    console.error('Orientation is the pre-tick angle of sector zero in radians. Gain is gross intake at this contact alone.');
    if (!v.help) process.exitCode = 1;
  } else {
    const trial = Object.fromEntries(numbers.map(k => [k, Number(v[k])]));
    console.log(JSON.stringify(await replayCoating({ source: v.resume, ...trial, sweep:v.sweep,
      gpu: v['native-gpu'] ? await nativeFlowProvider() : false })));
  }
}
