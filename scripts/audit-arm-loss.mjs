#!/usr/bin/env node
// node scripts/audit-arm-loss.mjs --rules 142 --seed 1321 --scale 4 --ticks 8000 --native-gpu --events
// Track an admission cohort in a fresh world. Only removals need a second
// look at the mesh. The live engine keeps point identity through compaction.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { matchedRows } from '../sim-server/public/full-sim/js/engine/embryonicStroke.mjs';
import { CURRENT_RULES } from '../sim-server/public/observatory/dimensions.mjs';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';

// Count uninterrupted links from the inherited hub to the first two cells
// of each ray. A new growth at a vacated array index has a different origin.
function links(body) {
  const rows = matchedRows(body.blueprintPoints, body.blueprintSprings).get(2);
  if (!rows || rows.length < 2) return;
  const live = new Map(body.massPoints.map(p => [p.policyOrigin, p]));
  const point = i => live.get(body.blueprintPoints[i].policyLocus);
  const hub = point(body.blueprintPoints.findIndex(p => p.frameSite === 0));
  const joined = (a, b) => body.springs.some(s => (s.p1 === a && s.p2 === b) || (s.p1 === b && s.p2 === a));
  const arms = rows.map(r => [point(r.prior), point(r.index)]);
  assert.ok(hub && arms.every(([a, b]) => a && b && joined(hub, a) && joined(a, b)),
    'The linked plan was not present at admission');
  return { hub, arms };
}

function removal(track, tick) {
  const { body, points, hub, arms, row } = track;
  const survivors = new Set(body.massPoints);
  const removed = points.filter(p => !survivors.has(p));
  track.points = body.massPoints;
  if (!removed.length) return;
  // Match the subtraction order of the wear comparison. Renewal may be
  // fractional, so remainingLife measures unused wear ticks, not a death date.
  const life = p => p.maxAgeTicks - (p.ageTicks - (p.renewedTicks ?? 0));
  const expired = new Set(removed.filter(p => life(p) <= 0));
  // The age pass first removes expired cells, then sheds fragments. This
  // separation uses the actual deadlines even when several cells expire.
  assert.ok(expired.size && removed.every(p => p.detached), 'Unexpected point removal');
  const pairs = arms.filter(([a, b]) => survivors.has(a) && survivors.has(b));
  const remaining = survivors.has(hub) ? pairs.length : 0;
  if (remaining === arms.length) return;
  const afterExpiry = expired.has(hub) ? 0 :
    arms.filter(([a, b]) => !expired.has(a) && !expired.has(b)).length;
  const site = new Map(body.blueprintPoints.map(p => [p.policyLocus, p.frameSite]));
  const event = {
    tick, age: tick - row.born, before: arms.length, afterExpiry, after: remaining,
    hub: survivors.has(hub) ? null : expired.has(hub) ? 'expired' : 'shed',
    survivingPairs: pairs.length, cellsBefore: points.length,
    expired: expired.size, shed: removed.length - expired.size,
    lost: removed.map(p => ({
      site: site.get(p.policyOrigin) ?? null, type: p.nodeType,
      remainingLife: Math.max(0, life(p)),
    })),
  };
  row.first ??= event;
  if (remaining < 2) row.belowTwo = event;
  track.arms = pairs;
}

