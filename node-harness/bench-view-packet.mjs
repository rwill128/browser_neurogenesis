#!/usr/bin/env node
// node node-harness/bench-view-packet.mjs [scale=8] [frames=40] [warmup=8] [tick=3]
// Measures a complete snapshot of an evolving ecosystem held still at one tick. Includes
// structured cloning with two-way transfer, not physics, scheduling or rendering.
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { packView, unpackView } from '../sim-server/public/observatory/viewPacket.mjs';
const [scale = 8, frames = 40, warmup = 8, tick = 3] = process.argv.slice(2).map(Number);
const world = await createBasin({ scale, gpu: false });
for (let t = 0; t < tick; t++) world.step();
const samples = { pack: [], transfer: [], unpack: [], total: [] };
let view, reuse, first, counts;
for (let i = 0; i < warmup + frames; i++) {
  const start = performance.now();
  const { packet, transfer } = packView(world, 0, reuse);
  const packed = performance.now();
  const incoming = structuredClone(packet, { transfer });
  const retired = view?.buffers;
  // Return only storage from the older frame. The new view still owns incoming.
  const cloned = performance.now();
  view = unpackView(incoming, view);
  const unpacked = performance.now();
  reuse = retired && structuredClone(retired, { transfer: retired });
  const done = performance.now();
  if (!i) {
    first = done - start;
    counts = packet.counts;
  }
  if (i < warmup) continue;
  samples.pack.push(packed - start);
  samples.transfer.push(cloned - packed + done - unpacked);
  samples.unpack.push(unpacked - cloned);
  samples.total.push(done - start);
}
console.log(
  process.version,
  'tick',
  tick,
  counts,
  (view.buffers.reduce((n, b) => n + b.byteLength, 0) / 1048576).toFixed(2),
  'MiB per frame, first frame',
  first.toFixed(2),
  'ms',
);
console.table(
  Object.entries(samples).map(([phase, times]) => {
    times.sort((a, b) => a - b);
    const q = (p) => times[Math.ceil(p * times.length) - 1].toFixed(3);
    return { phase, 'median ms': q(0.5), 'p95 ms': q(0.95) };
  }),
);
world.dispose();
