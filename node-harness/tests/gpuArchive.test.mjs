import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';
import { launchFeatures } from '../../sim-server/public/observatory/worldFeatures.mjs';

async function exercise(world) {
  const { createScene, readScene } = await import('./observatory/gpuWorld.mjs');
  const { gpuArchive } = await import('./observatory/gpuArchive.mjs');
  const s = createScene(world, { dynamic:true });
  const { device } = s;
  const { state, temp } = world.fluid.solver;
  device.pushErrorScope('validation');
  try {
    let tick = 39;
    const open = () => gpuArchive(s,()=>tick,t=>{tick=t;});
    // Exercise a single buffer crossing multiple staging boundaries.
    const wide = s.storage('Long array',new Float32Array((16*1024*1024+12)/4).fill(42));
    const write = value => {
      for (const buf of [s.clock,state,temp]) device.queue.writeBuffer(buf,0,new Uint32Array([value]));
      device.queue.writeBuffer(wide,wide.size-4,new Float32Array([value]));
      tick = value;
    };
    write(tick);
    const blob = await open().save();
    write(91);
    s.tracked = new Map([...s.tracked].reverse());
    const archive = open();
    const damaged = async i => {
      const byte = new Uint8Array(await blob.slice(i,i+1).arrayBuffer());
      byte[0] ^= 1;
      return new Blob([blob.slice(0,i),byte,blob.slice(i+1)]);
    };
    const wrong = { ...s,world:{...world,seed:world.seed+1} };
    const mismatch = gpuArchive(wrong,()=>tick,t=>{tick=t;});
    // Format changes have a distinct explanation from damaged files.
    const oldHeader = new TextEncoder().encode(JSON.stringify({version:1}));
    const oldFile = new Blob(['BASINGPU',new Uint32Array([oldHeader.length]),
      await crypto.subtle.digest('SHA-256',oldHeader),oldHeader]);
    const invalid = [
      [archive,await damaged(56)], [archive,await damaged(blob.size-1)],
      [archive,blob.slice(0,blob.size-1)], [mismatch,blob],
      [archive,oldFile,'527'],
    ];
    let writes = 0, rejected = 0;
    const original = GPUQueue.prototype.writeBuffer;
    GPUQueue.prototype.writeBuffer = function(...args){ writes++; return original.apply(this,args); };
    try {
      for (const [target,file,reason] of invalid) {
        try { await target.restore(file); } catch (e) {
          if (reason && !e.message.includes(reason)) throw e;
          rejected++;
        }
      }
    } finally { GPUQueue.prototype.writeBuffer = original; }
    const before = tick;
    await archive.restore(blob);
    const bytes = await readScene({device,wide,state,temp,clock:s.clock},['wide','state','temp','clock']);
    const word = x => new Uint32Array(x.buffer)[0];
    return { writes,rejected,before,tick,clock:word(bytes.clock),state:word(bytes.state),temp:word(bytes.temp),
      wide:bytes.wide.at(-1)===39 && bytes.wide.subarray(0,-1).every(x=>x===42) };
  } finally {
    s.destroy();
    const error = await device.popErrorScope();
    if (error) throw new Error(error.message);
  }
}

test('GPU save restores ordered storage and both water planes only after verifying all chunks', {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
},async () => {
  const host = await startChrome({ seed:1467904446,scale:4,habitat:'archipelago',...launchFeatures(),
    controller:'genetic' }, {intervene:exercise});
  try {
    assert.deepEqual(await host.intervene(),{
      writes:0,rejected:5,before:91,tick:39,clock:39,state:39,temp:39,wide:true,
    });
  } finally { await host.dispose(); }
});
