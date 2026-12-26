import { carryNutrients, SOLUTE_RULES, soluteKernel } from './solute.mjs';
import { carryTrace, traceKernel, TRACE_RULES } from './traceTransport.mjs';
import { FluidField } from '../full-sim/js/classes/FluidField.js';
import { flowKernels } from './flow-kernels.mjs';

// Layout matches Splat in flow-kernels.mjs. Each deposit is an affine
// transform of the existing dye, so repeated pulls compose in emission order.
export class FlowInputs {
  constructor(cells, dyes = true) {
    if (cells > 2 ** 24) throw new RangeError('WebGPU deposit locations exceed exact Float32 integer precision.');
    // Zero means unused. The dense index is cheap, while actual deposits
    // grow with occupied cells, not the full area of a large world.
    this.stride = dyes ? 8 : 3;
    this.slots = new Int32Array(cells);
    this.data = new Float32Array(this.stride * Math.min(cells, 2048));
    this.count = 0;
  }

  offset(cell) {
    const slot = this.slots[cell];
    if (slot) return slot - 1;
    if (this.count * this.stride === this.data.length) {
      const next = new Float32Array(Math.min(this.slots.length * this.stride, this.data.length * 2));
      next.set(this.data);
      this.data = next;
    }
    const offset = this.stride * this.count++;
    this.slots[cell] = offset + 1;
    this.data[offset] = cell;
    if (this.stride === 8) this.data[offset + 3] = 1;
    return offset;
  }

  push(cell, vx, vy) {
    const offset = this.offset(cell);
    this.data[offset + 1] += vx;
    this.data[offset + 2] += vy;
  }

  dye(cell, r, g, b, alpha) {
    if (this.stride !== 8) return;
    const offset = this.offset(cell);
    this.data[offset + 3] *= 1 - alpha;
    this.data[offset + 4] += alpha * (r - this.data[offset + 4]);
    this.data[offset + 5] += alpha * (g - this.data[offset + 5]);
    this.data[offset + 6] += alpha * (b - this.data[offset + 6]);
  }

  reset() {
    const end = this.count * this.stride;
    // A full ocean touches tens of thousands of scattered cells. Clear
    // dense batches linearly and keep the sparse path for isolated brushes.
    if (this.count * 64 >= this.slots.length) this.slots.fill(0);
    else for (let i = 0; i < end; i += this.stride) this.slots[this.data[i]] = 0;
    this.data.fill(0, 0, end);
    this.count = 0;
  }
}

// Reuse the original field layout, sampling, boundary convention and CPU solver.
// Both organisms and the renderer read the last *complete* water snapshot.
class Flow extends FluidField {
  constructor(config) {
    const n = Math.round(config.FLUID_GRID_SIZE_CONTROL);
    super(
      n,
      config.FLUID_DIFFUSION,
      config.FLUID_VISCOSITY,
      1 / 60,
      config.WORLD_WIDTH / n,
      config.WORLD_HEIGHT / n,
      config,
    );
    this.useWrapping = this.periodic || config.IS_WORLD_WRAPPING;
    this.maxVelComponent = config.MAX_FLUID_VELOCITY_COMPONENT;
    this.solver = null;
  }

  get backend() {
    return this.solver ? 'WebGPU' : 'CPU';
  }

  seedCarrierTilesFromBodies(bodies, centers) {
    if (this.solver) return;
    if (!centers || centers.order !== bodies) return super.seedCarrierTilesFromBodies(bodies);
    // The basin has only advanced emitters and particles since it indexed
    // these centers. Stable slots are exact, before integration and growth.
    const sx = Math.max(1e-6, this.scaleX), sy = Math.max(1e-6, this.scaleY);
    for (let i = 0; i < bodies.length; i++) {
      if (!(centers.cell[i] >= 0)) {
        if (bodies[i] && !bodies[i].isUnstable) super.seedCarrierTilesFromBodies([bodies[i]]);
        continue;
      }
      this.markCarrierCell(Math.floor(centers.x[i] / sx), Math.floor(centers.y[i] / sy));
    }
  }

  addVelocity(x, y, vx, vy, index) {
    // Reject inland sources before they can diffuse onto a wet neighbor.
    const i = index ?? this.IX(x, y);
    if (this.land && this.land[i] === 1) return;
    if (!this.solver) return super.addVelocity(x, y, vx, vy);
    if (!Number.isFinite(x + y)) return;
    this.solver.inputs.push(
      i,
      this._clampVelocityComponent(vx),
      this._clampVelocityComponent(vy),
    );
  }

