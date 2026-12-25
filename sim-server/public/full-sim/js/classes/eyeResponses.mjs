// Each eye owns a pair of reflexes and a projection into the recurrent units.
// Logical organ addresses survive reordering. A new eye in an old slot cannot
// claim another eye's learning, even if a compacted growth address collides.
import { NodeType as N, EyeTargetType } from './constants.js';
import { mulberry32 } from '../engine/random.mjs';
import { inheritedSites } from './deferredPolicy.mjs';
import { collectProofs, validPointProof } from '../engine/materialIdentity.mjs';
import { TRIAL } from './trialControl.mjs';
import config from '../config.js';

export const EYE_RESPONSE_RULES = 148;
export const BEARING_RULES = 204;
const signed = draw => 2 * draw() - 1;
const nonzero = v => v !== 0;
const born = r => r.policyOrigin.startsWith('locus/') || r.policyOrigin.startsWith('embryo/');
const developed = r => r.policyOrigin.startsWith('dev/');
const identity = p => ({
  policyOrigin: p.policyOrigin, target: p.eyeTargetType,
  ...(p.materialProof && { materialProof: p.materialProof }),
});

export function eyeRow(rows, point) {
  for (const r of rows)
    if (r.policyOrigin === point.policyOrigin && r.target === point.eyeTargetType &&
        r.materialProof === point.materialProof) return r;
}

function living(body, row) {
  return body.massPoints.some(p => p.nodeType === N.EYE && !p.detached &&
    p.policyOrigin === row.policyOrigin && p.eyeTargetType === row.target && p.materialProof === row.materialProof);
}

// Each optical site owns a pair of gains in its own sight line's frame.
// Either sign is equally likely regardless of target, diet and anatomy.
// Some eyes start neutral. Small lateral departures are more common.
function bearingPair(draw, parent, chance) {
  if (parent?.radial === undefined) {
    if (draw() < .125) return { radial: 0, lateral: 0 };
    return { radial: signed(draw), lateral: signed(draw) ** 3 };
  }
  function vary(value) {
    if (!(chance > 0) || draw() >= chance) return value;
    if (draw() < .125) return signed(draw);
    return Math.max(-1, Math.min(1, value + .24 * signed(draw)));
  }
  return { radial: vary(parent.radial), lateral: vary(parent.lateral) };
}

function response(id, draw, parent, chance, inherited = null, chemical = false, bearing) {
  // The archive has a chemical row for each optical row, even with no
  // pigments. Keep the address but express neither a receptor nor a reflex.
  if (chemical && config.DYES_ENABLED === false) return {
    ...id, enabled: false, hue: 0, drive: 0, steer: 0, inputs: Array(12).fill(0),
    inherited: null, learned: null, trace: null,
  };
  function allele(v) {
    if (!parent) return signed(draw);
    if (chance > 0 && draw() < chance) v += (draw() - draw()) * .36;
    return Math.max(-1, Math.min(1, v));
  }
  let tuning;
  if (chemical) {
    let enabled = parent ? parent.enabled : draw() < .45;
    let hue = parent ? parent.hue : draw();
    if (parent && chance > 0) {
      if (draw() < chance) enabled = !enabled;
      if (draw() < chance) hue += (draw() - draw()) * .18;
    }
    tuning = { enabled, hue: hue - Math.floor(hue) };
  } else if (bearing) tuning = bearingPair(bearing, parent, chance);
  return {
    ...id, ...tuning, drive: allele(parent?.drive), steer: allele(parent?.steer),
    inputs: Array.from({ length: chemical ? 12 : 8 }, (_, i) => allele(parent?.inputs[i])),
    inherited: inherited?.slice() ?? null, learned: null, trace: null,
  };
}

export function seedEyeResponses(body, draw, chemical = false, bearing) {
  const rows = body[chemical ? 'dyeReceptors' : 'eyeResponses'] = [];
  for (const p of body.massPoints)
    if (p.nodeType === N.EYE) rows.push(response(identity(p), draw, null, 0, null, chemical, bearing));
}

// Bind freshly grown tissue only after successful placement. A developmental
// address includes the site, visit, mirror, slot and actual supporting tissue.
// The two body-wide sight loci seed new growth without consuming world draws.
export function rebindEyes(body, resetBrain) {
  bindRows(body, body.eyeResponses, resetBrain, false);
  if (body.dyeReceptors) bindRows(body, body.dyeReceptors, resetBrain, true);
}

