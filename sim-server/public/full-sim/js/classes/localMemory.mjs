// Offsets in the organ's own sensory block. Eye-specific fields are silent
// on neural tissue. Never bind these rows to an adjacent organ's readings.
export const localFields = Object.freeze([0, 1, 2, 6, 7, 8, 9, 10, 14]);
const incoming = 2 + localFields.length;
// Each scalar owns a bias, self connection, local sensory weights, an
// incoming vector from the prior controller and an outgoing vector to it.
export const localWidth = (H) => incoming + 2 * H;

export function advanceLocal(local, input, prior, projection, update, supply) {
  if (supply) local.supply = supply;
  else if (local.supply) delete local.supply;
  const H = prior.length, outgoing = incoming + H;
  const before = local.prior = local.now;
  // History retains each observed vector until the end of the training window.
  const now = local.now = new Array(local.rows.length);
  for (let j = 0; j < local.rows.length; j++) {
    const { offset, theta } = local.rows[j];
    const previous = before[j] ?? 0;
    const gain = supply?.[j] ?? 1;
    if (!gain) {
      now[j] = previous;
      continue;
    }
    const rate = gain * update;
    let value = theta[0] + theta[1] * previous;
    for (let i = 0; i < localFields.length; i++) {
      value += theta[2 + i] * input[offset + localFields[i]];
    }
    for (let h = 0; h < H; h++) value += theta[incoming + h] * prior[h];
    const state = now[j] = (1 - rate) * previous + rate * Math.tanh(value);
    for (let h = 0; h < H; h++) projection[h] += theta[outgoing + h] * state * gain;
  }
}

// The caller has differentiated the core nonlinearity at this time step.
// Its derivative drives the local readout. The return path ends at the
// previous core state, so it must be accumulated before swapping time steps.
export function reverseLocal(local, step, g, start, delta, earlier, update) {
  const H = step.prior.length, outgoing = incoming + H, width = localWidth(H);
  const carry = start + local.rows.length * width;
  for (let j = 0; j < local.rows.length; j++) {
    const state = step.local?.[j];
    if (state == null) {
      // This tissue did not exist at the time. Even a zero input would
      // otherwise give spurious credit to the bias and incoming connections.
      g[carry + j] = 0;
      continue;
    }
    const { offset, theta } = local.rows[j];
    const previous = step.before?.[j] ?? 0;
    const row = start + j * width;
    const gain = step.supply?.[j] ?? 1;
    // A silent step passed memory through unchanged. The carry continues
    // to an earlier sample, with no synaptic credit for this step.
    if (!gain) continue;
    const rate = gain * update;
    let adjoint = g[carry + j];
    for (let h = 0; h < H; h++) {
      adjoint += g[delta + h] * theta[outgoing + h] * gain;
      g[row + outgoing + h] += g[delta + h] * state * gain;
    }
    const candidate = (state - (1 - rate) * previous) / rate;
    const d = rate * adjoint * Math.max(0, 1 - candidate * candidate);
    g[row] += d;
    g[row + 1] += d * previous;
    for (let i = 0; i < localFields.length; i++) {
      g[row + 2 + i] += d * step.state[offset + localFields[i]];
    }
    for (let h = 0; h < H; h++) {
      g[row + incoming + h] += d * step.prior[h];
      g[earlier + h] += d * theta[incoming + h];
    }
    g[carry + j] = (1 - rate) * adjoint + theta[1] * d;
  }
}

// Bound each recurrent destination jointly across both kinds of tissue.
// Sensory inputs and biases are outside the feedback loop.
export function projectLocal(local, H, weightsHH) {
  const outgoing = incoming + H;
  for (const { theta } of local.rows) {
    let sum = Math.abs(theta[1]);
    for (let h = 0; h < H; h++) sum += Math.abs(theta[incoming + h]);
    if (sum > 0.98) {
      const scale = 0.98 / sum;
      theta[1] *= scale;
      for (let h = 0; h < H; h++) theta[incoming + h] *= scale;
    }
  }
  for (let h = 0; h < H; h++) {
    const row = weightsHH[h];
    let sum = 0;
    for (let k = 0; k < H; k++) sum += Math.abs(row[k]);
    for (const { theta } of local.rows) sum += Math.abs(theta[outgoing + h]);
    if (sum > 0.98) {
      const scale = 0.98 / sum;
      for (let k = 0; k < H; k++) row[k] *= scale;
      for (const { theta } of local.rows) theta[outgoing + h] *= scale;
    }
  }
}
