import { prepareGutSeeding } from './gpuDigestion.mjs';
import { watchStorage, nextArena, migrate } from './gpuGrowth.mjs';
import { gpuArchive, inspectGpuArchive } from './gpuArchive.mjs';
import { GREEN_FIELD, GREEN_RESPONSE } from './gpuGreen.mjs';
// A resident cohort is built once from the actual basin. No shadow JS
// geometry is advanced. All stages, including the renderer, share storage.
import { axialScale } from '../full-sim/js/engine/linkTissue.mjs';
import { looseStock } from '../full-sim/js/classes/plankton.mjs';
import { elasticSteps } from '../full-sim/js/engine/elasticSteps.mjs';

import { seedSwivels } from './gpuSwivel.mjs';
import { allocateJoints, createGpuJoints } from './gpuJoints.mjs';
import { compileBody } from './gpuBlueprint.mjs';
import { setupLifecycle, createLifecycle } from './gpuLifecycle.mjs';
import { BLUE_ARMOR, VIOLET_POISON } from './gpuMorphology.mjs';

export function createScene(world, {dynamic=false, expansion, arena, founders, seedSwivelNodes=true, seedDispersal=false, auditFangs=false, disableFangFeeding=false}={}) {
  const device = world.fluid.solver?.device;
  if (!device) throw new Error('Resident physics needs WebGPU on the same device as the fluid solver.');

  const { width, height, fluid } = world;
  const rebuilding = !!founders;
  const bodies = founders?.bodies ?? (dynamic ? world.population.map(b=>compileBody(b,fluid.config)) : world.population);
  if(dynamic && !rebuilding && seedSwivelNodes)seedSwivels(bodies,world.seed);
  const points = founders?.points ?? bodies.flatMap(b => b.massPoints);
  const index = founders?.index ?? new Map(points.map((p, i) => [p, i]));
  // Shorter plans can come to dominate. Keep extra identity slots so
  // that a compact descendant can still use free mesh storage.
  const factor = dynamic ? expansion ?? (bodies.length > 4000 ? 3 : bodies.length>1000 ? 4 : 6) : 1;
  if (!(factor >= 1 && factor <= 16)) throw new RangeError('Invalid arena expansion');
  const capacity = arena?.capacity ?? Math.ceil(points.length*factor);
  const bodyCapacity = arena?.bodyCapacity ?? Math.ceil(bodies.length*(!dynamic || expansion!=null ? factor : factor+1));
  const links = founders?.links ?? bodies.flatMap(b => b.springs.map(spring =>
    ({ spring, a:index.get(spring.p1), b:index.get(spring.p2) })));
  if (!capacity || bodies.some(b => !b.massPoints.length || b.massPoints.length > 64))
    throw new RangeError('The resident solver supports 1 to 64 cells per body.');
  const edgeCapacity = arena?.edgeCapacity ?? Math.ceil(links.length*factor);
  if (![capacity,bodyCapacity,edgeCapacity].every(v=>Number.isSafeInteger(v) && v<=2**24) ||
      capacity<points.length || bodyCapacity<bodies.length || edgeCapacity<links.length)
    throw new RangeError('Invalid GPU storage dimensions.');
  const fieldSize = fluid.size, buffers = [], tracked = new Map();
  function track(buffer) {
    if (tracked.has(buffer.label)) throw new Error('Duplicate GPU buffer ' + buffer.label);
    tracked.set(buffer.label,buffer);
  }
  const storage = (label, values, bytes=0, {save=true,indirect=false}={}) => {
    const size = Math.max(16, bytes, typeof values === 'number' ? values : values.byteLength);
    if (size > device.limits.maxStorageBufferBindingSize) throw new RangeError(label+' exceeds GPU storage.');
    const buffer = device.createBuffer({ label, size,
      usage:GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST | (indirect ? GPUBufferUsage.INDIRECT : 0) });
    buffers.push(buffer);
    if(dynamic && save) track(buffer);
    if (values.byteLength) device.queue.writeBuffer(buffer, 0, values);
    return buffer;
  };
  function destroy() { for (const buf of buffers.splice(0)) buf.destroy(); }
  async function kernel(label, code, slots, entryPoint = 'main') {
    const module = device.createShaderModule({ label, code });
    const pipeline = await device.createComputePipelineAsync({
      label, layout:'auto', compute:{ module, entryPoint }
    }).catch(async error=>{
      const {messages}=await module.getCompilationInfo();
      const details=messages.filter(m=>m.type==='error').map(m=>m.lineNum+': '+m.message);
      if(!details.length)throw error;
      throw new Error(label+'\n'+details.join('\n'),{cause:error});
    });
    const group = device.createBindGroup({ label, layout:pipeline.getBindGroupLayout(0),
      entries:slots.map((buffer, binding) => ({binding,resource:{buffer}})) });
    const run = (pass, x, y = 1) => {
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
      pass.dispatchWorkgroups(x,y);
    };
    run.indirect=(pass,args)=>{
      pass.setPipeline(pipeline); pass.setBindGroup(0,group);
      pass.dispatchWorkgroupsIndirect(args,0);
    };
    return run;
  }
  try {
    const shape = [], pose = [], energy = [], starts = [];
    // Replacement scenes get all of these planes from the previous GPU
    // buffers or a verified archive. Skip staging a second opening world.
    if (!rebuilding) for (const [id,b] of bodies.entries()) {
      const n = b.massPoints.length;
      // Include dormant springs and the stiffest descendant allowed by
      // the mutation bounds when calculating the integration margin.
      starts.push(pose.length/4, n, elasticSteps(b, (dynamic ? Math.sqrt(1.25) : 1)/60), +b.springs.some(e => e.isRigid));
      for (const p of b.massPoints) {
        pose.push(p.pos.x-width*Math.floor(p.pos.x/width), p.pos.y-height*Math.floor(p.pos.y/height),
          p.pos.x-p.prevPos.x, p.pos.y-p.prevPos.y);
        shape.push(p.radius, p.mass, id, +!!p.isFixed);
        const count = b.core ?? n;
        // Passive surfaces have zero storage. Only violet uses the last
        // field for armed (-1), missing tip (-2) or missing stem (-3).
        if (p.nodeType===VIOLET_POISON) energy.push(0,0,1,-1);
        else if (p.nodeType===BLUE_ARMOR) energy.push(0,0,p.gpuBud ? 0 : 1,0);
        else energy.push(p.gpuBud ? 0 : p.localReserve ?? b.creatureEnergy/count,
          b.currentMaxEnergy/count, p.gpuBud ? 0 : 1, 0);
      }
    }
    // The first word is the GPU clock. The fixed bed follows in cell order.
    const bed = new Float32Array(rebuilding ? 0 : 2+2*fieldSize**2);
    if (!rebuilding) new Uint32Array(bed.buffer)[0] = world.tick;
    const field = new Float32Array(rebuilding ? 0 : 4*fieldSize**2);
    if (!rebuilding) for (let i=0;i<fieldSize**2;i++) {
      bed[2+2*i] = world.state.depthField[i]; bed[3+2*i] = fluid.land?.[i] ?? 0;
      field[4*i] = fluid.Vx[i]; field[4*i+1] = fluid.Vy[i];
      field[4*i+2] = world.state.lightField[i]; field[4*i+3] = world.state.nutrientField[i];
    }
    const particles = world.state.particles;
    const foodBytes = 16*Math.max(particles.length, fluid.config.PARTICLE_POPULATION_CEILING);
    const supply = new Float32Array(rebuilding ? 0 : foodBytes/4);
    if (!rebuilding) for (const [i,p] of particles.entries())
      supply.set([p.pos.x, p.pos.y, p.radius, looseStock(p) ?? 0], 4*i);
    return { device, world, points, bodies, links, capacity, width, height, fieldSize,
      storage, kernel, destroy, index, dynamic, rebuilding, bodyCapacity, edgeCapacity, track, tracked, seedSwivelNodes, swivelFounders:seedSwivelNodes, auditFangs, disableFangFeeding,
      seedDispersal,
      positions:storage('Position and displacement', new Float32Array(pose),16*capacity),
      previousPositions:storage('Opening pose', new Float32Array(pose),16*capacity),
      traits:storage('Tissue geometry', new Float32Array(shape),16*capacity),
      headers:storage('Body ranges', new Uint32Array(starts),16*bodyCapacity),
      live:storage('Local reserves', new Float32Array(energy),16*capacity),
      edges:storage('Anatomy', rebuilding ? 0 : new Float32Array(links.flatMap(({a,b,spring:s}) =>
        [a,b,s.restLength,s.stiffness*axialScale(s)])),16*edgeCapacity),
      flow:storage('Water, light and nutrients', field,16*fieldSize**2), food:storage('Plankton', supply,foodBytes),
      green:storage(GREEN_FIELD,4*fieldSize**2),
      greenResponse:dynamic ? storage(GREEN_RESPONSE,4*bodyCapacity) : null,
      forces:storage('External loads', 16*capacity), cues:storage('Motion signals', 16*capacity),
      wakes:storage('Water impulses', 8*fieldSize**2), clock:storage('Clock, depth and land',bed,8+8*fieldSize**2)
    };
  } catch (error) { destroy(); throw error; }
}

