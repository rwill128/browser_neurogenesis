// Native WebGPU study. Enroll every postnatal jet and swimmer on the
// placement tick. Death and shedding can end a cell's exposure early.
import { createBasin } from "../sim-server/public/observatory/world.mjs";
import { advance, digest } from "./replay-world.mjs";
import { nativeFlowProvider } from "./native-flow.mjs";
import { inspectArms } from "../sim-server/public/observatory/frameArms.mjs";
import { motorChoice } from "../sim-server/public/observatory/motorChoice.mjs";
import { motorFlow } from "../sim-server/public/full-sim/js/classes/motorFlow.mjs";
import { saveStream } from "../sim-server/public/observatory/checkpoints.mjs";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import assert from "node:assert/strict";
const [out, version, filter, ...checkpoints] = process.argv.slice(2);
const rules = Number(version);
assert.ok([145, 146].includes(rules));
await mkdir(out, { recursive: true });
const gpu = await nativeFlowProvider();
const [keys, ...runs] = (
  await readFile(new URL("../docs/data/bud-order.csv", import.meta.url), "utf8")
)
  .trim()
  .split("\n")
  .map((l) => l.split(","));
for (const data of runs) {
  const run = Object.fromEntries(
    keys.map((key, i) => [key, key === "hash" ? data[i] : Number(data[i])]),
  );
  const { seed, scale, ticks, hash } = run;
  if (run.rules !== 145 || (filter && filter !== "all" && +filter !== seed))
    continue;
  const w = await createBasin({
    seed,
    scale,
    rules,
    habitat: "archipelago",
    gpu,
  });
  try {
    const cells = [],
      active = new Map(),
      lives = new WeakMap(),
      transfers = [];
    let peak = 0;
    function observe(b) {
      if (!lives.has(b)) {
        const s = {
          first: null,
          last: null,
          bornWith: !!b.brain?.brainNode?.neuronData,
        };
        lives.set(b, s);
        if (b.latePolicy) {
          const { template, live } = b.latePolicy;
          s.record = {
            id: b.id,
            born: b.observation.tick,
            parent: b.parentBodyId,
            donor: b.pollenParentId ?? null,
            source: b.policyParentId,
            bytes:
              template.innate.byteLength +
              live.byteLength +
              (template.dormant?.values.byteLength ?? 0),
          };
          assert.ok(s.record.bytes > 0);
          transfers.push(s.record);
        }
      }
      const s = lives.get(b),
        nd = b.brain?.brainNode?.neuronData;
      if (nd) {
        s.first ??= w.tick;
        s.last = w.tick;
        if (s.record && !s.record.tick) {
          assert.equal(b.latePolicy, undefined);
          assert.ok(Number.isSafeInteger(nd.latePolicyAge));
          Object.assign(s.record, {
            tick: w.tick,
            age: nd.latePolicyAge,
            count: nd.inheritedParameters,
            shift: nd.inheritedLearning,
            cells: b.massPoints.length,
            cell: b.massPoints.indexOf(b.brain.brainNode) + 1,
          });
          console.error(seed, rules, JSON.stringify(s.record));
        }
      }
      return s;
    }
    for (const b of w.population) observe(b);
    Object.defineProperties(w.state.spatialGrid, {
      observeBud: {
        value(b, { point: p }, a, program, index) {
          if (p.nodeType !== 5 && p.nodeType !== 7) return;
          const s = observe(b);
          const row = {
            seed,
            scale,
            id: b.id,
            parent: b.parentBodyId,
            born: b.observation.tick,
            admittedController: s.bornWith,
            firstController: s.first,
            lastBefore: s.last,
            first: w.tick,
            role: p.nodeType,
            cell: b.massPoints.length,
            earlier: index > 0,
            linked: null,
            controlled: 0,
            unwired: 0,
            verified: 0,
            active: 0,
            wake: 0,
            push: 0,
            end: ticks,
            reason: "censored",
          };
          cells.push(row);
          active.set(p, { b, row });
        },
      },
      observeRecoil: {
        value(b, p, x, y) {
          const rec = active.get(p);
          if (rec && (x || y)) {
            assert.equal(b, rec.b);
            rec.row.push++;
          }
        },
      },
    });
    while (w.tick < ticks) {
      await advance(w, true);
      let memory = 0;
      for (const b of w.population) {
        const entry = observe(b);
        if (b.latePolicy) memory += entry.record.bytes;
        if (entry.record) {
          entry.record.last = w.tick;
          entry.record.births = b.observation.offspring;
        }
      }
      peak = Math.max(memory, peak);
      for (const [p, { b, row: r }] of active) {
        if (w.living.get(b.id) !== b || !b.massPoints.includes(p)) {
          r.reason = w.living.get(b.id) === b ? "shed" : "died";
          r.end = w.tick;
          active.delete(p);
          continue;
        }
        r.linked ??= inspectArms(b)?.linked ?? 0;
        const nd = b.brain?.brainNode?.neuronData;
        if (nd) {
          r.firstController ??= w.tick;
          r.controlled++;
          const prefix =
            p.policyOrigin + "/" + (p.nodeType === 7 ? "7/JET/" : "5/SWIMMER/");
          if (
            ![0, 1, 2, 3].every((i) =>
              nd.policyLayout.outputs.includes(prefix + i),
            )
          )
            r.unwired++;
          if (motorChoice(b, p)) r.verified++;
        }
        if (p.currentExertionLevel > 0) r.active++;
        const wake = motorFlow(p);
        if (wake?.x || wake?.y) r.wake++;
      }
      if (seed === 1321 && checkpoints.includes(String(w.tick))) {
        const file = join(out, seed + "-" + rules + "-" + w.tick + ".ngz");
        await writeFile(
          file,
          new Uint8Array(await new Response(saveStream(w)).arrayBuffer()),
        );
      }
    }
    const actual = await digest(w);
    if (rules === 145) assert.equal(actual, hash);
    const summary = {
      seed,
      scale,
      rules,
      ticks,
      living: w.population.length,
      births: w.births,
      linked: w.population.filter((b) => (inspectArms(b)?.linked ?? 0) >= 2)
        .length,
      waiting: transfers.length,
      expressed: transfers.filter((r) => r.tick).length,
      peak,
      actual,
    };
    await writeFile(
      join(out, seed + "-" + rules + ".json"),
      JSON.stringify({ summary, transfers, cells }),
    );
    console.log(JSON.stringify(summary));
  } finally {
    w.dispose();
  }
}