  addDensity(x, y, r, g, b, strength) {
    if (!this.dyes) return;
    if (!this.solver) return super.addDensity(x, y, r, g, b, strength);
    if (!Number.isFinite(x + y + r + g + b + strength) || strength <= 0) return;
    this.solver.inputs.dye(this.IX(x, y), r, g, b, Math.min(1, (strength / 50) * this.config.DYE_PULL_RATE));
  }

  setViscosityField(field) {
    super.setViscosityField(field);
    this.solver?.setViscosity(field);
  }

  // The same immutable plane is used by the water, carrier and body passes.
  // Install once, before any worker can take a copy.
  setLand(land) {
    if (!this.config.DRY_LAND || this.land || !(land instanceof Float32Array) ||
        land.length !== this.size ** 2)
      throw new Error('Expected one static ground fraction per water cell.');
    for (let i = 0; i < land.length; i++)
      if (!(land[i] >= 0 && land[i] <= 1)) throw new Error('Invalid ground fraction.');
    this.land = land;
    this.solver?.setLand(land);
  }

  step(tick) {
    if (this.failure) throw this.failure;
    if (this.overlap?.pending) return this.overlap.finish();
    if (!this.solver) return super.step(tick);
    this.solver.advance(this.dt);
  }

  clear() {
    super.clear();
    this.solver?.reset();
  }

  carryCPU(stock, trace) {
    const scratch = this.soluteScratch ??= {};
    carryNutrients(stock, this, scratch);
    if (trace) carryTrace(trace, this, scratch);
  }

  carry(stock, trace) {
    if (!(this.config.EVOLUTION_RULES >= TRACE_RULES)) trace = undefined;
    if (trace && (!(trace instanceof Float32Array) || trace.length !== this.size ** 2 || trace === stock))
      throw new Error('Invalid food trace plane.');
    if (!this.solver) return this.carryCPU(stock, trace);
    const solver = this.solver;
    this.transportPending = solver.carry(stock, trace).then(published => {
      // On browser device loss, finish the same withdrawal cycle using
      // the last visible current. Strict native runs report the failure.
      if (!published && !solver.provider.strict)
        this.carryCPU(stock, trace);
    }).finally(() => { this.transportPending = null; });
  }

  // Benchmarks can include GPU execution and readback without adding a
  // synchronous barrier to the normal frame loop.
  async settled() {
    if (this.overlap?.pending) throw new Error('Cannot save an incomplete CPU water step.');
    while (this.solver?.pending.size) await Promise.all(this.solver.pending);
    if (this.transportPending) await this.transportPending;
    if (this.failure) throw this.failure;
  }

  // Finish the last dispatched tick before saving. Forces and secretion
  // deposited by the body pass are still waiting for the next fluid tick.
  pendingInputs() {
    const q = this.solver?.inputs;
    if (!q) return new Float32Array(0);
    if (q.stride === 8) return q.data.slice(0, q.count * 8);
    // Keep the on-disk format stable. Only saves expand velocity-only
    // splats into eight-float rows with an identity dye transform.
    const values = new Float32Array(q.count * 8);
    for (let i = 0, j = 0; i < values.length; i += 8, j += q.stride) {
      values[i] = q.data[j];
      values[i + 1] = q.data[j + 1];
      values[i + 2] = q.data[j + 2];
      values[i + 3] = 1;
    }
    return values;
  }

  restoreInputs(values) {
    if (!this.solver) {
      if (values.length) throw new Error('Saved water state needs WebGPU.');
      return;
    }
    const { inputs, cells } = this.solver;
    this.solver.upload();
    for (let i = 0; i < values.length; i += 8) {
      const k = values[i];
      if (!Number.isInteger(k) || k < 0 || k >= cells) throw new Error('Invalid fluid input location');
      if (inputs.stride === 3 && (values[i+3] !== 1 || values[i+4] !== 0 || values[i+5] !== 0 || values[i+6] !== 0))
        throw new Error('Unexpected dye in saved water inputs.');
      const index = inputs.offset(k);
      inputs.data.set(values.subarray(i, i + inputs.stride), index);
    }
  }