// Explicit diagnostic only. Rendering, pacing, energy and physics never read
// these buffers back. Keep all planes in one snapshot at a submission boundary.
export async function readScene(scene, names = ['positions','live']) {
  const {device} = scene;
  const size = names.reduce((sum,k) => sum + scene[k].size, 0);
  // The combined diagnostic planes can exceed maxBufferSize on a 32×
  // world even though each individual simulation buffer fits. Submit all
  // chunks synchronously before awaiting any of the mapped results.
  if (size>device.limits.maxBufferSize) {
    const mid=Math.floor(names.length/2);
    const parts=await Promise.all([readScene(scene,names.slice(0,mid)),readScene(scene,names.slice(mid))]);
    return Object.assign(...parts);
  }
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

async function buildWorld(world, canvas, options) {
  const scene = createScene(world, {...options,dynamic:true}), {device} = scene;
  let tick = world.tick, stopped = false;
  const resources = [scene];
  function destroy(keepCanvas=false) {
    stopped = true;
    for (const r of resources.splice(0).reverse()) r.destroy?.(keepCanvas);
  }
  try {
    setupLifecycle(scene);
    allocateJoints(scene);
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
    const cycle = await createLifecycle(scene,contacts);
    const joints=await createGpuJoints(scene,contacts,options.lockJoints);
    const seedGuts=await prepareGutSeeding(scene);
    function restoreAnatomy(legacy,needsSeedGenes=false) {
      if(legacy)seedGuts?.();
      cycle.restored(needsSeedGenes);
      scene.fangView?.clearHistory();
    }
    if(seedGuts && !scene.rebuilding)restoreAnatomy(true);
    const pressure=options.autoGrow && await watchStorage(scene);
    if(pressure)resources.push(pressure);
    return {
      ...gpuArchive(scene,()=>tick,(t,legacy,needsSeedGenes)=>{
        tick=t;
        restoreAnatomy(legacy,needsSeedGenes);
        pursuit.restored(t);
        joints.restored();
      }),
      scene, destroy, pressure,
      resume(t){tick=t; pursuit.restored(t);},
      get tick() { return tick; },
      census:()=>cycle.census(readScene),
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
            cycle.prey?.open(pass);
            pursuit.encode(pass);
            motion.encode(pass);
            joints.encode(pass,tick+i);
            elastic.encode(pass);
            contacts.encode(pass);
            cycle.prey?.settle(pass);
            life.encode(pass,tick+i+1);
            cycle.encode(pass,tick+i+1);
          }
          pass.end();
        }
        if (view) view.encode(encoder,camera);
        device.queue.submit([encoder.finish()]);
        tick += count;
      }
    };
  } catch (error) { destroy(scene.rebuilding); throw error; }
}

