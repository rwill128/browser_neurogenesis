import { NodeType as N } from './constants.js';
import { ORGAN_INPUTS } from './organSenses.mjs';
import { localPower, POWER_RULES } from './tissuePower.mjs';

// Cutting neural output also cancels a held command. The receptor's
// mechanical latch, actuator clocks and passive spring relaxation persist.
// Do not sample an extra action or charge for an effort no longer made.
export function interruptCommands(body) {
  for (const p of body.massPoints) {
    p.currentExertionLevel = 0;
    if (p.swimmerActuation) p.swimmerActuation.magnitude = 0;
    if (p.jetData) p.jetData.currentMagnitude = 0;
  }
  for (const s of body.muscles ?? []) {
    s.excitation = 0;
    s.__actuationEvaluatedThisTick = false;
  }
}

// Each adaptive neuron supplies two of the four recurrent units. Extra
// neurons share the same pairs in turn. A silent first neuron must never
// make the second one's learned weights move into its slots.
export function circuitSupply(body) {
  let a = 0, b = 0, n = 0;
  for (const p of body.massPoints) {
    if (p.nodeType !== N.NEURON || p.detached) continue;
    if (n++ % 2) b += localPower(p);
    else a += localPower(p);
  }
  if (a+b === n) return;
  const first = a / Math.ceil(n/2), second = n > 1 ? b / Math.floor(n/2) : first;
  return { first, second, common: (first+second)/2 };
}

// Peripheral neurons in the full controller own rows addressed by a
// physical cell's organ input offset. Keep those gains with the sampled
// step so differentiation never uses a later posture or recovery.
export function peripheralSupply(body, nd) {
  const points = body?.massPoints;
  if (!points?.length) return;
  const start = nd.inputVectorSize - points.length * ORGAN_INPUTS;
  const rows = nd.localMemory.rows;
  let gains;
  for (let j=0; j<rows.length; j++) {
    const p = points[(rows[j].offset - start) / ORGAN_INPUTS];
    if (p && localPower(p) < 1) (gains ??= Array(rows.length).fill(1))[j] = localPower(p);
  }
  return gains;
}

export function validNeuralSupply(nd, rules = POWER_RULES) {
  if (!nd) return true;
  const n = nd.localMemory?.rows?.length;
  function valid(gains) {
    return gains === undefined || (rules >= POWER_RULES && n > 0 &&
      Array.isArray(gains) && gains.length === n &&
      gains.every(x => Number.isFinite(x) && x >= 0 && x <= 1));
  }
  const steps = nd.experienceBuffer ?? [];
  return valid(nd.localMemory?.supply) && Array.isArray(steps) && steps.every(step => step && valid(step.supply));
}
