// One encounter, from the actual sensory sample before a motor choice.
// No search by walk key, no replacement of a lost mouth or particle.
import assert from 'node:assert/strict';
import { NodeType } from '../sim-server/public/full-sim/js/classes/constants.js';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { mouthRadius } from '../sim-server/public/observatory/encounters.mjs';

const live = p => p.life > 0 && !p.isEaten;
const mouth = m => m.nodeType === NodeType.EATER && !m.detached;

// Sum short, seam-corrected steps so the net vector retains whole turns
// around the world. Both projections use the ORIGINAL mouth → food axis.
function displacement(p, axis, width, height) {
  if (!p) return null;
  let x = p.pos.x, y = p.pos.y, dx = 0, dy = 0;
  return {
    update() {
      dx += wrapDelta(p.pos.x - x, width);
      dy += wrapDelta(p.pos.y - y, height);
      x = p.pos.x;
      y = p.pos.y;
    },
    read: () => ({ dx, dy, distance: Math.hypot(dx, dy), along: axis ? dx * axis.x + dy * axis.y : null }),
  };
}

// Call bite for every loose payment from the sight onwards, including
// those by other bodies, and step exactly once at each completed tick.
export function createSightTrack(w, body, particle, { film = false } = {}) {
  const { width, height, tick: start } = w, { id } = body;
  assert.ok(width > 0 && height > 0 && w.living.get(id) === body && live(particle), 'Expected a live encounter');
  const point = p => [p.pos.x, p.pos.y, mouth(p) ? mouthRadius(w, body, p) : p.radius];
  const gap = (m, radius) => Math.hypot(wrapDelta(m.pos.x - particle.pos.x, width),
    wrapDelta(m.pos.y - particle.pos.y, height)) - mouthRadius(w, body, m) - radius;
  function nearest(tick) {
    let result = null;
    for (let i = 0; i < body.massPoints.length; i++) {
      const m = body.massPoints[i];
      if (!mouth(m)) continue;
      const d = gap(m, particle.radius);
      if (!result || d < result.gap) result = { tick, cell: i + 1, gap: d };
    }
    return result;
  }
  const opening = nearest(start);
  const original = opening && body.massPoints[opening.cell - 1];
  let axis = null;
  if (original) {
    const x = wrapDelta(particle.pos.x - original.pos.x, width);
    const y = wrapDelta(particle.pos.y - original.pos.y, height);
    const length = Math.hypot(x, y);
    if (length > 0) axis = { x: x / length, y: y / length };
  }
  let mouthMotion = displacement(original, axis, width, height);
  let foodMotion = displacement(particle, axis, width, height);
  const payments = new Map(), motion = {}, frames = film ? [] : null;
  const light = body.energyGainedFromPhotosynthesis ?? 0, prey = body.energyGainedFromPredation ?? 0;
  const seeds = body.observation?.seedIntake ?? 0, transferred = body.energyTransferredToOffspring ?? 0;
  const r = {
    id, width, height, start, end: null, steps: 0, opening, closest: null, firstPayment: null,
    caught: null, bites: 0, amount: 0, loose: 0, death: null, lostAt: null, consumedBy: null,
    initialReserve: body.creatureEnergy, initialCapacity: body.currentMaxEnergy,
    finalReserve: body.creatureEnergy, finalCapacity: body.currentMaxEnergy,
    light: 0, seeds: 0, prey: 0, transferred: 0,
  };
  let meal = 0, radius = particle.radius;

  // The hook fires AFTER takeFood. A partial withdrawal shrinks the disk,
  // so retain the radius immediately preceding each receipt, in solver order.
  function bite(world, who, m, p, amount) {
    if (who !== body && p !== particle) return;
    assert.equal(world.tick, start + r.steps, 'Payment outside the current step');
    assert.ok(Number.isFinite(amount) && amount > 0, 'Expected a positive payment');
    if (who === body) r.loose += amount;
    if (p !== particle) return;
    const tick = world.tick;
    let row = payments.get(who.id);
    if (!row) {
      row = { id: who.id, first: tick, amount: 0, bites: 0 };
      payments.set(who.id, row);
    }
    row.amount += amount;
    row.bites++;
    if (who === body) {
      r.firstPayment ??= { tick, cell: body.massPoints.indexOf(m) + 1, gap: gap(m, radius),
        amount, mouth: point(m), food: [p.pos.x, p.pos.y, radius] };
      r.caught ??= tick;
      r.bites++;
      r.amount += amount;
      meal += amount;
    }
    if (p.isEaten) r.consumedBy = who.id;
    radius = p.radius;
  }

  // Step zero is the scan pose. Step one is the end of that same tick.
  // Cells use physical point order. Links use zero-based array indices,
  // whereas cell numbers in the inspection text begin at one.
  function capture(tick, near) {
    const cells = r.death === null ? body.massPoints : [];
    const index = new Map(cells.map((p, i) => [p, i]));
    const links = [];
    if (cells.length) for (const s of body.springs) {
      const a = index.get(s.p1), b = index.get(s.p2);
      if (a !== undefined && b !== undefined) links.push([a, b]);
    }
    frames.push({ tick, step: r.steps, cells: cells.map(p => [p.nodeType, ...point(p)]), links,
      food: r.lostAt === null ? point(particle) : null, cell: near?.cell ?? null, gap: near?.gap ?? null,
      reserve: r.finalReserve, capacity: r.finalCapacity, meal, loose: r.loose });
  }
  if (frames) capture(start, opening);

  function step(world) {
    const tick = world.tick;
    assert.equal(tick, start + r.steps, 'Observe each completed tick starting with the sight tick');
    r.end = tick;
    r.steps++;
    if (r.death === null) {
      if (world.living.get(id) !== body) r.death = tick;
      // Include receipts on the last step even when death removes the body.
      r.light = (body.energyGainedFromPhotosynthesis ?? 0) - light;
      r.seeds = (body.observation?.seedIntake ?? 0) - seeds;
      r.prey = (body.energyGainedFromPredation ?? 0) - prey;
      r.transferred = (body.energyTransferredToOffspring ?? 0) - transferred;
      r.finalReserve = r.death === null ? body.creatureEnergy : null;
      r.finalCapacity = r.death === null ? body.currentMaxEnergy : null;
    }
    // Particle retirement in stepWorld sets life <= 0 before compaction.
    if (!live(particle)) r.lostAt ??= tick;
    const near = r.death === null && r.lostAt === null ? nearest(tick) : null;
    // No post-payment trajectory can explain the original approach.
    if (near && r.caught === null && (!r.closest || near.gap < r.closest.gap)) r.closest = near;
    if (r.steps <= 120) {
      if (mouthMotion && (r.death !== null || !mouth(original) || !body.massPoints.includes(original))) mouthMotion = null;
      if (r.lostAt !== null) foodMotion = null;
      mouthMotion?.update();
      foodMotion?.update();
      if (r.steps === 30 || r.steps === 120) motion[r.steps] = { tick,
        mouth: mouthMotion?.read() ?? null, food: foodMotion?.read() ?? null,
        gap: mouthMotion && foodMotion ? gap(original, particle.radius) : null };
    }
    if (frames) capture(tick, near);
    meal = 0;
  }

  function summary() {
    // Count living admissions through either parent, even after a parent's
    // death. This single census avoids an extra population scan each step.
    let livingChildren = 0;
    for (const child of w.living.values()) if (child.parentBodyId === id || child.pollenParentId === id) {
      const born = child.observation.tick;
      if (born >= start && born <= r.end) livingChildren++;
    }
    return { ...r, livingChildren, paidTo: Array.from(payments.values(), row => ({ ...row })),
      motion: { ...motion }, ...(frames && { frames: frames.slice() }) };
  }
  return { bite, step, summary };
}
