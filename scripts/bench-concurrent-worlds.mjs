// Three independent Chrome processes advance the same exact intervals.
// Rotate the solo copy and alternate order. One slow member delays the pair.
// Timers exclude startup, checkpoint I/O, and the driver between blocks.
import { startChrome } from "./webgpu-world.mjs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const [resume, cycles = "6", size = "155"] = process.argv.slice(2);
if (!resume || ![+cycles, +size].every((n) => Number.isSafeInteger(n) && n > 0))
  throw Error("Use WORLD.ngz [cycles [ticks-per-block]]");
const worlds = [];
async function step(w, n) {
  const start = performance.now();
  let js = 0,
    drain = 0;
  for (let i = 0; i < n; i++) {
    const a = performance.now();
    w.step();
    const b = performance.now();
    await w.fluid.settled();
    const c = performance.now();
    if (!w.fluid.solver) throw Error("GPU lost");
    js += b - a;
    drain += c - b;
  }
  const end = performance.now();
  return {
    tick: w.tick,
    bodies: w.population.length,
    start: performance.timeOrigin + start,
    end: performance.timeOrigin + end,
    dt: end - start,
    js,
    drain,
  };
}
try {
  for (let i = 0; i < 3; i++)
    worlds.push(await startChrome({ resume }, { intervene: step }));
  console.log(
    JSON.stringify({
      seed: worlds[0].seed,
      tick: worlds[0].tick,
      rules: worlds[0].rules,
      scale: worlds[0].scale,
      adapter: worlds[0].adapter,
    }),
  );
  for (const w of worlds) await w.intervene(215);
  for (let i = 0; i < Number(cycles); i++) {
    const solo = i % 3,
      partners = worlds.filter((_, j) => j !== solo);
    for (const group of i % 2
      ? [partners, [worlds[solo]]]
      : [[worlds[solo]], partners]) {
      const results = await Promise.all(group.map((w) => w.intervene(+size)));
      for (const item of results)
        assert.equal(item.tick, worlds[0].tick + 215 + (i + 1) * Number(size));
      const elapsed =
        Math.max(...results.map((x) => x.end)) -
        Math.min(...results.map((x) => x.start));
      console.log(
        JSON.stringify({
          i,
          n: group.length,
          size: +size,
          elapsed,
          combined: (group.length * size * 1000) / elapsed,
          results,
        }),
      );
    }
  }
  const hashes = [];
  for (const w of worlds) {
    const h = createHash("sha256");
    for await (const block of w.stream(false)) h.update(block);
    hashes.push(h.digest("hex"));
  }
  console.log(JSON.stringify({ hashes }));
  assert.equal(new Set(hashes).size, 1);
} finally {
  for (const w of worlds) await w.dispose();
}
