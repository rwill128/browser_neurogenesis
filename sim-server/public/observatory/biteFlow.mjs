import { geometryReader } from './geometryObservers.mjs';
import { measureDrains } from './drainView.mjs';
// An optional live observation, independent of the exchange log and saves.
// Each of the 60 tick buckets contains only numbers.
import { FANG_REACH_RULES, MAX_TOOTH_REACH, TOOTH_REACH, layerWork } from '../full-sim/js/classes/livingSurface.mjs';
import { FILTER_RULES } from '../full-sim/js/classes/filterGenes.mjs';
import { RING_RULES } from '../full-sim/js/classes/shellRing.mjs';
import { PURSUIT_RULES } from '../full-sim/js/classes/motionGene.mjs';
import { SURFACE_RULES } from '../full-sim/js/classes/surfaceGenes.mjs';
import { BITE_PRESSURE_RULES, FRICTION, LOAD_RULES } from '../full-sim/js/engine/toothLoad.mjs';
import { collectCommand } from './biteCommands.mjs';
import { watchBiteInputs, validBiteInputs } from './biteInputs.mjs';

const sessions = new WeakMap();
const span = 60, wearStride = 15, loadStride = wearStride + 8, eventStride = 8;
export const CONTACT_TICKS = 12;
export const CHIP_TICKS = 24;
const chipLimit = 64;

// A new or bare hit can replace a row's contact immediately. Record where
// material actually came off, independently of the animal's later pose.
// Rank by the width and depth of the cut and its remaining visible time.
function rememberChip(session, tick, order, a, b, target, load, loss, cleared) {
  const chips = session.chips ??= [];
  while (chips.length && tick - chips[0].tick >= CHIP_TICKS) chips.shift();
  if (chips.length === chipLimit) {
    let weakest = -1, score = loss * load.width * CHIP_TICKS;
    for (let i = 0; i < chips.length; i++) {
      const c = chips[i], weight = c.loss * c.width * (CHIP_TICKS - (tick - c.tick));
      if (weight < score || (weight === score && weakest < 0)) {
        weakest = i;
        score = weight;
      }
    }
    if (weakest < 0) return;
    chips.splice(weakest, 1);
  }
  // Outward from the struck surface. The solver measures signed relative
  // slip along (ny, -nx) in world units per tick, before friction.
  const nx = -load.nx || 0, ny = -load.ny || 0, radius = target.radius;
  const x = target.pos.x + nx * radius, y = target.pos.y + ny * radius;
  chips.push({ tick, order, a, b, x, y, nx, ny, radius, width: load.width,
    loss, cleared, slip: load.signed || 0 });
}

