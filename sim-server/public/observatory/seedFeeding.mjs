import { supportsWorkerSteering } from './ownerRules.mjs';
import { PROVISION_RULES, packMeal } from '../full-sim/js/classes/provisions.mjs';
import { receiveMeal, startLateContact } from '../full-sim/js/classes/uptake.mjs';
import { APPETITE_RULES } from '../full-sim/js/classes/motionGene.mjs';
import { openingOffer, saveOffer } from '../full-sim/js/classes/appetite.mjs';
import { SEED_COURSE_RULES } from '../full-sim/js/classes/foodCourse.mjs';
import { PERIODIC_RULES, nearestImage, binRuns, wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { LOCAL_ENERGY_RULES, creditLocal } from '../full-sim/js/engine/localEnergy.mjs';
import { sightPosition } from '../full-sim/js/classes/organSenses.mjs';
import { SEED_SIGHT_RULES } from '../full-sim/js/classes/seedPigment.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { SURFACE_RULES } from '../full-sim/js/classes/surfaceGenes.mjs';
import { digestibility, SEED_JAW_RULES } from './seedDiet.mjs';
import { seedState } from './seed-state.mjs';
import { SEED_RADIUS } from './seedTravel.mjs';
import { feedingActivity } from '../full-sim/js/classes/dyeChemistry.mjs';
import { FANG_CONTROL_RULES, fangProjection } from '../full-sim/js/classes/fangControl.mjs';
import { KIN_RULES } from '../full-sim/js/classes/kinGene.mjs';
import { sparesKin, kinReason } from '../full-sim/js/engine/kinRecognition.mjs';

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
  const jaws = config.EVOLUTION_RULES >= SEED_JAW_RULES;
  const steering = config.EVOLUTION_RULES >= SEED_COURSE_RULES;
  if (jaws) stats.fangSeedIntake = 0;
  const periodic = config.EVOLUTION_RULES >= PERIODIC_RULES;
  const width = config.WORLD_WIDTH, height = config.WORLD_HEIGHT;
  const ray = { x: 0, y: 0 };
  const runs = [], image = { x: 0, y: 0, coat: 0 };
  const cols = config.GRID_COLS,
    rows = config.GRID_ROWS,
    size = config.GRID_CELL_SIZE;
  // Indexed after advection and admission, using the compacted mote slots.
  // One integer per bin. No references from the index to dormant embryos.
  const heads = new Uint32Array(cols * rows);
  let next = new Uint32Array(0),
    from = new Float64Array(0);
  let marginX, marginY, remove, budget, tick, indexed;
  function reset(dt, capacity, step) {
    tick = step;
    if (capacity > next.length) {
      const n = Math.max(capacity, 64, 2 * next.length);
      next = new Uint32Array(n);
      from = new Float64Array(2 * n);
    }
    heads.fill(0);
    indexed = 0;
    marginX = marginY = SEED_RADIUS;
    budget = config.ENERGY_PER_PARTICLE * (60 * dt);
    remove = false;
  }
  function index(i, m, x, y) {
    const k = Math.floor(m.x / size) + cols * Math.floor(m.y / size);
    indexed = i+1;
    next[i] = heads[k];
    heads[k] = i + 1;
    // Store the short path in the final bin's image. A corner crossing
    // cannot enlarge every mouth's search to the full world.
    if (periodic && (x !== m.x || y !== m.y)) {
      x = nearestImage(x, m.x, width);
      y = nearestImage(y, m.y, height);
    }
    from[2 * i] = x;
    from[2 * i + 1] = y;
    // A stationary segment is still edible but cannot widen the sweep.
    if (x === m.x && y === m.y) return;
    marginX = Math.max(marginX, SEED_RADIUS + Math.abs(m.x - x));
    marginY = Math.max(marginY, SEED_RADIUS + Math.abs(m.y - y));
  }

  // Build contiguous row runs only for a search across a join. The hot
  // interior case uses one pair of bounds and ordinary arithmetic.
  function search(x0, y0, x1, y1) {
    if (periodic && (x0 < 0 || y0 < 0 || x1 >= width || y1 >= height))
      return binRuns(runs, x0, y0, x1, y1, width, height, size);
    return 0;
  }

  // Look through the existing contact bins at the current positions. A
  // blocked candidate leaves the best visible ray (and its dye cell) intact.
  // No embryo, digestive preference or meal history enters the comparison.
  function sight(eye, best, fluid, light, gain) {
    const { x, y } = eye.pos;
    const r = Math.sqrt(best);
    const left = Math.max(0, Math.floor((x - r) / size));
    const right = Math.min(cols - 1, Math.floor((x + r) / size));
    const top = Math.max(0, Math.floor((y - r) / size));
    const bottom = Math.min(rows - 1, Math.floor((y + r) / size));
    const n = search(x - r, y - r, x + r, y + r);
    let nearest = null,
      rocks;
    for (let row = n ? 0 : top; n ? row < n : row <= bottom; row += n ? 2 : 1) {
      const end = n ? runs[row+1] : row * cols + right;
      for (let k = n ? runs[row] : row * cols + left; k <= end; k++) {
        for (let j = heads[k]; j; j = next[j - 1]) {
          const m = motes[j - 1];
          if (m.consumed) continue;
          const mx = n ? nearestImage(m.x,x,width) : m.x;
          const my = n ? nearestImage(m.y,y,height) : m.y;
          const dx = mx - x, dy = my - y;
          const d2 = dx * dx + dy * dy;
          if (!(d2 < best)) continue;
          rocks ??= fluid?.reefs?.visible?.(x - r, y - r, x + r, y + r);
          if (n) {
            ray.x = mx;
            ray.y = my;
          }
          if (!sightPosition(eye, n ? ray : m, fluid, rocks, light, gain)) continue;
          best = d2;
          if (n) {
            image.x = mx;
            image.y = my;
            image.coat = m.coat;
          }
          nearest = n ? image : m;
        }
      }
    }
    return nearest;
  }

  // Search the post-drift seed bins for the closest digestible coat.
  // The command samples the opening positions even when an earlier mouth
  // has since emptied a seed. As with loose food, prepared parallel turns
  // see this same scene. Only touch() can spend the remaining provision.
  function course(body, mouth, bins, n, best) {
    const { x, y } = mouth.pos;
    let nearest;
    for (let row = 0; row < n; row += 2) {
      for (let k = bins[row]; k <= bins[row + 1]; k++) {
        for (let j = heads[k]; j; j = next[j - 1]) {
          const m = motes[j - 1];
          if (m.leaving === body.id) continue;
          const dx = wrapDelta(m.x - x, width), dy = wrapDelta(m.y - y, height);
          const d2 = dx * dx + dy * dy;
          if (d2 < best && digestibility(body.dispersalGenes, m.coat) > 0) {
            best = d2;
            nearest = m;
          }
        }
      }
    }
    return nearest;
  }

  // This snapshot belongs to the motion batch, not to the seed index.
  // A late reader may outlive finish(), compaction and the next reset().
  // Copy opening signals only. Never hand a worker the dormant body.
  if (supportsWorkerSteering(config.EVOLUTION_RULES)) course.snapshot = prior => {
    let frame=prior;
    if (!frame || frame.heads.length!==heads.length || frame.values.length<indexed*8) {
      const capacity=Math.max(64,indexed*2);
      frame={heads:new Uint32Array(new SharedArrayBuffer(heads.byteLength)),
        values:new Float64Array(new SharedArrayBuffer(64*capacity))};
    }
    frame.heads.set(heads);
    const d=frame.values;
    for (let i=0; i<indexed; i++) {
      const m=motes[i], k=8*i;
      if (m.kind!=='seed') continue;
      d[k]=next[i];
      d[k+1]=m.x; d[k+2]=m.y;
      d[k+3]=m.vx; d[k+4]=m.vy;
      d[k+5]=m.leaving ?? -1;
      d[k+6]=m.coat;
      d[k+7]=openingOffer(m,tick,seedState(m).creatureEnergy);
    }
    return frame;
  };
  course.mote = i => motes[i];

  // Use only the provision and this mouth's match to the coat. A
  // dormant seed stays asleep, even when several mouths compare it.
  if (config.EVOLUTION_RULES >= APPETITE_RULES) course.offer = (body,m) =>
    openingOffer(m,tick,seedState(m).creatureEnergy) * digestibility(body.dispersalGenes,m.coat);

  // Reuse a short, mouth-local list of numeric slots. Grid traversal must
  // not decide which seed pays when a mouth has room for just one bite.
  const hits = [];
  function touch(body, p, x, y) {
    const fang = jaws && p.nodeType === NodeType.PREDATOR;
    if (fang && p.thorn) return;
    const activity = fang && config.EVOLUTION_RULES >= FANG_CONTROL_RULES
      ? feedingActivity(p) * fangProjection(p) : feedingActivity(p);
    if (!activity) return;
    const r = p.radius,
      g = body.dispersalGenes;
    const left = Math.max(0, Math.floor((Math.min(x, p.pos.x) - r - marginX) / size));
    const right = Math.min(cols - 1, Math.floor((Math.max(x, p.pos.x) + r + marginX) / size));
    const top = Math.max(0, Math.floor((Math.min(y, p.pos.y) - r - marginY) / size));
    const bottom = Math.min(rows - 1, Math.floor((Math.max(y, p.pos.y) + r + marginY) / size));
    const n = search(Math.min(x,p.pos.x) - r - marginX, Math.min(y,p.pos.y) - r - marginY,
      Math.max(x,p.pos.x) + r + marginX, Math.max(y,p.pos.y) + r + marginY);
    let count = 0;
    for (let row = n ? 0 : top; n ? row < n : row <= bottom; row += n ? 2 : 1) {
      const end = n ? runs[row+1] : row * cols + right;
      for (let k = n ? runs[row] : row * cols + left; k <= end; k++) {
        for (let j = heads[k]; j; j = next[j - 1]) {
          const i = j - 1,
            m = motes[i];
          if (m.consumed || m.leaving === body.id) continue;
          let sx = from[2 * i], sy = from[2 * i + 1];
          if (n) {
            image.x = nearestImage(m.x, x, width);
            image.y = nearestImage(m.y, y, height);
            sx += image.x - m.x;
            sy += image.y - m.y;
          }
          const time = contactTime(p, x, y, n ? image : m, sx, sy);
          if (!(time <= 1)) continue;
          startLateContact(p, config.EVOLUTION_RULES);
          p.feedingContact = true;
          stats.seedContacts++;
          const match = digestibility(g, m.coat);
          if (!(match > 0)) {
            if (body.observation) body.observation.resistantCoat = m.coat;
            continue;
          }
          stats.matchedContacts++;
          if (!(body.creatureEnergy < body.currentMaxEnergy)) continue;
          // The cold seed record carries both parent IDs and the surface
          // genes. A feeding fang can leave it intact without waking it.
          if (fang && config.EVOLUTION_RULES >= KIN_RULES &&
              sparesKin(p,body.spatialGrid) && kinReason(body,seedState(m))) continue;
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
      affinityKey: fang ? 'PREDATOR' : 'EATER',
      weight: Math.max(0, Number(fang ? config.DYE_PREDATOR_EFFECT_WEIGHT : config.DYE_EATER_EFFECT_WEIGHT) || 0.65),
    });
    let work = budget * scale * activity;
    // A covered mouth or fang presents less working surface. This can
    // slow a compatible meal but never changes which coats are digestible.
    if (config.EVOLUTION_RULES >= SURFACE_RULES && p.shell) work *= 1 - .3 * p.shell;
    if (jaws) {
      // Scale processing by cell size relative to the seed. A fang also
      // uses the inherited strength that sets its projected width in a bite.
      // Neither factor extends seed contact or defeats a resistant coat.
      work *= 1 + r / SEED_RADIUS;
      if (fang) work *= body._sanitizePredatorRadiusGene(p.predatorRadiusGene) / config.PREDATOR_RADIUS_GENE_MAX;
    }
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
      if (course.offer) saveOffer(m,tick,child.creatureEnergy);
      child.creatureEnergy -= amount;
      const beforeMeal = body.creatureEnergy;
      body.creatureEnergy = Math.min(body.currentMaxEnergy, beforeMeal + amount);
      body.energyGainedFromEating += amount;
      if (config.EVOLUTION_RULES >= PROVISION_RULES) packMeal(body, 'seeds', amount);
      if (config.EVOLUTION_RULES >= LOCAL_ENERGY_RULES) creditLocal(body, p, body.creatureEnergy - beforeMeal);
      receiveMeal(p, amount, tick, 'seeds');
      stats.seedIntake += amount;
      if (fang) stats.fangSeedIntake += amount;
      if (!child.creatureEnergy) {
        m.consumed = true;
        stats.eatenSeeds++;
        if (!m.landed) stats.eatenAfloat++;
        remove = true;
      }
      const obs = body.observation;
      if (obs) {
        obs.seedIntake = (obs.seedIntake ?? 0) + amount;
        if (fang) obs.fangSeedIntake = (obs.fangSeedIntake ?? 0) + amount;
        obs.lastCoat = m.coat;
      }
      // Record while this exact seed still exists, including its last
      // portion. Several mouths can share a seed even on one tick.
      body.spatialGrid?.observeSeedBite?.(body,p,m,child,tick,amount,match,activity);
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
  // Opt in only this index. A miss leaves the eye untouched, so a
  // larger search can retry safely. Custom observers keep one call.
  sight.acceptsEyeHint = true;
  const visible = config.EVOLUTION_RULES >= SEED_SIGHT_RULES;
  return { reset, index, touch, finish, jaws, sight: visible ? sight : null,
    get course() { return steering && indexed ? course : null; },
  };
}
