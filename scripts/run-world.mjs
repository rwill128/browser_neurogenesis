#!/usr/bin/env node
/** Full physical CPU simulation. See docs/HEADLESS.md for the JSONL protocol. */
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createReadStream, writeFileSync } from 'node:fs';
import { link, lstat, mkdir, mkdtemp, open, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setImmediate } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { constants, crc32, deflateRaw } from 'node:zlib';
import { createBasin, DEFAULT_SCALE, DT, habitats, worldScales } from '../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadStream, saveStream } from '../sim-server/public/observatory/checkpoints.mjs';

const help = `Usage: node scripts/run-world.mjs --out DIR (--ticks N | --forever)
         [--scale 8|12|16] [--seed 1321] [--habitat basin|twilight|rapids]
         [--resume FILE.ngz] [--report-every 120] [--checkpoint-every 1200]
         [--keep 3] [--gzip-level 6] [--no-stdin]

Each invocation creates a new run directory. Ticks are additional steps after
loading. Set the checkpoint interval to 0 for final saves only, or keep to 0
to retain every save. SIGINT and SIGTERM save at a completed tick.
Set --gzip-level 0..9 for parallel compression (default 6), or browser for serial.
Stdin accepts one JSON command per line, such as {"op":"set","light":50}.
See docs/HEADLESS.md for interventions and interpretation of measurements.`;

export function parseGzipLevel(value = '6') {
  if (value === 'browser') return value;
  if (!/^[0-9]$/.test(value)) throw new Error('--gzip-level must be 0 through 9 or browser.');
  return Number(value);
}

export function parseOptions(args) {
  const strings = ['out', 'ticks', 'scale', 'seed', 'habitat', 'resume', 'report-every', 'checkpoint-every', 'keep', 'gzip-level'];
  const { values: v } = parseArgs({ args, options: {
    ...Object.fromEntries(strings.map(k => [k, { type: 'string' }])),
    forever: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, 'no-stdin': { type: 'boolean' },
  } });
  if (v.help) return { help: true };
  if (!v.out) throw new Error('Supply --out DIR for the progress log and checkpoints.');
  if (Boolean(v.forever) === (v.ticks !== undefined)) throw new Error('Choose --ticks N or --forever.');
  if (v.resume !== undefined && (!v.resume || ['seed', 'scale', 'habitat'].some(k => v[k] !== undefined))) {
    throw new Error('Use --resume FILE.ngz by itself for the seed, scale and habitat.');
  }
  function integer(key, fallback, min = 0) {
    if (v[key] === undefined) return fallback;
    const n = Number(v[key]);
    if (!/^\d+$/.test(v[key]) || !Number.isSafeInteger(n) || n < min) {
      throw new Error(`--${key} must be an integer of at least ${min}.`);
    }
    return n;
  }
  const scale = integer('scale', DEFAULT_SCALE), habitat = v.habitat ?? 'basin';
  if (!worldScales.includes(scale)) throw new Error('Choose --scale ' + worldScales.join(', ') + '.');
  if (!Object.hasOwn(habitats, habitat)) throw new Error('Unknown habitat.');
  return {
    out: resolve(v.out), resume: v.resume && resolve(v.resume), stdin: !v['no-stdin'],
    scale, habitat, seed: integer('seed', 1321), ticks: integer('ticks', Infinity),
    reportEvery: integer('report-every', 120, 1), checkpointEvery: integer('checkpoint-every', 1200),
    keep: integer('keep', 3), gzipLevel: parseGzipLevel(v['gzip-level']),
  };
}

export async function readWorld(path, onProgress) {
  // Limit the bridge in chunks, not 65,536 queued stream chunks.
  const stream = Readable.toWeb(createReadStream(path), { strategy: { highWaterMark: 2 } });
  try {
    return await loadStream(stream, onProgress);
  } catch (error) {
    // Node's DecompressionStream can wrap zlib errors in a blank TypeError.
    if (error.message) throw error;
    const reason = error.cause?.message || error.code || 'Invalid checkpoint';
    throw new Error(`Cannot read ${path} (${reason}).`, { cause: error });
  }
}

