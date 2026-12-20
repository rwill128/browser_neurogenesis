import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { layerWork } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { replayCoating } from '../../scripts/replay-coating.mjs';

const trial = { attacker: 25, fang: 10, prey: 26, target: 6, at: 98 };

async function checkpoint(t, rules = 125) {
  const dir = await mkdtemp(join(tmpdir(), 'ng-coating-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'prior.ngz');
  const w = await createBasin({ seed: 4093, scale: 1, rules, habitat: 'basin', gpu: false });
  t.after(() => w.dispose());
  if (rules === 125) while (w.tick < 95) w.step();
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
  const { source } = await checkpoint(t);
  const replay = change => replayCoating({ source, ...trial, ...change });
  await assert.rejects(replay({ at: 95 }), /before the contact/);
  await assert.rejects(replay({ fang: 1 }), /different fang/);
  await assert.rejects(replay({ target: 1 }), /No matching strike/);
  await assert.rejects(replay({ target: 2 }), /nonuniform coating/);
  await assert.rejects(replay({ target: 0 }), /one-based/);
  const old = await checkpoint(t, 124);
  await assert.rejects(replay({ source: old.source }), /predates directional/);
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
