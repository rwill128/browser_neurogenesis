// Optional Node CPU path. Enable on a newly created/restored Observatory
// before taking any external views of its planes. Ownership of all water
// planes passes to the helper on launch and back to this thread on finish.
import { Worker, workerData, parentPort } from 'node:worker_threads';
import { FluidField } from '../sim-server/public/full-sim/js/classes/FluidField.js';

const waterPlanes = [
  'Vx',
  'Vy',
  'Vx0',
  'Vy0',
  '_linSolveEffectiveA',
  '_linSolveEffectiveCRecip',
];
const allPlanes = [
  ...waterPlanes,
  'densityR',
  'densityG',
  'densityB',
  'densityR0',
  'densityG0',
  'densityB0',
];
const settings = [
  'REEF_DRAG',
  'MIN_VISCOSITY_MULTIPLIER',
  'MAX_VISCOSITY_MULTIPLIER',
  'FLUID_FADE_RATE',
  'FLUID_SOLVER_ITERATIONS_PRESSURE',
  'FLUID_SOLVER_ITERATIONS_DENSITY',
  'FLUID_SOLVER_ITERATIONS_VELOCITY',
];
const params = [
  'dyes',
  'size',
  'diffusion',
  'viscosity',
  'maxVelComponent',
  'referenceSize',
  'useWrapping',
  'periodic',
  'iterations',
];
const times = [
  'totalMs',
  'diffuseVelMs',
  'projectMs',
  'advectVelMs',
  'diffuseDensityMs',
  'advectDensityMs',
  'fadeMs',
];

function shared(array) {
  if (!(array instanceof Float32Array)) throw new Error('Expected a Float32 fluid plane.');
  const copy = new Float32Array(new SharedArrayBuffer(array.byteLength));
  copy.set(array);
  return copy;
}

export async function enableParallelWater(world) {
  const field = world.fluid;
  const planes = field.dyes === false ? waterPlanes : allPlanes;
  if (
    field.backend !== 'CPU' ||
    !field.config.FLUID_FORCE_FULL_DOMAIN ||
    field.overlap ||
    !field.viscosityField
  )
    throw new Error('A single full-domain CPU field with viscosity is required.');

  const signal = new Int32Array(new SharedArrayBuffer(4));
  const perf = new Float64Array(new SharedArrayBuffer(8 * times.length));
  // Unlike viscosity, the fixed obstacle map is immutable. Clone it once.
  const data = { config: {}, viscosityField: shared(field.viscosityField), reefDrag: field.reefDrag, land: field.land };
  for (const key of settings) data.config[key] = field.config[key];
  for (const key of params) data[key] = field[key];
  for (const key of planes) data[key] = shared(field[key]);
  const worker = new Worker(new URL(import.meta.url), {
    workerData: { data, signal, perf, solveWater: true },
    execArgv: [],
  });
  let failed;
  await new Promise((resolve, reject) => {
    worker.once('message', resolve);
    worker.once('error', (error) => {
      failed = error;
      reject(error);
    });
    worker.once('exit', () => {
      failed ??= new Error('Water worker has exited.');
      reject(failed);
    });
  });
  worker.unref();
  for (const key of planes) field[key] = data[key];
  let seedMomentumMs, closed;
  const handle = {
    pending: false,
    enabled: true,
    launch(dt) {
      if (this.pending) throw new Error('Previous water step was interrupted.');
      if (closed || failed || !this.enabled || field.config.FLUID_FORCE_FULL_DOMAIN !== true) return;
      // Custom settings or a replacement plane must use the ordinary serial solver.
      for (const key of settings) if (!Object.is(data.config[key], field.config[key])) return;
      for (const key of params) if (!Object.is(data[key], field[key])) return;
      for (const key of planes) if (data[key] !== field[key]) return;
      if (data.reefDrag !== field.reefDrag || data.land !== field.land) return;
      if (
        !(field.viscosityField instanceof Float32Array) ||
        field.viscosityField.length !== data.viscosityField.length
      )
        return;
      // Momentum marks and carrier marks have independent TTLs. Only the
      // latter need fresh body centers. Both are finalized after the join.
      const start = Date.now();
      field.seedMomentumTilesFromVelocityField();
      seedMomentumMs = Date.now() - start;
      data.viscosityField.set(field.viscosityField);
      this.pending = true;
      Atomics.store(signal, 0, 1);
      worker.postMessage(dt);
    },
    finish() {
      // Bound a crashed worker. The signal also orders every plane write.
      // Never rerun a failed partial solve or allow its state to be saved.
      // A late notify from the prior tick may wake this wait. Only the
      // current job's completion flag releases the main thread.
      while (Atomics.load(signal, 0) === 1) {
        if (Atomics.wait(signal, 0, 1, 60_000) === 'timed-out') break;
      }
      if (Atomics.load(signal, 0) !== 0) {
        field.failure = new Error('CPU water step failed. Resume from the previous complete save.');
        throw field.failure;
      }
      const stats = { seedMomentumMs };
      for (let i = 0; i < times.length; i++) stats[times[i]] = perf[i];
      stats.totalMs += seedMomentumMs;
      field.lastStepPerf = stats;
      field._finalizeActiveTileTelemetry();
      this.pending = false;
    },
    close() {
      if (closed) return closed;
      if (this.pending) field.failure ??= new Error('CPU water step was interrupted.');
      delete field.overlap;
      closed = worker.terminate();
      return closed;
    },
  };
  field.overlap = handle;
  return handle;
}

if (workerData?.solveWater) {
  const { data, signal, perf } = workerData;
  // Use the original numeric methods on just the shared inputs. Do not
  // allocate a second grid or clone the main thread's carrier trackers.
  const field = Object.create(FluidField.prototype, Object.getOwnPropertyDescriptors(data));
  field.fullDomain = field._normalizeDomain(null);
  parentPort.on('message', (dt) => {
    try {
      if (Atomics.load(signal, 0) !== 1) throw new Error('Unexpected CPU water step.');
      field.dt = dt;
      field._solveDomain(field.fullDomain, Date.now(), 0);
      for (let i = 0; i < times.length; i++) perf[i] = field.lastStepPerf[times[i]];
      Atomics.store(signal, 0, 0);
    } catch (error) {
      Atomics.store(signal, 0, -1);
      throw error;
    } finally {
      Atomics.notify(signal, 0);
    }
  });
  parentPort.postMessage('ready');
}
