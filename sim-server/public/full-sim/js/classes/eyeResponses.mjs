// Each eye owns a pair of reflexes and a projection into the recurrent units.
// Logical organ addresses survive reordering. A new eye in an old slot cannot
// claim another eye's learning, even if a compacted growth address collides.
import { NodeType as N, EyeTargetType } from './constants.js';
import { mulberry32 } from '../engine/random.mjs';
import { inheritedSites } from './deferredPolicy.mjs';
import { collectProofs, validPointProof } from '../engine/materialIdentity.mjs';
import { TRIAL } from './trialControl.mjs';

export const EYE_RESPONSE_RULES = 148;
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

function response(id, draw, parent, chance, inherited = null) {
  function allele(v) {
    if (!parent) return signed(draw);
    if (chance > 0 && draw() < chance) v += (draw() - draw()) * .36;
    return Math.max(-1, Math.min(1, v));
  }
  return {
    ...id, drive: allele(parent?.drive), steer: allele(parent?.steer),
    inputs: Array.from({ length: 8 }, (_, i) => allele(parent?.inputs[i])),
    inherited: inherited?.slice() ?? null, learned: null, trace: null,
  };
}

export function seedEyeResponses(body, draw) {
  body.eyeResponses = [];
  for (const p of body.massPoints)
    if (p.nodeType === N.EYE) body.eyeResponses.push(response(identity(p), draw));
}

// Bind freshly grown tissue only after successful placement. A developmental
// address includes the site, visit, mirror, slot and actual supporting tissue.
// The two body-wide sight loci seed new growth without consuming world draws.
export function rebindEyes(body, resetBrain) {
  const rows = body.eyeResponses;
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
    rows.push(response(identity(p), mulberry32(Math.imul(seed ^ p.eyeTargetType, 16777619))));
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
export function eyePlan(body) {
  return body.eyeResponses.filter(born).map(genes);
}

export function releaseEyes(body) {
  const changes = [];
  for (const r of body.eyeResponses) {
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
export function inheritEyes(child, parent, donor, chance, draw) {
  const rows = child.eyeResponses = [];
  if (!child.massPoints) return;
  for (const p of child.massPoints) {
    if (p.nodeType !== N.EYE) continue;
    const donated = donor && donor.donorFrame !== donor.loci.includes(p.policyOrigin);
    const source = eyeRow(donated ? donor.eyeGenes : parent.eyeResponses, p);
    const offset = !source ? null : donated
      ? donor.eyeChanges.find(r => r.policyOrigin === p.policyOrigin)?.inherited
      : transmit(parent, source);
    rows.push(response(identity(p), draw, source, chance, offset));
  }
  const pollen = donor && !donor.donorFrame;
  const candidates = pollen ? donor.eyeChanges : parent.eyeResponses;
  let matches;
  for (const r of candidates) {
    if (!developed(r) || (!pollen && !living(parent, r))) continue;
    if (matches === undefined) matches = inheritedSites(child, { proofs: collectProofs(candidates) });
    if (!matches?.(r.policyOrigin)) continue;
    const { policyOrigin, target, materialProof } = r;
    rows.push(response({ policyOrigin, target, ...(materialProof && { materialProof }) },
      draw, r, chance, pollen ? r.inherited : transmit(parent, r)));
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
      inherited: r.inherited?.slice() ?? null,
      learned: active ? (r.learned ?? r.inherited)?.slice() ?? Array(6).fill(0) : null });
  });
  return result;
}

const bounded = (v, limit = 1) => Number.isFinite(v) && Math.abs(v) <= limit;
const vector = (a, n, limit) => Array.isArray(a) && a.length === n && a.every(v => bounded(v, limit));
const retained = v => vector(v, 6, 2) && v.some(nonzero);
function validGene(r) {
  return typeof r?.policyOrigin === 'string' && r.policyOrigin.length <= 216 &&
    (born(r) || developed(r) || r.policyOrigin.startsWith('grown/')) && validPointProof(r) &&
    (r.target === EyeTargetType.PARTICLE || r.target === EyeTargetType.FOREIGN_BODY_POINT) &&
    bounded(r.drive) && bounded(r.steer) && vector(r.inputs, 8, 1);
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

export function validEyePlan(genome, live) {
  const rows = genome.eyeGenes;
  if (!Array.isArray(rows) || !rows.every(r => validGene(r) && born(r) &&
    r.learned === undefined && r.inherited === undefined && r.trace === undefined) ||
    !matchesPlan(rows, genome.blueprintPoints)) return false;
  if (!live) return true;
  const expected = live.eyeResponses.filter(born);
  return expected.length === rows.length && rows.every((r, i) => {
    const a = expected[i];
    return a.policyOrigin === r.policyOrigin && a.target === r.target && a.drive === r.drive &&
      a.steer === r.steer && a.inputs.every((v, j) => v === r.inputs[j]);
  });
}

export function validEyeRelease(rows, genes, adaptive) {
  if (!Array.isArray(rows) || !genes) return false;
  const keys = new Set();
  for (const r of rows) {
    if (typeof r?.policyOrigin !== 'string' || keys.has(r.policyOrigin)) return false;
    keys.add(r.policyOrigin);
    if (r.learned !== undefined || r.trace !== undefined) return false;
    if (developed(r)) {
      if (!validGene(r) || (r.inherited !== null && !(adaptive && retained(r.inherited)))) return false;
    } else if (!adaptive || !retained(r.inherited) || !genes.some(g => g.policyOrigin === r.policyOrigin)) return false;
  }
  return true;
}

export function validEyeResponses(body) {
  const rows = body.eyeResponses;
  if (!Array.isArray(rows)) return false;
  const keys = new Set(), arrays = new Set();
  for (const r of rows) {
    if (!validGene(r) || (r.inherited !== null && !(body.modulation && retained(r.inherited)))) return false;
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