  // Losing a device must not invalidate any of the world's references. Resume
  // with the same arrays, marking the last visible dye for the sparse CPU pass.
  dispose() {
    this.overlap?.close();
    if (!this.solver) return;
    const solver = this.solver;
    this.solver = null;
    solver.close();
    if (solver.provider.strict || !this.dyes) return;
    for (let i = 0; i < this.densityR.length; i++) {
      if (this.densityR[i] || this.densityG[i] || this.densityB[i]) {
        this.markCarrierCell(i % this.size, Math.floor(i / this.size));
      }
    }
  }
}

// One persistent GPU state and two readback slots. If both copies are
// still in flight, combine further impulses and elapsed time rather than
// letting fast-forward create an unbounded queue of GPU work or JS promises.
class ComputeFlow {
  constructor(field, device, provider, inputs) {
    this.field = field;
    this.device = device;
    this.provider = provider;
    this.cells = field.size ** 2;
    this.inputs = inputs ?? new FlowInputs(this.cells, field.dyes !== false);
    this.params = new Float32Array(8);
    this.header = new Uint32Array(this.params.buffer);
    this.planes = [field.Vx, field.Vy];
    if (field.dyes !== false) this.planes.push(field.densityR, field.densityG, field.densityB);
    this.elapsed = 0;
    this.serial = 0;
    this.published = 0;
    this.pending = new Set();
  }

  upload() {
    this.planes.forEach((plane, i) => this.device.queue.writeBuffer(this.state, i * this.cells * 4, plane));
  }

  close() {
    // Dawn retains registered listeners after destroy(). The callback
    // reaches the solver, then the entire basin through field.reefs.
    this.device.removeEventListener('uncapturederror', this.onError);
    this.device.destroy();
  }

