// Only the parallel live viewer uses this pass. Fluid state stays on the
// water device and is read here after publication, never written. The CPU
// encoder remains the reference for files, older worlds and fallback.
import { climateFor, REGIONAL_RULES, LIGHT_RING_SIZE } from './regionalClimate.mjs';
import { lightByte, lightPercent } from './mapLight.mjs';
import { prepareSites, writeSites, encodeSites } from './nutrientSites.mjs';
import { terrainEpoch } from './terrainEpoch.mjs';

// Layout in words: the two RGBA maps, exception count, exception indices.
// An unusually large number of ambiguous pixels triggers the CPU encoder.
const capacity = cells => Math.ceil(cells / 128);
const length = cells => 2 * cells + 1 + capacity(cells);
const frames = new WeakMap();
const littleEndian = new Uint8Array(Uint32Array.of(1).buffer)[0] === 1;

// Nutrients are often on broad plateaus near a half byte (e.g. 0.1 × 155).
// Find the first float32 on the high side of each JS clamping boundary.
// A comparison with that float also resolves exact ties-to-even.
const tableSize = 256;
function nutrientEdges(target) {
  const bits = new Uint32Array(target.buffer, target.byteOffset, tableSize);
  const byte = new Uint8ClampedArray(1);
  for (let i = 0; i < tableSize; i++) {
    target[i] = (i + .5) / 155;
    byte[0] = target[i] * 155;
    if (byte[0] === i) bits[i]++;
  }
}

function staging(n) {
  const inputs = new Float32Array(new SharedArrayBuffer(4 * (3 * n + LIGHT_RING_SIZE + tableSize + 2)));
  nutrientEdges(inputs.subarray(3*n+LIGHT_RING_SIZE));
  return { inputs };
}

// Kick off conversion while packView writes the body, spring and object
// buffers. The caller holds this tick until both tasks have completed.
export function startMaps(world, buffers) {
  const { fluid, state, rules } = world;
  const solver = fluid.solver;
  if (!solver?.mapFields || !littleEndian || rules < REGIONAL_RULES || solver.pending.size ||
      fluid.transportPending || solver.closed || solver.serial !== solver.published) return;
  const n = solver.cells;
  const { lightField, nutrientField, depthField } = state;
  const trace = fluid.foodTrace;
  if (!(trace instanceof Float32Array && lightField instanceof Float32Array &&
        nutrientField instanceof Float32Array && depthField instanceof Float32Array) ||
      trace.length !== n || lightField.length !== n || nutrientField.length !== n || depthField.length !== n) return;
  let frame = frames.get(solver);
  if (frame === false || frame?.busy) return;
  try {
    if (!frame) frames.set(solver, frame = staging(n));
    const { inputs } = frame;
    const climate = climateFor(world), light = lightPercent(world);
    const epoch = terrainEpoch(world);
    let terrain;
    if (frame.epoch !== epoch || frame.depth !== depthField || frame.climate !== climate) {
      // One upload per terrain epoch. Leave the depth conversion to JS for
      // exact clamping on broad, constant-depth plateaus.
      terrain = new Uint32Array(n);
      const bytes = new Uint8ClampedArray(terrain.buffer);
      for (let i = 0; i < n; i++) {
        terrain[i] = climate.delayAtIndex(i);
        bytes[i * 4 + 3] = depthField[i] * 255;
      }
      frame.epoch = epoch;
      frame.depth = depthField;
      frame.climate = climate;
    }
    inputs.set(lightField);
    inputs.set(nutrientField,n);
    inputs.set(trace,2*n);
    climate.copyLightRing(inputs.subarray(3*n,3*n+LIGHT_RING_SIZE));
    inputs[inputs.length-2] = world.tick & (LIGHT_RING_SIZE-1);
    inputs[inputs.length-1] = 255 * light / 100;
    // Lend the viewer's recycled map buffer to the worker. The unused
    // label space temporarily holds the rounding corrections. Only the
    // separate geometry buffer is filled on this thread in the meantime.
    const output = new Uint32Array(buffers[0], 0, length(n));
    const sites = prepareSites(world, frame.readings);
    frame.readings = sites?.bytes;
    frame.busy = true;
    return solver.mapFields({ inputs, output, terrain, sites }).then(result => {
      if (!result) {
        frames.set(solver, false);
        if (!buffers[0].byteLength) buffers[0] = new ArrayBuffer(10*n);
        return false;
      }
      buffers[0] = result.buffer;
      const count = result[2*n];
      if (count > capacity(n)) return false;
      const field = new Uint8ClampedArray(result.buffer, 0, 4*n);
      for (let k = 0; k < count; k++) {
        const i = result[2*n+1+k], j = 4*i;
        field[j] = lightByte(lightField, i, light, climate);
        field[j+1] = nutrientField[i] * 155;
        field[j+2] = 255 * Math.sqrt(Math.sqrt(trace[i]));
        field[j+3] = Math.sqrt(fluid.Vx[i] ** 2 + fluid.Vy[i] ** 2) * 430;
      }
      new Uint16Array(result.buffer, 8*n, n).set(world.regions.labels);
      world.reefs?.light?.shadeTexture(field, lightField, light, fluid, climate);
      return { nutrientSites: sites && encodeSites(sites.bytes) };
    }).finally(() => { frame.busy = false; });
  } catch {
    frames.set(solver, false);
  }
}

