import { FluidField } from '../full-sim/js/classes/FluidField.js';
import { flowKernels } from './flow-kernels.mjs';

// Layout matches Splat in flow-kernels.mjs. Each deposit is an affine
// transform of the existing dye, so repeated pulls compose in emission order.
export class FlowInputs {
  constructor(cells) {
    // Zero means unused. The dense index is cheap, while actual deposits
    // grow with occupied cells, not the full area of a large world.
    this.slots = new Int32Array(cells);
    this.data = new Float32Array(8 * Math.min(cells, 2048));
    this.count = 0;
  }

  offset(cell) {
    const slot = this.slots[cell];
    if (slot) return slot - 1;
    if (this.count * 8 === this.data.length) {
      const next = new Float32Array(Math.min(this.slots.length * 8, this.data.length * 2));
      next.set(this.data);
      this.data = next;
    }
    const offset = 8 * this.count++;
    this.slots[cell] = offset + 1;
    this.data[offset] = cell;
    this.data[offset + 3] = 1;
    return offset;
  }

  push(cell, vx, vy) {
    const offset = this.offset(cell);
    this.data[offset + 1] += vx;
    this.data[offset + 2] += vy;
  }

  dye(cell, r, g, b, alpha) {
    const offset = this.offset(cell);
    this.data[offset + 3] *= 1 - alpha;
    this.data[offset + 4] += alpha * (r - this.data[offset + 4]);
    this.data[offset + 5] += alpha * (g - this.data[offset + 5]);
    this.data[offset + 6] += alpha * (b - this.data[offset + 6]);
  }

  reset() {
    const end = this.count * 8;
    // A full ocean touches tens of thousands of scattered cells. Clear
    // dense batches linearly and keep the sparse path for isolated brushes.
    if (this.count * 64 >= this.slots.length) this.slots.fill(0);
    else for (let i = 0; i < end; i += 8) this.slots[this.data[i]] = 0;
    this.data.fill(0, 0, end);
    this.count = 0;
  }
}

// Reuse the original field layout, sampling, boundary convention and CPU solver.
// Both organisms and the renderer read the last *complete* five-channel snapshot.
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
    this.useWrapping = config.IS_WORLD_WRAPPING;
    this.maxVelComponent = config.MAX_FLUID_VELOCITY_COMPONENT;
    this.solver = null;
  }

  get backend() {
    return this.solver ? 'WebGPU' : 'CPU';
  }

  seedCarrierTilesFromBodies(bodies) {
    if (!this.solver) super.seedCarrierTilesFromBodies(bodies);
  }

  addVelocity(x, y, vx, vy) {
    if (!this.solver) return super.addVelocity(x, y, vx, vy);
    if (!Number.isFinite(x + y)) return;
    this.solver.inputs.push(
      this.IX(x, y),
      this._clampVelocityComponent(vx),
      this._clampVelocityComponent(vy),
    );
  }

  addDensity(x, y, r, g, b, strength) {
    if (!this.solver) return super.addDensity(x, y, r, g, b, strength);
    if (!Number.isFinite(x + y + r + g + b + strength) || strength <= 0) return;
    this.solver.inputs.dye(this.IX(x, y), r, g, b, Math.min(1, (strength / 50) * this.config.DYE_PULL_RATE));
  }

  setViscosityField(field) {
    super.setViscosityField(field);
    this.solver?.setViscosity(field);
  }

  step(tick) {
    if (!this.solver) return super.step(tick);
    this.solver.advance(this.dt);
  }

  clear() {
    super.clear();
    this.solver?.reset();
  }

  // Benchmarks can include GPU execution and readback without adding a
  // synchronous barrier to the normal frame loop.
  async settled() {
    while (this.solver?.pending.size) await Promise.all(this.solver.pending);
  }

  // Finish the last dispatched tick before saving. Forces and secretion
  // deposited by the body pass are still waiting for the next fluid tick.
  pendingInputs() {
    const q = this.solver?.inputs;
    return q ? q.data.slice(0, q.count * 8) : new Float32Array(0);
  }

  restoreInputs(values) {
    if (!this.solver) {
      if (values.length) throw new Error('Saved water state needs WebGPU.');
      return;
    }
    const { device, state, planes, inputs, cells } = this.solver;
    planes.forEach((plane, i) => device.queue.writeBuffer(state, i * cells * 4, plane));
    for (let i = 0; i < values.length; i += 8) {
      const k = values[i];
      if (!Number.isInteger(k) || k < 0 || k >= cells) throw new Error('Invalid fluid input location');
      const index = inputs.offset(k);
      inputs.data.set(values.subarray(i, i + 8), index);
    }
  }

  // Losing a device must not invalidate any of the world's references. Resume
  // with the same arrays, marking the last visible dye for the sparse CPU pass.
  dispose() {
    if (!this.solver) return;
    const { device } = this.solver;
    this.solver = null;
    device.destroy();
    for (let i = 0; i < this.densityR.length; i++) {
      if (this.densityR[i] || this.densityG[i] || this.densityB[i]) {
        this.markCarrierCell(i % this.size, Math.floor(i / this.size));
      }
    }
  }
}

