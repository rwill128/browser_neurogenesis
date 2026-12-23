import { disconnectedParts } from '../classes/connectivity.mjs';
import { materialHeading, anchorSurvivors } from '../classes/materialAxis.mjs';
import { ensurePolicyOrigin } from '../classes/neuralInheritance.mjs';
import { takeTissue } from '../classes/tissue.mjs';
import { prepareTissuePower } from '../classes/tissuePower.mjs';
import { shedBends } from './bending.mjs';
import { settleLocal } from './localEnergy.mjs';

// Keep birth identities and material bearings stable across compaction,
// whether a cell wore out or its last supporting connection was severed.
export function compactTissue(body, removed, bearing, config) {
  if (body.primaryEyePoint && removed.has(body.primaryEyePoint)) body.primaryEyePoint = null;
  const original = body.massPoints;
  for (const p of removed) if (p.embedded) p.embedded = undefined;
  if (config.EVOLUTION_RULES >= 4) {
    for (let i = 0; i < original.length; i++) {
      if (!removed.has(original[i])) ensurePolicyOrigin(body, i, false);
    }
  }
  body.massPoints = original.filter(p => !removed.has(p));
  if (bearing !== undefined) anchorSurvivors(body, bearing);
  if (config.EVOLUTION_RULES >= 15 && !body.massPoints.length) body.lastCells = original;
  if (config.EVOLUTION_RULES >= 9) {
    // Index-based sensor and motor links become unbound when a point
    // disappears. Never redirect them to the new occupant of its slot.
    for (const p of body.massPoints) {
      const nd = p.neuronData;
      if (nd?.sensorPointIndex >= 0) nd.sensorPointIndex = body.massPoints.indexOf(original[nd.sensorPointIndex]);
      if (nd?.effectorPointIndex >= 0) nd.effectorPointIndex = body.massPoints.indexOf(original[nd.effectorPointIndex]);
    }
  }
  body.springs = body.springs.filter(s => !removed.has(s.p1) && !removed.has(s.p2));
  if (body.bends) shedBends(body, removed);
  if (!body.primaryEyePoint)
    body.primaryEyePoint = body.massPoints.find(p => p.isDesignatedEye) || body.massPoints[0] || null;
}

// A torn branch takes only the liquid actually in the departing tissue.
// A bite that already drained a tip cannot yield that energy again as food.
function shedBranch(body, parts, removed, config, scatter) {
  const bearing = body.restAxis === undefined ? undefined : materialHeading(body);
  settleLocal(body);
  const before = body.creatureEnergy;
  // A preceding age loss can leave stock temporarily over capacity.
  // As in natural shedding, that excess dissipates rather than feeding.
  let liquid = Math.max(0, Math.min(before, body.currentMaxEnergy));
  const capacity = body.currentMaxEnergy / body.massPoints.length;
  for (const [p, group] of parts.groups) {
    if (group === parts.keep) continue;
    removed.add(p);
    const share = Math.min(p.localReserve, liquid, capacity);
    liquid -= share;
    p.localReserve = 0;
    p.detached = true;
    const food = share + takeTissue(p);
    if (food > 0) scatter?.(p, food, body);
  }
  compactTissue(body, removed, bearing, config);
  body._recountNodeTypeCaches();
  body.calculateCurrentMaxEnergy();
  body.creatureEnergy = Math.min(before, liquid, body.currentMaxEnergy);
  const lost = before - body.creatureEnergy;
  body.energyLostToShedding = (body.energyLostToShedding || 0) + lost;
  settleLocal(body);
  prepareTissuePower(body, config.EVOLUTION_RULES);
  return lost;
}

// Run in the ordinary update RNG scope, after the filter pass remembers
// its opening endpoints. The filter and clasp passes then see the same
// detached points and compacted slots as for age-related shedding.
export function severSpring(body, spring, state, config, scatter) {
  const points = body.massPoints, lostSprings = body.springs;
  if (!spring || spring.detached || !lostSprings.includes(spring) || spring.p1 === spring.p2 ||
      !points.includes(spring.p1) || !points.includes(spring.p2) || spring.p1.detached || spring.p2.detached)
    return null;

  for (let i = 0; i < points.length; i++) ensurePolicyOrigin(body, i, false);
  const removed = new Set();
  const parts = disconnectedParts(body, removed, spring);
  body.springs = lostSprings.filter(s => s !== spring);
  let energyLost = 0;
  if (parts) energyLost = shedBranch(body, parts, removed, config, scatter);
  else if (body.bends) shedBends(body, removed, spring);

  // A two-legged growing brace may survive on its other leg. Stop
  // extending a missing rod. Keep the original rest length for measurements
  // of the break and pass the purchased length along for reconstruction.
  const active = body.maturation?.active;
  if (active && !active.point.detached) {
    const i = active.rods.findIndex(r => r.s === spring);
    if (i >= 0) spring.matureLength = active.rods.splice(i, 1)[0].end;
  }
  // Even a redundant brace was a strain input and possibly a muscle.
  body.initializeBrain();
  const [anchor, tip] = removed.has(spring.p1) ? [spring.p2, spring.p1] : [spring.p1, spring.p2];
  const result = { spring, removed, lostSprings, anchor, tip, points, energyLost };
  state.spatialGrid?.observeSever?.(body, result);
  state.spatialGrid?.observeSeverDisplay?.(body, result);
  return result;
}
