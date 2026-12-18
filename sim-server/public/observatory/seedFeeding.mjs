import { sightPosition } from '../full-sim/js/classes/organSenses.mjs';
import { SEED_SIGHT_RULES } from '../full-sim/js/classes/seedPigment.mjs';
import { digestibility } from './seedDiet.mjs';
import { seedState } from './seed-state.mjs';
import { SEED_RADIUS } from './seedTravel.mjs';

// Minimum separation of two disks swept over the SAME part of one tick.
// Two intersecting trails do not suffice if the disks passed at different times.
function contactTime(point, x0, y0, m, sx, sy) {
  const dx = x0 - sx,
    dy = y0 - sy,
    reach = point.radius + SEED_RADIUS;
  const gap = dx * dx + dy * dy - reach * reach;
  if (gap <= 0) return 0;
  const ex = point.pos.x - m.x,
    ey = point.pos.y - m.y;
  const vx = ex - dx,
    vy = ey - dy;
  const speed2 = vx * vx + vy * vy;
  const approach = -(dx * vx + dy * vy);
  if (!(approach > 0)) return Infinity;
  const t = Math.min(1, approach / speed2);
  // Reconstructing a tangent endpoint by addition can round it out of reach.
  const closest = t === 1 ? ex * ex + ey * ey : (dx + vx * t) ** 2 + (dy + vy * t) ** 2;
  if (closest > reach * reach) return Infinity;
  // Earlier root of |d + tv|² = reach², avoiding cancellation at entry.
  return Math.min(1, gap / (approach + Math.sqrt(Math.max(0, approach * approach - speed2 * gap))));
}

export function touchSeed(point, x0, y0, m, sx, sy) {
  return contactTime(point, x0, y0, m, sx, sy) <= 1;
}

