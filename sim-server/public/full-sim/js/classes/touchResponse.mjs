import { NodeType as N } from './constants.js';

// A point can inherit the body's response, weaken it, or reverse it.
// Bias is silent away from contact. A zero bias preserves even signed zero.
export const TOUCH_RULES = 168;

export function expressedTouch(base, bias = 0) {
  // A full bias spans both ends of the signed input. Saturate only at
  // the boundaries so small opposite changes have equal size inside.
  return bias ? Math.max(-1, Math.min(1, base + 2 * bias)) : base;
}

// One draw per site before growth, including sites with no current motor.
export function mutateTouchBias(body, rate, draw) {
  if (!(rate > 0) || !body.blueprintPoints?.length) return;
  for (const [i, site] of body.blueprintPoints.entries()) {
    if (draw() >= rate / 3) continue;
    const delta = (2 * draw() - 1) * (draw() < .1 ? 1 : .24);
    site.touchBias = Math.max(-1, Math.min(1, site.touchBias + delta));
    body.massPoints[i].touchBias = site.touchBias;
  }
}

// Match living motors of the same kind. This describes physiology only.
// Only a fresh sample during contact uses the local touch term.
export function oppositeMotors(body) {
  if (!body.motionGene) return false;
  const base = 2 * body.motionGene.touch - 1;
  let jet = 0, swimmer = 0, foot = 0;
  for (const p of body.massPoints) {
    if (p.detached || (p.nodeType !== N.SWIMMER && p.nodeType !== N.JET && p.nodeType !== N.FOOT)) continue;
    const touch = expressedTouch(base, p.touchBias);
    if (!touch) continue;
    if (p.nodeType === N.JET) {
      if (touch * jet < 0) return true;
      jet = touch;
    } else if (p.nodeType === N.FOOT) {
      if (touch * foot < 0) return true;
      foot = touch;
    } else {
      if (touch * swimmer < 0) return true;
      swimmer = touch;
    }
  }
  return false;
}

// Observer only. A physical point can change its index. A replacement in
// that index must never inherit the last command. No state enters the save,
// the controller, or the genome. A recording stores its own detached copy.
const samples = new WeakMap();
export const lastTouch = point => samples.get(point);

export function noteTouch(point, tick, other, base, touch, command) {
  let sample = samples.get(point);
  if (!sample) samples.set(point, sample = {});
  sample.tick = tick;
  sample.other = other;
  sample.base = base;
  sample.touch = touch;
  sample.command = command;
  sample.reference = touch === base ? command : Math.max(0, Math.tanh(other + base));
  sample.without = !touch ? command : Math.max(0, Math.tanh(other));
}
