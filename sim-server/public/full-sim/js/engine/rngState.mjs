// Each world has its own random function. A module-wide spare lets one world's
// final neural action change the very first action of the next seeded world.
const gaussianSpares = new WeakMap();

/** A reusable source is starting a new, independent sequence. */
export function discardGaussianSpare(randomFn) {
  gaussianSpares.delete(randomFn);
}

/** Generate a Box–Muller pair and retain its second value for this source alone. */
export function sampleStandardNormal(randomFn) {
  const spare = gaussianSpares.get(randomFn);
  if (spare !== undefined) {
    gaussianSpares.delete(randomFn);
    return spare;
  }
  // Clamp the logarithm's lower bound so a zero draw remains finite.
  const radius = Math.sqrt(-2 * Math.log(Math.max(Number.EPSILON, randomFn())));
  const angle = 2 * Math.PI * randomFn();
  gaussianSpares.set(randomFn, radius * Math.sin(angle));
  return radius * Math.cos(angle);
}

/** Capture the generator and the pending normal draw together. */
export function captureRngSnapshot(randomFn) {
  if (!randomFn || typeof randomFn !== 'function') return null;

  const hasGetState = typeof randomFn.getState === 'function';
  if (!hasGetState) return null;

  return {
    type: 'stateful-rng',
    seed: typeof randomFn.getSeed === 'function' ? (randomFn.getSeed() >>> 0) : null,
    state: randomFn.getState() >>> 0,
    gaussianSpare: gaussianSpares.get(randomFn) ?? null
  };
}

// Older snapshots omitted the spare. Never keep a draw from the destination world.
export function applyRngSnapshot(randomFn, snapshot) {
  if (!randomFn || typeof randomFn !== 'function') return false;
  if (!snapshot || snapshot.type !== 'stateful-rng') return false;
  if (typeof randomFn.setState !== 'function') return false;

  randomFn.setState(snapshot.state >>> 0);
  if (Number.isFinite(snapshot.gaussianSpare)) gaussianSpares.set(randomFn, snapshot.gaussianSpare);
  else gaussianSpares.delete(randomFn);
  return true;
}
