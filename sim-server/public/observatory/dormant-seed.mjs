import { OPENING_RULES, foldedCollectors } from './seedOpening.mjs';
import { captureDormant, decodeBody } from './specimens.mjs';
import { dormantFrame } from './dormant-frame.mjs';
import { SoftBody } from '../full-sim/js/classes/SoftBody.js';
import { dormantSeeds } from './seed-state.mjs';

// Placement reads the embryo’s original geometry without waking it.
const { getAveragePosition, getMinX, getMinY, getMaxX, getMaxY } = SoftBody.prototype;
const geometry = { getAveragePosition, getMinX, getMinY, getMaxX, getMaxY };

function wake(s) {
  // Decode at the captured width and restore the live reserve afterwards.
  // Even a body at the frame size limit can still wake if the tag widened.
  const child = decodeBody(dormantFrame({ bytes: s.bytes }), {});
  child.creatureEnergy = s.creatureEnergy;
  // Keep sharing immutable parent records and channel names with relatives.
  if (s.seedParents) child.seedParents = s.seedParents;
  if (s.layout) child.brain.brainNode.neuronData.policyLayout = s.layout;
  return child;
}

export function seedFrame(m, encodeBody) {
  const s = dormantSeeds.get(m);
  if (!s) return encodeBody(m.embryo);
  return dormantFrame(s);
}

// A caller inspecting or changing .embryo gets the same mutable SoftBody
// thereafter. The simulation itself requests it only on admission.
const onDemand = {
  configurable: true,
  enumerable: true,
  get() {
    const child = wake(dormantSeeds.get(this));
    this.embryo = child;
    return child;
  },
  set(value) {
    Object.defineProperty(this, 'embryo', { value, enumerable: true, writable: true, configurable: true });
    dormantSeeds.delete(this);
  },
};

function captureSeed(b, rules, restored) {
  // The world links are installed at germination. Leave custom bodies alone.
  if (b.nutrientField || b.lightField || b.spatialGrid || b.particles || !Number.isFinite(b.creatureEnergy))
    return null;
  const s = Object.create(geometry);
  // In-memory bodies can outgrow the archive format. Such seeds stay live.
  try {
    captureDormant(b, s);
  } catch {
    return null;
  }
  s.creatureEnergy = b.creatureEnergy;
  s.blueprintRadius = b.blueprintRadius;
  s.dispersalGenes = b.dispersalGenes;
  if (rules >= OPENING_RULES) {
    const {collectors,aperture} = foldedCollectors(b);
    s.collectors = collectors;
    s.aperture = aperture;
    s.surfaceGenes = b.surfaceGenes;
  }
  // Loaded embryos already have separate, self-contained frames. Their
  // parent records and policy labels share nothing with the live world.
  // Keep unusual detached parent IDs for the dormant ancestry scan.
  const parents = b.seedParents;
  if (!restored || (parents &&
      (parents[0]?.id !== b.parentBodyId || parents[1]?.id !== b.pollenParentId)))
    s.seedParents = parents;
  s.parentBodyId = b.parentBodyId;
  s.pollenParentId = b.pollenParentId;
  s.massPoints = b.massPoints.map(({ pos, radius }) => ({ pos, radius }));
  // Never retain a live Spring or MassPoint here. Either can retain the
  // entire body. The archive already carries the original spring endpoints.
  if (rules === undefined || rules >= 69) {
    const disks = new Map(b.massPoints.map((p, i) => [p, s.massPoints[i]]));
    s.springs = b.springs.map(({ p1, p2 }) => ({ p1: disks.get(p1), p2: disks.get(p2) }));
  }
  if (!restored) s.layout = b.brain.brainNode?.neuronData?.policyLayout;
  return s;
}

// Install the accessor directly on fresh and restored records. Replacing
// an existing data property can slow down all the other fields on a seed.
// Callers that already have an embryo field retain the original API.
export function restSeed(m, b = m.embryo, rules, restored = false) {
  const s = captureSeed(b, rules, restored);
  if (!s) {
    if (m.embryo !== b) m.embryo = b;
    return m;
  }
  dormantSeeds.set(m, s);
  return Object.defineProperty(m, 'embryo', onDemand);
}
