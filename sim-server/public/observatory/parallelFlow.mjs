import { DyeBatch } from './parallelDye.mjs';
import { SOLUTE_RULES } from './solute.mjs';
import { TRACE_RULES } from './traceTransport.mjs';

const channels = ['Vx', 'Vy', 'densityR', 'densityG', 'densityB'];
const shared = count => new Float32Array(new SharedArrayBuffer(4 * count));

// Transfer ownership of the GPU work only at a completed step. Keep the
// current solver (including its queue of deposits) until the second device
// has accepted exactly that snapshot. Unsupported hosts keep their original
// solver. Call this after creating or restoring a world, before stepping it.
export async function enableParallelFlow(world) {
  const field = world.fluid, source = field?.solver;
  if (source instanceof ParallelFlow) return true;
  if (!source || source.provider.strict || field.overlap || !globalThis.crossOriginIsolated ||
      typeof SharedArrayBuffer !== 'function' || typeof Worker !== 'function') return false;
  let next;
  try {
    await field.settled();
    if (field.solver !== source) return false;
    next = new ParallelFlow(field, source);
    const tick = world.tick;
    if (!await next.open() || next.closed || field.solver !== source ||
        world.tick !== tick || source.serial !== next.serial) {
      next.close();
      return false;
    }
  } catch {
    next?.close();
    return false;
  }
  field.solver = next;
  next.publish(0);
  source.close();
  return true;
}

class ParallelFlow {
  constructor(field, source) {
    this.field = field;
    this.provider = { strict: true };
    this.inputs = source.inputs;
    this.cells = source.cells;
    this.published = source.published;
    this.serial = source.serial;
    // Each plane has its own stable identity, including when another
    // helper has registered the velocity banks for particle transport.
    const live = field.dyes === false ? channels.slice(0, 2) : channels;
    this.banks = [0, 1].map(() => live.map(() => shared(this.cells)));
    this.banks[0].forEach((plane, i) => plane.set(field[channels[i]]));
    this.deposits = shared(this.inputs.data.length);
    if (field.config.EVOLUTION_RULES >= SOLUTE_RULES) this.stock = shared(this.cells);
    if (field.config.EVOLUTION_RULES >= TRACE_RULES) this.trace = shared(this.cells);
    this.pending = new Set();
    this.requests = new Map();
    this.worker = new Worker(new URL('./flowWorker.mjs', import.meta.url),
      { type: 'module', name: 'Neurogenesis WebGPU water' });
    this.worker.onerror = event => { event.preventDefault(); this.fail(event.message); };
    this.worker.onmessageerror = () => this.fail('Unreadable water response');
    this.worker.onmessage = ({ data }) => {
      const finish = this.requests.get(data?.op);
      if (data?.error || !finish) return this.fail(data?.error ?? 'Unexpected water response');
      finish(data.op === 'maps' ? data.output : true);
    };
  }

  open() {
    const f = this.field;
    const { size, scaleX, scaleY, referenceSize, periodic, useWrapping, maxVelComponent,
      viscosity, diffusion, viscosityField, reefDrag, land } = f;
    const { EVOLUTION_RULES, REEF_DRAG, DRY_LAND, MIN_VISCOSITY_MULTIPLIER, MAX_VISCOSITY_MULTIPLIER,
      FLUID_FADE_RATE, FLUID_SOLVER_ITERATIONS_PRESSURE } = f.config;
    const { vendor, architecture, device, description } = f.solver.device.adapterInfo;
    return this.request('open', {
      adapter: { vendor, architecture, device, description },
      field: { dyes: f.dyes, size, scaleX, scaleY, referenceSize, periodic, useWrapping, maxVelComponent,
        viscosity, diffusion, viscosityField, reefDrag, land, config: { EVOLUTION_RULES, REEF_DRAG, DRY_LAND, MIN_VISCOSITY_MULTIPLIER,
          MAX_VISCOSITY_MULTIPLIER, FLUID_FADE_RATE, FLUID_SOLVER_ITERATIONS_PRESSURE } },
      banks: this.banks, deposits: this.deposits, stock: this.stock, trace: this.trace,
    });
  }

  publish(bank) {
    this.front = bank;
    this.planes = this.banks[bank];
    for (let i = 0; i < this.planes.length; i++) this.field[channels[i]] = this.planes[i];
  }

  prepareDye(population, tick) {
    if (this.field.dyes === false) return;
    this.dyeJob = (this.dye ??= new DyeBatch()).pack(population, tick);
  }

  advance(dt) {
    if (!(dt > 0)) return;
    if (this.pending.size || this.field.transportPending)
      throw new Error('Await fluid.settled() before advancing a parallel water step.');
    const { count, data } = this.inputs;
    const serial = ++this.serial, bank = 1 - this.front;
    // Copy only the occupied prefix. The world starts accumulating the
    // next tick's deposits immediately, in its usual traversal order.
    let deposits;
    if (data.length > this.deposits.length) deposits = this.deposits = shared(data.length);
    this.deposits.set(data.subarray(0, count * this.inputs.stride));
    this.inputs.reset();
    const dye = this.dyeJob;
    this.dyeJob = undefined;
    const done = this.request('advance', { bank, dt, count, deposits, dye }).then(ok => {
      if (ok && !this.closed && serial > this.published) {
        if (dye) this.dye.publish();
        this.publish(bank);
        this.published = serial;
      }
      this.pending.delete(done);
    });
    this.pending.add(done);
  }

  async carry(stock, trace) {
    // Stock and trace are also referenced by tissues and the save writer.
    // Only their private staging copies are exposed to the other thread.
    this.stock.set(stock);
    if (trace) this.trace.set(trace);
    if (!await this.request('carry', { withTrace: !!trace }) || this.closed) return false;
    stock.set(this.stock);
    if (trace) trace.set(this.trace);
    return true;
  }

  reset() {
    this.published = this.serial;
    this.inputs.reset();
    this.send('reset');
  }

  setViscosity(field) { this.send('viscosity', { field }); }
  setReefDrag(field) { this.send('reefDrag', { field }); }
  upload() { this.send('upload', { bank: this.front }); }
  mapFields(data) {
    const transfer = [data.output.buffer];
    if (data.terrain) transfer.push(data.terrain.buffer);
    return this.request('maps', data, transfer);
  }

  send(op, data, transfer) {
    try {
      this.worker.postMessage({ op, ...data }, transfer);
    } catch (error) {
      // Display buffers are disposable. No water dispatch was lost if
      // the browser refused to lend the map buffer to the worker.
      if (op === 'maps') return this.requests.get(op)(false);
      this.fail(error.message);
    }
  }

  request(op, data, transfer) {
    if (this.requests.has(op)) this.fail('Overlapping ' + op + ' requests');
    if (this.closed) return Promise.resolve(false);
    return new Promise(resolve => {
      // A terminated browser worker need not raise an error event.
      const timer = setTimeout(() => this.fail('Timed out during ' + op), 60000);
      this.requests.set(op, ok => {
        clearTimeout(timer);
        this.requests.delete(op);
        resolve(ok);
      });
      this.send(op, data, transfer);
    });
  }

  fail(reason) {
    if (this.closed) return;
    if (this.field.solver === this) {
      // A failure after the first handoff may lose an in-flight dispatch.
      // Never substitute a CPU step or write a partially advanced save.
      this.field.failure = new Error('WebGPU worker stopped. ' + reason);
      this.field.solver = null;
    }
    this.close();
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.worker.terminate();
    for (const finish of this.requests.values()) finish(false);
  }
}