const kernel = dyes => /* wgsl */ `
@group(0) @binding(0) var<storage,read> flow: array<f32>;
@group(0) @binding(1) var<storage,read> inputs: array<f32>;
@group(0) @binding(2) var<storage,read> terrain: array<u32>;
@group(0) @binding(3) var<storage,read_write> maps: array<u32>;
@group(0) @binding(4) var<storage,read_write> fixes: array<atomic<u32>>;

fn rgba(v: vec4f) -> u32 {
  let c = vec4u(round(clamp(v, vec4f(0.), vec4f(255.))));
  return c.x | (c.y << 8u) | (c.z << 16u) | (c.w << 24u);
}

@compute @workgroup_size(64)
fn packMaps(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x + id.y * 16384u;
  let n = arrayLength(&terrain);
  if (i >= n) { return; }
  let offset = 3u*n;
  let edges = offset + ${LIGHT_RING_SIZE}u;
  let end = edges + ${tableSize}u;
  let lag = terrain[i] & 65535u;
  let sun = inputs[offset + ((u32(inputs[end]) - lag) & ${LIGHT_RING_SIZE-1}u)];
  let speed = length(vec2f(flow[i], flow[n+i]));
  let base = floor(clamp(inputs[n+i] * 155., 0., 255.));
  let nutrient = base + select(0., 1., inputs[n+i] >= inputs[edges+u32(base)]);
  let v = vec4f(inputs[i] * inputs[end+1u] * sun, nutrient,
                255. * sqrt(sqrt(max(0., inputs[2u*n+i]))), speed * 430.);
  maps[i] = rgba(v);
  // Dye values are already f32 and only need round-to-nearest-even.
  maps[n+i] = ${dyes ? 'rgba(vec4f(flow[2u*n+i], flow[3u*n+i], flow[4u*n+i], 0.)) |' : ''}
              (terrain[i] & 0xff000000u);
  // Near a byte boundary, f32 products or roots could round differently
  // from the double-precision CPU. The guard exceeds 30 ulps at 255.
  let d = abs(fract(clamp(v,vec4f(0.),vec4f(255.))) - vec4f(.5));
  if (any(d <= vec4f(.0005))) {
    let k = atomicAdd(&fixes[0], 1u) + 1u;
    if (k < arrayLength(&fixes)) { atomicStore(&fixes[k],i); }
  }
}`;

// Keep optional display validation and allocation failures out of the
// physics device's fatal error handler. Actual device loss still stops it.
async function withMapErrors(device, work) {
  device.pushErrorScope('out-of-memory');
  device.pushErrorScope('validation');
  device.pushErrorScope('internal');
  try {
    return await work();
  } finally {
    const errors = await Promise.all([device.popErrorScope(), device.popErrorScope(), device.popErrorScope()]);
    const error = errors.find(Boolean);
    if (error) throw Error(error.message);
  }
}

// Runs on the WebGPU water worker. Keep all display buffers separate from
// solver scratch and uploads. The pass is lazy so headless runs pay nothing.
export async function createMapPass(solver) {
  const { device, cells:n, state } = solver;
  const { STORAGE, COPY_SRC, COPY_DST, MAP_READ } = GPUBufferUsage;
  const allocated = [];
  function buffer(size, usage) {
    const b = device.createBuffer({ label:'Live map', size, usage });
    allocated.push(b);
    return b;
  }
  const destroy = () => allocated.forEach(b => b.destroy());
  return withMapErrors(device, async () => {
    const input = buffer(4 * (3*n + LIGHT_RING_SIZE + tableSize + 2), STORAGE | COPY_DST);
    const relief = buffer(4*n, STORAGE | COPY_DST);
    const maps = buffer(8*n, STORAGE | COPY_SRC);
    const fixes = buffer(4*(capacity(n)+1), STORAGE | COPY_SRC | COPY_DST);
    const readback = buffer(length(n)*4, MAP_READ | COPY_DST);
    const module = device.createShaderModule({code:kernel(solver.field.dyes !== false)});
    const pipeline = await device.createComputePipelineAsync({layout:'auto', compute:{module,entryPoint:'packMaps'}});
    const group = device.createBindGroup({
      layout:pipeline.getBindGroupLayout(0),
      entries:[state, input, relief, maps, fixes].map((buffer,binding)=>({binding,resource:{buffer}})),
    });
    async function run({ inputs, output, terrain, sites }) {
      if (terrain) device.queue.writeBuffer(relief,0,terrain);
      device.queue.writeBuffer(input,0,inputs);
      const encoder = device.createCommandEncoder();
      encoder.clearBuffer(fixes,0,4);
      const pass = encoder.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(0,group);
      pass.dispatchWorkgroups(256,Math.ceil(n/16384));
      pass.end();
      encoder.copyBufferToBuffer(maps,0,readback,0,8*n);
      encoder.copyBufferToBuffer(fixes,0,readback,8*n,fixes.size);
      device.queue.submit([encoder.finish()]);
      // Calculate the current arrows while the GPU renders the maps.
      // The second input plane is the published nutrient stock.
      const mapped = readback.mapAsync(GPUMapMode.READ);
      if (sites) writeSites(sites, solver.field, inputs.subarray(n, 2*n));
      await mapped;
      try { output.set(new Uint32Array(readback.getMappedRange())); }
      finally { readback.unmap(); }
    }
    return { destroy, run: data => withMapErrors(device, () => run(data)) };
  }).catch(error => {
    destroy();
    throw error;
  });
}
