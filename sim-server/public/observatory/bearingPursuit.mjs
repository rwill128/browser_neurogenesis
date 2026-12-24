// One opportunity per animal. “New” means since the observer was attached.
// No outcome, reserve threshold or motor action enters the choice of target.
import { NodeType as N } from '../full-sim/js/classes/constants.js';
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { looseStock } from '../full-sim/js/classes/plankton.mjs';
import { mouthRadius } from './encounters.mjs';

export const PURSUIT_TICKS = 60;

function nearest(w, body, p, radius = p.radius) {
  let cell = 0, gap = Infinity;
  for (let i = 0; i < body.massPoints.length; i++) {
    const m = body.massPoints[i];
    if (m.nodeType !== N.EATER || m.detached) continue;
    const d = Math.hypot(wrapDelta(m.pos.x - p.pos.x, w.width),
      wrapDelta(m.pos.y - p.pos.y, w.height)) - mouthRadius(w,body,m) - radius;
    if (d < gap) { cell = i + 1; gap = d; }
  }
  return cell ? { cell, gap } : null;
}

// Compare only at the end of an identical prefix, before changing the first
// decision. Even a newly emitted disk has a definite slot at that instant.
// Subsequent compaction, duplicate walk keys and motion cannot redirect us.
function opening(w, b, eye, p, near) {
  const m = b.massPoints[near.cell - 1];
  const index = w.state.particles.indexOf(p), number = eye ? b.massPoints.indexOf(eye) + 1 : null;
  if (index < 0 || (eye && !number)) throw new Error('Missing particle or eye at first sight.');
  return Object.freeze({
    id:b.id, tick:w.tick, eye:number, ...near, index, key:p.walkKey, age:p.walkAge,
    x:p.pos.x, y:p.pos.y, vx:p.vel.x, vy:p.vel.y, radius:p.radius, life:p.life,
    decay:p.lifeDecay, fraction:p.foodFraction ?? 1, detritus:p.detritusEnergy !== undefined,
    stock:p.detritusEnergy ?? p.planktonEnergy,
    ...(eye && {eyeX:eye.pos.x,eyeY:eye.pos.y,signal:eye.eyeTransmission}),
    mouthX:m.pos.x, mouthY:m.pos.y, mouthRadius:mouthRadius(w,b,m),
  });
}

// At the split, before either continuation can affect which disk is
// selected. The first slot breaks exact ties. This measures opportunity,
// regardless of eye direction, later movement or outcome.
export const OPENING_GAP=12;
export function openingFood(w,b,maxGap=OPENING_GAP) {
  if (!b.massPoints.some(p=>p.nodeType===N.EATER && !p.detached)) return null;
  let best=null, point;
  for (const p of w.state.particles) {
    if ((p.foodFraction??1)!==1 || !(looseStock(p)>0)) continue;
    const near=nearest(w,b,p);
    if (near?.gap>0 && near.gap<=maxGap && (!best || near.gap<best.gap)) {
      best=near;
      point=p;
    }
  }
  return best ? opening(w,b,null,point,best) : null;
}

// Forward sight and contact for the subject, and bite for ALL consumers.
// Sample once after each complete step, including the sighting step.
export function createBearingPursuit(w, b, { target:expected, atSplit=false } = {}) {
  const seen = new WeakSet();
  let target = null, particle = null, current = null, radius, age;
  let closest = null, closestCell = null, closestTick = null;
  let contact = null, caught = null, consumedBy = null, amount = 0, bites = 0;
  let reason = null, steps = 0, end = null;

  function begin(entry, p, near) {
    if (expected && Object.keys(entry).some(k => expected[k] !== entry[k]))
      throw new Error(atSplit ? 'The opening particle changed between trials.' : 'The first eligible particle sighting changed between trials.');
    target = entry;
    particle = p;
    current = near;
    radius = p.radius;
    age = p.walkAge;
    return true;
  }
  if (atSplit) {
    const entry=openingFood(w,b);
    if (expected!==undefined && !!entry!==!!expected) throw new Error('The opening particle changed between trials.');
    if (entry) begin(entry,w.state.particles[entry.index],{cell:entry.cell,gap:entry.gap});
  }

  function sight(body, eye, p) {
    if (atSplit || body !== b || target || !p || seen.has(p) || !(p.life > 0) || p.isEaten) return false;
    seen.add(p);
    const near = nearest(w, b, p);
    if (!near || !(near.gap > 0)) return false;
    return begin(opening(w, b, eye, p, near),p,near);
  }

  // Closest signed edge gap AFTER the scan, at completed poses and the
  // actual first touch. Do not credit motion after contact or shrinkage
  // after eating. Re-evaluate the nearest live mouth as tissue changes.
  function measure(near) {
    if (near && contact === null && (closest === null || near.gap < closest)) {
      closest = near.gap;
      closestCell = near.cell;
      closestTick = w.tick;
    }
  }
  // The solver marks all retired particles eaten or out of life before
  // compacting the array. A different walk or reset age cannot be followed.
  const same = p => p === particle && p.walkKey === target.key && p.walkAge >= age;
  function touch(body, mouth, p) {
    if (body !== b || !p || contact !== null) return;
    if (!target) { seen.add(p); return; }
    if (!same(p)) return;
    measure(nearest(w, b, p, radius));
    contact = w.tick;
  }
  function bite(body, mouth, p, paid) {
    if (!p || !(paid > 0)) return;
    if (body === b) touch(body, mouth, p);
    if (!same(p)) return;
    if (body === b) {
      caught ??= w.tick;
      amount += paid;
      bites++;
    }
    // takeFood has already shrunk a partial share. Retain the new radius
    // for the next mouth in solver order, even if a neighbor took it.
    radius = p.radius;
    if (p.isEaten) consumedBy = body.id;
  }

  function sample(world = w, body = b) {
    if (world !== w || body !== b) throw new Error('The observed trial changed.');
    if (!target) {
      if (expected && w.tick >= expected.tick) throw new Error('Missing the matched particle sighting.');
      return;
    }
    if (reason) { current = null; return; }
    if (w.tick !== target.tick + steps) throw new Error('Sample each completed pursuit step once.');
    end = w.tick;
    steps++;
    const dead = w.living.get(b.id) !== b;
    const gone = !same(particle) || particle.isEaten || !(particle.life > 0);
    current = dead || gone ? null : nearest(w, b, particle);
    measure(current);
    age = particle.walkAge;
    if (dead || gone || (!atSplit && steps === PURSUIT_TICKS)) {
      reason = caught !== null ? 'ate' : consumedBy !== null ? 'taken' :
        gone ? 'gone' : dead ? 'death' : 'elapsed';
      particle = null;
    }
  }

  function summary() {
    if (!target) return null;
    const { tick:sight, eye, cell, gap } = target;
    return { target, sight:atSplit ? null : sight, eye, cell, gap, closest, closestCell, closestTick,
      // Keep signed overlap for diagnosis, but close at most the opening gap.
      closure:closest === null ? null : gap - Math.max(0,closest), contact, caught, amount, bites,
      consumedBy, end, steps, reason:reason ?? (caught === null ? 'censored' : 'ate') };
  }
  return { sight, contact:touch, bite, sample, summary, get target() { return target; },
    get particle() { return particle; }, get current() { return current; } };
}