function bindRows(body, rows, resetBrain, chemical) {
  if (!rows) return;
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    const local = r.policyOrigin.startsWith('grown/');
    const absent = (local || r.learned) && !living(body, r);
    if (local && absent) rows.splice(i, 1);
    else if (resetBrain || absent) r.learned = r.trace = null;
  }
  for (const p of body.massPoints) {
    if (p.nodeType !== N.EYE || p.detached || eyeRow(rows, p)) continue;
    let seed = (body.motionGene.sight * 2**32) ^ Math.imul(body.motionGene.steer * 2**32, 16777619);
    for (const c of p.policyOrigin) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
    seed = Math.imul(seed ^ p.eyeTargetType, 16777619);
    const draw = mulberry32(seed ^ (chemical ? 0x44594553 : 0));
    const bearing = !chemical && config.EVOLUTION_RULES >= BEARING_RULES ? mulberry32(seed ^ 0x42454152) : null;
    rows.push(response(identity(p), draw, null, 0, null, chemical, bearing));
  }
}

function transmit(body, r) {
  const m = body.modulation;
  if (!m?.gene.retention || m[TRIAL]?.noTransmission) return null;
  const w = r.learned ?? r.inherited;
  if (!w?.some(nonzero)) return null;
  const copy = w.map(x => x * m.gene.retention);
  return copy.some(nonzero) ? copy : null;
}

function genes({ learned, trace, inherited, ...g }) {
  return { ...g, inputs: g.inputs.slice() };
}

// Only the birth plan is shared between pollen grains. Capture any learned
// offsets and later growth at release, even for a donor with cached DNA.
export function eyePlan(body, rows = body.eyeResponses) {
  return rows.filter(born).map(genes);
}

export function releaseEyes(body, rows = body.eyeResponses) {
  const changes = [];
  for (const r of rows) {
    const inherited = transmit(body, r);
    if (born(r)) {
      if (inherited) changes.push({ policyOrigin: r.policyOrigin, inherited });
    } else if (developed(r) && living(body, r)) changes.push({ ...genes(r), inherited });
  }
  return changes;
}

// Follow the actual organ tract at fertilization. Developed eyes travel with
// the growth program and must be expressed on matching tissue before use.
// Only the parent's living developed eyes can be passed on, never a growing
// archive of unused connections. Ephemeral grown/ addresses stay local.
export function inheritEyes(child, parent, donor, chance, draw, chemical = false, bearing) {
  const key = chemical ? 'dyeReceptors' : 'eyeResponses';
  const rows = child[key] = [];
  const plan = chemical ? donor?.dyeGenes : donor?.eyeGenes;
  const changes = chemical ? donor?.dyeChanges : donor?.eyeChanges;
  if (!child.massPoints) return;
  for (const p of child.massPoints) {
    if (p.nodeType !== N.EYE) continue;
    const donated = donor && donor.donorFrame !== donor.loci.includes(p.policyOrigin);
    const source = eyeRow(donated ? plan : parent[key], p);
    const offset = !source ? null : donated
      ? changes.find(r => r.policyOrigin === p.policyOrigin)?.inherited
      : transmit(parent, source);
    rows.push(response(identity(p), draw, source, chance, offset, chemical, bearing));
  }
  const pollen = donor && !donor.donorFrame;
  const candidates = pollen ? changes : parent[key];
  let matches;
  for (const r of candidates) {
    if (!developed(r) || (!pollen && !living(parent, r))) continue;
    if (matches === undefined) matches = inheritedSites(child, { proofs: collectProofs(candidates) });
    if (!matches?.(r.policyOrigin)) continue;
    const { policyOrigin, target, materialProof } = r;
    rows.push(response({ policyOrigin, target, ...(materialProof && { materialProof }) },
      draw, r, chance, pollen ? r.inherited : transmit(parent, r), chemical, bearing));
  }
}

export function strength(p) {
  return p.seesTarget ? p.eyeTransmission * (1 - p.nearestTargetMagnitude) : 0;
}

export function inspectEyeResponses(body) {
  if (!body.eyeResponses) return;
  const g = body.modulation?.gene;
  const active = g?.enabled && g.reliance && body.massPoints.some(p => !p.detached && p.nodeType === N.NEURON);
  const result = [];
  body.massPoints.forEach((p, index) => {
    if (p.nodeType !== N.EYE || p.detached) return;
    const r = eyeRow(body.eyeResponses, p);
    result.push({ index, target: r.target === EyeTargetType.PARTICLE ? 'food' : 'body',
      drive: r.drive, steer: Math.PI * r.steer, signal: strength(p),
      ...(r.radial !== undefined && { radial:r.radial, lateral:r.lateral }),
      inherited: r.inherited?.slice() ?? null,
      learned: active ? (r.learned ?? r.inherited)?.slice() ?? Array(6).fill(0) : null });
  });
  return result;
}