  async initialize() {
    const { device, cells } = this;
    const { GPUBufferUsage, GPUShaderStage } = this.provider.globals;
    const { STORAGE, UNIFORM, COPY_DST, COPY_SRC, MAP_READ } = GPUBufferUsage;
    const buffer = (label, size, usage) => device.createBuffer({ label, size, usage });
    const bytes = cells * 4;
    const dyes = this.field.dyes !== false;
    const trace = this.field.config.EVOLUTION_RULES >= TRACE_RULES;
    const stateBytes = this.planes.length * bytes;
    // Pressure needs three scratch planes even without dye. Carrying
    // food trace alongside nutrients reuses scratch through plane four.
    const scratchBytes = Math.max(this.planes.length, trace ? 4 : 3) * bytes;
    // Append only the static planes the world needs. Viscosity changes
    // write the first plane, leaving the rocks and shoreline intact.
    const { REEF_DRAG: reefDrag, DRY_LAND: dryLand } = this.field.config;
    const planes = 1 + (reefDrag ? 1 : 0) + (dryLand ? 1 : 0);
    const buffers = [
      (this.uniform = buffer('Flow parameters', 32, UNIFORM | COPY_DST)),
      (this.state = buffer(dyes ? 'Flow velocity + RGB' : 'Flow velocity', stateBytes, STORAGE | COPY_SRC | COPY_DST)),
      (this.temp = buffer('Diffusion scratch', scratchBytes, STORAGE | COPY_SRC | COPY_DST)),
      (this.injections = buffer('Splat batch', this.inputs.data.byteLength, STORAGE | COPY_DST)),
      (this.viscosityMap = buffer('Viscosity', planes * bytes, STORAGE | COPY_DST)),
    ];
    // Dawn counts the mapped range as external V8 memory until unmap().
    // A single 180 MiB range can trigger a major collection on every tick.
    // Give large native snapshots one buffer per plane. CPU solver scratch
    // is idle here and lets us commit all planes only on success.
    if (this.provider.strict && stateBytes > 64 * 1024 ** 2) {
      const f = this.field;
      this.staging = [f.Vx0, f.Vy0];
      if (dyes) this.staging.push(f.densityR0, f.densityG0, f.densityB0);
    }
    // Each regular tick awaits its water before the next one begins.
    // Allocate a second snapshot only on an actual overlapping dispatch.
    // A single slot at 32x holds 180 MiB of device buffers.
    this.allocateReadback = () => this.staging
      ? this.staging.map(() => buffer('Flow readback plane', bytes, COPY_DST | MAP_READ))
      : buffer('Flow readback', stateBytes, COPY_DST | MAP_READ);
    this.free = [this.allocateReadback()];
    this.setViscosity(this.field.viscosityField);
    if (reefDrag && this.field.reefDrag) this.setReefDrag(this.field.reefDrag);
    if (dryLand && this.field.land) this.setLand(this.field.land);

    const types = ['uniform', 'storage', 'storage', 'read-only-storage', 'read-only-storage'];
    const layout = device.createBindGroupLayout({
      entries: types.map((type, binding) => ({
        binding,
        visibility: GPUShaderStage.COMPUTE,
        buffer: { type },
      })),
    });
    this.bind = () =>
      device.createBindGroup({
        layout,
        entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })),
      });
    this.group = this.bind();
    this.resizeInputs = () => {
      const old = this.injections;
      this.injections = buffer('Splat batch', this.inputs.data.byteLength, STORAGE | COPY_DST);
      buffers[3] = this.injections;
      this.group = this.bind();
      old.destroy();
    };
    const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [layout] });
    const solute = this.field.config.EVOLUTION_RULES >= SOLUTE_RULES;
    const code = flowKernels(reefDrag, dryLand, dyes) + (solute ? soluteKernel : '') + (trace ? traceKernel(this.field) : '');
    const module = device.createShaderModule({ label: 'Observatory flow', code });
    const names = ['inject', 'diffuse', 'advect', 'divergence', 'even', 'odd', 'project'];
    if (solute) {
      names.push('carry');
      if (trace) names.push('carryTrace');
      // One readback for both scalars, except for the same large native
      // mapped-range limit as the water channels above.
      const split = trace && this.provider.strict && 2 * bytes > 64 * 1024 ** 2;
      this.soluteReadback = buffer('Dissolved fields', trace && !split ? 2 * bytes : bytes, COPY_DST | MAP_READ);
      if (split) this.traceReadback = buffer('Food trace', bytes, COPY_DST | MAP_READ);
    }
    this.pipelines = {};
    await Promise.all(
      names.map(async (entryPoint) => {
        this.pipelines[entryPoint] = await device.createComputePipelineAsync({
          label: entryPoint,
          layout: pipelineLayout,
          compute: { module, entryPoint },
        });
      }),
    );
  }

  setReefDrag(field) {
    if (!this.field.config.REEF_DRAG || !(field instanceof Float32Array) || field.length !== this.cells)
      throw new Error('Expected one reef drag coefficient per water cell.');
    this.device.queue.writeBuffer(this.viscosityMap, 4 * this.cells, field);
  }

  setLand(land) {
    const offset = this.field.config.REEF_DRAG ? 2 : 1;
    this.device.queue.writeBuffer(this.viscosityMap, offset * 4 * this.cells, land);
  }

  setViscosity(field) {
    const { MIN_VISCOSITY_MULTIPLIER: min, MAX_VISCOSITY_MULTIPLIER: max } = this.field.config;
    const values = new Float32Array(this.cells).fill(1);
    if (field) {
      for (let i = 0; i < values.length; i++) {
        if (Number.isFinite(field[i])) values[i] = Math.min(max, Math.max(min, field[i]));
      }
    }
    this.device.queue.writeBuffer(this.viscosityMap, 0, values);
  }

  reset() {
    this.inputs.reset();
    this.elapsed = 0;
    this.published = this.serial; // Discard any in-flight pre-reset copies.
    const encoder = this.device.createCommandEncoder();
    encoder.clearBuffer(this.state);
    this.device.queue.submit([encoder.finish()]);
  }

  configureStep(dt, deposits) {
    const { device, field, params, header } = this;
    const n = field.size;
    // The reference size fixes the distance moved per step in cell units.
    // Larger worlds add area, never longer backtraces or faster diffusion.
    const scale = dt * (field.referenceSize - 2) ** 2;
    header[0] = n;
    header[1] = deposits;
    header[2] = field.periodic || field.useWrapping ? 1 : 0;
    params[3] = field.maxVelComponent;
    params[4] = dt * field.referenceSize;
    params[5] = scale * field.viscosity;
    params[6] = scale * field.diffusion;
    params[7] = dt * field.config.FLUID_FADE_RATE * 255;
    device.queue.writeBuffer(this.uniform, 0, params);
  }

  // Both the ordinary snapshot backend and the resident body solver use
  // this same pressure solve. Only the former needs a staging copy.
  encodeFlow(pass) {
    const {field,pipelines} = this;
    const n = field.size;
    pass.setBindGroup(0, this.group);
    const groups = Math.ceil(n / 8);
    const run = (pipeline) => {
      pass.setPipeline(pipeline);
      pass.dispatchWorkgroups(groups, groups);
    };
    run(pipelines.diffuse);
    run(pipelines.advect);
    run(pipelines.divergence);
    const pairs = Math.max(1, Math.ceil(field.config.FLUID_SOLVER_ITERATIONS_PRESSURE / 2));
    run(pipelines.odd); // divergence computes the first even pass from zero pressure.
    for (let i = 1; i < pairs; i++) {
      run(pipelines.even);
      run(pipelines.odd);
    }
    run(pipelines.project);
  }

  advance(dt) {
    this.elapsed += dt;
    if (this.elapsed <= 0) return;
    if (!this.free.length) {
      if (!this.allocateReadback) return;
      try {
        this.free.push(this.allocateReadback());
      } catch (error) {
        this.fallback(error);
        return;
      }
      this.allocateReadback = null;
    }
    const { device, inputs, pipelines } = this;
    this.configureStep(this.elapsed, inputs.count);
    this.elapsed = 0;
    if (inputs.data.byteLength > this.injections.size) this.resizeInputs();
    if (inputs.count) device.queue.writeBuffer(this.injections, 0, inputs.data, 0, inputs.stride * inputs.count);

    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    if (inputs.count) {
      pass.setBindGroup(0, this.group);
      pass.setPipeline(pipelines.inject);
      // A dense 32× batch exceeds the per-dimension dispatch limit.
      const count = Math.ceil(inputs.count / 64);
      const rows = Math.ceil(count / device.limits.maxComputeWorkgroupsPerDimension);
      pass.dispatchWorkgroups(Math.ceil(count / rows), rows);
      inputs.reset();
    }
    this.encodeFlow(pass);
    pass.end();
    const target = this.free.pop();
    if (this.staging) {
      for (let i = 0; i < target.length; i++) {
        const part = target[i];
        encoder.copyBufferToBuffer(this.state, i * part.size, part, 0, part.size);
      }
    } else encoder.copyBufferToBuffer(this.state, 0, target, 0, target.size);
    device.queue.submit([encoder.finish()]);
    const work = this.read(target, ++this.serial);
    this.pending.add(work);
    work.finally(() => this.pending.delete(work));
  }

  // Submit after the CPU has settled all claims. The queue already owns
  // this tick's projected velocity. Both fields share a pass and copy
  // their adjacent outputs without another queue submission or fence.
  async carry(stock, trace) {
    const {device, field, temp, soluteReadback: target} = this;
    const bytes = stock.byteLength;
    const split = trace && this.traceReadback;
    const length = trace && !split ? 2 * bytes : bytes;
    let published = false;
    try {
      device.queue.writeBuffer(temp, 0, stock);
      if (trace) device.queue.writeBuffer(temp, 3 * bytes, trace);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginComputePass();
      pass.setBindGroup(0,this.group);
      pass.setPipeline(this.pipelines.carry);
      const groups = Math.ceil(field.size / 8);
      pass.dispatchWorkgroups(groups, groups);
      if (trace) {
        pass.setPipeline(this.pipelines.carryTrace);
        pass.dispatchWorkgroups(groups, groups);
      }
      pass.end();
      encoder.copyBufferToBuffer(temp, bytes, target, 0, length);
      if (split) encoder.copyBufferToBuffer(temp, 2 * bytes, split, 0, bytes);
      device.queue.submit([encoder.finish()]);
      const mode = this.provider.globals.GPUMapMode.READ;
      if (split) {
        const results = await Promise.allSettled([target.mapAsync(mode), split.mapAsync(mode)]);
        const failure = results.find(r => r.status === 'rejected');
        if (failure) throw failure.reason;
      } else await target.mapAsync(mode, 0, length);
      if (field.solver === this) {
        if (split) {
          // No await until both inputs are replaced. The same staging
          // plane is idle outside the synchronous publication in read().
          this.staging[0].set(new Float32Array(split.getMappedRange()));
          split.unmap();
        }
        const data = target.getMappedRange(0, length);
        stock.set(new Float32Array(data, 0, this.cells));
        if (trace) trace.set(split ? this.staging[0] : new Float32Array(data, bytes, this.cells));
        published = true;
      }
      target.unmap();
    } catch (error) {
      this.fallback(error);
    }
    return published;
  }

  // No synchronous readback in stepWorld. Ignore stale map completions after
  // resetting the world or losing the device.
  async read(target, serial) {
    try {
      const mode = this.provider.globals.GPUMapMode.READ;
      if (this.staging) {
        // Let every native map finish before destroying a failed slot.
        // A rejected plane can have siblings with outstanding callbacks.
        const results = await Promise.allSettled(target.map(async (part) => part.mapAsync(mode)));
        const failure = results.find((result) => result.status === 'rejected');
        if (failure) throw failure.reason;
      } else await target.mapAsync(mode);
      const publish = this.field.solver === this && serial > this.published;
      if (this.staging) {
        // No await during staging or publication. Unmap each plane before
        // exposing another range, keeping the external memory peak bounded.
        for (let i = 0; i < target.length; i++) {
          const part = target[i];
          if (publish) this.staging[i].set(new Float32Array(part.getMappedRange(), 0, this.cells));
          part.unmap();
        }
        if (publish) for (let i = 0; i < this.planes.length; i++) this.planes[i].set(this.staging[i]);
      } else {
        if (publish) {
          const data = target.getMappedRange();
          for (let p = 0; p < this.planes.length; p++) {
            this.planes[p].set(new Float32Array(data, p * this.cells * 4, this.cells));
          }
        }
        target.unmap();
      }
      if (publish) this.published = serial;
      this.free.push(target);
      if (this.field.solver === this && this.elapsed > 0) this.advance(0);
    } catch (error) {
      // Release all mapped siblings, even if a range read or unmap failed.
      if (this.staging) for (const part of target) part.destroy();
      this.fallback(error);
    }
  }

  fallback(reason) {
    if (this.field.solver !== this) return;
    if (this.provider.onFailure) return this.provider.onFailure(reason);
    if (this.provider.strict) this.field.failure = new Error('WebGPU flow stopped: ' + (reason?.message ?? reason));
    else console.warn('Flow switched to the CPU solver.', reason);
    this.field.dispose();
  }
}

