import { shiftConnection } from './inheritedWeight.mjs';

// A Gaussian command has two rows, mean and log standard deviation.
// Use the same chance for every matched pair regardless of organ, role,
// activity or prior success. The address within a row also includes its bias.
export function varyMotorReadouts(nd, parent, matches, config, draw) {
  const chance = config.MUTATION_CHANCE_BOOL * config.GLOBAL_MUTATION_RATE_MODIFIER;
  const step = config.MUTATION_RATE_PERCENT;
  if (!(chance > 0 && step > 0)) return 0;
  const width = Math.min(nd.biasesH.length, parent.biasesH.length);
  const source = parent.policyLayout.outputs;
  const innate = nd.innatePolicy;
  const delta = () => (draw() < 0.5 ? -step : step);
  let changes = 0;
  for (let i = 0; i < matches.length; i += 2) {
    const from = matches[i];
    if (from == null || from & 1 || matches[i + 1] !== from + 1 || draw() >= chance) continue;
    const row = i + Number(draw() >= 0.5);
    const col = Math.floor(draw() * (width + 1));
    changes +=
      col === width
        ? shiftConnection(innate.biasesO, row, nd.biasesO, row, delta())
        : shiftConnection(innate.weightsHO[row], col, nd.weightsHO[row], col, delta());
  }

  // A motor can first appear much later. Mutate the embryo's own
  // interleaved [innate, live] copies once, before it starts growing.
  const pending = nd.pendingGrowth;
  if (pending?.outputs.size) {
    for (let i = 0; i < source.length; i += 2) {
      const mean = pending.outputs.get(source[i]);
      const scale = pending.outputs.get(source[i + 1]);
      if (!mean || !scale || draw() >= chance) continue;
      const row = draw() < 0.5 ? mean : scale;
      const col = 2 * Math.floor(draw() * (pending.width + 1));
      changes += shiftConnection(row, col, row, col + 1, delta());
    }
  }
  return changes;
}
