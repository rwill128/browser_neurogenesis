// A flexor spends from its pivot on each substep. Run the normal coating
// and weapon maintenance first, then publish its balances separately from
// both the metabolic receipt and the later spring work.
import config from '../full-sim/js/config.js';
import { NodeType as N } from '../full-sim/js/classes/constants.js';
import { depositShell } from '../full-sim/js/classes/livingSurface.mjs';
import { MAX_ARCS, SECTORS } from '../full-sim/js/classes/coatingArcs.mjs';

const HEADER = 2, CELL = 11;
const optional = x => Number.isNaN(x) ? undefined : x;

// Wounds share space for one maximally fragmented ring or several smaller
// ones. A busier body settles locally. Renewal can only merge arcs, so each
// result fits its own input span even when a wound heals completely.
export function sizeShell(body) {
  return HEADER + CELL * body.massPoints.length + 4 + SECTORS + 2 * MAX_ARCS;
}

export function seedShell(body) {
  return body.massPoints.map(p => ({ coatTarget:p.coatTarget, venom:p.venom }));
}

export function initShell(body, seed) {
  seed.forEach((s,i) => Object.assign(body.massPoints[i], s));
}

function writeRing(r, d, j) {
  d[j++] = r.angle;
  d[j++] = r.start;
  d[j++] = r.count;
  d[j++] = r.arcs?.length ?? 0;
  d.set(r.thickness, j);
  if (r.arcs) d.set(r.arcs, j + SECTORS);
}

function readRing(p, d, j) {
  if (!j) {
    if (p.ring) p.ring = undefined;
    return;
  }
  const r = p.ring ??= { thickness:new Array(SECTORS) };
  r.angle = d[j++];
  r.start = d[j++];
  r.count = d[j++];
  const count = d[j++];
  for (let i=0; i<SECTORS; ++i) r.thickness[i] = d[j++];
  if (count) {
    const arcs = r.arcs ??= [];
    arcs.length = count;
    for (let i=0; i<count; ++i) arcs[i] = d[j++];
  } else if (r.arcs) r.arcs = undefined;
}

export function packShell(body, d, at) {
  const end = at + sizeShell(body);
  if (at < 0 || end > d.length || body.spatialGrid?.weaponAudit) return false;
  at += HEADER;
  let next = at + CELL * body.massPoints.length;
  for (const p of body.massPoints) {
    d[at] = p.shellHit ?? NaN;
    d[at+1] = p.toxinStock ?? NaN;
    d[at+2] = p.venomLoad ?? NaN;
    d[at+3] = p.venomStock ?? NaN;
    d[at+6] = 0;
    if (p.ring) {
      const n = 4 + SECTORS + (p.ring.arcs?.length ?? 0);
      if (next + n > end) return false;
      d[at+6] = next;
      writeRing(p.ring, d, next);
      next += n;
    }
    at += CELL;
  }
  return true;
}

// The owner already restored the opening tick, genes, cell power, coating,
// fouling, fang wear and local balances. Keep all changes private until
// the coordinator accepts this particular proposal.
export function runShell(body, d, at, dt) {
  let j = at + HEADER;
  for (const p of body.massPoints) {
    p.shellHit = optional(d[j]);
    p.toxinStock = optional(d[j+1]);
    p.venomLoad = optional(d[j+2]);
    p.venomStock = optional(d[j+3]);
    readRing(p, d, d[j+6]);
    j += CELL;
  }
  depositShell(body, dt, body.spatialGrid?.surfaceTick, true, config.EVOLUTION_RULES);
  d[at++] = body.creatureEnergy;
  d[at++] = body.energyCostFromBaseNodes;
  for (const p of body.massPoints) {
    d[at] = p.localReserve ?? NaN;
    d[at+1] = p.toxinStock ?? NaN;
    d[at+2] = p.venomLoad ?? NaN;
    d[at+3] = p.shell ?? 0;
    d[at+4] = p.fouling ?? NaN;
    d[at+5] = p.reactionArmor ?? NaN;
    if (p.ring) writeRing(p.ring, d, d[at+6]);
    else d[at+6] = 0;
    if (p.nodeType === N.PREDATOR) {
      d[at+7] = p.venomStock ?? NaN;
      d[at+8] = p.edgeWear ?? NaN;
      d[at+9] = p.rootStrain ?? NaN;
      d[at+10] = p.toxinLoad ?? NaN;
    }
    at += CELL;
  }
  return Number.isFinite(body.creatureEnergy + body.energyCostFromBaseNodes);
}

export function commitShell(body, d, at) {
  body.creatureEnergy = d[at++];
  body.energyCostFromBaseNodes = d[at++];
  for (const p of body.massPoints) {
    if (!Number.isNaN(d[at])) p.localReserve = d[at];
    if (!Number.isNaN(d[at+1])) p.toxinStock = d[at+1];
    if (!Number.isNaN(d[at+2])) p.venomLoad = d[at+2];
    if (d[at+3] || p.shell !== undefined) p.shell = d[at+3];
    if (!Number.isNaN(d[at+4])) p.fouling = d[at+4];
    if (p.reactionArmor > 0) p.reactionArmor = optional(d[at+5]);
    readRing(p, d, d[at+6]);
    if (p.nodeType === N.PREDATOR) {
      if (!Number.isNaN(d[at+7])) p.venomStock = d[at+7];
      if (!Number.isNaN(d[at+8])) p.edgeWear = d[at+8];
      if (!Number.isNaN(d[at+9])) p.rootStrain = d[at+9];
      if (!Number.isNaN(d[at+10])) p.toxinLoad = d[at+10];
    }
    at += CELL;
  }
}
