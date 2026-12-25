#!/usr/bin/env node
/** Full physical simulation. See docs/HEADLESS.md for the JSONL protocol. */
import { launchFeatures } from '../sim-server/public/observatory/worldFeatures.mjs';
import { randomUUID } from 'node:crypto';
import { on, once } from 'node:events';
import { createReadStream, writeFileSync } from 'node:fs';
import { mkdir, mkdtemp, open, stat, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setImmediate, setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { Worker } from 'node:worker_threads';
import { constants, crc32, deflateRaw } from 'node:zlib';
import { createBasin, DEFAULT_HABITAT, DEFAULT_SCALE, DT, habitats, headlessScales, browserScales } from '../sim-server/public/observatory/world.mjs';
import { DEFAULT_CONTROLLER } from '../sim-server/public/observatory/dimensions.mjs';
import { checkpointBlocks, loadFrames, loadStream, saveStream } from '../sim-server/public/observatory/checkpoints.mjs';
import { publishSeries } from './publish-series.mjs';
import { watchRunnerMemory } from './runner-memory.mjs';
import { validFloorSettings } from '../sim-server/public/observatory/planFloor.mjs';
import { SEGMENT_RULES } from '../sim-server/public/full-sim/js/engine/segmentPlan.mjs';

const help = `Usage: node scripts/run-world.mjs --out DIR (--ticks N | --forever)
         [--scale ${headlessScales.join('|')}] [--seed 1321] [--habitat ${Object.keys(habitats).join('|')}]
         [--no-floor] [--eyes] [--dyes] [--field-organs] [--plans segmented,radial,bilateral,free]
         [--body-scale 0.5|1] [--controller adaptive|neural|genetic] [--resume FILE.ngz] [--report-every 120] [--checkpoint-every 1200]
         [--keep 3] [--gzip-level 6] [--stop-at-bodies N] [--no-stdin]
         [--webgpu | --native-gpu | --parallel-water] [--viewer] [--paused] [--audit-contacts]
         [--review-every N [--review-samples 24] [--review-keep 3]]

Each invocation creates a new run directory. Ticks are additional steps after
loading. Set the checkpoint interval to 0 for final saves only, or keep to 0
to retain every save. SIGINT and SIGTERM save at a completed tick.
Use --stop-at-bodies N to save and exit at the first boundary with N or more living bodies.
Set --gzip-level 0..9 for parallel compression (default 6), or browser for serial.
Use --parallel-water to overlap CPU water and spatial indexing on two cores.
New runs default to ${DEFAULT_SCALE}× ${habitats[DEFAULT_HABITAT].name} with --controller ${DEFAULT_CONTROLLER}.
Use --field-organs to allow attractors and repulsors when starting a world.
Choose --controller adaptive to allow neural learning or --controller neural for neural control.
Use --webgpu for hardware fluid simulation in headless Chrome up to scale 16 (32 in Tidelands and Archipelago).
Use --native-gpu for hardware water in Node with optional Dawn bindings, up to scale ${headlessScales.at(-1)}.
For large worlds, see docs/HEADLESS.md for Node heap and memory guidance.
Use --audit-contacts to measure crossed links and cell overlap after every completed step.
Use --review-every N to record inspectable samples at launch, every N ticks and at exit.
Each .ngv holds up to --review-samples observations. Set --review-keep 0 to keep every file.
Use --viewer to attach the Observatory on localhost. Add --paused to wait at the first tick.
Stdin accepts one JSON command per line, such as {"op":"set","light":50}.
See docs/HEADLESS.md for interventions and interpretation of measurements.`;

export function parseGzipLevel(value = '6') {
  if (value === 'browser') return value;
  if (!/^[0-9]$/.test(value)) throw new Error('--gzip-level must be 0 through 9 or browser.');
  return Number(value);
}

export function parseOptions(args) {
  const strings = ['out', 'ticks', 'scale', 'body-scale', 'seed', 'habitat', 'controller', 'resume', 'report-every', 'checkpoint-every', 'keep', 'gzip-level', 'stop-at-bodies',
    'review-every', 'review-samples', 'review-keep'];
  const { values: v } = parseArgs({ args, options: {
    ...Object.fromEntries(strings.map(k => [k, { type: 'string' }])),
    'audit-contacts': { type: 'boolean' }, 'no-floor': { type: 'boolean' }, eyes: { type: 'boolean' }, dyes: { type: 'boolean' }, 'field-organs': { type: 'boolean' }, plans: { type: 'string' },
    forever: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, 'no-stdin': { type: 'boolean' },
    'parallel-water': { type: 'boolean' }, webgpu: { type: 'boolean' }, 'native-gpu': { type: 'boolean' }, viewer: { type: 'boolean' }, paused: { type: 'boolean' },
  } });
  if (v.help) return { help: true };
  if (v.webgpu && v['native-gpu']) throw new Error('Choose either --webgpu or --native-gpu.');
  if (v['parallel-water'] && (v.webgpu || v['native-gpu'])) throw new Error('--parallel-water requires CPU water.');
  if (v.paused && !v.viewer) throw new Error('--paused requires --viewer.');
  if (v['review-every'] === undefined && (v['review-samples'] !== undefined || v['review-keep'] !== undefined))
    throw new Error('Supply --review-every N to enable recording.');
  if (!v.out) throw new Error('Supply --out DIR for the progress log and checkpoints.');
  if (Boolean(v.forever) === (v.ticks !== undefined)) throw new Error('Choose --ticks N or --forever.');
  if (v.resume && v['no-floor']) throw new Error('Resuming a world keeps its saved population floor.');
  if (v.resume !== undefined && (!v.resume || ['seed', 'scale', 'body-scale', 'habitat', 'controller', 'eyes', 'dyes', 'field-organs', 'plans'].some(k => v[k] !== undefined))) {
    throw new Error('Use --resume FILE.ngz without new-world settings. The checkpoint already defines them.');
  }
  function integer(key, fallback, min = 0) {
    if (v[key] === undefined) return fallback;
    const n = Number(v[key]);
    if (!/^\d+$/.test(v[key]) || !Number.isSafeInteger(n) || n < min) {
      throw new Error(`--${key} must be an integer of at least ${min}.`);
    }
    return n;
  }
  const scale = integer('scale', DEFAULT_SCALE), habitat = v.habitat ?? DEFAULT_HABITAT;
  const bodyScale = Number(v['body-scale'] ?? 1);
  if (bodyScale !== 1 && bodyScale !== .5) throw new Error('Choose --body-scale 1 or 0.5.');
  const scales = v.webgpu ? browserScales(habitat) : headlessScales;
  if (!scales.includes(scale)) throw new Error('Choose --scale ' + scales.join(', ') + '.');
  if (!Object.hasOwn(habitats, habitat)) throw new Error('Unknown habitat.');
  if (v.controller !== undefined && !['adaptive', 'neural', 'genetic'].includes(v.controller))
    throw new Error('Choose --controller adaptive, neural or genetic.');
  return {
    parallelWater: Boolean(v['parallel-water']), auditContacts: Boolean(v['audit-contacts']),
    out: resolve(v.out), resume: v.resume && resolve(v.resume), stdin: !v['no-stdin'],
    ...(!v.resume && { ...launchFeatures(v.dyes, v.plans, undefined, v['field-organs']), controller: v.controller ?? DEFAULT_CONTROLLER, planFloorEnabled: !v['no-floor'] }),
    ...(bodyScale === .5 && { bodyScale }),
    ...(v.eyes && { spawnEyes:true }),
    scale, habitat, seed: integer('seed', 1321), ticks: integer('ticks', Infinity),
    reportEvery: integer('report-every', 120, 1), checkpointEvery: integer('checkpoint-every', 1200),
    reviewEvery: integer('review-every', undefined, 1),
    reviewSamples: integer('review-samples', 24, 1), reviewKeep: integer('review-keep', 3),
    stopAtBodies: integer('stop-at-bodies', undefined, 1),
    keep: integer('keep', 3), gzipLevel: parseGzipLevel(v['gzip-level']), webgpu: Boolean(v.webgpu), nativeGpu: Boolean(v['native-gpu']),
    viewer: Boolean(v.viewer), paused: Boolean(v.paused),
  };
}

// The codec reports weighted phases, not a fraction of the final file size.
// The file stream supplies actual compressed bytes, including Chrome saves.
// Only the CLI supplies a reporter, keeping library and benchmark calls quiet.
export async function checkpointProgress(label, report, operation) {
  if (!report) return operation();
  const start = performance.now();
  let stream, fraction, pulses = 0;
  function show(result) {
    const parts = [label];
    if (result) parts.push(result);
    else if (fraction === 1) parts.push('finalizing');
    else if (fraction !== undefined) parts.push(`~${Math.floor(fraction * 100)}%`);
    if (stream) {
      const bytes = stream.bytesWritten ?? stream.bytesRead;
      const direction = stream.bytesWritten === undefined ? 'read' : 'written';
      parts.push(`${(bytes / 1048576).toFixed(1)} MiB ${direction}`);
    }
    parts.push(`${((performance.now() - start) / 1000).toFixed(1)}s elapsed`);
    report(parts.join(' · '));
  }
  // Skip short operations. A slow flush or Chrome restore can have no
  // codec callbacks at all, so keep the timer independent of those updates.
  const timer = setInterval(() => {
    if (pulses++ % 2 === 0) show();
  }, 5000);
  timer.unref();
  let complete = false;
  try {
    const result = await operation(value => { fraction = value; }, source => { stream = source; });
    complete = true; // The reader validated the trailer or the writer published the file.
    return result;
  } finally {
    clearInterval(timer);
    if (pulses) show(complete ? 'complete' : 'failed');
  }
}

// Each successful pull returns one credit. The final message is sent
// only after the gzip checksum, trailer and end of input were validated.
async function* inflatedBlocks(path, progress) {
  const worker = new Worker(new URL('./inflate-world.mjs', import.meta.url), {
    workerData: path,
    // Do not inherit the caller's --input-type or preload scripts.
    execArgv: [],
  });
  const messages = on(worker, 'message', { close: ['exit'] });
  try {
    for (;;) {
      const { value, done } = await messages.next();
      if (done) throw new Error('Checkpoint decompressor stopped unexpectedly.');
      const [message] = value;
      progress.bytesRead = message.bytesRead;
      if (!message.block) return;
      yield message.block;
      worker.postMessage(1);
    }
  } finally {
    // Cancellation can happen while the worker is waiting for credit.
    await worker.terminate();
    await messages.return();
  }
}

export async function readWorld(path, onProgress, options, observe) {
  try {
    // Keep small saves and restricted runtimes on the original reader.
    if (typeof path === 'string' && !process.permission && typeof ReadableStream.from === 'function' &&
        (await stat(path)).size >= 16 * 1024 ** 2) {
      const progress = { bytesRead: 0 };
      observe?.(progress);
      return await loadFrames(ReadableStream.from(inflatedBlocks(path, progress)), onProgress, options);
    }
    const source = createReadStream(path);
    observe?.(source);
    const stream = Readable.toWeb(source, { strategy: { highWaterMark: 2 } });
    return await loadStream(stream, onProgress, options);
  } catch (error) {
    // Node's DecompressionStream can wrap zlib errors in a blank TypeError.
    if (error.message) throw error;
    const reason = error.cause?.message || error.code || 'Invalid checkpoint';
    throw new Error(`Cannot read ${path} (${reason}).`, { cause: error });
  }
}

const blockSize = 1024 * 1024;

// Pack arbitrary frame fragments into bounded blocks. A large fluid plane
// can span many blocks, and a short length prefix can straddle two of them.
async function* blocks(frames) {
  const size = blockSize;
  let block = Buffer.allocUnsafe(size), used = 0;
  for await (const bytes of frames) {
    let offset = 0;
    while (offset < bytes.length) {
      const count = Math.min(size - used, bytes.length - offset);
      block.set(bytes.subarray(offset, offset + count), used);
      offset += count;
      used += count;
      if (used === size) {
        yield block;
        block = Buffer.allocUnsafe(size);
        used = 0;
      }
    }
  }
  if (used) yield block.subarray(0, used);
}

const compress = promisify(deflateRaw);
const oldChunk = 128 * 1024;
async function compressBlock(block, level) {
  // One output allocation avoids several zlib callbacks and a concatenation.
  // Stored blocks (level 0) and a flush crossing an old output boundary can
  // depend on the chunk size, including a possible extra empty sync marker.
  const chunkSize = level === 0 ? oldChunk : Math.max(oldChunk, block.length + 16384);
  const run = size => compress(block, { level, chunkSize: size, finishFlush: constants.Z_SYNC_FLUSH });
  let bytes = await run(chunkSize);
  if (chunkSize !== oldChunk && bytes.length >= oldChunk && bytes.length % oldChunk < 8)
    bytes = await run(oldChunk);
  // All-zero planes should not retain a full output slab for a few KiB.
  return bytes.buffer.byteLength > 2 * bytes.length ? Buffer.from(bytes) : bytes;
}

// One RFC 1952 member. Z_SYNC_FLUSH ends each independent raw DEFLATE
// block on a byte boundary without asserting BFINAL. Readable.map runs a
// bounded number of zlib jobs and emits their results in input order.
async function* gzipBlocks(input, level, pool) {
  yield Buffer.from([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 255]);
  let checksum = 0, size = 0;
  const chunks = Readable.from(input).map(async block => {
    checksum = crc32(block, checksum);
    size = (size + block.length) >>> 0;
    const result = await compressBlock(block, level);
    // The compressor has released its input. Never reuse returned output.
    if (pool && block.length === blockSize && pool.length < 5) pool.push(block);
    return result;
  }, { concurrency: 4, highWaterMark: 1 });
  try {
    yield* chunks;
  } finally {
    // Readable.map can return while its input pump is still unwinding.
    // Both inputs are async generators. Close the producer at its source.
    await input.return();
  }
  // A final empty fixed-Huffman block (BFINAL=1), CRC32 and ISIZE.
  const end = Buffer.from([3, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  end.writeUInt32LE(checksum, 2);
  end.writeUInt32LE(size, 6);
  yield end;
}

export async function* parallelGzip(frames, level) {
  yield* gzipBlocks(blocks(frames), level);
}

function compressedCheckpoint(world, onProgress, level) {
  const pool = [];
  const input = checkpointBlocks(world, onProgress, () => pool.pop() ?? Buffer.allocUnsafe(blockSize));
  return gzipBlocks(input, level, pool);
}

// A hard link publishes the complete temporary file atomically and fails if
// the name is taken. Rotation only touches inodes published by this invocation.
export function checkpointWriter(directory, keep, gzipLevel = 6, stream) {
  const publish = publishSeries(keep);
  let serial = 0;
  return async (world, onProgress, observe) => {
    const file = join(directory, `tick-${String(world.tick).padStart(12, '0')}-${++serial}.ngz`);
    const temp = join(directory, '.' + randomUUID() + '.partial');
    const handle = await open(temp, 'wx', 0o600);
    try {
      const output = handle.createWriteStream({ flush: true });
      observe?.(output);
      const compressed = gzipLevel === 'browser';
      if (stream) {
        const source = stream(compressed);
        await pipeline(compressed ? source : parallelGzip(source, gzipLevel), output);
      } else {
        const source = compressed ? saveStream(world, onProgress) : compressedCheckpoint(world, onProgress, gzipLevel);
        await pipeline(source, output);
      }
      await publish(temp, file);
      return { file, bytes: output.bytesWritten, gzipLevel };
    } finally {
      await handle.close();
      await unlink(temp);
    }
  };
}

const controls = ['light', 'food', 'mutation', 'current'];
function command(line, w) {
  const c = JSON.parse(line);
  const { op, at = w.tick } = c;
  if (!Number.isSafeInteger(at) || at < w.tick) throw new Error('at must be a current or future integer tick.');
  const point = ['feed', 'shade', 'stir'].includes(op);
  if (!point && !['set', 'planFloor', 'status', 'save', 'stop'].includes(op)) throw new Error('Unknown command.');
  const keys = op === 'set' ? controls : op === 'planFloor' ? ['enabled', 'minimum'] :
    !point ? [] : op === 'stir' ? ['x', 'y', 'dx', 'dy'] : ['x', 'y'];
  if (Object.keys(c).some(k => k !== 'op' && k !== 'at' && !keys.includes(k))) throw new Error('Unknown field.');
  if (op === 'planFloor' && (!(w.rules >= SEGMENT_RULES) || !validFloorSettings(c)))
    throw new Error('Population floors require segmented plans, a boolean enabled flag and an integer minimum from 1 to 50.');
  if (op === 'set' && (!keys.some(k => k in c) || keys.some(k => k in c &&
    !(Number.isFinite(c[k]) && c[k] >= 0 && c[k] <= 200)))) throw new Error('Set one or more controls in [0,200].');
  if (point && (keys.some(k => !Number.isFinite(c[k])) || c.x < 0 || c.y < 0 || c.x >= w.width || c.y >= w.height ||
    Math.abs(c.dx ?? 0) > w.width || Math.abs(c.dy ?? 0) > w.height)) throw new Error('Invalid world coordinates.');
  return { ...c, at };
}

// These two functions also run in Chrome via JSHandle.evaluate. They must
// only use their arguments, with no references to Node or module globals.
function intervene(w, c) {
  if (c.op === 'set') {
    for (const k of Object.keys(w.controls)) if (k in c) w.controls[k] = c[k];
  } else if (c.op === 'planFloor') w.setPlanFloor(c.enabled, c.minimum);
  else w.brush(c.op, c.x, c.y, c.dx, c.dy);
}

function census(w) {
  let points = 0, springs = 0, trained = 0;
  for (const b of w.population) {
    points += b.massPoints.length;
    springs += b.springs.length;
    if (b.brain?.brainNode?.neuronData?.learningUpdates) trained++;
  }
  // Use the engine's census cadence. Extra observations here could change a
  // divergence window and make reporting frequency affect the next save.
  return {
    bodies: w.population.length, points, springs, trained, particles: w.state.particles.length,
    fieldCells: w.fluid.size ** 2, rocks: w.rocks.length, motes: w.dispersal.motes.length,
    births: w.births, deaths: w.deaths, maxGeneration: w.maxGeneration, controls: w.controls,
    ...(w.planFloor && { planFloor: { ...w.planFloor } }),
    ...(w.passages ? { passages: w.passages } : {}),
    dispersal: w.dispersal.stats, divergence: w.divergence, admissions: w.admissions,
    regionalCensusTick: w.history.at(-1)?.tick, regions: w.regions.areas,
  };
}

export async function openWebGPUWorld(options) {
  const { startChrome } = await import('./webgpu-world.mjs');
  return startChrome(options, { census, intervene });
}

/** The only mutation boundary is between completed ticks. Signals and stdin
 * can arrive during a long save, but may never touch a serializing world. */
export async function runWorld(w, options, inbox, emit, status, watchMemory = watchRunnerMemory) {
  // With headless Chrome the simulation lives in a different V8 isolate.
  const review = options.reviewEvery ? (await import('./review-series.mjs')).reviewSeries(options, emit) : null;
  const memory = options.webgpu ? null : watchMemory();
  try {
    return await runLoop(w, options, inbox, emit, status, memory, review);
  } finally {
    memory?.close();
    await review?.abort();
  }
}

async function runLoop(w, options, inbox, emit, status, memory, review) {
  const driver = options.webgpu ? w : {
    backend: w.fluid.backend, adapter: w.adapter, step: () => w.step(), census: () => census(w), intervene: c => intervene(w, c),
  };
  const write = checkpointWriter(options.directory, options.keep, options.gzipLevel, driver.stream);
  let audit, contact;
  if (options.auditContacts) {
    audit = options.webgpu ? await w.contactProbe() :
      (await import('../sim-server/public/observatory/contactAudit.mjs')).contactAudit(w);
    contact = await audit();
  }
  const start = performance.now(), initial = w.tick, times = [], pending = [];
  let dirty = true, checkpoint, resource, nextReview = initial;
  const log = (event, fields) => emit({ event, tick: w.tick, ...fields });
  async function report(event, fields) {
    const data = await driver.census();
    const seconds = (performance.now() - start) / 1000;
    const ordered = times.slice().sort((a, b) => a - b);
    const percentile = q => ordered[Math.ceil(q * ordered.length) - 1] ?? null;
    // Reuse the RSS sample. Keep it separate from the earlier heap
    // reading that may have triggered a stop before the final save.
    const usage = process.memoryUsage();
    await log(event, {
      simulatedSeconds: w.tick * DT, elapsedSeconds: seconds, ticksPerSecond: (w.tick - initial) / Math.max(seconds, 1e-9),
      p50ms: percentile(0.50), p95ms: percentile(0.95), rssBytes: usage.rss,
      nodeMemory: { role: options.webgpu ? 'coordinator' : 'simulation', ...usage },
      ...data, ...(contact && { contactAudit: contact.totals }), ...fields,
    });
  }
  async function save() {
    if (!dirty) return checkpoint;
    await log('saving');
    const result = await checkpointProgress(`Saving tick ${w.tick}`, status,
      (progress, observe) => write(w, progress, observe));
    checkpoint = result.file;
    dirty = false;
    await log('checkpoint', result);
    return checkpoint;
  }
  async function advance() {
    const begin = performance.now();
    await driver.step();
    dirty = true;
    times[(w.tick - initial - 1) % 120] = performance.now() - begin;
    // Measure after all moves, including terrain and admission. Exclude
    // this optional diagnostic from step percentiles but include it in elapsed time.
    if (audit) {
      contact = await audit();
      if (contact.change) await log('contact-change', contact.change);
    }
    if ((w.tick - initial) % options.reportEvery === 0) await report('progress');
  }
  const actions = {
    advance, save,
    // The saved comparison changed independently of the simulation clock.
    observerChanged() { dirty = true; },
    async apply(request) {
      const c = command(JSON.stringify(request), w);
      await log('command', { command: c, source: 'viewer' });
      await driver.intervene(c);
      dirty = true;
    },
  };
  await report('ready', { directory: options.directory, resume: options.resume, seed: w.seed, controller: w.controller ?? 'neural', stopAtBodies: options.stopAtBodies,
    parallelWater: w.fluid?.overlap ? true : undefined,
    ...(w.bodyScale === .5 && {bodyScale:w.bodyScale}),
    spawnEyes:w.spawnEyes, dyes:w.dyes, fieldOrgans:w.fieldOrgans, planKinds:w.planKinds,
    habitat: w.habitat, rules: w.rules, scale: w.scale, width: w.width, height: w.height, backend: driver.backend, adapter: driver.adapter });
  if (contact?.change) await log('contact-change', contact.change);
  while (true) {
    await setImmediate();
    // Initial, resumed, manual viewer and automatic steps all pass here.
    // Preserve the exact boundary before applying any queued interventions.
    if (!inbox.stop && options.stopAtBodies !== undefined) {
      const bodies = options.webgpu ? w.bodyCount ?? (await driver.census()).bodies : w.population.length;
      if (bodies >= options.stopAtBodies) resource = {
        reason: 'stop-at-bodies', bodies, stopAtBodies: options.stopAtBodies,
        resumeHint: 'Resume this checkpoint with --resume and omit --stop-at-bodies or raise it above the saved count.',
      };
    }
    if (!inbox.stop) resource ??= memory?.check();
    if (resource) {
      inbox.stop = resource.reason;
      await log('resource-stop', resource);
      break;
    }
    // A manual viewer step and a scheduled step enter here alike. Sample
    // the completed state before any commands assigned to this boundary.
    if (review && !inbox.stop && w.tick === nextReview) {
      nextReview += options.reviewEvery;
      await review.record(w);
      continue;
    }
    if (inbox.lines.length) {
      for (const line of inbox.lines.splice(0)) {
        if (!line.trim()) continue;
        try { pending.push(command(line, w)); }
        catch (error) { await log('rejected', { message: error.message }); }
      }
      pending.sort((a, b) => a.at - b.at);
    }
    while (pending.length && pending[0].at === w.tick && !inbox.stop) {
      const c = pending.shift();
      await log('command', { command: c });
      if (c.op === 'stop') inbox.stop = 'stop';
      else if (c.op === 'status') await report('progress');
      else if (c.op === 'save') await save();
      else {
        await driver.intervene(c);
        inbox.viewer?.changed();
        dirty = true;
      }
    }
    if (inbox.stop || w.tick - initial >= options.ticks) break;
    if (dirty && options.checkpointEvery && w.tick > initial && (w.tick - initial) % options.checkpointEvery === 0) {
      await save();
      continue; // Check for commands received while the stream was being written.
    }
    if (inbox.lines.length) continue;
    if (inbox.viewer) {
      const tick = w.tick;
      await inbox.viewer.service(w, actions);
      // A manual step must return through the same schedule and save checks.
      if (w.tick !== tick || inbox.lines.length || inbox.stop) continue;
      if (inbox.viewer.paused) {
        await delay(30);
        continue;
      }
    }
    await advance();
  }
  await save();
  if (review) await review.record(w, true, !!resource);
  await report('stopped', { reason: inbox.stop || 'ticks', ...resource, checkpoint, unapplied: pending.length + inbox.lines.length });
  return checkpoint;
}

async function openWorld(options, onProgress, observe) {
  if (options.webgpu) return openWebGPUWorld(options);
  if (options.nativeGpu) {
    const { openNativeWorld } = await import('./native-flow.mjs');
    return openNativeWorld(options, readWorld, onProgress, observe);
  }
  return options.resume ? readWorld(options.resume, onProgress, undefined, observe) :
    createBasin({ ...options, gpu: false });
}

async function main() {
  const options = parseOptions(process.argv.slice(2));
  if (options.help) return console.log(help);
  const inbox = { lines: [], stop: null };
  const shutdown = new AbortController();
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
    inbox.stop ??= signal;
    shutdown.abort();
  });
  const input = options.stdin && createInterface({ input: process.stdin, terminal: false, crlfDelay: Infinity });
  if (input) input.on('line', line => inbox.lines.push(line));
  let w, log;
  try {
    w = options.resume
      ? await checkpointProgress('Restoring checkpoint', console.error, (progress, observe) =>
        openWorld(options, progress, observe))
      : await openWorld(options);
    if (!(options.webgpu ? browserScales(w.habitat) : headlessScales).includes(w.scale))
      throw new Error('Unsupported checkpoint scale for this runner.');
    if (options.parallelWater) {
      const { enableParallelWater } = await import('./parallel-water.mjs');
      await enableParallelWater(w);
    }
    await mkdir(options.out, { recursive: true });
    options.directory = await mkdtemp(join(options.out, 'run-'));
    log = await open(join(options.directory, 'progress.jsonl'), 'wx', 0o600);
    process.stdout.on('error', e => { if (e.code !== 'EPIPE') throw e; });
    if (options.viewer) {
      const { startViewer } = await import('./view-host.mjs');
      inbox.viewer = await startViewer({ paused: options.paused });
      // The capability URL stays out of progress.jsonl and all world files.
      console.error('Open Observatory at ' + inbox.viewer.url);
    }
    await runWorld(w, options, inbox, async record => {
      const line = JSON.stringify(record) + '\n';
      writeFileSync(log.fd, line);
      if (!process.stdout.destroyed && !process.stdout.write(line) && !inbox.stop) {
        await once(process.stdout, 'drain', { signal: shutdown.signal }).catch(error => {
          if (error.code !== 'EPIPE' && error.name !== 'AbortError') throw error;
        });
      }
    }, console.error);
  } finally {
    if (input) input.close();
    await inbox.viewer?.close();
    await w?.dispose();
    await log?.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
