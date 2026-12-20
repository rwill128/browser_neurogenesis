// Offline intervention on a dedicated world at a completed tick. Apply once
// to each independently restored opening, never as a recurring force.
//
// One orthogonal pair of periodic shears, sampled at cell centers. The x
// kick depends only on y and vice versa, so each has zero divergence even
// under the solver's centered difference. No mean translation, animal,
// food or seed enters the wave. Float32 addition introduces roundoff.
//
// In world units/s the nominal vector RMS is 10 (peak <= 10 sqrt(2)).
// For scale, native 8x Archipelago R131 seed 9533 at tick 3000 had water
// RMS 46.27. This fixed absolute dose does not adapt to the world or its
// inhabitants. RMS refers to water, before drag, diffusion or entrainment.
export async function currentPulse(w, { sign = 1, amplitude = 1 } = {}) {
  if ((sign !== 1 && sign !== -1) || !(amplitude > 0 && Number.isFinite(amplitude)))
    throw new RangeError('Use sign +1 or -1 and a positive amplitude multiplier.');
  const f = w.fluid, solver = f.solver;
  const { Vx, Vy, size: n, referenceSize: period, maxVelComponent: limit } = f;
  if (!f.periodic || !Number.isInteger(period) || period < 4 || period % 2 || n % period)
    throw new Error('The pulse requires a periodic whole-basin grid.');
  await f.settled();
  if (f.solver !== solver) throw new Error('Lost water solver before pulse.');

  // Velocity units are referenceSize cells/s, with rectangular cells.
  // The spatial wavelengths are one basin (600 x 440), at every scale.
  const sx = f.scaleX * period, sy = f.scaleY * period;
  const dx = new Float64Array(period), dy = new Float64Array(period);
  for (let i = 0; i < period / 2; i++) {
    const a = 2 * Math.PI * (i + .5) / period;
    dx[i] = sign * 10 * amplitude * Math.sin(a) / sx;
    dy[i] = sign * 10 * amplitude * Math.cos(a) / sy;
    dx[i + period / 2] = -dx[i];
    dy[i + period / 2] = -dy[i];
  }
  // Refuse both signs before making any change if either would clip.
  // Pointwise clipping would make the wave locally compressible.
  let before = 0, after = 0, added = 0;
  for (let y = 0, k = 0; y < n; y++) {
    const u = Math.abs(dx[y % period]);
    for (let x = 0; x < n; x++, k++) {
      if (!(Math.abs(Vx[k]) + u <= limit && Math.abs(Vy[k]) + Math.abs(dy[x % period]) <= limit))
        throw new RangeError('Pulse exceeds the water component limit.');
    }
  }
  for (let y = 0, k = 0; y < n; y++) {
    for (let x = 0; x < n; x++, k++) {
      const u = Vx[k], v = Vy[k];
      Vx[k] += dx[y % period];
      Vy[k] += dy[x % period];
      before += (u * sx) ** 2 + (v * sy) ** 2;
      after += (Vx[k] * sx) ** 2 + (Vy[k] * sy) ** 2;
      added += ((Vx[k] - u) * sx) ** 2 + ((Vy[k] - v) * sy) ** 2;
    }
  }
  if (solver) {
    // The checkpoint upload refreshes the resident planes from the host.
    // No new deposits. Leave the pending next-step inputs exactly intact.
    f.restoreInputs(new Float32Array());
    await solver.device.queue.onSubmittedWorkDone();
    await f.settled();
    if (f.solver !== solver) throw new Error('Lost water solver during pulse.');
  }
  const rms = power => Math.sqrt(power / (n * n));
  return { sign, amplitude, periodX: sx, periodY: sy, beforeRms: rms(before),
    pulseRms: rms(added), afterRms: rms(after) };
}
