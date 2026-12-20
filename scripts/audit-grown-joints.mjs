#!/usr/bin/env node
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { CURRENT_RULES } from '../sim-server/public/observatory/dimensions.mjs';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { inspectArms } from '../sim-server/public/observatory/frameArms.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';
// Track the actual tissue, never a display index. The observer takes a
// reference to the chosen axis before a zero-material joint can discard it.
export function jointObserver(w) {
  assert.equal(w.tick, 0, 'Start from a fresh world');
  let tick = -1;
  const { seed, scale, rules } = w;
  const records = [],
    active = new Set(),
    census = [],
    animals = new Map();
  const dist = (a, b) => Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y);
  const deg = 180 / Math.PI;
  const loose = (b) => b.energyGainedFromEating - (b.observation.seedIntake ?? 0);
  function emerge(b, item, live) {
    const { point: p, links, axis: a, along, across } = item,
      c = links[0].p1;
    const j = b.bends?.find((j) => j.b === p);
    const mat = b.growthGenome.growthPlan.bending;
    const row = {
      id: b.id,
      parent: b.parentBodyId,
      born: b.observation.tick,
      t: w.tick,
      site: p.policyOrigin,
      role: p.nodeType,
      links: links.length,
      material: mat,
    };
    records.push(row);
    if (links.length !== 1) return;
    const prior = b.springs.find((s) => (s.p1 === c && s.p2 === a) || (s.p2 === c && s.p1 === a));
    assert.ok(prior);
    assert.equal(!!j, mat > 0);
    if (j) assert.ok(j.c === c && j.a === a);
    const l = prior.restLength,
      r = live.rods[0].end,
      angle = Math.atan2(across, along);
    const span = Math.hypot(l - r * Math.cos(angle), r * Math.sin(angle));
    Object.assign(row, { angle, span, reach: r, axis: a.policyOrigin, pivot: c.policyOrigin });
    active.add({ b, row, p, a, c, live, angle, span });
  }
  Object.defineProperty(w.state.spatialGrid, 'observeBud', { value: emerge, configurable: true });
  function measure() {
    assert.equal(w.tick, ++tick, 'Missing or repeated tick');
    for (const tr of active) {
      const { b, row, p, a, c, angle, span, live } = tr;
      if (!w.living.has(b.id) || [p, c, a].some((q) => q.detached)) {
        row.lost = w.tick;
        row.reason = w.living.has(b.id) ? 'loss' : 'death';
        active.delete(tr);
        continue;
      }
      if (live.elapsed < live.seconds) continue;
      if (!row.done) {
        row.done = w.tick;
        row.peak = 0;
        row.min = Infinity;
        row.n = 0;
        row.sum = 0;
        row.ratio = 0;
        row.startMeal = loose(b);
        row.startPath = b.observation.path.length;
      }
      const difference =
        Math.atan2(p.pos.y - c.pos.y, p.pos.x - c.pos.x) -
        Math.atan2(a.pos.y - c.pos.y, a.pos.x - c.pos.x) -
        angle;
      const error = deg * Math.abs(Math.atan2(Math.sin(difference), Math.cos(difference))),
        ratio = dist(a, p) / span;
      row.n++;
      row.sum += error;
      row.ratio += ratio;
      row.min = Math.min(row.min, ratio);
      if (error >= row.peak) {
        row.peak = error;
        row.when = w.tick;
      }
      if (row.n === 240) {
        row.loose = loose(b) - row.startMeal;
        row.travel = b.observation.path.length - row.startPath;
        active.delete(tr);
      }
    }
    for (const b of w.population) {
      let rec = animals.get(b.id);
      if (!rec) {
        rec = {
          id: b.id,
          born: w.tick,
          parent: b.parentBodyId,
          g: b.generation,
          material: b.growthGenome.growthPlan.bending,
          arms: inspectArms(b)?.linked ?? 0,
        };
        animals.set(b.id, rec);
      }
      rec.end = w.tick;
      rec.growth = b.growthEventsCompleted;
      rec.cells = b.growthNodesAdded;
      rec.noEnergy = b.growthSuppressedByEnergy;
      rec.noSpace = b.growthSuppressedByPlacement;
      rec.paid = b.totalGrowthEnergySpent;
      rec.loose = loose(b);
      rec.prey = b.energyGainedFromPredation;
      rec.light = b.energyGainedFromPhotosynthesis;
      rec.children = b.observation.offspring;
      rec.travel = b.observation.path.length;
      rec.guards = b.motionGuardAccelerationClampEvents + b.motionGuardVelocityClampEvents;
    }
  }
  function snapshot() {
    let cells = 0,
      arms = 0,
      grown = 0;
    for (const b of w.population) {
      cells += b.massPoints.length;
      arms += (inspectArms(b)?.linked ?? 0) >= 2;
      grown += b.massPoints.filter((p) => p.policyOrigin?.startsWith('dev/')).length;
    }
    const row = {
      t: w.tick,
      living: w.population.length,
      cells,
      arms,
      grown,
      births: w.births,
      events: records.length,
    };
    census.push(row);
  }

  measure();
  snapshot();
  return {
    observe() {
      measure();
      if (w.tick % 600 === 0) snapshot();
    },
    close(events = false) {
      delete w.state.spatialGrid.observeBud;
      assert.equal(w.tick, tick);
      assert.equal(animals.size, w.births + census[0].living);
      if (census.at(-1).t !== tick) snapshot();
      const hosts = [...animals.values()];
      const hinges = records.filter((r) => r.links === 1),
        complete = hinges.filter((r) => r.n === 240);
      const median = (xs) => {
        if (!xs.length) return null;
        xs.sort((a, b) => a - b);
        return (xs[(xs.length - 1) >> 1] + xs[xs.length >> 1]) / 2;
      };
      return {
        seed,
        scale,
        rules,
        tick,
        census,
        admissions: hosts.length,
        growers: hosts.filter((r) => r.growth > 0).length,
        hinges: hinges.length,
        free: hinges.filter((r) => !r.material).length,
        complete: complete.length,
        lost: hinges.filter((r) => r.lost).length,
        censored: hinges.filter((r) => !r.lost && r.n !== 240).length,
        peakDegrees: median(complete.map((r) => r.peak)),
        past60: complete.filter((r) => r.peak > 60).length,
        under75: complete.filter((r) => r.min < 0.75).length,
        guards: hosts.reduce((sum, r) => sum + r.guards, 0),
        ...(events ? { records, animals: hosts } : {}),
      };
    },
  };
}

