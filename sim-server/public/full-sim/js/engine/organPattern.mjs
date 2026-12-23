import { MovementType, NodeType } from '../classes/constants.js';

// The low four bits of a frame address identify the same position on
// every arm. A locus can opt out without losing its place on the frame.
// Only the blueprint carries this association. Cells keep separate IDs,
// reserves, learned responses, damage and independent motor clocks.
export const ORGAN_PATTERN_RULES = 182;

export const rowOf = point => Math.abs(point.frameSite) & 15;

const fields = ['nodeType', 'eyeTargetType', 'canBeGrabber', 'activationIntervalGene',
  'predatorRadiusGene', 'thorn', 'venom'];

function angleAt(from, to) {
  return from.fangAngle && (from.frameSite < 0) !== (to.frameSite < 0) ? -from.fangAngle : from.fangAngle;
}

export function sameOrgan(a, b) {
  return fields.every(k => a[k] === b[k]) && angleAt(a, b) === b.fangAngle &&
    a.neuronDataBlueprint?.hiddenLayerSize === b.neuronDataBlueprint?.hiddenLayerSize;
}

export function expressOrgan(to, from) {
  for (const key of fields) to[key] = from[key];
  if (to.nodeType === NodeType.SWIMMER) to.movementType = MovementType.NEUTRAL;
  to.fangAngle = angleAt(from, to);
  to.neuronDataBlueprint = from.neuronDataBlueprint ? { ...from.neuronDataBlueprint } : null;
}

export function validPattern(points, rules) {
  const templates = [];
  for (const p of points) {
    if (p?.organRepeat === undefined) continue;
    if (rules < ORGAN_PATTERN_RULES || p.organRepeat !== true || !rowOf(p)) return false;
    const source = templates[rowOf(p)] ??= p;
    if (source !== p && !sameOrgan(source, p)) return false;
  }
  return true;
}

// A regulatory mutation can release a site, join an existing group, or
// recruit the whole row from one independent locus. A released cell keeps
// its old identity until another mutation changes it.
export function varyPattern(points, rate, draw) {
  if (!(rate > 0) || !points.some(p => p.frameSite) || draw() >= rate * .12) return;
  const site = points[Math.floor(draw() * points.length)];
  const row = rowOf(site);
  if (!row) return;
  const peers = points.filter(p => p !== site && rowOf(p) === row);
  if (!peers.length) return;
  const source = peers.find(p => p.organRepeat);
  if (site.organRepeat && source && draw() < .78) {
    delete site.organRepeat;
  } else if (source && !site.organRepeat && draw() < .5) {
    site.organRepeat = true;
    expressOrgan(site, source);
  } else {
    site.organRepeat = true;
    for (const p of peers) {
      p.organRepeat = true;
      expressOrgan(p, site);
    }
  }
}

// An exchanged tract changes only the loci that actually crossed over.
// Different donor tissue can separate one arm from a repeated plan, or
// replace the entire row if all participants came from that donor.
export function reconcileTract(points, original) {
  const templates = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p === original[i] && p.organRepeat) templates[rowOf(p)] = p;
  }
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p === original[i] || !p.organRepeat) continue;
    const source = templates[rowOf(p)] ??= p;
    if (!sameOrgan(source, p)) delete p.organRepeat;
  }
}
