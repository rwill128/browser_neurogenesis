// The liquid stock already circulates over the live springs. A bite
// withdraws from the struck cell. Freeze its consequence at the next
// tick boundary so even reciprocal strikes get the same opening pose.
export const POWER_RULES = 150;
export const localPower = p => p.localPower ?? 1;

function reference(body) {
  let peak = 0;
  for (const p of body.massPoints) {
    if (p.localReserve > peak && !p.detached) peak = p.localReserve;
  }
  // Hunger reduces all reserves together. It must not cause a delayed
  // shutdown throughout an otherwise equilibrated mesh. Only a one-cell
  // animal lacks a neighbor to compare with. Use the same capacity-based
  // reference for that animal before and after the first withdrawal.
  return body.massPoints.length === 1 ? .1 * (body.currentMaxEnergy || 0) : peak;
}

export function powerFraction(reserve, ref) {
  // Bodies with no withdrawals have no local deficit. A newly attached
  // point joins the circulation calculation at the next contact pass.
  if (reserve === undefined) return 1;
  if (reserve <= .2*ref) return 0;
  if (reserve >= .7*ref) return 1;
  const t = (reserve / ref - .2) * 2;
  return t*t*(3 - 2*t);
}

function available(body, p) {
  return p.localReserve ?? (body.massPoints.length === 1 ? body.creatureEnergy : undefined);
}

export function prepareTissuePower(body) {
  const ref = reference(body);
  for (const p of body.massPoints) {
    const power = powerFraction(available(body,p), ref);
    // The passive latch costs nothing to maintain. Complete local failure
    // releases it, including during a long controller cooldown. A fresh
    // close command is needed once supply returns.
    if (!power && p.canBeGrabber && p.isGrabbing) p.isGrabbing = false;
    // A transient derived from saved reserves, never a second energy
    // store. Keep it out of archives, blueprints and inherited traits.
    if (p.localPower !== undefined) p.localPower = power;
    else if (power < 1) Object.defineProperty(p, 'localPower', {
      value: power, writable: true, configurable: true,
    });
  }
}

// The finished frame shows readiness for the next action, including
// damage sustained after the last motor evaluation.
export function inspectPower(body, rules) {
  if (!(rules >= POWER_RULES)) return;
  const ref = reference(body);
  const cells = body.massPoints;
  let levels;
  for (let i=0; i<cells.length; i++) {
    const power = powerFraction(available(body,cells[i]), ref);
    if (power < 1) (levels ??= Array(cells.length).fill(1))[i] = power;
  }
  return levels;
}
