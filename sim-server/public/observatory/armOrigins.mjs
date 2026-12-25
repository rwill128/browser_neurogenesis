import { DUPLICATION_RULES } from '../full-sim/js/engine/embryonicStroke.mjs';
import { makeShapeReader } from './displayGeometry.mjs';
import { armSite } from './frameArms.mjs';
import { nodeNames } from './tissues.mjs';

// An initial frame or duplication makes the original rays. Initial plans carry IDs in
// [0, founders). A duplication gives all secondary rays new loci in the
// same individual. Later row divisions have their own IDs and do not
// change the origin of the original duplicated material.
// A carrier can therefore be identified even after the first arm is lost.
const key = /^locus\/(0|[1-9]\d*)\/(?:0|[1-9]\d*)$/;
export function armOrigin(body, founders) {
  if (!body.blueprintPoints) return body.armOrigin ?? null;
  if (!(body.id >= founders)) return null;
  let source = null;
  for (const p of body.blueprintPoints) {
    if (p.frameBud || p.frameRay || !(Math.abs(p.frameSite) >= 33)) continue;
    const match = key.exec(p.policyLocus);
    if (!match) return null;
    const id = Number(match[1]);
    if (!Number.isSafeInteger(id) || id < founders || id > body.id || (source !== null && source !== id))
      return null;
    source = id;
  }
  // A later population-floor founder also has its own unique locus IDs.
  // Inherited copies of its original frame are not arm duplications.
  return source === body.lineageRootId ? null : source;
}

// Only admitted bodies reach the display bridge. Their inherited plan is
// fixed for life, even as living tissue changes. Keep the lookup out of
// the physics model and let the plan and its cache entry expire together.
const known = new WeakMap();
export function displayOrigin(body, founders) {
  const plan = body.blueprintPoints;
  if (!plan) return armOrigin(body, founders);
  const prior = known.get(plan);
  if (prior !== undefined) return prior;
  const source = armOrigin(body, founders);
  known.set(plan, source);
  return source;
}

// Optional sparse pairs preserve full-width IDs without expanding every
// body or changing offsets. Older viewers can ignore this observation.
export function checkArmOrigins(packet, bodies, stride) {
  const rows = packet.armOrigins;
  if (rows === undefined) return false;
  const { rules, frameSites, founders } = packet.meta;
  const invalid = () => {
    throw new Error('Invalid copied arm origins.');
  };
  if (
    !(rules >= DUPLICATION_RULES && frameSites === true) ||
    !Number.isSafeInteger(founders) ||
    founders < 1 ||
    !Array.isArray(rows) ||
    rows.length % 2 ||
    rows.length > packet.counts.bodies * 2
  )
    invalid();
  let prior = -1;
  for (let i = 0; i < rows.length; i += 2) {
    const slot = rows[i],
      source = rows[i + 1];
    if (
      !Number.isSafeInteger(slot) ||
      slot <= prior ||
      slot >= packet.counts.bodies ||
      !Number.isSafeInteger(source) ||
      source < founders ||
      source > bodies[slot * stride]
    )
      invalid();
    prior = slot;
  }
  return true;
}

// Match current tissue by corresponding row, never display number, shape
// or proximity. Skip missing counterparts. A borrowed recording shape is
// valid only for this call, so return indices and roles, never references.
const read = makeShapeReader();
export function differentRoles(body) {
  const { massPoints: cells, blueprintPoints: plan } = read(body);
  for (let i = 0; i < cells.length; i++) {
    const site = Math.abs(armSite(plan, cells[i], i));
    if (!(site >= 33)) continue;
    const original = 16 + (site & 15);
    for (let j = 0; j < cells.length; j++) {
      if (armSite(plan, cells[j], j) !== original) continue;
      if (cells[i].nodeType !== cells[j].nodeType) return [j, cells[j].nodeType, i, cells[i].nodeType];
      break;
    }
  }
  return null;
}

export function armGroup(world, body) {
  if (!(world.rules >= DUPLICATION_RULES)) return;
  const source = armOrigin(body, world.founders);
  if (source == null) return;
  let count = 0,
    next = Infinity,
    first = Infinity;
  const regions = new Set();
  for (const b of world.population) {
    if (armOrigin(b, world.founders) !== source) continue;
    count++;
    regions.add(b.observation.regionId);
    if (b.id > body.id && b.id < next) next = b.id;
    if (b.id !== body.id && b.id < first) first = b.id;
  }
  return {
    source,
    count,
    regions: regions.size,
    next: Number.isFinite(next) ? next : first,
    pair: differentRoles(body),
  };
}

// Mark just one verified pair on the living drawing. These are live
// indices, which may no longer correspond to inherited point indices.
const oldColor = '#ffd479',
  copyColor = '#bfa0ff';
export function armRings(pair, live, span) {
  if (!pair) return '';
  function ring(i, color) {
    const [x, y, r] = live[i];
    return (
      '<circle cx="' +
      x +
      '" cy="' +
      y +
      '" r="' +
      Math.max(r * 1.68, span * 0.052) +
      '" stroke="' +
      color +
      '" fill="none" stroke-width="' +
      0.017 * span +
      '"/>'
    );
  }
  return ring(pair[0], oldColor) + ring(pair[2], copyColor);
}
export function armLegend(pair) {
  if (!pair) return '';
  const cell = (label, i, role, color) =>
    '<span style="color:' + color + '">○ ' + label + ' · ' + nodeNames[role] + ' ' + (i + 1) + '</span>';
  return (
    '<small class="arm-legend">' +
    cell('Original', pair[0], pair[1], oldColor) +
    cell('Copy', pair[2], pair[3], copyColor) +
    '</small>'
  );
}

export function armGroupPanel(group, relation) {
  if (!group) return '';
  const { source, count, regions, next } = group;
  return (
    '<section class="block arm-origin"><h2>Arm first copied in #' +
    source +
    '</h2>' +
    '<small>' +
    count.toLocaleString() +
    ' living ' +
    (count === 1 ? 'carrier' : 'carriers') +
    ' in ' +
    regions +
    (regions === 1 ? ' region' : ' regions') +
    '</small>' +
    (Number.isFinite(next) ? relation('Next carrier', next) : '') +
    '<p>Each carrier has at least one copied position in its plan. The tissue can be lost during life.</p></section>'
  );
}