// Storage buffers normally get 128 MiB per binding and 256 MiB total each.
// RGB needs room for eight-float splats. Without dyes the largest
// allocation is the four-plane scratch buffer for scalar transport.
// Request extra capacity only where needed. Actual input storage stays sparse.
function deviceLimits(adapter, cells, dyes, resident) {
  const bytes = cells * (dyes === false ? 16 : 32);
  const requiredLimits = {};
  // Negotiate once. An expanding resident world shares this device with
  // the water solver. Its packed f32 row indices can address 256 MiB.
  if (resident) requiredLimits.maxStorageBufferBindingSize =
    Math.min(256*1024**2,adapter.limits.maxStorageBufferBindingSize,adapter.limits.maxBufferSize);
  if (bytes > (requiredLimits.maxStorageBufferBindingSize ?? 128*1024**2)) requiredLimits.maxStorageBufferBindingSize = bytes;
  if (bytes > 256 * 1024 ** 2) requiredLimits.maxBufferSize = bytes;
  for (const [name, minimum] of Object.entries(requiredLimits)) {
    if (adapter.limits[name] < minimum) throw new Error(`WebGPU ${name} must be at least ${minimum} bytes.`);
  }
  return requiredLimits;
}

/** gpu can be false, true for browser WebGPU, or an injected Node provider. */
export async function createFlow(config, { gpu = true } = {}) {
  const field = new Flow(config);
  if (!gpu) return field;
  const provider = gpu === true ? { api: globalThis.navigator?.gpu, globals: globalThis } : gpu;
  return attachComputeFlow(field, provider);
}

