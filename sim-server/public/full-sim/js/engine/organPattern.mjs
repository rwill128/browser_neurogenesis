import { forkRow } from './shaftForks.mjs';
import { depthOf, sectionOf, validSegments, maxSections, recruitSpine, SPINE_RECRUITMENT_RULES } from './segmentPlan.mjs';
import { MovementType, NodeType } from '../classes/constants.js';

// The low four bits of a frame address identify the same position on
// every arm. A locus can opt out without losing its place on the frame.
// Only the blueprint carries this association. Cells keep separate IDs,
// reserves, learned responses, damage and independent motor clocks.
export const ORGAN_PATTERN_RULES = 182;

export const rowOf = p => p.fork ? forkRow(p.fork) : p.segmentSite ? 16 + p.segmentGroup * 3 + depthOf(p) : Math.abs(p.frameSite) & 15;
export const reflected = p => (p.fork?.copy ?? p.segmentSite ?? p.frameSite) < 0;

const fields = ['nodeType', 'eyeTargetType', 'canBeGrabber', 'activationIntervalGene',
  'predatorRadiusGene', 'thorn', 'venom'];
export const MOTOR_GAIN_FIELDS = Object.freeze(['foodGain', 'bodyGain', 'foldGain']);
// Response strengths and switches stay the same on the opposite side. Old
// plans lack these fields, so do not add undefined entries to their saves.
const responses = ['fangBias', ...MOTOR_GAIN_FIELDS, 'spareKin', 'fangReach', 'touchGain'];
const turns = ['fangSwing', 'touchTurn'];

function angleAt(from, to, key = 'fangAngle') {
  return from[key] && reflected(from) !== reflected(to) ? -from[key] : from[key];
}

export function sameOrgan(a, b) {
  return fields.every(k => a[k] === b[k]) && angleAt(a, b) === b.fangAngle && responses.every(k => a[k] === b[k]) &&
    turns.every(k => angleAt(a,b,k) === b[k]) && a.neuronDataBlueprint?.hiddenLayerSize === b.neuronDataBlueprint?.hiddenLayerSize;
}

export function expressOrgan(to, from) {
  for (const key of fields) to[key] = from[key];
  if (to.nodeType === NodeType.SWIMMER || to.nodeType === NodeType.FOOT) to.movementType = MovementType.NEUTRAL;
  to.fangAngle = angleAt(from, to);
  for (const k of turns) if (from[k] !== undefined) to[k] = angleAt(from,to,k);
  for (const k of responses) if (from[k] !== undefined) to[k] = from[k];
  to.neuronDataBlueprint = from.neuronDataBlueprint ? { ...from.neuronDataBlueprint } : null;
}

export function validPattern(points, rules) {
  if (!validSegments(points, rules)) return false;
  const templates = [];
  for (const p of points) {
    if (p?.organRepeat === undefined) continue;
    if (rules < ORGAN_PATTERN_RULES || p.organRepeat !== true || !rowOf(p)) return false;
    const source = templates[rowOf(p)] ??= p;
    if (source !== p && !sameOrgan(source, p)) return false;
  }
  return true;
}

// Release a whole section from its siblings or move a boundary by
// adopting the adjacent region's pattern. Each left/right pair stays
// linked unless it already had a local exception. No control loci move.
export function specializeSection(points, section, neighbor, rules) {
  const target = points.filter(p => sectionOf(p) === section);
  const source = points.find(p => sectionOf(p) === neighbor && !depthOf(p));
  if (!section || !neighbor || Math.abs(section-neighbor)!==1 ||
      !source || !target.some(p => !depthOf(p))) return false;
  let group = source.segmentGroup;
  if (target[0].segmentGroup === group) {
    const used = new Set(points.map(p=>p.segmentGroup));
    group = 1;
    while (used.has(group)) group++;
    if (group>maxSections(rules)) return false;
  }
  for (const p of target) {
    const prior = points.find(q => q.segmentGroup===group && depthOf(q)===depthOf(p) && q.organRepeat);
    p.segmentGroup = group;
    if (prior && p.organRepeat) expressOrgan(p,prior);
  }
  return true;
}

// A regulatory mutation can release a site, join an existing group, or
// recruit the whole row from one independent locus. A released cell keeps
// its old identity until another mutation changes it.
export function varyPattern(points, rate, draw, rules, springs) {
  if (!(rate > 0) || !points.some(p => p.frameSite || p.segmentSite || p.fork) || draw() >= rate * .12) return;
  const site = points[Math.floor(draw() * points.length)];
  if (site.segmentSite && draw() < .52) {
    const n = sectionOf(site);
    const changed = specializeSection(points, n, n + (draw()<.5 ? -1 : 1), rules);
    if (!changed && rules >= SPINE_RECRUITMENT_RULES) recruitSpine(points, springs, draw);
    return;
  }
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
