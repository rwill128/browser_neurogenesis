import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

async function family(world) {
  const {createGpuWorld,readScene} = await import('./observatory/gpuWorld.mjs');
  const {PREY_STORAGE,PREY_WORDS} = await import('./observatory/gpuPrey.mjs');
  const {gpuArchive} = await import('./observatory/gpuArchive.mjs');
  const {NodeType:N} = await import('./full-sim/js/classes/constants.js');
  const body = world.population.find(b=>b.springs.length &&
    b.massPoints.some(p=>p.nodeType===N.PREDATOR && !p.thorn));
  body.growthGenome = undefined;
  const sim = await createGpuWorld({...world,population:[body],rocks:[]},null,{expansion:6});
  const s = sim.scene, {device} = s;
  const diets = s.tracked.get(PREY_STORAGE);
  const n = s.points.length, links = s.links.length;
  async function read(i) {
    const state = await readScene({device,diets},['diets']);
    return Array.from(state.diets.slice(i*PREY_WORDS,(i+1)*PREY_WORDS));
  }
  // Inject the allocator's Birth record so the ordinary hooks see a known
  // mutation key and a known slot, including reuse after a death.
  function event(src,dst,seed=0,retire=false) {
    const words = new Uint32Array(36);
    words[0] = 1;
    words.set([src,dst,src*n,dst*n,n,src*links,dst*links,links,0,dst+1,src+1,seed],4);
    new Float32Array(words.buffer).set([100+dst*180,400,1,0,40,1,0,0],16);
    words.set([0,n,links,0],28);
    device.queue.writeBuffer(retire ? s.lost : s.jobs,0,words);
    const encoder = device.createCommandEncoder(), pass = encoder.beginComputePass();
    for (const hook of retire ? s.retireHooks : s.spawnHooks) hook(pass,1);
    pass.end();
    device.queue.submit([encoder.finish()]);
  }
  device.pushErrorScope('validation');
  try {
    const fresh = await read(0);
    const parent = Float32Array.of(.25,-.5,-.75,.5, .25,.5,.75,.5, .5,.75,.25,.5,
      .125,-.25,.375,-.5,.625,-.75,.875,-1, -.5,.5,.75,1);
    device.queue.writeBuffer(diets,0,parent);
    // Version 4 has learned preferences, version 3 has neither system.
    async function previous(version) {
      const tracked = new Map(s.tracked);
      if(version===3)tracked.delete(PREY_STORAGE);
      tracked.delete(s.green.label);
      tracked.delete(s.greenResponse.label);
      const old = await gpuArchive({...s,tracked},()=>sim.tick).save();
      const headerBytes = new DataView(await old.slice(8,12).arrayBuffer()).getUint32(0,true);
      const metadata = JSON.parse(await old.slice(44,44+headerBytes).text());
      const header = new TextEncoder().encode(JSON.stringify({...metadata,version}));
      return new Blob([old.slice(0,8),new Uint32Array([header.length]),
        await crypto.subtle.digest('SHA-256',header),header,old.slice(44+headerBytes)]);
    }
    const legacy=await previous(3), withDiets=await previous(4);
    const file = await sim.save();
    const length = new DataView(await file.slice(8,12).arrayBuffer()).getUint32(0,true);
    const {version} = JSON.parse(await file.slice(44,44+length).text());
    await sim.restore(legacy);
    const migrated = await read(0);
    device.queue.writeBuffer(s.green,0,Float32Array.of(2.5));
    device.queue.writeBuffer(s.greenResponse,0,Float32Array.of(9));
    await sim.restore(withDiets);
    const {green,greenResponse}=await readScene(s,['green','greenResponse']);
    if(green.some(x=>x!==0) || !greenResponse[0] || Math.abs(greenResponse[0])>3)
      throw Error('An older world retained dye or scent from another world');
    if((await read(0)).some((v,i)=>v!==parent[i]))throw Error('Version 4 lost its prey preferences');
    await sim.restore(file);
    const restored = await read(0);
    event(0,1);
    const clone = await read(1);
    // Each key changes just one diet locus, respectively the response
    // to armed prey, one surface marker and the learning rate.
    event(0,2,134);
    event(0,3,128);
    event(0,4,137);
    const mutants = [await read(2),await read(3),await read(4)];
    device.queue.writeBuffer(diets,4*(2*PREY_WORDS+12),parent.slice(12,20));
    event(2,5);
    const descendant = await read(5), original = await read(0);
    event(2,0,0,true);
    const retired = await read(2);
    event(0,2);
    const reused = await read(2);
    const error = await device.popErrorScope();
    if (error) throw new Error(error.message);
    return {fresh,migrated,parent:Array.from(parent),version,restored,clone,mutants,descendant,original,retired,reused};
  } finally { sim.destroy(); }
}

test('GPU prey genes mutate and breed true while experience survives saves but stays with its owner', {
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
}, async t=>{
  const host = await startChrome({seed:1467904446,scale:4,habitat:'archipelago',controller:'genetic',
    dyes:false,fieldOrgans:false,spawnEyes:false,planFloorEnabled:false},{intervene:family});
  t.after(()=>host.dispose());
  const r = await host.intervene();
  assert.equal(r.fresh[23],1);
  assert.deepEqual(r.fresh.slice(12,20),Array(8).fill(0));
  assert.equal(r.version,5);
  assert.deepEqual(r.migrated,r.fresh);
  assert.deepEqual(r.restored,r.parent);
  assert.deepEqual(r.original,r.parent);
  const expected = r.parent.slice().fill(0,12,20);
  assert.deepEqual(r.clone,expected);
  for (const [i,locus] of [2,4,21].entries()) {
    const child = r.mutants[i];
    assert.ok(child[locus]>expected[locus] && child[locus]<=1);
    assert.deepEqual(child.map((v,j)=>j===locus ? expected[j] : v),expected);
  }
  assert.deepEqual(r.descendant,r.mutants[0]);
  assert.deepEqual(r.retired,Array(24).fill(0));
  assert.deepEqual(r.reused,expected);
});
