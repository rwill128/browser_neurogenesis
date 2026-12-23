import { expressOrgan, rowOf } from './organPattern.mjs';
import { EyeTargetType, NodeType } from '../classes/constants.js';

// Unbiased integer mutation. Even a perturbation smaller than one tick has
// a chance of moving the inherited value. The biological bounds still apply.
export function roundCooldown(value, random = Math.random) {
  const bounded = Math.max(50, Math.min(value, 20000));
  const lower = Math.floor(bounded);
  return bounded === lower ? lower : lower + Number(random() < bounded - lower);
}

// These are independent properties of the inherited organ, with no fitness,
// population or behavioral condition. Mutate only the child's private copy.
// The usual structural viability check may still reject the whole change.
export function varyOrganGenes(body, config, random = Math.random) {
  const rate = config.GLOBAL_MUTATION_RATE_MODIFIER;
  if (!(rate > 0)) return;
  const grip = rate * config.GRABBER_GENE_MUTATION_CHANCE;
  const targeting = rate * config.EYE_TARGET_TYPE_MUTATION_CHANCE;
  const resize = rate * config.MUTATION_CHANCE_BOOL;
  const repeated = [];
  for (const p of body.blueprintPoints) {
    if (p.organRepeat) {
      const source = repeated[rowOf(p)] ??= p;
      if (source !== p) {
        expressOrgan(p, source);
        continue;
      }
    }
    if (random() < grip) {
      p.canBeGrabber = !p.canBeGrabber;
      body._bumpMutationStat('gripCapability');
    }
    if (p.nodeType === NodeType.EYE && random() < targeting) {
      p.eyeTargetType = p.eyeTargetType === EyeTargetType.FOREIGN_BODY_POINT
        ? EyeTargetType.PARTICLE : EyeTargetType.FOREIGN_BODY_POINT;
      body._bumpMutationStat('eyeTargetType');
    }
    const neural = p.neuronDataBlueprint;
    if (p.nodeType === NodeType.NEURON && neural && random() < resize) {
      const n = neural.hiddenLayerSize + (random() < 0.5 ? -1 : 1);
      if (n >= config.DEFAULT_HIDDEN_LAYER_SIZE_MIN && n <= config.DEFAULT_HIDDEN_LAYER_SIZE_MAX) {
        neural.hiddenLayerSize = n;
        body._bumpMutationStat('hiddenLayerSize');
      }
    }
  }
}

// Founder masses range from 0.38 to 0.70. Round the sum once, after
// subdivision or fusion, to keep floating point residue out of whole ticks.
const FRAME_UNIT = 540_000_000;
export const LIFE_RULES = 96;

// A shared maturation period, followed by the existing cost of additional
// tissue. Lengthening the first part leaves the marginal cost of each extra
// unit intact, including buds that have not reached their full mass.
const extraMaturation = gene => 3 * gene;

// Preserve the integrated release hazard of a full pollen window at fixed
// anatomy. In small bodies the new base occupies more of that window.
export function pollenRateScale(body) {
  return 1 - extraMaturation(body.reproductionCooldownGene) / body.effectiveReproductionCooldown;
}

export function reproductionWait(gene, points, rules) {
  if (!(rules >= 54)) return Math.floor(gene * (1 + 0.2 * Math.max(0, points.length - 1)));
  let frameMass = 0, grown = 0;
  for (const p of points) {
    const origin = p.policyOrigin;
    if (origin?.startsWith('dev/') || origin?.startsWith('grown/')) grown++;
    else frameMass += p.mass;
  }
  // An attached bud adds one unit even before it reaches full mass.
  // A surviving frame takes at least one unit. Once it is gone only
  // living replacements count. Shedding alone does not reset the clock.
  const frame = grown === points.length ? 0 : Math.max(FRAME_UNIT, Math.round(frameMass * 1e9));
  const excess = Math.max(0, frame + (grown - 1) * FRAME_UNIT);
  const wait = gene + Math.floor((gene * excess) / (5 * FRAME_UNIT));
  return rules >= LIFE_RULES ? wait + extraMaturation(gene) : wait;
}