async function main() {
  const { values: v } = parseArgs({
    options: {
      'native-gpu': { type: 'boolean' },
      events: { type: 'boolean' },
      seed: { type: 'string' },
      scale: { type: 'string' },
      ticks: { type: 'string' },
      rules: { type: 'string' },
      expect: { type: 'string' },
    },
  });
  const ticks = Number(v.ticks ?? 6500),
    seed = Number(v.seed ?? 1321),
    scale = Number(v.scale ?? 4),
    rules = Number(v.rules ?? CURRENT_RULES);
  assert.ok(
    Number.isSafeInteger(ticks) && ticks > 0 && Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff,
  );
  assert.ok(rules >= 143, 'The observer uses the current material and energy histories');
  const native = !!v['native-gpu'];
  const w = await createBasin({
    rules,
    scale,
    seed,
    habitat: 'archipelago',
    gpu: native ? await nativeFlowProvider() : false,
  });
  try {
    const observer = jointObserver(w);
    while (w.tick < ticks) {
      await advance(w, native);
      observer.observe();
    }
    const summary = observer.close(v.events);
    const hash = await digest(w);
    if (v.expect) assert.equal(hash, v.expect, 'Observation changed the run');
    console.log(JSON.stringify({ ...summary, hash }));
  } finally {
    w.dispose();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
