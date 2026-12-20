import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { readWorld } from '../../scripts/run-world.mjs';
import { traceSample } from '../../scripts/replay-food-trace.mjs';
import { replayTraceStroke } from '../../scripts/replay-trace-stroke.mjs';

async function fixture(t, tick = 32, rules = 131) {
  const w = await createBasin({ seed: 6, scale: 1, habitat: 'archipelago', rules, gpu: false });
  t.after(() => w.dispose());
  for (let i = 0; i < tick; i++) w.step();
  const dir = await mkdtemp(join(tmpdir(), 'trace-stroke-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'world.ngz'), args = { source, id: 9, cell: 2, ticks: 5 };
  const save = async () => {
    const bytes = new Uint8Array(await new Response(saveStream(w)).arrayBuffer());
    await writeFile(source, bytes);
    return bytes;
  };
  return { w, args, save, b: w.living.get(args.id) };
}

test('a real swimmer samples once at the fork, with matched noise, mixed links and independent physical feedback', async t => {
  const { w, b, args, save } = await fixture(t);
  const nd = b.brain.brainNode.neuronData, s = nd.temporal;
  assert.equal(s.received, null);
  assert.ok(s.products.length);
  // Only mixed links contribute here. Replacing direct rows alone would
  // leave a measurable history effect even with the known zero receipt.
  s.weights.fill(0);
  s.weights.fill(.5, s.slots.length * nd.outputVectorSize / 2);
  for (let i = 0; i < w.fluid.foodTrace.length; i++) w.fluid.foodTrace[i] = i % 2 ? .002 : .01;
  // Limit headroom for an actual partial payment at a known disk radius.
  const p = w.state.particles[0], mouth = b.massPoints[5], radius = p.radius;
  p.pos.x = mouth.pos.x;
  p.pos.y = mouth.pos.y;
  b.creatureEnergy = b.currentMaxEnergy - 1;
  const before = await save(), initial = await digest(w);
  for (let i = 0; i < args.ticks; i++) w.step();
  const expect = await digest(w);
  const r = await replayTraceStroke({ ...args, expect });
  assert.equal(r.initial, initial);
  assert.equal(r.reference, expect);
  assert.deepEqual(new Uint8Array(await readFile(args.source)), before);
  const { ordinary, mean, received, receivedMean, motor } = r.arms;
  assert.equal(ordinary.end, expect);
  assert.equal(ordinary.reserve, b.creatureEnergy);
  assert.equal(ordinary.sample.sites, 10);
  assert.deepEqual(r.history, { receipt: 'zero', slots: 20, traceSlots: 10, products: 8 });
  assert.ok(mean.sample.changed && mean.sample.span > 0);
  assert.equal(mean.sample.mean, ordinary.sample.mean);
  assert.notEqual(ordinary.command.yaw.mean, ordinary.command.yaw.core);
  for (const arm of [received, receivedMean]) assert.equal(arm.command.yaw.mean, arm.command.yaw.core);
  for (const arm of Object.values(r.arms)) {
    assert.equal(arm.command.yaw.z, ordinary.command.yaw.z);
    assert.equal(arm.command.strength.z, ordinary.command.strength.z);
    assert.equal(arm.recoil.tick, r.start + 1);
    const { x, y } = arm.recoil;
    assert.ok(Math.abs(x * Math.sin(arm.physical.angle) - y * Math.cos(arm.physical.angle)) < 1e-12);
    assert.ok(x * Math.cos(arm.physical.angle) + y * Math.sin(arm.physical.angle) > 0);
  }
  assert.deepEqual(motor.command, ordinary.command);
  assert.deepEqual(motor.physical, mean.physical);
  assert.deepEqual(motor.recoil, mean.recoil);
  assert.notEqual(motor.physical.angle, ordinary.physical.angle);
  assert.notDeepEqual(motor.command.feedback, mean.command.feedback);
  assert.notEqual(motor.end, mean.end);
  // Apply the same dose through the earlier receptor hook in a separate
  // copy. All subsequent readings, including other fresh draws, remain live.
  const other = await readWorld(args.source, undefined, { gpu: false });
  t.after(() => other.dispose());
  other.state.spatialGrid.observeTraceInputs = (body, input, start, stride) => {
    if (body.id === args.id) traceSample(body, input, start, stride, 'mean');
  };
  other.step();
  delete other.state.spatialGrid.observeTraceInputs;
  for (let i = 1; i < args.ticks; i++) other.step();
  assert.equal(await digest(other), mean.end);
  assert.deepEqual(r.target, { number: 1, walkKey: p.walkKey });
  const { payments, first } = ordinary.food;
  assert.deepEqual(first, payments[0]);
  assert.equal(first.tick, r.start + 1);
  assert.equal(ordinary.food.firstFromTarget, true);
  assert.equal(first.cell, 6);
  assert.equal(first.grain[2], radius);
  assert.ok(!first.consumed && first.stock > first.amount && first.gap < 0);
  assert.ok(payments.length > 1 && payments[1].grain[2] < radius);
  assert.equal(payments.reduce((a, h) => a + h.amount, 0), ordinary.food.loose);
});

test('uniform water and an unchanged receipt leave the whole trajectory alone', async t => {
  const { w, b, args, save } = await fixture(t, 2);
  const s = b.brain.brainNode.neuronData.temporal;
  w.fluid.foodTrace.fill(0);
  s.weights.fill(.02);
  s.received = s.weights.slice();
  await save();
  const r = await replayTraceStroke({ ...args, ticks: 2 });
  assert.equal(r.history.receipt, 'recorded');
  for (const arm of Object.values(r.arms)) {
    assert.equal(arm.sample.changed, false);
    assert.equal(arm.end, r.reference);
  }
  assert.equal(r.target, null);
});

test('follow an opening grain through a water pulse after the first stroke', async t => {
  const { w, args, save } = await fixture(t);
  const particle = 2, walkKey = w.state.particles[particle - 1].walkKey;
  await save();
  const plain = await replayTraceStroke({ ...args, particle });
  const kicked = await replayTraceStroke({ ...args, particle, pulseRms: -10 });
  assert.deepEqual(kicked.target, { number: particle, walkKey });
  assert.equal(kicked.initial, plain.initial);
  assert.notEqual(kicked.reference, plain.reference);
  assert.equal(kicked.arms.ordinary.end, kicked.reference);
  for (const [mode, arm] of Object.entries(kicked.arms)) {
    assert.deepEqual(arm.command, plain.arms[mode].command);
    assert.deepEqual(arm.physical, plain.arms[mode].physical);
    assert.deepEqual(arm.recoil, plain.arms[mode].recoil);
    assert.equal(arm.pulse.sign, -1);
    assert.ok(Math.abs(arm.pulse.pulseRms - 10) < .0001);
  }
  await assert.rejects(replayTraceStroke({ ...args, particle: w.state.particles.length + 1 }), /Missing opening particle/);
  await assert.rejects(replayTraceStroke({ ...args, pulseRms: 10, ticks: 1 }), /later tick/);
});

test('rejects a different digest, an unsupported organ, or an already held command', async t => {
  const { args, save } = await fixture(t, 33);
  await save();
  await assert.rejects(replayTraceStroke({ ...args, cell: 0 }), /Invalid cell/);
  await assert.rejects(replayTraceStroke({ ...args, cell: 6 }), /mobile swimmer/);
  await assert.rejects(replayTraceStroke({ ...args, expect: 'bad' }), /Unexpected end digest/);
  await assert.rejects(replayTraceStroke(args), /fresh command/);
});

test('a one-sample intervention preserves exposure, color vision, physical draws and the untreated film', async t=>{
  const {w,args,save,b} = await fixture(t,32,134);
  w.fluid.foodTrace.fill(.085);
  const grain=w.state.particles[0];
  Object.assign(grain.pos,b.massPoints[5].pos);
  b.creatureEnergy=b.currentMaxEnergy-2;
  await save();
  const opts={...args,change:true,particle:1};
  await assert.rejects(replayTraceStroke({...args,film:true}),/requires/);
  const out=await replayTraceStroke({...opts,film:true});
  const plain=await replayTraceStroke(opts);
  const {ordinary,levelOnly,received,receivedLevelOnly,motor}=out.arms;
  assert.equal(out.reference,ordinary.end);
  assert.deepEqual(ordinary.command,motor.command);
  assert.deepEqual(levelOnly.physical,motor.physical);
  assert.ok(ordinary.frames[1].levels.some(r=>r&&r[2]!==0));
  for (const [k,a] of Object.entries(out.arms)) {
    assert.equal(a.end,plain.arms[k].end);
    assert.equal(a.frames.length,args.ticks+1);
    assert.equal(a.frames[0].levels,null);
    assert.equal(a.frames[0].tick,out.start);
    assert.equal(a.frames.at(-1).intake,a.food.loose);
    assert.deepEqual(a.frames[1].sensed,ordinary.frames[1].sensed);
    const muted=a===levelOnly || a===receivedLevelOnly;
    assert.deepEqual(a.frames[1].levels,out.change.cells.map(r=>r && [r.level,r.baseline,muted?0:r.signal]));
    assert.equal(a.command.strength.z,ordinary.command.strength.z);
    assert.equal(a.command.yaw.z,ordinary.command.yaw.z);
    assert.ok(a.frames[2].levels.some(r=>r&&r[2]!==0));
    if (a===motor || a===received) assert.deepEqual(a.frames[1].levels,ordinary.frames[1].levels);
  }
});