// Pack arbitrary frame fragments into bounded blocks. A large fluid plane
// can span many blocks, and a short length prefix can straddle two of them.
async function* blocks(frames) {
  const size = 1024 * 1024;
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

// One RFC 1952 member. Z_SYNC_FLUSH ends each independent raw DEFLATE
// block on a byte boundary without asserting BFINAL. Readable.map runs a
// bounded number of zlib jobs and emits their results in input order.
export async function* parallelGzip(frames, level) {
  yield Buffer.from([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 255]);
  let checksum = 0, size = 0;
  yield* Readable.from(blocks(frames)).map(block => {
    checksum = crc32(block, checksum);
    size = (size + block.length) >>> 0;
    return compress(block, { level, chunkSize: 128 * 1024, finishFlush: constants.Z_SYNC_FLUSH });
  }, { concurrency: 4, highWaterMark: 1 });
  // A final empty fixed-Huffman block (BFINAL=1), CRC32 and ISIZE.
  const end = Buffer.from([3, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  end.writeUInt32LE(checksum, 2);
  end.writeUInt32LE(size, 6);
  yield end;
}

// A hard link publishes the complete temporary file atomically and fails if
// the name is taken. Rotation only touches inodes published by this invocation.
export function checkpointWriter(directory, keep, gzipLevel = 6) {
  const owned = [];
  let serial = 0;
  return async (world, onProgress) => {
    const file = join(directory, `tick-${String(world.tick).padStart(12, '0')}-${++serial}.ngz`);
    const temp = join(directory, '.' + randomUUID() + '.partial');
    const handle = await open(temp, 'wx', 0o600);
    try {
      const output = handle.createWriteStream({ flush: true });
      const source = gzipLevel === 'browser' ? saveStream(world, onProgress) :
        parallelGzip(checkpointFrames(world, onProgress), gzipLevel);
      await pipeline(source, output);
      const { dev, ino, size, mtimeNs } = await lstat(temp, { bigint: true });
      await link(temp, file);
      if (keep) {
        owned.push({ file, dev, ino, size, mtimeNs });
        while (owned.length > keep) {
          const old = owned.shift();
          const stat = await lstat(old.file, { bigint: true }).catch(error => {
            if (error.code !== 'ENOENT') throw error;
          });
          if (stat?.dev === old.dev && stat.ino === old.ino && stat.size === old.size &&
              stat.mtimeNs === old.mtimeNs) await unlink(old.file);
        }
      }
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
  if (!point && !['set', 'status', 'save', 'stop'].includes(op)) throw new Error('Unknown command.');
  const keys = op === 'set' ? controls : !point ? [] : op === 'stir' ? ['x', 'y', 'dx', 'dy'] : ['x', 'y'];
  if (Object.keys(c).some(k => k !== 'op' && k !== 'at' && !keys.includes(k))) throw new Error('Unknown field.');
  if (op === 'set' && (!keys.some(k => k in c) || keys.some(k => k in c &&
    !(Number.isFinite(c[k]) && c[k] >= 0 && c[k] <= 200)))) throw new Error('Set one or more controls in [0,200].');
  if (point && (keys.some(k => !Number.isFinite(c[k])) || c.x < 0 || c.y < 0 || c.x >= w.width || c.y >= w.height ||
    Math.abs(c.dx ?? 0) > w.width || Math.abs(c.dy ?? 0) > w.height)) throw new Error('Invalid world coordinates.');
  return { ...c, at };
}

function measurements(w, start, count, times) {
  let points = 0, springs = 0, trained = 0;
  for (const b of w.population) {
    points += b.massPoints.length;
    springs += b.springs.length;
    if (b.brain?.brainNode?.neuronData?.learningUpdates) trained++;
  }
  const seconds = (performance.now() - start) / 1000;
  const ordered = times.slice().sort((a, b) => a - b);
  const percentile = q => ordered[Math.ceil(q * ordered.length) - 1] ?? null;
  // Use the engine's census cadence. Extra observations here could change a
  // divergence window and make reporting frequency affect the next save.
  return {
    simulatedSeconds: w.tick * DT, elapsedSeconds: seconds, ticksPerSecond: count / Math.max(seconds, 1e-9),
    p50ms: percentile(0.50), p95ms: percentile(0.95), rssBytes: process.memoryUsage().rss,
    bodies: w.population.length, points, springs, trained, particles: w.state.particles.length,
    fieldCells: w.fluid.size ** 2, rocks: w.rocks.length, motes: w.dispersal.motes.length,
    births: w.births, deaths: w.deaths, maxGeneration: w.maxGeneration, controls: w.controls,
    dispersal: w.dispersal.stats, divergence: w.divergence,
    regionalCensusTick: w.history.at(-1)?.tick, regions: w.regions.areas,
  };
}

/** The only mutation boundary is between completed ticks. Signals and stdin
 * can arrive during a long save, but may never touch a serializing world. */
export async function runWorld(w, options, inbox, emit) {
  const write = checkpointWriter(options.directory, options.keep, options.gzipLevel);
  const start = performance.now(), initial = w.tick, times = [], pending = [];
  let dirty = true, checkpoint;
  const log = (event, fields) => emit({ event, tick: w.tick, ...fields });
  const report = (event, fields) => log(event, { ...measurements(w, start, w.tick - initial, times), ...fields });
  async function save() {
    if (!dirty) return;
    await log('saving');
    const result = await write(w);
    checkpoint = result.file;
    dirty = false;
    await log('checkpoint', result);
  }
  await report('ready', { directory: options.directory, resume: options.resume, seed: w.seed,
    habitat: w.habitat, scale: w.scale, width: w.width, height: w.height, backend: w.fluid.backend });
  while (true) {
    await setImmediate();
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
        if (c.op === 'set') {
          for (const k of controls) if (k in c) w.controls[k] = c[k];
        } else w.brush(c.op, c.x, c.y, c.dx, c.dy);
        dirty = true;
      }
    }
    if (inbox.stop || w.tick - initial >= options.ticks) break;
    if (dirty && options.checkpointEvery && w.tick > initial && (w.tick - initial) % options.checkpointEvery === 0) {
      await save();
      continue; // Check for commands received while the stream was being written.
    }
    if (inbox.lines.length) continue;
    const begin = performance.now();
    w.step();
    dirty = true;
    times[(w.tick - initial - 1) % 120] = performance.now() - begin;
    if ((w.tick - initial) % options.reportEvery === 0) await report('progress');
  }
  await save();
  await report('stopped', { reason: inbox.stop || 'ticks', checkpoint, unapplied: pending.length + inbox.lines.length });
  return checkpoint;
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
    w = options.resume ? await readWorld(options.resume) : await createBasin({ ...options, gpu: false });
    if (!worldScales.includes(w.scale) || w.fluid.backend !== 'CPU') throw new Error('Expected an 8×, 12× or 16× CPU checkpoint.');
    await mkdir(options.out, { recursive: true });
    options.directory = await mkdtemp(join(options.out, 'run-'));
    log = await open(join(options.directory, 'progress.jsonl'), 'wx', 0o600);
    process.stdout.on('error', e => { if (e.code !== 'EPIPE') throw e; });
    await runWorld(w, options, inbox, async record => {
      const line = JSON.stringify(record) + '\n';
      writeFileSync(log.fd, line);
      if (!process.stdout.destroyed && !process.stdout.write(line) && !inbox.stop) {
        await once(process.stdout, 'drain', { signal: shutdown.signal }).catch(error => {
          if (error.code !== 'EPIPE' && error.name !== 'AbortError') throw error;
        });
      }
    });
  } finally {
    if (input) input.close();
    w?.dispose();
    await log?.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