// Identity follows a surviving point through reindexing. Neither a replacement
// at its old slot nor a copy with its inherited locus can acquire the marker.
function observer(session) {
  const { clock, slots, tags, since, stride } = session;
  let serial = 0;
  function tag(p) {
    let id = tags.get(p);
    if (id === undefined) tags.set(p, id = ++serial);
    return id;
  }
  function bucket(tick) {
    const index = tick % span;
    if (slots[index]?.tick !== tick) slots[index] = { tick, events: [] };
    return slots[index];
  }
  const observe = (attacker, prey, fang, target, paid, before, after, tip, normal, lateral, slide, stationary, tooth, signed, load, embedded) => {
    const tick = clock.deref()?.tick;
    if (!(tick > since)) return;
    const slot = bucket(tick);
    if (embedded) (slot.draws ??= new Set()).add(slot.events.length);
    // Only store data that participated in actual wear. In particular we
    // cannot infer the past contact angle from a later (possibly bent) limb.
    if (before > 0 && stationary !== undefined) {
      (slot.wear ??= []).push(slot.events.length, before, after, prey.surfaceGenes.hardness,
        tip / fang.radius, normal, lateral, slide, stationary);
      // Rotate the periodic displacement into the projecting cell's frame.
      // Keep the sign of transverse motion. No reference to either cell or
      // to the reused candidate object survives this callback.
      if (tooth) {
        const { ux, uy, x, y, first, radius } = tooth;
        slot.wear.push(fang.radius, radius, tip ? x * ux + y * uy : Math.sqrt(tooth.d2),
          tip ? y * ux - x * uy : 0, first, signed);
      } else slot.wear.push(0, 0, 0, 0, 0, 0);
      // Copy while the solver owns the contact. A zero closing speed is
      // reserved for an absent reading, never a measured loading event.
      if (stride === loadStride) {
        // Friction can change the final normal impulse through the joints.
        // Only the solver has the work done before that correction.
        // Zero sharpness never enters the feeding ledger. Reserve zero for
        // a missing observation, distinct from a measured clean edge (1).
        if (load) slot.wear.push(load.closing, load.impulse, load.friction, load.work,
          load.width, load.normalWork, load.sharpness ?? 0, load.driveCost ?? 0);
        else slot.wear.push(0, 0, 0, 0, 0, 0, 0, 0);
        // Before local coating, a bite wore the whole layer uniformly.
        if (load?.patch && before > after)
          rememberChip(session, tick, slot.events.length / eventStride, attacker.id, prey.id,
            target, load, before - after, after === 0);
      }
    }
    // A bare patch can transmit pressure just as a coated one can.
    if (load && session.senses) {
      session.senses.wait(attacker,tag(fang),tick,slot.events.length);
      session.senses.wait(prey,tag(target),tick,slot.events.length+1);
    }
    // A later bite through an already bare spot has no new wear to report.
    // Keep that payment separate from the contact that first exposed it.
    if (load?.patch && paid > 0) {
      const other = load.patch.opposite, unit = layerWork(load.width,prey.surfaceGenes.hardness,load.sharpness);
      if (load.work <= unit * other)
        (slot.sides ??= []).push(slot.events.length,prey.massPoints.indexOf(target)+1,before,other,load.work,unit);
    }
    // The local coordinates cease to be meaningful if the layer becomes
    // uniform and a later strike starts a different material frame.
    const patch = load?.patch, ring = patch && target.ring;
    slot.events.push(attacker.id, prey.id, paid, tag(fang), tag(target),
      ring ? tag(ring) : 0, patch?.start ?? 0, patch?.count ?? 0);
  };
  observe.embedded = (a,b,p,q,paid) => observe(a,b,p,q,paid,0,0,0,0,0,0,0,null,0,null,true);
  // The larger donor supplies the membrane flash. Keep the point of
  // withdrawal on the strand itself, even when the two cells pay equally.
  if (clock.deref().rules >= PURSUIT_RULES) observe.link = (a,b,fang,edge,paid,fraction,donor) => {
    const tick = clock.deref()?.tick;
    if (!(tick > since && paid > 0)) return;
    const slot = bucket(tick), p = edge.p1.pos, q = edge.p2.pos;
    (slot.links ??= new Map()).set(slot.events.length, {
      edge:tag(edge), start:tag(edge.p1), end:tag(edge.p2), fraction,
      x:p.x+(q.x-p.x)*fraction, y:p.y+(q.y-p.y)*fraction,
    });
    slot.events.push(a.id,b.id,paid,tag(fang),tag(donor),0,0,0);
  };
  return observe;
}

export function startBiteFlow(world) {
  const grid = world.state?.spatialGrid;
  if (!grid || !(world.rules >= SURFACE_RULES)) return false;
  const current = sessions.get(grid);
  if (current?.clock.deref() === world && grid.observeBiteFlow === current.observe) return true;
  if ('observeBiteFlow' in grid) return false;
  const session = { clock: new WeakRef(world), since: world.tick, slots: new Array(span), tags: new WeakMap(),
    stride: world.rules >= LOAD_RULES ? loadStride : wearStride };
  session.observe = observer(session);
  session.senses = watchBiteInputs(session,world.rules);
  if (session.senses) {
    session.observe.inputs = session.senses.inputs;
    session.observe.recoil = session.senses.recoil;
  }
  Object.defineProperty(grid, 'observeBiteFlow', { value: geometryReader(session.observe), configurable: true });
  sessions.set(grid, session);
  return true;
}

export function stopBiteFlow(world) {
  const grid = world.state?.spatialGrid, session = sessions.get(grid);
  if (session?.clock.deref() !== world) return;
  if (grid.observeBiteFlow === session.observe) delete grid.observeBiteFlow;
  sessions.delete(grid);
}

function index(body, tags, id) {
  if (!body) return -1;
  const points = body.massPoints;
  for (let i = 0; i < points.length; i++)
    if (!points[i].detached && tags.get(points[i]) === id) return i;
  return -1;
}

