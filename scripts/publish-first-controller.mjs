// Turn the two full censuses and all saved pairs into portable evidence.
// Clip only the displayed time window. Keep the complete pairs locally.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { NodeType as N } from "../sim-server/public/full-sim/js/classes/constants.js";
import { trialPage } from "../sim-server/public/observatory/trialExport.mjs";
import { icon } from "../sim-server/public/observatory/icons.mjs";
import { inheritanceTreatment as treatment } from "../sim-server/public/observatory/firstController.mjs";

const [source, replay, dest = "docs"] = process.argv.slice(2);
const style = await readFile(
  new URL("../sim-server/public/observatory/trial.css", import.meta.url),
  "utf8",
);
const assets = {
  N,
  treatment,
  icons: { play: icon("play"), pause: icon("pause") },
};
const read = async (path) => JSON.parse(await readFile(path, "utf8"));
await mkdir(join(dest, "data"), { recursive: true });
async function csv(file, rows) {
  const keys = [...new Set(rows.flatMap(Object.keys))];
  const lines = [keys.join(",")];
  for (const row of rows) {
    const fields = keys.map((key) => row[key] ?? "");
    for (const s of fields) assert.doesNotMatch(String(s), /[,\n"]/);
    lines.push(fields.join(","));
  }
  await writeFile(join(dest, "data", file + ".csv"), lines.join("\n") + "\n");
}
const worlds = [],
  motors = [],
  carriers = [],
  trials = [];
for (const rules of [145, 146]) {
  for (const seed of [1321, 6113, 8053, 9461]) {
    const { summary, cells, transfers } = await read(
      join(source, seed + "-" + rules + ".json"),
    );
    assert.equal(summary.seed, seed);
    assert.equal(summary.rules, rules);
    worlds.push(summary);
    for (const cell of cells) motors.push({ rules, ...cell });
    for (const s of transfers) {
      carriers.push({ seed, ...s });
      if (s.tick === undefined) continue;
      const id = s.id;
      const rows = await read(join(replay, id + "-results.json"));
      const r = await read(join(replay, id + ".json"));
      assert.ok(r.width && r.height && r.seed === seed && r.id === id);
      for (const arm of r.arms) {
        assert.equal(arm.receipt.tick, s.tick);
        assert.equal(arm.receipt.count, s.count);
        assert.equal(arm.donor, s.source);
        for (const h of [120, 600]) {
          const row = rows.find(
            (row) => row.horizon === h && row.mode === arm.mode,
          );
          const f = arm.frames[Math.min(h, arm.frames.length - 1)];
          assert.equal(row.loose, f.loose);
          trials.push({
            ...row,
            movement: f.movement,
            updates: f.neural.updates,
          });
        }
      }
      await writeFile(
        join(replay, "first-" + id + ".html"),
        trialPage(r, assets, style),
      );
      if (id === 337) {
        r.ticks = 300;
        for (const arm of r.arms) {
          assert.equal(arm.death, null);
          arm.frames.length = r.ticks + 1;
        }
        await writeFile(
          join(dest, "first-controller.html"),
          trialPage(r, assets, style),
        );
      }
    }
  }
}
await csv("controller-worlds", worlds);
await csv("grown-motors", motors);
await csv("late-inheritance", carriers);
await csv("late-brains", trials);
