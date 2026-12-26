// A resident cohort is built once from the actual basin. No shadow JS
// geometry is advanced. All stages, including the renderer, share storage.
import { axialScale } from '../full-sim/js/engine/linkTissue.mjs';
import { looseStock } from '../full-sim/js/classes/plankton.mjs';
import { elasticSteps } from '../full-sim/js/engine/elasticSteps.mjs';

export function createScene(world) {
  const device = world.fluid.solver?.device;
  if (!device) throw new Error('Resident physics needs WebGPU on the same device as the fluid solver.');
  const { population:bodies, width, height, fluid } = world;
  const points = bodies.flatMap(b => b.massPoints);
  const index = new Map(points.map((p, i) => [p, i]));
  const capacity = points.length;
  const links = bodies.flatMap(b => b.springs.map(spring =>
    ({ spring, a:index.get(spring.p1), b:index.get(spring.p2) })));
  if (!capacity || bodies.some(b => !b.massPoints.length || b.massPoints.length > 64))
    throw new RangeError('The resident solver supports 1 to 64 cells per body.');
  const fieldSize = fluid.size, buffers = [];
  const storage = (label, values) => {
    const size = Math.max(16, typeof values === 'number' ? values : values.byteLength);
    if (size > device.limits.maxStorageBufferBindingSize) throw new RangeError(label+' exceeds GPU storage.');
    const buffer = device.createBuffer({ label, size,
      usage:GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    buffers.push(buffer);
    if (values.byteLength) device.queue.writeBuffer(buffer, 0, values);
    return buffer;
  };
  function destroy() { for (const buf of buffers.splice(0)) buf.destroy(); }
  async function kernel(label, code, slots, entryPoint = 'main') {
    const module = device.createShaderModule({ label, code });
    const pipeline = await device.createComputePipelineAsync({
      label, layout:'auto', compute:{ module, entryPoint }
    });
    const group = device.createBindGroup({ label, layout:pipeline.getBindGroupLayout(0),
      entries:slots.map((buffer, binding) => ({binding,resource:{buffer}})) });
    return (pass, x, y = 1) => {
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
      pass.dispatchWorkgroups(x,y);
    };
  }
  try {
    const shape = [], pose = [], energy = [], starts = [];
    for (const [id,b] of bodies.entries()) {
      const n = b.massPoints.length;
      starts.push(pose.length/4, n, elasticSteps(b, 1/60), +b.springs.some(e => e.isRigid));
      for (const p of b.massPoints) {
        pose.push(p.pos.x, p.pos.y, p.pos.x-p.prevPos.x, p.pos.y-p.prevPos.y);
        shape.push(p.radius, p.mass, id, +!!p.isFixed);
        energy.push(p.localReserve ?? b.creatureEnergy/n, b.currentMaxEnergy/n, 1, p.shell ?? 0);
      }
    }
    // The first word is the GPU clock. The fixed bed follows in cell order.
    const bed = new Float32Array(2+2*fieldSize**2);
    new Uint32Array(bed.buffer)[0] = world.tick;
    const field = new Float32Array(4*fieldSize**2);
    for (let i=0;i<fieldSize**2;i++) {
      bed[2+2*i] = world.state.depthField[i]; bed[3+2*i] = fluid.land?.[i] ?? 0;
      field[4*i] = fluid.Vx[i]; field[4*i+1] = fluid.Vy[i];
      field[4*i+2] = world.state.lightField[i]; field[4*i+3] = world.state.nutrientField[i];
    }
    const particles = world.state.particles;
    const supply = new Float32Array(4*Math.max(particles.length, fluid.config.PARTICLE_POPULATION_CEILING));
    for (const [i,p] of particles.entries())
      supply.set([p.pos.x, p.pos.y, p.radius, looseStock(p) ?? 0], 4*i);
    return { device, world, points, bodies, links, capacity, width, height, fieldSize,
      storage, kernel, destroy, index,
      positions:storage('Position and displacement', new Float32Array(pose)),
      previousPositions:storage('Opening pose', new Float32Array(pose)),
      traits:storage('Tissue geometry', new Float32Array(shape)),
      headers:storage('Body ranges', new Uint32Array(starts)),
      live:storage('Local reserves', new Float32Array(energy)),
      edges:storage('Anatomy', new Float32Array(links.flatMap(({a,b,spring:s}) =>
        [a,b,s.restLength,s.stiffness*axialScale(s)]))),
      flow:storage('Water, light and nutrients', field), food:storage('Plankton', supply),
      forces:storage('External loads', 16*capacity), cues:storage('Motion signals', 16*capacity),
      wakes:storage('Water impulses', 8*fieldSize**2), clock:storage('Clock, depth and land',bed)
    };
  } catch (error) { destroy(); throw error; }
}

// Explicit diagnostic only. Rendering, pacing, energy and physics never read
// these buffers back. Keep all planes in one snapshot at a submission boundary.
export async function readScene(scene, names = ['positions','live']) {
  const {device} = scene;
  const size = names.reduce((sum,k) => sum + scene[k].size, 0);
  const stage = device.createBuffer({size, usage:GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ});
  try {
    const encoder = device.createCommandEncoder();
    let offset = 0;
    for (const k of names) {
      encoder.copyBufferToBuffer(scene[k], 0, stage, offset, scene[k].size);
      offset += scene[k].size;
    }
    device.queue.submit([encoder.finish()]);
    await stage.mapAsync(GPUMapMode.READ);
    const data = stage.getMappedRange(), result = {};
    offset = 0;
    for (const k of names) {
      result[k] = new Float32Array(data.slice(offset, offset + scene[k].size));
      offset += scene[k].size;
    }
    return result;
  } finally { stage.destroy(); }
}

export async function createGpuWorld(world, canvas) {
  const scene = createScene(world), {device} = scene;
  let tick = world.tick, stopped = false;
  const resources = [scene];
  function destroy() {
    stopped = true;
    for (const r of resources.splice(0).reverse()) r.destroy?.();
  }
  try {
    const factories = [
      import('./gpuWater.mjs').then(m=>m.createGpuWater),
      import('./gpuFood.mjs').then(m=>m.createGpuFood),
      import('./gpuLife.mjs').then(m=>m.createGpuLife),
      import('./gpuMotion.mjs').then(m=>m.createGpuMotion),
      import('./gpuElastic.mjs').then(m=>m.createGpuElastic),
      import('./gpuContacts.mjs').then(m=>m.createGpuContacts),
    ];
    const stages = await Promise.allSettled(factories.map(async f => {
      const stage = await (await f)(scene);
      resources.push(stage);
      return stage;
    }));
    const failure = stages.find(s=>s.status === 'rejected');
    if (failure) throw failure.reason;
    const [water, food, life, motion, elastic, contacts] = stages.map(s=>s.value);
    const pursuit = await (await import("./gpuPursuit.mjs")).createGpuPursuit(scene,contacts);
    resources.push(pursuit);
    const view = canvas && await (await import('./gpuBodyView.mjs')).createGpuBodyView(scene, canvas);
    if (view) resources.push(view);
    return {
      scene, destroy, get tick() { return tick; },
      done:()=>device.queue.onSubmittedWorkDone(),
      submit(count, camera) {
        if (stopped || world.fluid.solver?.device !== device) throw new Error('GPU world is no longer active.');
        if (!Number.isSafeInteger(count) || count < 0 || count > 64) throw new RangeError('Invalid tick batch');
        const encoder = device.createCommandEncoder();
        if (count) {
          const pass = encoder.beginComputePass();
          for (let i=0; i<count; i++) {
            water.encode(pass);
            food.encode(pass);
            pursuit.encode(pass);
            motion.encode(pass);
            elastic.encode(pass);
            contacts.encode(pass);
            life.encode(pass);
          }
          pass.end();
        }
        if (view) view.encode(encoder,camera);
        device.queue.submit([encoder.finish()]);
        tick += count;
      }
    };
  } catch (error) { destroy(); throw error; }
}