// The first tick is excluded. Fold in strike order to preserve the exact
// sum, including multiple fangs in the same step. No rolling subtraction
// or destructive reads when two viewers request the same completed frame.
export function snapshotBiteFlow(world) {
  const grid = world.state?.spatialGrid, session = sessions.get(grid);
  if (session?.clock.deref() !== world || grid.observeBiteFlow !== session.observe) return;
  const { tick, living } = world, { slots, tags, stride } = session;
  const since = Math.max(session.since, tick - span);
  const attackers = new Map(), rows = [];
  for (let t = since + 1; t <= tick; t++) {
    const slot = slots[t % span];
    if (slot?.tick !== t) continue;
    const data = slot.events, wear = slot.wear;
    let next = 0, side = 0;
    for (let i = 0; i < data.length; i += eventStride) {
      const a = data[i], b = data[i + 1], paid = data[i + 2];
      const k = wear?.[next] === i ? next : -1;
      if (k !== -1) next += stride;
      const j = slot.sides?.[side] === i ? side : -1;
      if (j !== -1) side += 6;
      if (!living.has(a) && !living.has(b)) continue;
      let victims = attackers.get(a);
      if (!victims) attackers.set(a, victims = new Map());
      let row = victims.get(b);
      if (!row) {
        row = { a, b, gain: 0, blocked: 0, hits: 0, last: t, paid, fang: -1, target: -1 };
        rows.push(row);
        victims.set(b, row);
      }
      if (row.fangTest || slot.tests?.has(i))
        collectCommand(row, 'fangTest', slot.tests?.get(i), t, paid);
      if (row.targetTest || slot.tests?.has(i+1))
        collectCommand(row, 'targetTest', slot.tests?.get(i+1), t, paid);
      if (slot.draws?.has(i)) {
        row.embeddedGain = (row.embeddedGain ?? 0) + paid;
        row.embeddedLast = true;
      } else if (row.embeddedLast) delete row.embeddedLast;
      if (slot.links?.has(i)) row.link = slot.links.get(i);
      else if (row.link) delete row.link;
      row.gain += paid;
      row.hits++;
      if (paid === 0) row.blocked++;
      row.last = t;
      row.paid = paid;
      row.fang = data[i + 3];
      row.target = data[i + 4];
      // Only the final strike can supply the on-map footprint. A contact
      // on a bare spot may have no entry in the coating-loss history.
      if (tick - t < CONTACT_TICKS) {
        if (data[i + 5]) row.footprint = [data[i + 6], data[i + 7], data[i + 5]];
        else if (row.footprint) delete row.footprint;
      }
      if (j !== -1) {
        const s = slot.sides;
        row.side = {tick:t, order:i/eventStride, paid, cell:s[j+1], before:s[j+2], opposite:s[j+3], work:s[j+4], unit:s[j+5]};
      }
      // A later bare hit keeps the historical contact but must detach it
      // from the on-map endpoints, even at the same tick and payment.
      if (k !== -1) {
        row.coatedLast = true;
        const c = row.contact ??= {};
        c.tick = t;
        c.order = i / eventStride;
        c.before = wear[k+1];
        c.after = wear[k+2];
        c.hardness = wear[k+3];
        c.tipRatio = wear[k+4];
        c.normal = wear[k+5];
        c.lateral = wear[k+6];
        c.slide = wear[k+7];
        c.stationary = wear[k+8];
        c.paid = paid;
        const fangInput = slot.inputs?.get(i), targetInput = slot.inputs?.get(i+1);
        if (fangInput) c.fangInput = { ...fangInput };
        else if (c.fangInput) delete c.fangInput;
        if (targetInput) c.targetInput = { ...targetInput };
        else if (c.targetInput) delete c.targetInput;
        if (wear[k+9]) {
          const p = c.pose ??= {};
          p.fang = wear[k+9];
          p.target = wear[k+10];
          p.x = wear[k+11];
          p.y = wear[k+12];
          p.first = wear[k+13];
          p.signed = wear[k+14];
        } else delete c.pose;
        if (stride === loadStride && wear[k+15]) {
          const load = c.load ??= {};
          load.closing = wear[k+15];
          load.impulse = wear[k+16];
          load.friction = wear[k+17];
          load.work = wear[k+18];
          load.width = wear[k+19];
          load.normalWork = wear[k+20];
          if (world.rules >= FILTER_RULES && wear[k+21]) load.sharpness = wear[k+21];
          else if (load.sharpness !== undefined) delete load.sharpness;
          if (wear[k+22]) load.driveCost = wear[k+22];
          else if (load.driveCost !== undefined) delete load.driveCost;
        } else if (c.load) delete c.load;
      } else if (row.coatedLast) delete row.coatedLast;
    }
  }
  if (!rows.length) return;
  for (const row of rows) {
    row.fang = index(living.get(row.a), tags, row.fang);
    row.target = index(living.get(row.b), tags, row.target);
    if (row.link) {
      // A cut can sever the very spring that supplied the meal. Never
      // move the wound to a new spring occupying its former slot.
      const hit = row.link;
      const edge = living.get(row.b)?.springs.findIndex(s => !s.detached &&
        tags.get(s) === hit.edge && tags.get(s.p1) === hit.start && tags.get(s.p2) === hit.end) ?? -1;
      row.link = edge < 0 || row.target < 0 ? {edge:-1, x:hit.x, y:hit.y} : {edge, fraction:hit.fraction};
    }
    if (row.footprint) {
      const ring = living.get(row.b)?.massPoints[row.target]?.ring;
      if (!ring || tags.get(ring) !== row.footprint.pop()) delete row.footprint;
    }
  }
  rows.sort((p, q) => p.a - q.a || p.b - q.b);
  const flow = { since, rows };
  const drains = measureDrains(rows, living, world.rules);
  if (drains) flow.drains = drains;
  if (session.chips) for (const chip of session.chips) {
    if (tick - chip.tick < CHIP_TICKS && attackers.get(chip.a)?.has(chip.b))
      (flow.chips ??= []).push({ ...chip });
  }
  return flow;
}

