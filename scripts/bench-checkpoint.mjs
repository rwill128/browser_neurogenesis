#!/usr/bin/env node
// Measure a real CPU world without advancing or modifying it. The temporary
// re-save uses the same atomic, streaming writer as the unattended runner.
// node --max-old-space-size=8192 --expose-gc scripts/bench-checkpoint.mjs FILE.ngz
// Add --frames for the time and size of the body encoder alone, after I/O.
// Use --gzip-level browser to compare serial compression with the default.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PerformanceObserver, constants } from 'node:perf_hooks';
import { pipeline } from 'node:stream/promises';
import { setImmediate } from 'node:timers/promises';
import { createGunzip } from 'node:zlib';
import { parseArgs } from 'node:util';
import { encodeBody } from '../sim-server/public/observatory/specimens.mjs';
import { checkpointWriter, parseGzipLevel, readWorld } from './run-world.mjs';

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  frames: { type: 'boolean' }, 'gzip-level': { type: 'string' },
} });
const gzipLevel = parseGzipLevel(values['gzip-level']);
if (positionals.length !== 1) throw new Error('Provide a single CPU checkpoint path.');
const source = resolve(positionals[0]);
const file = await stat(source);
const directory = await mkdtemp(join(tmpdir(), 'neurogenesis-check-'));
const round = x => +x.toFixed(2);
const memory = () => {
  const { rss, heapUsed, arrayBuffers } = process.memoryUsage();
  return { rssMB: round(rss / 1e6), heapMB: round(heapUsed / 1e6), buffersMB: round(arrayBuffers / 1e6) };
};

async function measure(action) {
  // Explicit collections are outside both time windows. Passing --expose-gc
  // makes retained heap comparable to the next phase's starting footprint.
  const before = memory(), peak = { ...before }, phasesMs = {};
  const collections = [];
  const observer = new PerformanceObserver(list => collections.push(...list.getEntries()));
  observer.observe({ entryTypes: ['gc'] });
  const cpu = process.cpuUsage(), start = performance.now();
  function sample() {
    for (const [key, value] of Object.entries(memory())) peak[key] = Math.max(peak[key], value);
  }
  const timer = setInterval(sample, 50);
  let value, previous = start;
  try {
    value = await action(fraction => {
      sample();
      const stage = fraction === 0.1 ? 'headerFieldsParticles' : fraction === 0.8 ? 'bodies' :
        fraction === 0.92 ? 'gametesMotes' : null;
      if (stage) {
        const now = performance.now();
        phasesMs[stage] = round(now - previous);
        previous = now;
      }
    });
  } finally {
    clearInterval(timer);
    await setImmediate();
    await setImmediate(); // Deliver entries from a synchronous encoder loop.
    collections.push(...observer.takeRecords());
    observer.disconnect();
  }
  const end = performance.now(), cost = process.cpuUsage(cpu);
  if (previous !== start) phasesMs.descentAndFinish = round(end - previous);
  sample();
  const after = memory();
  const gc = collections.filter(e => e.startTime >= start && e.startTime < end);
  globalThis.gc?.();
  return {
    value, stats: {
      wallMs: round(end - start), userMs: round(cost.user / 1000), systemMs: round(cost.system / 1000),
      phasesMs, gcEvents: gc.length, majorGC: gc.filter(e => e.detail.kind === constants.NODE_PERFORMANCE_GC_MAJOR).length,
      gcMs: round(gc.reduce((sum, e) => sum + e.duration, 0)), before, peak, after,
      afterForcedGC: globalThis.gc ? memory() : null,
      processPeakRssMB: round(process.resourceUsage().maxRSS * 1024 / 1e6),
    },
  };
}

async function hash(path, unpack = false) {
  const digest = createHash('sha256');
  const streams = [createReadStream(path)];
  if (unpack) streams.push(createGunzip({ chunkSize: 128 * 1024 }));
  await pipeline(...streams, digest);
  return digest.digest('hex');
}

let world;
try {
  globalThis.gc?.();
  const loaded = await measure(progress => readWorld(source, progress));
  world = loaded.value;
  if (world.fluid.backend !== 'CPU') throw new Error('Expected a CPU checkpoint.');
  console.log(JSON.stringify({
    operation: 'load', source, node: process.version, tick: world.tick, scale: world.scale,
    bodies: world.population.length, motes: world.dispersal.motes.length, particles: world.state.particles.length,
    compressedBytes: file.size, ...loaded.stats,
  }));
  const save = checkpointWriter(directory, 1, gzipLevel);
  const saved = await measure(progress => save(world, progress));
  const [a, b] = await Promise.all([hash(source), hash(saved.value.file)]);
  const sameFrames = a === b || await hash(source, true) === await hash(saved.value.file, true);
  console.log(JSON.stringify({
    operation: 'save', tick: world.tick, gzipLevel, compressedBytes: saved.value.bytes,
    sizeChangePct: round(100 * (saved.value.bytes / file.size - 1)), sameCompressedBytes: a === b,
    sameFrames, savedSHA256: b, ...saved.stats,
  }));
  if (!sameFrames) throw new Error('Re-encoding changed the checkpoint frames.');
  if (values.frames) {
    // The timed stream overlaps encoding with gzip and disk I/O. Reuse the
    // exact public schema to isolate raw body encoding with only one frame live.
    globalThis.gc?.();
    const frames = await measure(sample => {
      let rawBytes = 0, maxBytes = 0;
      for (const [i, body] of world.population.entries()) {
        const length = encodeBody(body).byteLength;
        rawBytes += length;
        maxBytes = Math.max(length, maxBytes);
        if (i % 128 === 0) sample();
      }
      return { rawBytes, maxBytes };
    });
    console.log(JSON.stringify({ operation: 'bodyFrames', tick: world.tick, ...frames.value, ...frames.stats }));
  }
} finally {
  world?.dispose();
  await rm(directory, { recursive: true, force: true });
}