// One persistent GPU state and a pair of staging buffers. If both copies are
// still in flight, combine further impulses and elapsed time rather than
// letting fast-forward create an unbounded queue of GPU work or JS promises.
class ComputeFlow {
  constructor(field, device) {
    this.field = field;
    this.device = device;
    this.cells = field.size ** 2;
    this.inputs = new FlowInputs(this.cells);
    this.params = new Float32Array(8);
    this.header = new Uint32Array(this.params.buffer);
    this.planes = [field.Vx, field.Vy, field.densityR, field.densityG, field.densityB];
    this.elapsed = 0;
    this.serial = 0;
    this.published = 0;
    this.pending = new Set();
  }

  async initialize() {
    const { device, cells } = this;
    const { STORAGE, UNIFORM, COPY_DST, COPY_SRC, MAP_READ } = GPUBufferUsage;
    const buffer = (label, size, usage) => device.createBuffer({ label, size, usage });
    const bytes = cells * 4;
    const buffers = [
      (this.uniform = buffer('Flow parameters', 32, UNIFORM | COPY_DST)),
      (this.state = buffer('Flow velocity + RGB', 5 * bytes, STORAGE | COPY_SRC | COPY_DST)),
      buffer('Diffusion scratch', 5 * bytes, STORAGE),
      (this.injections = buffer('Splat batch', this.inputs.data.byteLength, STORAGE | COPY_DST)),
      (this.viscosityMap = buffer('Viscosity', bytes, STORAGE | COPY_DST)),
    ];
    this.free = [0, 1].map(() => buffer('Flow readback', 5 * bytes, COPY_DST | MAP_READ));
    this.setViscosity(this.field.viscosityField);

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
    const module = device.createShaderModule({ label: 'Observatory flow', code: flowKernels });
    const names = ['inject', 'diffuse', 'advect', 'divergence', 'even', 'odd', 'project'];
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

  advance(dt) {
    this.elapsed += dt;
    if (!this.free.length || this.elapsed <= 0) return;
    const { device, field, inputs, params, header, pipelines } = this;
    const n = field.size;
    // The reference size fixes the distance moved per step in cell units.
    // Larger worlds add area, never longer backtraces or faster diffusion.
    const scale = this.elapsed * (field.referenceSize - 2) ** 2;
    header[0] = n;
    header[1] = inputs.count;
    header[2] = field.useWrapping ? 1 : 0;
    params[3] = field.maxVelComponent;
    params[4] = this.elapsed * field.referenceSize;
    params[5] = scale * field.viscosity;
    params[6] = scale * field.diffusion;
    params[7] = this.elapsed * field.config.FLUID_FADE_RATE * 255;
    this.elapsed = 0;
    device.queue.writeBuffer(this.uniform, 0, params);
    if (inputs.data.byteLength > this.injections.size) this.resizeInputs();
    if (inputs.count) device.queue.writeBuffer(this.injections, 0, inputs.data, 0, 8 * inputs.count);

    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setBindGroup(0, this.group);
    if (inputs.count) {
      pass.setPipeline(pipelines.inject);
      pass.dispatchWorkgroups(Math.ceil(inputs.count / 64));
      inputs.reset();
    }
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
    pass.end();
    const target = this.free.pop();
    encoder.copyBufferToBuffer(this.state, 0, target, 0, target.size);
    device.queue.submit([encoder.finish()]);
    const work = this.read(target, ++this.serial);
    this.pending.add(work);
    work.finally(() => this.pending.delete(work));
  }

  // No synchronous readback in stepWorld. Ignore stale map completions after
  // resetting the world or losing the device.
  async read(target, serial) {
    try {
      await target.mapAsync(GPUMapMode.READ);
      if (this.field.solver === this && serial > this.published) {
        const data = target.getMappedRange();
        for (let p = 0; p < this.planes.length; p++) {
          this.planes[p].set(new Float32Array(data, p * this.cells * 4, this.cells));
        }
        this.published = serial;
      }
      target.unmap();
      this.free.push(target);
      if (this.field.solver === this && this.elapsed > 0) this.advance(0);
    } catch (error) {
      this.fallback(error);
    }
  }

  fallback(reason) {
    if (this.field.solver !== this) return;
    console.warn('Flow switched to the CPU solver.', reason);
    this.field.dispose();
  }
}

/** Build the field before initializing organisms. Force CPU for seeded replays. */
export async function createFlow(config, { gpu = true } = {}) {
  const field = new Flow(config);
  if (!gpu || !globalThis.navigator?.gpu) return field;
  let device;
  try {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter || adapter.info?.isFallbackAdapter) return field;
    device = await adapter.requestDevice();
    const solver = new ComputeFlow(field, device);
    device.pushErrorScope('validation');
    await solver.initialize();
    const error = await device.popErrorScope();
    if (error) throw error;
    field.solver = solver;
    device.lost.then((info) => solver.fallback(info.message));
    device.addEventListener('uncapturederror', (event) => solver.fallback(event.error));
  } catch (error) {
    device?.destroy();
    console.warn('Could not start WebGPU flow. Using the CPU solver.', error);
  }
  return field;
}
