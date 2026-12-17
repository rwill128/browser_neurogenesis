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
  for (const p of body.blueprintPoints) {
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