// Validate after the ordered rows. An older cut can outlast its cell, or
// even the coating at its old site, without belonging to the newest bite.
export function validBiteChips(flow, rules, tick) {
  if (!flow) return false;
  if (!Object.hasOwn(flow, 'chips')) return true;
  const { chips, rows } = flow;
  if (!(rules >= RING_RULES) || !Array.isArray(rows) || !Array.isArray(chips) || !chips.length || chips.length > chipLimit) return false;
  const pairs = new Map();
  for (const row of rows) if (row?.contact)
    pairs.set(row.a + '/' + row.b, { contact: row.contact, remaining: row.hits });
  let previous;
  for (const e of chips) {
    if (!e || !Number.isSafeInteger(e.tick) || e.tick <= flow.since || e.tick > tick || tick - e.tick >= CHIP_TICKS ||
        !Number.isSafeInteger(e.order) || e.order < 0 ||
        (previous && (previous.tick > e.tick || (previous.tick === e.tick && previous.order >= e.order))) ||
        !Number.isSafeInteger(e.a) || !Number.isSafeInteger(e.b) ||
        ![e.x,e.y,e.radius,e.width,e.slip].every(n => Number.isFinite(n) && Math.abs(n) < 1e7) ||
        !Number.isFinite(e.nx) || !Number.isFinite(e.ny) || Math.abs(e.nx*e.nx + e.ny*e.ny - 1) > 1e-8 ||
        !(e.radius > 0 && e.width > 0 && e.loss > 0 && fraction(e.loss)) || typeof e.cleared !== 'boolean') return false;
    const pair = pairs.get(e.a + '/' + e.b), c = pair?.contact;
    if (!c || c.tick < e.tick || (c.tick === e.tick && c.order < e.order)) return false;
    const latest = e.tick === c.tick && e.order === c.order;
    if (--pair.remaining < (latest ? 0 : 1)) return false;
    if (latest && (e.radius !== c.pose?.target || e.slip !== c.pose.signed ||
        e.width !== c.load?.width || e.loss !== c.before - c.after || e.cleared !== (c.after === 0))) return false;
    previous = e;
  }
  return true;
}

// Old movies contain only the energy rows. Never synthesize a measurement
// from shell flashes or from the currently visible points of either animal.
const fraction = n => Number.isFinite(n) && n >= 0 && n <= 1;
export function validSide(row,since,rules) {
  const s = row.side;
  return rules >= RING_RULES && !!s && Number.isSafeInteger(s.tick) && s.tick>since && s.tick<=row.last &&
    Number.isSafeInteger(s.order) && s.order>=0 && Number.isSafeInteger(s.cell) && s.cell>0 &&
    Number.isFinite(s.paid) && s.paid>0 && s.paid<=row.gain && fraction(s.before) && fraction(s.opposite) &&
    Number.isFinite(s.unit) && s.unit>0 && Number.isFinite(s.work) &&
    s.before*s.unit < s.work && s.work<=s.opposite*s.unit;
}
// A diagram may use the recorded dimensions only if they describe a
// possible contact. Legacy films still have useful scalar readings.
function validPose(c, rules) {
  const p = c.pose;
  if (p === undefined) return true;
  if (!p || ![p.fang, p.target, p.x, p.y, p.first, p.signed].every(Number.isFinite) ||
      p.fang <= 0 || p.target <= 0 || p.x < 0 || Math.abs(p.signed) !== c.lateral) return false;
  const tip = p.fang * c.tipRatio, r = p.target + tip;
  const eps = 1e-7 * Math.max(p.fang, r);
  if (!Number.isFinite(r + p.fang + p.x) || Math.abs(p.y) > r + eps ||
      Math.abs(c.slide - Math.min(1, c.lateral / (.15 * r))) > 1e-8) return false;
  if (!tip) return !p.y && c.normal === 1 && (p.x > 0 || !p.signed) &&
    p.first <= p.fang && Math.abs(p.first - (p.x - p.target)) <= eps;
  return p.x > 0 && c.tipRatio >= .2 - 1e-12 && c.tipRatio <= .78 + 1e-12 &&
    p.first <= (rules >= FANG_REACH_RULES ? MAX_TOOTH_REACH : TOOTH_REACH) * p.fang - tip + eps &&
    Math.abs(p.first - (p.x - r * c.normal)) <= eps &&
    Math.abs((p.y / r) ** 2 + c.normal ** 2 - 1) < 1e-8;
}