const bounded = (v, limit = 1) => Number.isFinite(v) && Math.abs(v) <= limit;
const vector = (a, n, limit) => Array.isArray(a) && a.length === n && a.every(v => bounded(v, limit));
const retained = v => vector(v, 6, 2) && v.some(nonzero);
function validBearing(r, chemical, rules) {
  const present = Object.hasOwn(r, 'radial') || Object.hasOwn(r, 'lateral');
  const expected = !chemical && (rules === undefined ? present : rules >= BEARING_RULES);
  return expected ? bounded(r.radial) && bounded(r.lateral) : !present;
}
function validGene(r, chemical, rules) {
  return typeof r?.policyOrigin === 'string' && r.policyOrigin.length <= 216 &&
    (born(r) || developed(r) || r.policyOrigin.startsWith('grown/')) && validPointProof(r) &&
    (r.target === EyeTargetType.PARTICLE || r.target === EyeTargetType.FOREIGN_BODY_POINT) &&
    bounded(r.drive) && bounded(r.steer) && validBearing(r, chemical, rules) && vector(r.inputs, chemical ? 12 : 8, 1) &&
    (chemical ? typeof r.enabled === 'boolean' && Number.isFinite(r.hue) && r.hue >= 0 && r.hue < 1
      : r.enabled === undefined && r.hue === undefined);
}

function matchesPlan(rows, points) {
  const planned = new Map();
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.nodeType === N.EYE) planned.set(p.policyLocus ?? 'embryo/' + i, p.eyeTargetType ?? EyeTargetType.PARTICLE);
  }
  for (const r of rows) {
    if (!born(r)) continue;
    if (r.target !== planned.get(r.policyOrigin)) return false;
    planned.delete(r.policyOrigin);
  }
  return !planned.size;
}

export function validEyePlan(genome, live, chemical = false, rules) {
  const rows = chemical ? genome.dyeGenes : genome.eyeGenes;
  if (!Array.isArray(rows) || !rows.every(r => validGene(r, chemical, rules) && born(r) &&
    r.learned === undefined && r.inherited === undefined && r.trace === undefined) ||
    !matchesPlan(rows, genome.blueprintPoints)) return false;
  if (!live) return true;
  const expected = (chemical ? live.dyeReceptors : live.eyeResponses).filter(born);
  return expected.length === rows.length && rows.every((r, i) => {
    const a = expected[i];
    return a.policyOrigin === r.policyOrigin && a.target === r.target && a.drive === r.drive &&
      a.hue === r.hue && a.enabled === r.enabled && a.steer === r.steer &&
      a.radial === r.radial && a.lateral === r.lateral && a.inputs.every((v, j) => v === r.inputs[j]);
  });
}

export function validEyeRelease(rows, genes, adaptive, chemical = false, rules) {
  if (!Array.isArray(rows) || !genes) return false;
  const keys = new Set();
  for (const r of rows) {
    if (typeof r?.policyOrigin !== 'string' || keys.has(r.policyOrigin)) return false;
    keys.add(r.policyOrigin);
    if (r.learned !== undefined || r.trace !== undefined) return false;
    if (developed(r)) {
      if (!validGene(r, chemical, rules) || (r.inherited !== null && !(adaptive && retained(r.inherited)))) return false;
    } else if (!adaptive || Object.hasOwn(r,'radial') || Object.hasOwn(r,'lateral') ||
      !retained(r.inherited) || !genes.some(g => g.policyOrigin === r.policyOrigin)) return false;
  }
  return true;
}

export function validEyeResponses(body, chemical = false, rules) {
  const rows = chemical ? body.dyeReceptors : body.eyeResponses;
  if (!Array.isArray(rows)) return false;
  const keys = new Set(), arrays = new Set();
  for (const r of rows) {
    if (!validGene(r, chemical, rules) || (r.inherited !== null && !(body.modulation && retained(r.inherited)))) return false;
    if (r.policyOrigin.startsWith('grown/') && (r.inherited !== null || !living(body, r))) return false;
    const key = r.policyOrigin + ':' + r.target + ':' + (r.materialProof ?? '');
    if (keys.has(key)) return false;
    keys.add(key);
    if (r.learned === null ? r.trace !== null : !body.modulation?.state || !living(body, r) ||
        !vector(r.learned, 6, 2) || !vector(r.trace, 6, 6)) return false;
    for (const a of [r.inputs, r.inherited, r.learned, r.trace]) {
      if (a === null) continue;
      if (arrays.has(a)) return false;
      arrays.add(a);
    }
  }
  return matchesPlan(rows, body.blueprintPoints) && body.massPoints.every(p =>
    p.nodeType !== N.EYE || p.detached || !!eyeRow(rows, p));
}
