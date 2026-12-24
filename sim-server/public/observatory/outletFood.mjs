import { NodeType as N } from '../full-sim/js/classes/constants.js';
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { openingFood } from './bearingPursuit.mjs';
import { mouthRadius } from './encounters.mjs';

// Compare the same opportunity at the split, before the first impulse.
// Within a world follow the two objects, never their mutable array slots.
export function outletFood(w, b, expected) {
  const target = openingFood(w, b, 48);
  if (expected !== undefined && expected !== target &&
      (!target || !expected || Object.keys(expected).length !== Object.keys(target).length ||
       Object.keys(target).some(k => !Object.hasOwn(expected, k) || expected[k] !== target[k])))
    throw new Error('The opening food target changed between trials.');
  if (!target) return { target, feeding() {}, bite() {}, sample: () => null };

  const mouth = b.massPoints[target.cell - 1];
  let { index, age } = target;
  const grain = w.state.particles[index];
  let tick = w.tick, done = false, row = null, others;

  function sameWalk() {
    return grain.walkKey === target.key && grain.walkAge >= age && grain.lifeDecay === target.decay;
  }

  function present() {
    if (done || grain.isEaten || !(grain.life > 0) || !sameWalk() ||
        mouth.detached || mouth.nodeType !== N.EATER || w.living.get(b.id) !== b) return false;
    const particles = w.state.particles;
    if (particles[index] !== grain) index = particles.indexOf(grain);
    return index >= 0 && b.massPoints.includes(mouth);
  }

  // The feeding pass precedes withdrawal, tissue shedding and subsequent
  // contact corrections. Copy the pose now even if this is its last tick.
  function feeding(body) {
    if (body !== b || done) return;
    if (!present()) { done = true; return; }
    const { x, y } = mouth.pos, { x:fx, y:fy } = grain.pos;
    const radius = mouthRadius(w,b,mouth), foodRadius = grain.radius;
    const gap = Math.hypot(wrapDelta(x - fx, w.width), wrapDelta(y - fy, w.height)) - radius - foodRadius;
    row = { x, y, radius, fx, fy, foodRadius, cell:b.massPoints.indexOf(mouth) + 1, gap, paid:0 };
  }

  // Forward bites by all consumers. The final payment can already have
  // set isEaten. A different mouth may have taken a share before our scan.
  function bite(body, point, particle, amount) {
    if (done || particle !== grain || !(amount > 0) || !sameWalk()) return;
    if (body === b && point === mouth) {
      if (!row) throw new Error('Missing the mouth pose before feeding.');
      row.paid += amount;
    } else {
      (others ??= []).push({ id:body.id, cell:body.massPoints.indexOf(point) + 1, paid:amount });
    }
  }

  function sample() {
    if (w.tick !== tick) throw new Error('Sample each completed outlet step once.');
    if (tick++ === target.tick) feeding(b);
    const record = row;
    if (record && others) record.others = others;
    row = null;
    others = undefined;
    done = !present();
    age = grain.walkAge;
    return record;
  }

  return { target, feeding, bite, sample };
}