function validLoad(c, rules) {
  const load = c.load;
  if (load === undefined) return true;
  if (!(rules >= LOAD_RULES) || !load) return false;
  const { closing, impulse, friction, work, width, normalWork, sharpness } = load;
  if (load.driveCost !== undefined && (!(rules >= BITE_PRESSURE_RULES) ||
      !c.tipRatio || !Number.isFinite(load.driveCost) || load.driveCost <= 0)) return false;
  // Early films stored only the sum. Never reconstruct a split from it.
  if (normalWork !== undefined && (!Number.isFinite(normalWork) ||
      normalWork <= 0 || normalWork > work || (!friction && normalWork !== work))) return false;
  if (![closing, impulse, friction, work, width].every(Number.isFinite) ||
      closing <= 0 || impulse <= 0 || friction < 0 || work <= 0 || width <= 0 ||
      friction > FRICTION * impulse + 1e-12 * Math.max(1, impulse) ||
      (friction ? !c.tipRatio || !c.lateral : c.after !== c.stationary)) return false;
  if (sharpness !== undefined && (!(rules >= FILTER_RULES) || !fraction(sharpness) || sharpness === 0 ||
      !Number.isFinite(layerWork(width, c.hardness, sharpness)))) return false;
  if (!c.pose) return true;
  if (c.tipRatio ? c.pose.first < 0 : !c.pose.x) return false;
  // The core fallback has no projection. Its own diameter takes the load.
  const diameter = 2 * c.pose.fang * (c.tipRatio || 1);
  return Number.isFinite(diameter) && Math.abs(width - diameter) <= 1e-8 * diameter;
}

export function validShellContact(row, since, rules, tick) {
  const c = row.contact;
  return !!c && Number.isSafeInteger(c.tick) && c.tick > since && c.tick <= row.last &&
    Number.isSafeInteger(c.order) && c.order >= 0 &&
    fraction(c.before) && c.before > 0 && fraction(c.after) && c.after <= c.before &&
    fraction(c.stationary) && c.stationary >= c.after && c.stationary <= c.before &&
    fraction(c.hardness) && fraction(c.tipRatio) && fraction(c.normal) &&
    Number.isFinite(c.lateral) && c.lateral >= 0 && fraction(c.slide) &&
    Number.isFinite(c.paid) && c.paid >= 0 && c.paid <= row.gain &&
    (c.paid === 0 ? row.blocked > 0 : c.after === 0) && validPose(c, rules) && validLoad(c, rules) &&
    validBiteInputs(c, rules, tick);
}

export function moreRecentContact(row, prior) {
  return !prior || row.contact.tick > prior.contact.tick ||
    (row.contact.tick === prior.contact.tick && row.contact.order > prior.contact.order);
}

// Only match a pair if both readings belong to the very contact the
// inspector will display for this animal. Avoid loading recorded meshes.
export function pairedBiteInputs(world) {
  const latest = new Map();
  const flow = world.biteFlow ?? (!world.buffers && snapshotBiteFlow(world));
  for (const row of flow?.rows ?? []) {
    if (!validShellContact(row,flow.since,world.rules,world.tick)) continue;
    for (const id of [row.a,row.b]) {
      if (moreRecentContact(row,latest.get(id))) latest.set(id,row);
    }
  }
  for (const [id,{contact:c}] of latest)
    if (!c.fangInput || !c.targetInput) latest.delete(id);
  return latest;
}
