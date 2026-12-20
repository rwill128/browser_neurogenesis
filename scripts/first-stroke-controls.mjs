// Follow-up on the particle-only feeder in the first-controller census.
// Intervene after the first controller forms and before its first stroke.
// One selected animal cannot establish a population feeding strategy.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import assert from "node:assert/strict";
import { loadStream } from "../sim-server/public/observatory/checkpoints.mjs";
import { runArm } from "../sim-server/public/observatory/pairedTrial.mjs";
import { digest } from "./replay-world.mjs";
import { nativeFlowProvider } from "./native-flow.mjs";
const folder = process.argv[2];
const gpu = await nativeFlowProvider();
const records = JSON.parse(
  await readFile(join(folder, "337-results.json"), "utf8"),
);
const { seed, id, start, onset } = records[0];
const opening = new Blob([
  await readFile(join(folder, seed + "-" + start + ".ngz")),
]);
const rows = [];
for (const inherited of [true, false]) {
  const expected = records.find(
    (r) =>
      r.horizon === 600 && r.mode === (inherited ? "ordinary" : "inheritance"),
  );
  let target;
  for (const mode of ["ordinary", "bearing", "vision", "learning", "motor"]) {
    const w = await loadStream(opening.stream(), undefined, { gpu });
    try {
      const early = await runArm(
        w,
        id,
        onset - start,
        expected.mode,
        undefined,
        false,
        { onset: true },
      );
      assert.equal(early.receipt.tick, onset);
      assert.equal(early.receipt.shift, expected.shift);
      assert.equal(early.frames.at(-1).neural.updates, 0);
      assert.equal(early.frames.at(-1).loose, 0);
      const bearing =
        mode === "ordinary" ? {} : mode === "bearing" ? { target } : undefined;
      const arm = await runArm(
        w,
        id,
        start + 600 - onset,
        mode,
        undefined,
        false,
        { bearing },
      );
      const f = arm.frames.at(-1);
      const hash = await digest(w);
      const p = arm.pursuit;
      if (mode === "ordinary") {
        target = p?.target ?? null;
        assert.equal(hash, expected.hash);
        assert.equal(f.loose, expected.loose);
      }
      const row = {
        seed,
        id,
        start,
        onset,
        inherited,
        mode,
        stop: w.tick,
        changed: arm.changed,
        first: arm.first,
        sight: p?.sight,
        gap: p?.gap,
        closest: p?.closest,
        contact: p?.contact,
        caught: p?.caught,
        tracked: p?.amount,
        loose: f.loose,
        light: f.light,
        seeds: f.seeds,
        prey: f.prey,
        reserve: f.reserve,
        movement: f.movement,
        path: f.path,
        pushTicks: f.pushes,
        offspring: f.births,
        hash,
      };
      rows.push(row);
      console.log(JSON.stringify(row));
    } finally {
      w.dispose();
    }
  }
}
await writeFile(
  join(folder, "first-stroke-controls.csv"),
  [Object.keys(rows[0]), ...rows.map((r) => Object.values(r))]
    .map((items) => items.join(","))
    .join("\n") + "\n",
);
