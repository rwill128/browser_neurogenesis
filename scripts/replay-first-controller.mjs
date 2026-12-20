// Enroll all four cases from the first census. A saved world is taken
// before neural onset, without changing the order of any ordinary draws.
import { createBasin } from "../sim-server/public/observatory/world.mjs";
import { advance, digest } from "./replay-world.mjs";
import { nativeFlowProvider } from "./native-flow.mjs";
import {
  saveStream,
  loadStream,
} from "../sim-server/public/observatory/checkpoints.mjs";
import { compareInnate } from "../sim-server/public/observatory/firstController.mjs";
import { runArm } from "../sim-server/public/observatory/pairedTrial.mjs";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import assert from "node:assert/strict";
const [source, out, filter] = process.argv.slice(2);
await mkdir(out, { recursive: true });
const gpu = await nativeFlowProvider();
for (const seed of [1321, 6113, 8053, 9461]) {
  if (filter && +filter !== seed) continue;
  const { summary, transfers } = JSON.parse(
    await readFile(join(source, seed + "-146.json"), "utf8"),
  );
  const targets = transfers
    .filter((s) => s.tick)
    .sort((a, b) => a.tick - b.tick);
  if (!targets.length) continue;
  const { scale, rules } = summary;
  const w = await createBasin({
    seed,
    scale,
    rules,
    habitat: "archipelago",
    gpu,
  });
  const checkpoints = new Map(),
    digests = new Map(),
    ticks = 600;
  try {
    const events = new Set([6500]);
    for (const s of targets) {
      s.start = Math.max(s.born, s.tick - 20);
      events.add(s.start);
      events.add(s.start + ticks);
    }
    for (const stop of [...events].sort((a, b) => a - b)) {
      while (w.tick < stop) await advance(w, true);
      if (stop === 6500) assert.equal(await digest(w), summary.actual);
      for (const s of targets) {
        if (s.start === stop) {
          const b = w.living.get(s.id);
          assert.ok(b.latePolicy && !b.brain.brainNode);
          const snapshot = await new Response(saveStream(w)).blob();
          checkpoints.set(s.id, snapshot);
          await writeFile(
            join(out, seed + "-" + stop + ".ngz"),
            new Uint8Array(await snapshot.arrayBuffer()),
          );
        }
        if (stop === s.start + ticks) digests.set(s.id, await digest(w));
      }
    }
  } finally {
    w.dispose();
  }
  for (const s of targets) {
    const { id, start } = s,
      arms = [],
      rows = [],
      checkInnate = compareInnate();
    for (const mode of ["ordinary", "inheritance"]) {
      const copy = await loadStream(checkpoints.get(id).stream(), undefined, {
        gpu,
      });
      try {
        const arm = await runArm(copy, id, ticks, mode, undefined, true, {
          onset: true,
          checkInnate,
        });
        assert.equal(arm.receipt.tick, s.tick);
        assert.equal(arm.receipt.shift, mode === "ordinary" ? s.shift : 0);
        const death = arm.death;
        while (copy.tick < start + ticks) await advance(copy, true);
        const hash = await digest(copy);
        if (mode === "ordinary") assert.equal(hash, digests.get(id));
        for (const horizon of [120, 600]) {
          const f = arm.frames[Math.min(horizon, arm.frames.length - 1)];
          rows.push({
            seed,
            scale,
            id,
            source: arm.donor,
            start,
            onset: s.tick,
            count: s.count,
            mode,
            shift: arm.receipt.shift,
            horizon,
            death: death <= start + horizon ? death : null,
            path: f.path,
            pushTicks: f.pushes,
            loose: f.loose,
            prey: f.prey,
            light: f.light,
            seeds: f.seeds,
            reserve: f.reserve,
            offspring: f.births,
            hash: horizon === ticks ? hash : null,
            sameInnate: arm.receipt.sameInnate,
          });
        }
        arms.push(arm);
      } finally {
        copy.dispose();
      }
    }
    const r = {
      seed,
      width: w.width,
      height: w.height,
      id,
      start,
      ticks,
      mode: "inheritance",
      arms,
      backend: "WebGPU",
    };
    const onset = s.tick - start;
    assert.deepEqual(
      arms[0].frames.slice(0, onset),
      arms[1].frames.slice(0, onset),
    );
    assert.deepEqual(arms[0].frames[onset].pose, arms[1].frames[onset].pose);
    for (const row of rows) console.log(JSON.stringify(row));
    await writeFile(join(out, id + ".json"), JSON.stringify(r));
    await writeFile(join(out, id + "-results.json"), JSON.stringify(rows));
  }
}