// Keep the public world stable while pipelines and bind groups change.
export async function createGpuWorld(world,canvas,options={}) {
  const settings={autoGrow:true,seedDispersal:true,...options};
  let current=await buildWorld(world,canvas,settings);
  const {device,bodies,points,links,index}=current.scene;
  const founders={bodies,points,links,index};
  let pending=null, lastCheck=current.tick, resizing=false, destroyed=false;
  let growthError=null, expansions=0;
  async function replace(arena,blob) {
    const old=current;
    let candidate, result;
    resizing=true;
    try {
      // Leave the original buffers and canvas usable on allocation failure.
      device.pushErrorScope('out-of-memory');
      device.pushErrorScope('validation');
      try {
        candidate=await buildWorld(world,canvas,{...settings,arena,founders});
        if(!blob){
          await migrate(old.scene,candidate.scene);
          candidate.scene.swivelFounders=old.scene.swivelFounders;
          candidate.resume(old.tick);
        }
      } finally {
        const [invalid,oom]=await Promise.all([device.popErrorScope(),device.popErrorScope()]);
        if(oom || invalid)throw new Error((oom || invalid).message || 'Insufficient GPU memory.');
      }
      if(destroyed)throw new Error('GPU world was closed.');
      if(blob)result=await candidate.restore(blob);
      if(destroyed)throw new Error('GPU world was closed.');
      current=candidate;
      old.destroy(true);
      if(!blob)expansions++;
      return result;
    } finally {
      if(candidate && candidate!==current)candidate.destroy(true);
      resizing=false;
    }
  }
  async function check() {
    const usage=await current.pressure.read();
    const arena=nextArena(current.scene,usage);
    if(arena && !destroyed)await replace(arena);
  }
  function monitor() {
    lastCheck=current.tick;
    pending=check().catch(error=>{if(!destroyed)growthError=error;}).finally(()=>{pending=null;});
    return pending;
  }
  return {
    get scene(){return current.scene;},
    get tick(){return current.tick;},
    get resizing(){return resizing;},
    get expansions(){return expansions;},
    get growthError(){return growthError;},
    destroy(){destroyed=true;current.destroy();},
    submit(count,camera){
      if(resizing)throw new Error('Wait for GPU storage expansion to finish.');
      if(count && growthError)throw growthError;
      current.submit(count,camera);
      if(current.pressure && !pending && current.tick-lastCheck>=64)monitor();
    },
    async done(){
      const fence=current.done();
      await Promise.all([fence,pending]);
    },
    async census(){if(pending)await pending;return current.census();},
    async save(){if(pending)await pending;return current.save();},
    async restore(blob){
      if(pending)await pending;
      const arena=await inspectGpuArchive(current.scene,blob);
      const different=Object.keys(arena).some(k=>arena[k]!==current.scene[k]);
      const result=different ? await replace(arena,blob) : await current.restore(blob);
      growthError=null;
      expansions=0;
      lastCheck=current.tick;
      if(current.pressure)await monitor();
      return result;
    }
  };
}
