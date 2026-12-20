import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { layerWork } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { SECTOR_ANGLE } from '../../sim-server/public/full-sim/js/classes/shellRing.mjs';
import { FangPass } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { readWorld } from '../../scripts/run-world.mjs';
import { replayCoating } from '../../scripts/replay-coating.mjs';

const trial = { attacker: 25, fang: 10, prey: 26, target: 6, at: 98 };

async function checkpoint(t, rules = 125, until = rules === 125 ? 95 : 0) {
  const dir = await mkdtemp(join(tmpdir(), 'ng-coating-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'prior.ngz');
  const w = await createBasin({ seed: 4093, scale: 1, rules, habitat: 'basin', gpu: false });
  t.after(() => w.dispose());
  while (w.tick < until) w.step();
  await writeFile(source, new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  return { w, source };
}

test('a natural bite through a gap pays, while the same loading on the opposite coating does not', async t => {
  const { w, source } = await checkpoint(t);
  while (w.tick < trial.at - 1) w.step();
  const a = w.living.get(trial.attacker), p = w.living.get(trial.prey).massPoints[trial.target - 1];
  const before = await digest(w), prior = a.energyGainedFromPredation, angle = p.ring.angle;
  w.step();
  const end = await digest(w);
  const { initial, reference, original, rotated, contact, gainDifference } = await replayCoating({ source, ...trial });
  assert.equal(initial, before);
  assert.equal(original.end, reference);
  assert.equal(reference, end);
  assert.notEqual(rotated.end, end);
  assert.equal(original.orientation, angle);
  assert.equal(Math.abs(rotated.orientation - angle), Math.PI);
  assert.equal(contact.targetLocus, p.policyOrigin);
  assert.deepEqual(contact.targetCenter, [p.pos.x, p.pos.y]);
  assert.equal(original.contacted, 0);
  assert.equal(original.gain, contact.bareGain);
  assert.ok(original.gain > 0 && Math.abs(a.energyGainedFromPredation - prior - original.gain) < 1e-10);
  assert.ok(Math.abs(contact.available - original.gain - p.localReserve) < 1e-10);
  assert.equal(rotated.contacted, original.opposite);
  assert.equal(rotated.cost, rotated.contacted * layerWork(contact.width, contact.hardness));
  assert.ok(original.cost < contact.work && contact.work < rotated.cost && rotated.remaining > 0);
  assert.equal(rotated.gain, 0);
  assert.equal(gainDifference, original.gain);
});

test('wrong tick, wrong tooth, missing ring and a legacy checkpoint cannot stand in for a paired bite', async t => {
  const finish = FangPass.prototype.finish;
  const { source } = await checkpoint(t);
  const replay = change => replayCoating({ source, ...trial, ...change });
  await assert.rejects(replay({ at: 95 }), /before the contact/);
  await assert.rejects(replay({ fang: 1 }), /different fang/);
  await assert.rejects(replay({ target: 1 }), /No matching strike/);
  await assert.rejects(replay({ target: 2 }), /nonuniform coating/);
  await assert.rejects(replay({ target: 0 }), /one-based/);
  const old = await checkpoint(t, 124);
  await assert.rejects(replay({ source: old.source }), /predates directional/);
  assert.equal(FangPass.prototype.finish, finish);
});

// Independent interval intersections against the sparse, pre-impact layer.
// At t88 the tip is straddling the material-coordinate seam.
function coverage(arcs, start, count) {
  let sum = 0;
  for (let i = 0; i < arcs.length; i += 2) {
    for (const shift of [0, 32]) {
      const from = (i ? arcs[i-2] : 0) + shift, to = arcs[i] + shift;
      sum += arcs[i+1] * Math.max(0, Math.min(to, start + count) - Math.max(from, start));
    }
  }
  return sum / count;
}

test('polarized sensing sees the original layer before the turn in R132 and a fractional R133 sweep', async t => {
  for (const rules of [132, 133]) {
    const { source, w } = await checkpoint(t, rules, 87);
    const early = await readWorld(source, undefined, { gpu: false });
    t.after(() => early.dispose());
    const target = world => world.living.get(26).massPoints[5];
    const trace = world => {
      const nd = world.living.get(26).brain.brainNode.neuronData;
      const p = target(world);
      const i = nd.policyLayout.inputs.indexOf(`organ/${p.policyOrigin}/${p.nodeType}/Food trace`);
      assert.ok(i >= 0);
      return nd.pendingState[i];
    };
    // Moving the coat one stage too early really does change this receptor.
    const r = target(early).ring;
    r.angle += r.angle > 0 ? -Math.PI : Math.PI;
    early.step();
    w.step();
    assert.notEqual(trace(w), trace(early));
    const result = await replayCoating({ source, ...trial, at: 88, sweep: rules === 133 });
    const { original, rotated, contact, sweep, decisions } = result;
    assert.equal(result.reference, await digest(w));
    assert.equal(original.end, result.reference);
    assert.equal(decisions.find(d => d.id === 26).targetTrace, trace(w));
    assert.deepEqual(decisions.map(d => [d.id, d.draws]).sort(), [[25, 3], [26, 2]]);
    assert.equal(original.impactOrientation, target(w).ring.angle);
    assert.ok(Math.abs(Math.abs(original.impactOrientation - rotated.impactOrientation) - Math.PI) < 1e-12);
    assert.ok(original.gain > 0 && rotated.gain === 0);
    if (rules === 132) {
      assert.equal(result.priorArcs, undefined);
      assert.ok(Number.isInteger(original.start) && Number.isInteger(contact.count));
      continue;
    }
    assert.ok(!Number.isInteger(original.start) && !Number.isInteger(contact.count));
    assert.ok(original.start + contact.count > 32);
    assert.deepEqual(sweep.priorArcs, result.priorArcs);
    assert.deepEqual(original.arcsAfter, target(w).ring.arcs);
    assert.notDeepEqual(sweep.priorArcs, original.arcsAfter);
    assert.equal(sweep.rows.length, 32);
    const { count } = contact;
    assert.ok(Math.abs(count - contact.width / (target(w).radius * SECTOR_ANGLE)) < 1e-12);
    for (const [i, row] of sweep.rows.entries()) {
      assert.ok(Math.abs(row.start - (original.start - i + 32) % 32) < 2e-12);
      assert.ok(Math.abs(coverage(sweep.priorArcs, row.start, count) - row.contacted) < 1e-12);
      assert.ok(Math.abs(coverage(row.arcsAfter, row.start, count) - row.remaining) < 1e-12);
      assert.equal(row.gain > 0, contact.work > row.cost);
    }
  }
});

test('full sweep covers every footprint and reconstructs the intact input without including damage from this strike',async t=>{
  const {source}=await checkpoint(t);
  const {sweep:{prior,rows},contact,original,rotated}=await replayCoating({...trial,source,sweep:true});
  assert.equal(rows.length,32);
  assert.equal(new Set(rows.map(r=>r.start)).size,32);
  assert.deepEqual(rows[0],original);
  assert.deepEqual(rows[16],rotated);
  assert.equal(prior.reduce((x,y)=>x+y,0)/32,contact.mean);
  for (const r of rows) {
    let sum=0;
    for (let i=0;i<32;i++) {
      const k=(r.start+i)%32;
      if (i<contact.count) sum+=prior[k];
      else assert.equal(r.thicknessAfter[k],prior[k]);
    }
    assert.equal(sum/contact.count,r.contacted);
    assert.equal(r.gain>0,contact.work>r.cost);
  }
});