export function armLossObserver(world) {
  assert.equal(world.tick, 0, 'Start at founding to distinguish losses from left censoring');
  let births = 0, deaths = 0, tick = 0, admitted = 0;
  const rows = [], active = new Set();
  function enroll(b) {
    admitted++;
    const frame = links(b);
    if (!frame) return;
    const row = { id: b.id, born: tick, parent: b.parentBodyId, initial: frame.arms.length };
    rows.push(row);
    active.add({ row, body: b, points: b.massPoints, ...frame });
  }
  for (const body of world.population) enroll(body);
  const founders = admitted;
  return {
    observe() {
      assert.equal(world.tick, ++tick, 'Missing or repeated tick');
      for (const record of active) {
        const { body, row } = record;
        // Senescence replaces the array, even when growth restores its
        // length within that tick. Death can occur before or after removal.
        if (!row.belowTwo && record.points !== body.massPoints) removal(record, tick);
        if (world.deaths !== deaths && !world.living.has(body.id)) {
          row.died = tick;
          row.reason = body.unstableReason ?? 'unknown';
          active.delete(record);
        } else if (row.belowTwo && record.points) {
          // We still need the death tick but no longer need detached cells.
          record.arms = record.hub = record.points = null;
        }
      }
      deaths = world.deaths;
      if (world.births !== births) {
        for (const b of world.population) if (b.observation.tick === tick) enroll(b);
        births = world.births;
        assert.equal(admitted, founders + births, 'Incomplete admission census');
      }
    },
    result(events = false) {
      const report = {
        tick, founders, births, deaths, linkedAtAdmission: rows.length,
        all: summarize(rows), foundersOnly: summarize(rows.filter(r => r.born === 0)),
        offspringOnly: summarize(rows.filter(r => r.born > 0)),
      };
      if (tick >= 6000) {
        const cohort = rows.filter(r => r.born + 6000 <= tick);
        report.throughAge6000 = summarize(cohort, 6000);
      }
      if (events) report.events = rows;
      return report;
    },
  };
}

function summarize(rows, horizon = Infinity) {
  function outcome(key) {
    const counts = {
      deathBefore: 0, intactAtCutoff: 0, loss: 0, diedOnLossTick: 0,
      hubExpired: 0, hubShed: 0, onlyHubLost: 0, hubGoneTwoPairsRemain: 0,
      anyShed: 0, expiredCells: 0, shedCells: 0, thresholdCrossedByShedding: 0,
    };
    for (const r of rows) {
      const event = r[key];
      if (!event || event.age > horizon) {
        if (r.died !== undefined && r.died - r.born <= horizon) counts.deathBefore++;
        else counts.intactAtCutoff++;
        continue;
      }
      counts.loss++;
      if (r.died === event.tick) counts.diedOnLossTick++;
      if (event.hub === 'expired') counts.hubExpired++;
      if (event.hub === 'shed') counts.hubShed++;
      if (event.hub && event.expired + event.shed === 1) counts.onlyHubLost++;
      if (event.hub && event.survivingPairs >= 2) counts.hubGoneTwoPairsRemain++;
      if (event.shed) counts.anyShed++;
      counts.expiredCells += event.expired;
      counts.shedCells += event.shed;
      if (event.afterExpiry >= (key === 'first' ? event.before : 2)) counts.thresholdCrossedByShedding++;
    }
    return counts;
  }
  return { enrolled: rows.length, first: outcome('first'), belowTwo: outcome('belowTwo') };
}

export async function auditArmLoss({ seed = 1321, rules = CURRENT_RULES, scale = 4, ticks = 8000,
  gpu = false, events = false, expect } = {}) {
  assert.ok(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff, 'Expected uint32 seed');
  assert.ok(Number.isSafeInteger(rules) && rules >= 87 && rules <= CURRENT_RULES, 'Invalid frame rules');
  assert.ok(Number.isSafeInteger(ticks) && ticks >= 1, 'Expected positive ticks');
  const w = await createBasin({ seed, rules, scale, habitat: 'archipelago', gpu });
  try {
    assert.equal(!!w.fluid.solver, !!gpu);
    const audit = armLossObserver(w);
    while (w.tick < ticks) {
      await advance(w, gpu);
      audit.observe();
    }
    const hash = await digest(w);
    if (expect) assert.equal(hash, expect, 'Reference digest mismatch');
    return { seed, scale, rules, backend: gpu ? 'native-gpu' : 'cpu', hash, ...audit.result(events) };
  } finally { w.dispose(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: v } = parseArgs({ options: {
    seed: { type: 'string' }, rules: { type: 'string' }, scale: { type: 'string' }, ticks: { type: 'string' },
    events: { type: 'boolean' }, 'native-gpu': { type: 'boolean' }, expect: { type: 'string' },
  } });
  const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
  console.log(JSON.stringify(await auditArmLoss({
    seed: Number(v.seed ?? 1321), rules: Number(v.rules ?? CURRENT_RULES),
    scale: Number(v.scale ?? 4), ticks: Number(v.ticks ?? 8000), gpu, events: v.events, expect: v.expect,
  })));
}
