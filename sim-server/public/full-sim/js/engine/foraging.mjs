import { expressOrgan, rowOf } from './organPattern.mjs';
import { NodeType, MovementType } from '../classes/constants.js';
import { growthNodeTypes } from '../classes/growthPairs.mjs';
import config from '../config.js';

/**
 * Reflexes for uninnervated swimmers. Stroke direction comes from the physical
 * tail-to-centroid axis, overridden by a working eye. The normal fluid coupling
 * applies equal-direction propulsion and opposing feedback to the water.
 */
export function forage(body) {
  const eye = body.primaryEyePoint;
  const center = body.getAveragePosition();
  const phase =
    ((body.absoluteAgeTicks + body.defaultActivationPhaseOffset) * 2 * Math.PI) /
    Math.max(18, body.defaultActivationPeriod);
  const beat = 0.62 + 0.38 * Math.sin(phase);
  const drive = Math.min(1, 0.38 + body.defaultActivationLevel * 0.8);
  for (const p of body.massPoints) {
    if (p.nodeType !== NodeType.SWIMMER && p.nodeType !== NodeType.PREDATOR && p.nodeType !== NodeType.EATER)
      continue;
    // Use the same inherited activation costs and scheduling as the neural path.
    if (!body._shouldEvaluatePointActuation(p, 'node')) continue;
    if (p.nodeType === NodeType.PREDATOR || p.nodeType === NodeType.EATER) {
      p.currentExertionLevel = drive * (0.7 + 0.3 * beat);
    }
    if (p.nodeType !== NodeType.SWIMMER) continue;
    const heading = eye?.seesTarget
      ? eye.nearestTargetDirection
      : Math.atan2(center.y - p.pos.y, center.x - p.pos.x) + 0.32 * Math.cos(phase);
    p.currentExertionLevel = drive * beat;
    p.swimmerActuation.angle = heading;
    p.swimmerActuation.magnitude = p.currentExertionLevel * (11 + 3 * body.motorImpulseMagnitudeCap);
  }
}

/**
 * Vary a functional gene or shed a terminal cell. The caller subsequently
 * validates the complete blueprint under the current world's rules.
 */
export function varyAnatomy(body, rate, allowLeaves = false) {
  const points = body.blueprintPoints;
  const links = body.blueprintSprings;
  if (Math.random() < Math.min(0.8, rate * 0.35)) {
    const p = points[Math.floor(Math.random() * points.length)];
    const types = growthNodeTypes(config).filter((type) => type !== p.nodeType);
    p.nodeType = types[Math.floor(Math.random() * types.length)];
    if (p.nodeType === NodeType.FOOT) p.movementType = MovementType.NEUTRAL;
    p.neuronDataBlueprint = p.nodeType === NodeType.NEURON ? { hiddenLayerSize: 8 } : null;
    if (p.organRepeat) {
      for (const other of points) {
        if (other !== p && other.organRepeat && rowOf(other) === rowOf(p)) expressOrgan(other, p);
      }
    }
    body._bumpMutationStat('functionalChange');
  }
  if (points.length <= 3 || Math.random() >= rate * 0.18) return;
  // A single tether or a triangle with an intact opposite edge can
  // be pruned without disconnecting the rest of the organism.
  const index = Math.floor(Math.random() * points.length);
  const incident = (e) => e.p1Index === index || e.p2Index === index;
  const adjacent = links.filter(incident).map((e) => (e.p1Index === index ? e.p2Index : e.p1Index));
  const triangle = adjacent.length === 2 &&
    links.some((e) => adjacent.includes(e.p1Index) && adjacent.includes(e.p2Index));
  if (!triangle && !(allowLeaves && adjacent.length === 1)) return;
  points.splice(index, 1);
  body.blueprintSprings = links.filter((e) => !incident(e));
  for (const e of body.blueprintSprings) {
    if (e.p1Index > index) e.p1Index--;
    if (e.p2Index > index) e.p2Index--;
  }
  body._bumpMutationStat('tipLoss');
}
