import { SURFACE_THORN_RULES } from '../classes/weaponGenes.mjs';

// Immediate relatives can recognize shared parents even after a
// pollen cross. Beyond that, compare independently inherited surface
// traits. Current armor, wounds, learned weights and founder IDs do not
// enter this signal. A similar stranger can also be mistaken for kin.
export const markers = ['hardness','fringe','mucus','toxin','resistance','sensitivity','chemoreception','renewal'];
const maxSquaredDistance = markers.length * .08 ** 2;

function hasParent(body, id) {
  // Body zero is a valid parent. Dormant seeds have no live ID yet.
  return id >= 0 && Number.isSafeInteger(id) && (id === body.parentBodyId || id === body.pollenParentId);
}

export function kinReason(body, other) {
  if (body === other) return 'self';
  if (hasParent(other, body.id)) return 'child';
  if (hasParent(body, other.id)) return 'parent';
  if (hasParent(other, body.parentBodyId) || hasParent(other, body.pollenParentId)) return 'sibling';
  if (similarSurfaces(body,other)) return 'similar';
}

// Spacing uses the same inherited markers without access to ancestry.
export function similarSurfaces(body, other) {
  const a = body.surfaceGenes, b = other.surfaceGenes;
  if (!a || !b) return;
  let distance = 0;
  for (const key of markers) {
    const delta = a[key] - b[key];
    distance += delta * delta;
    if (!(distance <= maxSquaredDistance)) return false;
  }
  return true;
}

// Only the attacking site makes the choice. Overrides are restricted to
// offline controls and never written into the plan or a descendant.
export function sparesKin(fang, grid, rules) {
  if (fang.thorn && !(rules >= SURFACE_THORN_RULES)) return false;
  if (grid?.flipKinAt === fang) return !fang.spareKin;
  return (grid?.spareKinOverride ?? fang.spareKin) === true;
}

// An inspector observation, separate from the state of the actual tooth.
// Never retain the animal on the other side of a contact.
const samples = new WeakMap();
export const lastSpared = fang => samples.get(fang);
// Keep the most recent immediate relative separate. A fold one tick
// later should not erase a real encounter from the finder.
const family = new WeakMap();
export const FAMILY_TICKS = 60;
export function recentRelative(fang,tick) {
  const contact = family.get(fang);
  if (contact && contact.tick<=tick && contact.tick>tick-FAMILY_TICKS) return contact;
}

export function withholdBite(body, fang, tooth, grid, rules) {
  if (!sparesKin(fang, grid, rules)) return false;
  const other = tooth.item.bodyRef;
  if (other === body && grid.allowSelfStrike) return false;
  const reason = kinReason(body, other);
  if (!reason) return false;
  const tick = grid.surfaceTick;
  if (Number.isSafeInteger(tick)) {
    let sample = samples.get(fang);
    if (!sample) samples.set(fang, sample = {});
    sample.tick = tick;
    sample.id = other.id;
    sample.reason = reason;
    if (reason==='parent' || reason==='child' || reason==='sibling') {
      let relative = family.get(fang);
      if (!relative) family.set(fang, relative = {});
      Object.assign(relative,sample);
    }
  }
  grid.observeSpared?.(body, other, fang, tooth, reason);
  return true;
}
