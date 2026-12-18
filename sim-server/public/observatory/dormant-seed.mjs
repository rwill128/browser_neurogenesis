import { captureDormant, dormantFrame, decodeBody } from './specimens.mjs';
import { SoftBody } from '../full-sim/js/classes/SoftBody.js';
import { dormantSeeds } from './seed-state.mjs';

// Placement reads the embryo’s original geometry without waking it.
const { getAveragePosition, getMinX, getMinY, getMaxX, getMaxY } = SoftBody.prototype;
const geometry = { getAveragePosition, getMinX, getMinY, getMaxX, getMaxY };

function wake(s) {
  const child = decodeBody(s.bytes, {});
  child.creatureEnergy = s.creatureEnergy;
  // Keep sharing immutable parent records and channel names with relatives.
  if (s.seedParents) child.seedParents = s.seedParents;
  if (s.layout) child.brain.brainNode.neuronData.policyLayout = s.layout;
  return child;
}

export function seedFrame(m, encodeBody) {
  const s = dormantSeeds.get(m);
  if (!s) return encodeBody(m.embryo);
  return dormantFrame(s) ?? encodeBody(wake(s));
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

function captureSeed(b, rules) {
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
  s.seedParents = b.seedParents;
  s.parentBodyId = b.parentBodyId;
  s.pollenParentId = b.pollenParentId;
  s.massPoints = b.massPoints.map(({ pos, radius }) => ({ pos, radius }));
  // Never retain a live Spring or MassPoint here. Either can retain the
  // entire body. The archive already carries the original spring endpoints.
  if (rules === undefined || rules >= 69) {
    const disks = new Map(b.massPoints.map((p, i) => [p, s.massPoints[i]]));
    s.springs = b.springs.map(({ p1, p2 }) => ({ p1: disks.get(p1), p2: disks.get(p2) }));
  }
  s.layout = b.brain.brainNode?.neuronData?.policyLayout;
  return s;
}

// Install the accessor directly on fresh and restored records. Replacing
// an existing data property can slow down all the other fields on a seed.
// Callers that already have an embryo field retain the original API.
export function restSeed(m, b = m.embryo, rules) {
  const s = captureSeed(b, rules);
  if (!s) {
    if (m.embryo !== b) m.embryo = b;
    return m;
  }
  dormantSeeds.set(m, s);
  return Object.defineProperty(m, 'embryo', onDemand);
}
