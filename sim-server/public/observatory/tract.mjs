import { JAW_FIELDS } from '../full-sim/js/classes/jawGenes.mjs';
import { MOTOR_GAIN_FIELDS, reconcileTract } from '../full-sim/js/engine/organPattern.mjs';
import { RESPONSE_FIELDS } from '../full-sim/js/classes/membraneResponse.mjs';
import { MovementType, NodeType } from '../full-sim/js/classes/constants.js';
import { CLASP_FIELDS } from '../full-sim/js/classes/claspGenes.mjs';

const inherited = /^locus\/(0|[1-9]\d*)\/(0|[1-9]\d*)$/;
const continuation = 0.75;

// A missing or duplicated label cannot establish a unique homology.
function index(points) {
  const byLocus = new Map();
  for (let i = 0; i < points.length; i++) {
    const key = points[i].policyLocus;
    if (typeof key === 'string' && inherited.test(key)) byLocus.set(key, byLocus.has(key) ? -1 : i);
  }
  return byLocus;
}

// Number the shared loci in a stable order. A spring can carry the
// tract only when the same two loci are joined in both parental plans.
function adjacency(frame, donor, labels) {
  const n = labels.length,
    rank = new Map(labels.map((key, i) => [key, i]));
  const graph = labels.map(() => []),
    edges = new Set();
  function edge(plan, spring) {
    const a = rank.get(plan.blueprintPoints[spring.p1Index]?.policyLocus);
    const b = rank.get(plan.blueprintPoints[spring.p2Index]?.policyLocus);
    if (a == null || b == null || a === b) return -1;
    return Math.min(a, b) * n + Math.max(a, b);
  }
  for (const spring of donor.blueprintSprings) {
    const key = edge(donor, spring);
    if (key >= 0) edges.add(key);
  }
  for (const spring of frame.blueprintSprings) {
    const key = edge(frame, spring);
    if (!edges.delete(key)) continue;
    const a = Math.floor(key / n),
      b = key % n;
    graph[a].push(b);
    graph[b].push(a);
  }
  for (const row of graph) row.sort((a, b) => a - b);
  return graph;
}

// Keep the frame's position, mass, radius, bending and material identity.
// Copy only germline organ fields, including the latent target in founders.
// Missing optional fields still take the ordinary constructor defaults.
function copyOrgan(base, source) {
  const point = { ...base, nodeType: source.nodeType };
  if (point.nodeType === NodeType.SWIMMER) point.movementType = MovementType.NEUTRAL;
  for (const key of ['canBeGrabber', 'eyeTargetType', 'activationIntervalGene', 'predatorRadiusGene',
    'fangAngle', 'thorn', 'venom', 'fangBias', ...MOTOR_GAIN_FIELDS, 'spareKin', ...JAW_FIELDS, ...CLASP_FIELDS, ...RESPONSE_FIELDS,
    'renewalBias', 'touchBias', 'coatTarget', 'dyeAffinity']) {
    if (Object.hasOwn(source, key)) point[key] = source[key];
    else delete point[key];
  }
  if (base.flexGene && source.flexGene) point.flexGene = { ...source.flexGene };
  if (Object.hasOwn(source, 'dyeColor')) point.dyeColor = source.dyeColor?.slice();
  else delete point.dyeColor;
  if (Object.hasOwn(source, 'neuronDataBlueprint')) {
    const gene = source.neuronDataBlueprint;
    point.neuronDataBlueprint = gene ? { hiddenLayerSize: gene.hiddenLayerSize } : gene;
  } else delete point.neuronDataBlueprint;
  return point;
}

// The intermediate plan is copy-on-write. SoftBody privately clones every
// point before mutation. The caller records surviving loci after mutation.
export function copyTract(frame, donor, draw) {
  const left = index(frame.blueprintPoints),
    right = index(donor.blueprintPoints);
  const labels = [],
    loci = [];
  for (const [label, i] of left) if (i >= 0 && right.get(label) >= 0) labels.push(label);

  // P(length >= k) = continuation ** k, including a possible empty tract.
  // A disconnected component can stop it earlier. No retries or preference
  // for a different allele, a particular organ, or a nonempty result.
  const u = labels.length ? draw() : 1;
  let length = 0;
  for (let p = continuation; length < labels.length && u < p; p *= continuation) length++;
  if (!length) return { blueprintPoints: frame.blueprintPoints, loci };

  labels.sort();
  const graph = length > 1 ? adjacency(frame, donor, labels) : null;
  const frontier = [Math.floor(draw() * labels.length)],
    offered = new Uint8Array(labels.length);
  offered[frontier[0]] = 1;
  const blueprintPoints = frame.blueprintPoints.slice();
  while (frontier.length) {
    // Sample boundary cells uniformly. Several springs to one neighboring
    // cell still give it only one entry on the frontier.
    const j = frontier.length === 1 ? 0 : Math.floor(draw() * frontier.length);
    const i = frontier[j],
      label = labels[i],
      base = left.get(label);
    frontier[j] = frontier[frontier.length - 1];
    frontier.pop();
    blueprintPoints[base] = copyOrgan(blueprintPoints[base], donor.blueprintPoints[right.get(label)]);
    loci.push(label);
    if (loci.length === length) break;
    for (const k of graph[i]) {
      if (offered[k]) continue;
      offered[k] = 1;
      frontier.push(k);
    }
  }
  reconcileTract(blueprintPoints, frame.blueprintPoints);
  return { blueprintPoints, loci };
}
