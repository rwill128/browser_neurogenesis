// A second online regression on the residual of the history-only model.
// No preferred sign, target identity, payment or motor signal enters the fit.
// Near misses can train it down. A full reserve gives little information.
export const initialFringe = reach => ({ reach, gain:0, information:1, samples:0, error2:0 });

// Use the whole range for motor input. The forecast has a narrower
// receptive field, centered on full deflection at the mouth surface.
export const fringeFeature = signal => signal ** 8;
export const predictFringe = (f, before, room, signal) =>
  signal === 0 ? before : Math.min(room, before + f.gain * fringeFeature(signal));

export function fitFringe(f, signal, room, error) {
  if (!(signal > 0)) return;
  const x = fringeFeature(signal), confidence = Math.min(1, room / 32);
  f.information = Math.min(10, f.information + confidence*x*x);
  const update = confidence * x * Math.max(-100, Math.min(100, error)) / f.information;
  f.gain = Math.max(-128, Math.min(128, f.gain + update));
}

// The extra receipt is for inspection only. A remap can change the active
// mouths before settlement, so freeze the strongest signal at issuance.
// Mouths can also graze and open seeds. Neither source is a suspended
// particle that could explain a positive fringe observation.
export const looseIntake = b => (b.energyGainedFromEating ?? 0) -
  (b.observation?.seedIntake ?? 0) - (b.nectarEaten ?? 0);
export function issueFringe(e, body, signal) {
  const f = e.fringe ??= initialFringe(body.surfaceGenes.fringe);
  f.reach = body.surfaceGenes.fringe;
  f.pending = signal;
  f.ordinary = e.pending;
  f.opening = signal > 0 ? looseIntake(body) : 0;
  e.pending = predictFringe(f, f.ordinary, e.room, signal);
}

export function settleFringe(e, reward, body) {
  const f = e.fringe;
  f.signal = f.pending;
  f.before = f.ordinary;
  f.error2 += (reward - f.before) ** 2;
  if (f.signal > 0) {
    f.samples++;
    fitFringe(f, f.signal, e.room, reward - e.last);
    f.recent = { at:e.count, signal:f.signal, before:f.before, predicted:e.last, reward,
      paid:Math.max(0, looseIntake(body) - f.opening) };
  }
}

const unit = n => Number.isFinite(n) && n >= 0 && n <= 1;
export function validFringe(e, pending, reward) {
  const f = e.fringe;
  if (!f || !unit(f.reach) || !Number.isFinite(f.gain) || Math.abs(f.gain) > 128 ||
      !Number.isFinite(f.information) || f.information < 1 || f.information > 10 ||
      !Number.isSafeInteger(f.samples) || f.samples < 0 || f.samples > e.count ||
      !Number.isFinite(f.error2) || f.error2 < 0) return false;
  if (pending) {
    if (!unit(f.pending) || !Number.isFinite(f.ordinary) || f.ordinary > e.room ||
        !Number.isFinite(f.opening) || (f.pending === 0 && f.opening !== 0)) return false;
    const expected = predictFringe(f, f.ordinary, e.room, f.pending);
    if (Math.abs(e.pending-expected) > 16*Number.EPSILON*Math.max(1, Math.abs(f.ordinary), Math.abs(f.gain))) return false;
  } else if (f.pending !== undefined || f.ordinary !== undefined || f.opening !== undefined) return false;
  if (e.count === 0) {
    if (f.signal !== undefined || f.before !== undefined || f.error2 !== 0) return false;
  } else if (!unit(f.signal) || !Number.isFinite(f.before) || f.error2 < (reward-f.before)**2 ||
      Math.abs(e.last-f.before) > 128 + 1e-10 || (!f.signal && e.last !== f.before)) return false;
  const r = f.recent;
  if (!f.samples) return !f.signal && f.gain === 0 && f.information === 1 && r === undefined && f.error2 === e.error2;
  return r && Number.isSafeInteger(r.at) && r.at >= f.samples && r.at <= e.count &&
    unit(r.signal) && r.signal > 0 && [r.before,r.predicted,r.reward,r.paid,r.weighted].every(Number.isFinite) &&
    r.paid >= 0 && Math.abs(r.predicted-r.before) <= 128 + 1e-10 &&
    (r.at === e.count ? r.signal === f.signal && r.predicted === e.last && r.before === f.before &&
      r.reward === reward : f.signal === 0);
}
