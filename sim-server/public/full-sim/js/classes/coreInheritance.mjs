import { coreColumns } from './temporal.mjs';
import { shiftConnection } from './inheritedWeight.mjs';
import { localWidth } from './localMemory.mjs';

// Use donor order, regardless of the order in which the embryo expressed
// the organs. Each entry targets one unambiguous column in the child,
// or a private interleaved row reserved for that exact tissue at growth.
function inheritedInputs(nd, parent, matches) {
  const layout = parent.policyLayout;
  const active = new Array(layout.inputs.length);
  for (let i = 0; i < matches.length; i++) {
    const j = matches[i];
    if (j != null) active[j] = active[j] === undefined ? i : -1;
  }
  const targets = [];
  for (const j of coreColumns(layout)) {
    if (active[j] >= 0) targets.push(active[j]);
    else if (active[j] === undefined) {
      const pending = nd.pendingGrowth?.inputs.get(layout.inputs[j]);
      if (pending) targets.push(pending);
    }
  }
  return targets;
}

// Apply the same joint bound as tissue formation. Reject a proposal that
// would force any other link to change, including a local neuron's output.
function fitsFeedback(nd, h, column, step) {
  const live = nd.weightsHH[h],
    base = nd.innatePolicy.weightsHH[h];
  let total = 0;
  for (let j = 0; j < live.length; j++) {
    const delta = j === column ? step : 0;
    total += Math.max(Math.abs(live[j] + delta), Math.abs(base[j] + delta));
  }
  if (nd.localMemory) {
    const i = localWidth(live.length) - live.length + h;
    for (const { theta, innate } of nd.localMemory.rows)
      total += Math.max(Math.abs(theta[i]), Math.abs(innate[i]));
  }
  return total <= 0.98;
}

// At most one incoming connection per shared unit at conception. Sample
// uniformly from the matching physical inputs, bias and recurrent links.
// Neither current activity nor the behavior of a motor affects the draw.
export function varyCoreInputs(nd, parent, matches, config, draw, record) {
  const chance = config.MUTATION_CHANCE_BOOL * config.GLOBAL_MUTATION_RATE_MODIFIER;
  const step = config.MUTATION_RATE_PERCENT;
  if (!(chance > 0 && step > 0)) return;
  const width = Math.min(nd.biasesH.length, parent.biasesH.length);
  const feedback = parent.weightsHH && parent.innatePolicy.weightsHH ? width : 0;
  const innate = nd.innatePolicy;
  let targets;
  for (let h = 0; h < width; h++) {
    if (draw() >= chance) continue;
    targets ??= inheritedInputs(nd, parent, matches);
    const index = Math.floor(draw() * (targets.length + 1 + feedback));
    const delta = draw() < 0.5 ? -step : step;
    if (index < targets.length) {
      const target = targets[index];
      if (typeof target === 'number') {
        if (shiftConnection(innate.weightsIH[h], target, nd.weightsIH[h], target, delta))
          record('sensoryInput');
      } else if (shiftConnection(target, 2 * h, target, 2 * h + 1, delta)) record('deferredInput');
    } else if (index === targets.length) {
      if (shiftConnection(innate.biasesH, h, nd.biasesH, h, delta)) record('coreBias');
    } else {
      const column = index - targets.length - 1;
      if (
        fitsFeedback(nd, h, column, delta) &&
        shiftConnection(innate.weightsHH[h], column, nd.weightsHH[h], column, delta)
      )
        record('recurrentInput');
    }
  }
}
