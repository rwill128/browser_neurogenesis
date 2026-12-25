import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, readdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { runBackground } from '../../scripts/background-run.mjs';
import { openSession } from '../../sim-server/public/observatory/session.mjs';

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'neurogenesis-background-'));
  t.after(()=>rm(dir, {recursive:true, force:true}));
  const path = join(dir,'world.ngz');
  await writeFile(path,'original');
  const states = [];
  let stopped = false, closed = false;
  const engine = {
    tick:12, population:90, viable:true, helpers:3, backend:'WebGPU',
    seed:10, habitat:'archipelago', scale:8,
    async step() { this.tick++; },
    async *stream() { yield Buffer.from('tick '+this.tick); },
    async dispose() { closed = true; },
  };
  const run = () => runBackground(dir, {
    create: async input => { assert.equal(input,path); return engine; },
    interval:0, stopping:()=>stopped,
    report:value=>{
      if (value.state === 'ready') assert.equal(closed,true);
      states.push(value);
    },
  });
  return {engine,run,dir,path,states,stop(){stopped=true;},closed:()=>closed};
}

test('stop during a rolling save publishes the complete tick once and closes before return', async t=>{
  const f = await fixture(t);
  f.engine.stream = async function*() {
    yield Buffer.from('tick ');
    f.stop();
    assert.equal(await readFile(f.path,'utf8'),'original');
    yield Buffer.from(String(this.tick));
  };
  await f.run();
  assert.equal(await readFile(f.path,'utf8'),'tick 13');
  assert.equal(f.states.filter(v=>v.state==='saving').length,1);
  const ready = JSON.parse(await readFile(join(f.dir,'ready.json'),'utf8'));
  assert.deepEqual(ready,f.states.at(-1));
  assert.equal(ready.state,'ready');
  assert.equal(ready.tick,13);
  assert.equal(ready.savedTick,13);
});

test('an interrupted replacement leaves the last complete checkpoint and no partial return', async t=>{
  const f = await fixture(t);
  const partial = f.engine.stream;
  f.engine.stream = async function*() {
    yield* partial.call(this);
    if (this.tick===14) throw Error('failed mid-save');
  };
  await assert.rejects(f.run(),/failed mid-save/);
  assert(f.closed());
  assert.equal(await readFile(f.path,'utf8'),'tick 13');
  assert.deepEqual(await readdir(f.dir),['world.ngz']);
  assert(!f.states.some(v=>v.state==='ready'));
});

test('stopping during launch leaves the starting tick and file intact',async t=>{
  const f = await fixture(t);
  f.stop();
  await f.run();
  assert.equal(f.states.at(-1).tick,12);
  assert.equal(await readFile(f.path,'utf8'),'original');
});

test('a failing producer can retry in the same directory without leaving a late partial file', async t=>{
  const f = await fixture(t);
  const stream = f.engine.stream;
  f.engine.stream = async function*() {
    assert.equal(existsSync(f.path + '.part'), true);
    throw Error('before first byte');
  };
  await assert.rejects(f.run(), /before first byte/);
  assert.deepEqual(await readdir(f.dir), ['world.ngz']);
  assert.equal(await readFile(f.path, 'utf8'), 'original');
  f.engine.stream = async function*() {
    f.stop();
    yield* stream.call(this);
  };
  await f.run();
  assert.equal(await readFile(f.path, 'utf8'), 'tick 14');
});

test('a mismatched return cannot replace the viewer or resume the wrong tick',async t=>{
  let packet;
  const session = openSession(null, v=>{ packet=v; }, assert.fail);
  t.after(()=>session.close());
  await session.start({seed:1321,scale:1,gpu:false});
  session.step();
  await session.clock(false,1);
  const file = await session.save();
  const meta = { seed:packet.seed, scale:packet.scale, habitat:packet.habitat,
    backend:packet.fluid.backend, rules:packet.rules, spawnEyes:packet.spawnEyes, fieldOrgans:packet.fieldOrgans, start:packet.tick, tick:packet.tick };
  session.step();
  await session.clock(false,1);
  const before = packet;
  for (const wrong of [{tick:2},{seed:42},{start:2},{backend:'WebGPU'},{spawnEyes:true},{spawnEyes:undefined},{fieldOrgans:true},{fieldOrgans:undefined}]) {
    await assert.rejects(session.resumeLocal(file,{...meta,...wrong},false), /does not match/);
    assert.equal(packet,before);
    assert.equal((await session.progress()).tick,2);
  }
  await session.resumeLocal(file,meta,false);
  assert.equal(packet.tick,1);
  assert.equal((await session.progress()).playing,false);
});