export function seedMeals(motes, stats, config) {
  Object.assign(stats, {
    seedContacts: 0,
    matchedContacts: 0,
    bittenSeeds: 0,
    eatenSeeds: 0,
    eatenAfloat: 0,
    sproutedAfterBite: 0,
    seedIntake: 0,
  });
  const cols = config.GRID_COLS,
    rows = config.GRID_ROWS,
    size = config.GRID_CELL_SIZE;
  // Indexed after advection and admission, using the compacted mote slots.
  // One integer per bin. No references from the index to dormant embryos.
  const heads = new Uint32Array(cols * rows);
  let next = new Uint32Array(0),
    from = new Float64Array(0);
  let marginX, marginY, remove, budget, tick;
  function reset(dt, capacity, step) {
    tick = step;
    if (capacity > next.length) {
      const n = Math.max(capacity, 64, 2 * next.length);
      next = new Uint32Array(n);
      from = new Float64Array(2 * n);
    }
    heads.fill(0);
    marginX = marginY = SEED_RADIUS;
    budget = config.ENERGY_PER_PARTICLE * (60 * dt);
    remove = false;
  }
  function index(i, m, x, y) {
    const k = Math.floor(m.x / size) + cols * Math.floor(m.y / size);
    next[i] = heads[k];
    heads[k] = i + 1;
    from[2 * i] = x;
    from[2 * i + 1] = y;
    // A stationary segment is still edible but cannot widen the sweep.
    if (x === m.x && y === m.y) return;
    marginX = Math.max(marginX, SEED_RADIUS + Math.abs(m.x - x));
    marginY = Math.max(marginY, SEED_RADIUS + Math.abs(m.y - y));
  }

  // Look through the existing contact bins at the current positions. A
  // blocked candidate leaves the best visible ray (and its dye cell) intact.
  // No embryo, digestive preference or meal history enters the comparison.
  function sight(eye, best, fluid, light) {
    const { x, y } = eye.pos;
    const r = Math.sqrt(best);
    const left = Math.max(0, Math.floor((x - r) / size));
    const right = Math.min(cols - 1, Math.floor((x + r) / size));
    const top = Math.max(0, Math.floor((y - r) / size));
    const bottom = Math.min(rows - 1, Math.floor((y + r) / size));
    let nearest = null,
      rocks;
    for (let row = top; row <= bottom; row++) {
      for (let k = row * cols + left; k <= row * cols + right; k++) {
        for (let j = heads[k]; j; j = next[j - 1]) {
          const m = motes[j - 1];
          if (m.consumed) continue;
          const dx = m.x - x,
            dy = m.y - y;
          const d2 = dx * dx + dy * dy;
          if (!(d2 < best)) continue;
          rocks ??= fluid?.reefs?.visible?.(x - r, y - r, x + r, y + r);
          if (!sightPosition(eye, m, fluid, rocks, light)) continue;
          best = d2;
          nearest = m;
        }
      }
    }
    return nearest;
  }

  // Reuse a short, mouth-local list of numeric slots. Grid traversal must
  // not decide which seed pays when a mouth has room for just one bite.
  const hits = [];
  function touch(body, p, x, y) {
    const r = p.radius,
      g = body.dispersalGenes;
    const left = Math.max(0, Math.floor((Math.min(x, p.pos.x) - r - marginX) / size));
    const right = Math.min(cols - 1, Math.floor((Math.max(x, p.pos.x) + r + marginX) / size));
    const top = Math.max(0, Math.floor((Math.min(y, p.pos.y) - r - marginY) / size));
    const bottom = Math.min(rows - 1, Math.floor((Math.max(y, p.pos.y) + r + marginY) / size));
    let count = 0;
    for (let row = top; row <= bottom; row++) {
      for (let k = row * cols + left; k <= row * cols + right; k++) {
        for (let j = heads[k]; j; j = next[j - 1]) {
          const i = j - 1,
            m = motes[i];
          if (m.consumed || m.leaving === body.id) continue;
          const time = contactTime(p, x, y, m, from[2 * i], from[2 * i + 1]);
          if (!(time <= 1)) continue;
          p.feedingContact = true;
          stats.seedContacts++;
          const match = digestibility(g, m.coat);
          if (!(match > 0)) {
            if (body.observation) body.observation.resistantCoat = m.coat;
            continue;
          }
          stats.matchedContacts++;
          if (!(body.creatureEnergy < body.currentMaxEnergy)) continue;
          let slot = count++;
          const hit = hits[slot] ?? {};
          // Exact ties, including persistent overlaps, use stable mote order.
          while (
            slot &&
            (hits[slot - 1].time > time || (hits[slot - 1].time === time && hits[slot - 1].i > i))
          ) {
            hits[slot] = hits[slot - 1];
            slot--;
          }
          hit.i = i;
          hit.time = time;
          hit.match = match;
          hits[slot] = hit;
        }
      }
    }
    if (!count) return;
    const scale = body._resolveDyeEffectScale(body._getDyeEcologyStateAtBodyCenter(true), {
      affinityKey: 'EATER',
      weight: Math.max(0, Number(config.DYE_EATER_EFFECT_WEIGHT) || 0.65),
    });
    let work = budget * scale;
    for (let k = 0; k < count && work > 0; k++) {
      const { i, match } = hits[k],
        m = motes[i];
      const room = body.currentMaxEnergy - body.creatureEnergy;
      if (!(room > 0)) break;
      // Only a real transfer injures an embryo. Leave unused provision
      // with the same seed, at the same site, with the same genotype.
      const child = seedState(m);
      const amount = Math.min(room, child.creatureEnergy, work * match);
      if (
        !(
          amount > 0 &&
          body.creatureEnergy + amount > body.creatureEnergy &&
          child.creatureEnergy - amount < child.creatureEnergy
        )
      )
        continue;
      work = amount === work * match ? 0 : Math.max(0, work - amount / match);
      if (!m.bitten) {
        m.bitten = { tick, eater: body.id, provision: child.creatureEnergy };
        stats.bittenSeeds++;
      }
      child.creatureEnergy -= amount;
      body.creatureEnergy = Math.min(body.currentMaxEnergy, body.creatureEnergy + amount);
      body.energyGainedFromEating += amount;
      p.fedLastTick = true;
      stats.seedIntake += amount;
      if (!child.creatureEnergy) {
        m.consumed = true;
        stats.eatenSeeds++;
        if (!m.landed) stats.eatenAfloat++;
        remove = true;
      }
      const obs = body.observation;
      if (obs) {
        obs.seedIntake = (obs.seedIntake ?? 0) + amount;
        obs.lastCoat = m.coat;
      }
    }
  }
  function finish() {
    if (!remove) return;
    // A spent seed stops transferring at once. Retain stable slots for
    // competing mouths until the whole pass is over, then compact once.
    let keep = 0;
    for (let i = 0; i < motes.length; i++) {
      const m = motes[i];
      if (m.consumed) continue;
      if (i !== keep) motes[keep] = m;
      keep++;
    }
    motes.length = keep;
  }
  const visible = config.EVOLUTION_RULES >= SEED_SIGHT_RULES;
  return { reset, index, touch, finish, sight: visible ? sight : null };
}