// The optional water worker owns the same GPU pipeline. Its field needs
// only the current readback destination and immutable solver parameters.
export async function attachComputeFlow(field, provider, inputs) {
  if (!provider.api && !provider.strict) return field;
  let device;
  try {
    const adapter = await provider.api.requestAdapter();
    if (!adapter || adapter.info?.isFallbackAdapter || adapter.isFallbackAdapter ||
        /swiftshader|llvmpipe|software/i.test(adapter.info?.description)) {
      if (provider.strict) throw new Error('A hardware WebGPU adapter is required.');
      return field;
    }
    device = await adapter.requestDevice({ requiredLimits: deviceLimits(adapter, field.size ** 2, field.dyes, provider.resident) });
    const solver = new ComputeFlow(field, device, provider, inputs);
    device.pushErrorScope('validation');
    await solver.initialize();
    const error = await device.popErrorScope();
    if (error) throw error;
    field.solver = solver;
    device.lost.then((info) => solver.fallback(info.message));
    solver.onError = (event) => solver.fallback(event.error);
    device.addEventListener('uncapturederror', solver.onError);
  } catch (error) {
    device?.destroy();
    if (provider.strict) throw error;
    console.warn('Could not start WebGPU flow. Using the CPU solver.', error);
  }
  return field;
}
