import assert from 'node:assert/strict';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { motorFlow } from '../sim-server/public/full-sim/js/classes/motorFlow.mjs';
import { feeder, lastCellMeal, UPTAKE_RULES } from '../sim-server/public/full-sim/js/classes/uptake.mjs';

const counts = () => ({
  cellTicks: 0, contactTicks: 0, paidTicks: 0, intake: 0,
  plankton: 0, remains: 0, seeds: 0, prey: 0,
  pushTicks: 0, waterImpulse: 0, effort: 0, closedTicks: 0, grippedTicks: 0, sawTicks: 0,
});

// Start at a completed tick, then call sample(w) after each full advance
// of the same live basin. Track opening objects, never a future occupant
// of the same slot or the same anatomical locus. Counts sum cell-ticks.
export function limbFunction(w, body, points) {
  assert.ok(w.rules >= UPTAKE_RULES && w.living.get(body.id) === body, 'Expected a live R116+ body');
  const start = w.tick, cells = [], active = new Map();
  for (const [index, p] of body.massPoints.entries()) {
    if (!points.has(p)) continue;
    const row = { cell: index + 1, type: p.nodeType, origin: p.policyOrigin ?? null, lostAt: null, ...counts() };
    cells.push(row);
    active.set(p, { row, index, age: p.ageTicks });
  }
  assert.equal(active.size, points.size, 'Point outside the opening mesh');
  let end = start;

  function sample(world) {
    assert.ok(world === w && world.tick === end + 1, 'Sample the same world once per advance');
    end = world.tick;
    const alive = w.living.get(body.id) === body;
    for (const [p, tracked] of active) {
      const { row } = tracked;
      if (alive && body.massPoints[tracked.index] !== p) tracked.index = body.massPoints.indexOf(p);
      const remains = alive && tracked.index >= 0 && !p.detached;
      // Age advances after the motor, optics and loose-food passes, even on
      // tissue shed this tick. An early death can leave last tick's flags.
      const updated = p.ageTicks > tracked.age;
      tracked.age = p.ageTicks;
      if (updated) {
        row.cellTicks++;
        if (p.nodeType === N.EYE && p.seesTarget) row.sawTicks++;
        if (p.canBeGrabber && p.isGrabbing) row.closedTicks++;
        // Reef constraints settle after tissue loss and death.
        if (remains && p.reefContact?.gripped) row.grippedTicks++;
        if (p.nodeType === N.JET || p.nodeType === N.SWIMMER) {
          // Effort includes held commands. Sum magnitudes of the actual
          // grid injections before mixing, not net displacement or recoil.
          row.effort += p.currentExertionLevel;
          const flow = motorFlow(p);
          if (flow && (flow.x || flow.y)) {
            row.pushTicks++;
            row.waterImpulse += Math.hypot(flow.x, flow.y);
          }
        }
      }
      if (feeder(p.nodeType)) {
        // One receipt can include several payments and sources. Neither
        // touch alone nor a payment identifies a unique food object.
        const meal = p.intakeLastTick > 0 && lastCellMeal(p);
        const paid = meal && meal.tick === end;
        if (paid || (updated && p.feedingContact)) row.contactTicks++;
        if (paid) {
          row.paidTicks++;
          row.intake += p.intakeLastTick;
          for (const k of ['plankton', 'remains', 'seeds', 'prey']) row[k] += meal[k];
        }
      }
      if (!remains) {
        row.lostAt = end;
        active.delete(p);
      }
    }
  }

  function summary() {
    const total = counts();
    for (const key of Object.keys(total)) for (const row of cells) total[key] += row[key];
    return { start, end, ticks: end - start, remaining: active.size, ...total, cells: cells.map(row => ({ ...row })) };
  }
  return { sample, summary };
}
