// Run with node scripts/bench-spring-gpu.mjs [snapshot tick]. A disposable
// Chrome world supplies anatomy and poses. No production solver is replaced.
// Measures one internal spring-force evaluation, NOT integration or ticks.
// Repeating the same snapshot measures throughput, not trajectory stability.
import { startChrome } from './webgpu-world.mjs';
import { launchFeatures } from '../sim-server/public/observatory/worldFeatures.mjs';

// Serialized by Playwright into isolated hardware Chrome.
async function probe(w, tick) {
  const { DT } = await import('./observatory/world.mjs');
  const { elasticSteps } = await import('./full-sim/js/engine/elasticSteps.mjs');
  const { axialScale } = await import('./full-sim/js/engine/linkTissue.mjs');
  for (let i = 0; i < tick; i++) {
    w.step();
    await w.fluid.settled();
  }
  const { device } = w.fluid.solver;
  const points = [], links = [], roots = [], counts = [];
  const incident = [];
  // The first substep in advanceElastic divides Verlet displacement by n.
  // Only this disposable snapshot is edited. It never advances again.
  for (const b of w.population) {
    const n = elasticSteps(b, DT);
    const ids = new Map();
    for (const p of b.massPoints) {
      ids.set(p, points.length);
      points.push(p);
      roots.push(b.massPoints[0]);
      incident.push([]);
      if (n > 1) {
        p.prevPos.x = p.pos.x - (p.pos.x - p.prevPos.x) / n;
        p.prevPos.y = p.pos.y - (p.pos.y - p.prevPos.y) / n;
      }
    }
    for (const edge of b.springs) {
      const i = ids.get(edge.p1), j = ids.get(edge.p2);
      incident[i].push(j, links.length);
      incident[j].push(i, links.length);
      links.push(edge);
      counts.push(n);
    }
  }
  if (!links.length) throw Error('No live springs.');
  // One invocation owns a point. Gather its incident springs in JS order.
  // Evaluate both endpoints independently to avoid floating-point atomics.
  const code = `
struct Params {
  k: f32, rest: f32, drag: f32, steps: f32, muscle: f32, fray: f32,
}
@group(0) @binding(0) var<storage,read> nodes: array<vec4f>;
@group(0) @binding(1) var<storage,read> bounds: array<u32>;
@group(0) @binding(2) var<storage,read> adjacent: array<vec2u>;
@group(0) @binding(3) var<storage,read> links: array<Params>;
@group(0) @binding(4) var<storage,read_write> forces: array<vec2f>;

@compute @workgroup_size(64)
fn gather(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&nodes)) { return; }
  var total = vec2f(0.);
  let p = nodes[i];
  for (var e = bounds[i]; e < bounds[i+1u]; e++) {
    let pair = adjacent[e];
    let s = links[pair.y];
    let d = p - nodes[pair.x];
    let l = length(d.xy);
    if (l == 0.) { continue; }
    let normal = d.xy / l;
    var tension = -s.k * (l - s.rest) - s.muscle;
    if (s.fray > 0. && tension < 0.) { tension *= 1. - .65 * s.fray; }
    let damping = -s.drag * dot(d.zw, normal) * s.steps;
    total += normal * tension + normal * damping;
  }
  forces[i] = total;
}`;
  const bounds = new Uint32Array(points.length + 1);
  for (let i = 0; i < points.length; i++) bounds[i+1] = bounds[i] + incident[i].length / 2;
  const adjacent = new Uint32Array(incident.flat());
  const nodes = new Float32Array(4 * points.length);
  const params = new Float32Array(6 * links.length);
  const forces = new Float32Array(2 * points.length);
  function pack() {
    // Local coordinates prevent losing spring extension to a large world offset.
    for (let i = 0; i < points.length; i++) {
      const { pos, prevPos } = points[i], origin = roots[i].pos;
      nodes[4*i] = pos.x - origin.x;
      nodes[4*i+1] = pos.y - origin.y;
      nodes[4*i+2] = pos.x - prevPos.x;
      nodes[4*i+3] = pos.y - prevPos.y;
    }
    for (let i = 0; i < links.length; i++) {
      const s = links[i];
      params[6*i] = s.stiffness * axialScale(s);
      params[6*i+1] = s.restLength;
      params[6*i+2] = s.dampingFactor;
      params[6*i+3] = counts[i];
      params[6*i+4] = w.fluid.config.CONTRACTILE_SPRINGS && !s.isRigid && s.muscleTension > 0 ? s.muscleTension : 0;
      params[6*i+5] = s.fray ?? 0;
    }
  }
  function cpu() {
    for (const p of points) p.force.x = p.force.y = 0;
    for (let i = 0; i < links.length; i++) links[i].applyForce(counts[i], false);
  }
  const { STORAGE, COPY_SRC, COPY_DST, MAP_READ } = GPUBufferUsage;
  const { queue } = device;
  const buffers = [nodes, bounds, adjacent, params, forces].map((data,i) =>
    device.createBuffer({ size:data.byteLength, usage:STORAGE | (i === 4 ? COPY_SRC : COPY_DST) }));
  const read = device.createBuffer({ size:forces.byteLength, usage:MAP_READ | COPY_DST });
  const pipeline = await device.createComputePipelineAsync({
    layout:'auto', compute:{ module:device.createShaderModule({code}), entryPoint:'gather' },
  });
  const group = device.createBindGroup({ layout:pipeline.getBindGroupLayout(0),
    entries:buffers.map((buffer,binding) => ({binding,resource:{buffer}})) });
  queue.writeBuffer(buffers[1], 0, bounds);
  queue.writeBuffer(buffers[2], 0, adjacent);
  async function gpu(batch, transfer) {
    if (transfer) {
      pack();
      queue.writeBuffer(buffers[0], 0, nodes);
      queue.writeBuffer(buffers[3], 0, params);
    }
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, group);
    for (let i = 0; i < batch; i++) pass.dispatchWorkgroups(Math.ceil(points.length/64));
    pass.end();
    if (transfer) encoder.copyBufferToBuffer(buffers[4], 0, read, 0, read.size);
    queue.submit([encoder.finish()]);
    if (!transfer) return queue.onSubmittedWorkDone();
    await read.mapAsync(GPUMapMode.READ);
    forces.set(new Float32Array(read.getMappedRange()));
    read.unmap();
    for (let i = 0; i < points.length; i++) {
      points[i].force.x = forces[2*i];
      points[i].force.y = forces[2*i+1];
    }
  }

  cpu();
  const expected = points.flatMap(p => [p.force.x, p.force.y]);
  await gpu(1, true);
  let peak = 0, norm = 0, error = 0, maximum = 0;
  for (let i = 0; i < forces.length; i++) {
    const delta = Math.abs(expected[i] - forces[i]);
    if (!Number.isFinite(delta)) throw Error('Non-finite force component ' + i);
    peak = Math.max(peak, Math.abs(expected[i]));
    maximum = Math.max(maximum, delta);
    norm += expected[i] ** 2;
    error += delta ** 2;
  }
  const relativeL2 = Math.sqrt(error/norm);
  if (!(relativeL2 < .001 && maximum < .001 * peak)) throw Error(JSON.stringify({relativeL2,maximum,peak}));
  const batch = 64, rounds = 9, times = { js:[], residentBatch:[], residentSingle:[], roundTrip:[] };
  for (let j = -2; j < rounds; j++) {
    const a = performance.now();
    for (let i = 0; i < batch; i++) cpu();
    const b = performance.now();
    await gpu(batch, false);
    const c = performance.now();
    await gpu(1, false);
    const d = performance.now();
    await gpu(1, true);
    const e = performance.now();
    if (j >= 0) {
      times.js.push((b-a)/batch);
      times.residentBatch.push((c-b)/batch);
      times.residentSingle.push(d-c);
      times.roundTrip.push(e-d);
    }
  }
  for (const b of [...buffers, read]) b.destroy();
  return {
    seed:w.seed, habitat:w.habitat, scale:w.scale, controller:w.controller, dyes:w.dyes, plans:w.planKinds, tick:w.tick,
    organisms:w.population.length, nodes:points.length, springs:links.length, peak, maximum, relativeL2,
    batch, rounds, uploadBytes:nodes.byteLength+params.byteLength, readBytes:forces.byteLength,
    medianMsPerForcePass:Object.fromEntries(Object.entries(times).map(([key,v]) => [key,v.sort((a,b)=>a-b)[rounds>>1]])),
  };
}

const tick = Number(process.argv[2] ?? 60);
if (!Number.isSafeInteger(tick) || tick < 1) throw Error('Expected positive snapshot tick.');
const host = await startChrome({
  seed:1467904446, habitat:'archipelago', controller:'genetic', spawnEyes:false, scale:4,
  planFloorEnabled:true, ...launchFeatures(),
}, { intervene:probe });
try {
  console.log(JSON.stringify({ adapter:host.adapter, ...await host.intervene(tick) }, null, 2));
} finally {
  await host.dispose();
}
