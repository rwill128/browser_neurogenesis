import { NodeType } from '../full-sim/js/classes/constants.js';
import { FOOT_RULES } from '../full-sim/js/engine/land.mjs';

// Describe germline origin, independent of present-day organ function,
// subsequent mutation and which controller was received. This is evidence
// about one conception only. It is never part of an exported gamete.
export const TRACTS = 51;
const locus = /^locus\/(0|[1-9]\d*)\/(0|[1-9]\d*)$/;
const id = (n) => Number.isSafeInteger(n) && n >= 0;

export function recordSource(child, frame, other, copied) {
  const loci = [];
  const receipt = { frame: frame.record.id, loci };
  if (copied.length) {
    const chosen = new Set(copied);
    const inherited = (parent) =>
      new Map(parent.genome.blueprintPoints.map((p) => [p.policyLocus, p.nodeType]));
    const a = inherited(frame),
      b = inherited(other);
    // Remember both alternatives only where the parents differed. The
    // two plans can die before the seed even settles. Surviving positions
    // are in final blueprint order, after loss, duplication and mutation.
    for (let i = 0; i < child.blueprintPoints.length; i++) {
      const key = child.blueprintPoints[i].policyLocus;
      if (!key) continue;
      if (chosen.has(key)) loci.push(key);
      if (a.has(key) && b.has(key) && a.get(key) !== b.get(key))
        (receipt.choices ??= []).push(i, a.get(key), b.get(key));
    }
  }
  child.alleleSource = receipt;
}

// A final role matching the wrong parent by coincidence does not qualify.
// Bit one is an imported role. Bit two records a distinct contribution
// from the frame at another position where the parents also differed.
export function roleMask(body) {
  const r = body.alleleSource;
  if (!r?.choices) return 0;
  let mask = 0;
  for (let i = 0; i < r.choices.length; i += 3) {
    const p = body.blueprintPoints[r.choices[i]];
    const imported = r.loci.includes(p.policyLocus);
    if (p.nodeType === r.choices[i + (imported ? 2 : 1)]) mask |= imported ? 1 : 2;
  }
  return mask;
}

export function inspectCross(body) {
  const r = body.alleleSource;
  if (!r) return;
  const shared = [];
  const choices = r.choices ?? [];
  for (let i = 0; i < choices.length; i += 3) {
    const index = choices[i];
    const imported = r.loci.includes(body.blueprintPoints[index].policyLocus);
    const seedFrame = r.frame === body.parentBodyId;
    shared.push([
      index,
      choices[i + (seedFrame ? 1 : 2)],
      choices[i + (seedFrame ? 2 : 1)],
      seedFrame === imported ? 1 : 0,
    ]);
  }
  return { frame: r.frame, copied: r.loci.length, shared };
}

export function validSource(body, rules) {
  const receipt = body.alleleSource,
    pollen = body.pollenParentId,
    mother = body.parentBodyId;
  if (rules < TRACTS || pollen == null) return receipt === undefined;
  if (
    !receipt ||
    !id(pollen) ||
    !id(mother) ||
    mother === pollen ||
    (receipt.frame !== mother && receipt.frame !== pollen) ||
    !Array.isArray(receipt.loci) ||
    !Array.isArray(body.blueprintPoints) ||
    receipt.loci.length > body.blueprintPoints.length ||
    (body.id !== -1 && (!id(body.id) || Math.max(pollen, mother) >= body.id))
  )
    return false;
  // Both parents had each such position before conception. Its first
  // bearer cannot be younger than either parent. The archive retains the
  // full slot number independently of the compact recording format.
  function shared(key) {
    const match = typeof key === 'string' && locus.exec(key);
    return match && Number(match[1]) <= Math.min(mother, pollen) && id(Number(match[2]));
  }
  if (receipt.choices !== undefined) {
    const a = receipt.choices;
    const last = rules >= FOOT_RULES ? NodeType.FOOT : NodeType.REPULSOR;
    if (!Array.isArray(a) || a.length % 3 || a.length > 3 * body.blueprintPoints.length) return false;
    for (let i = 0; i < a.length; i += 3) {
      if (
        !id(a[i]) ||
        a[i] >= body.blueprintPoints.length ||
        (i && a[i] <= a[i - 3]) ||
        !id(a[i + 1]) ||
        a[i + 1] > last ||
        !id(a[i + 2]) ||
        a[i + 2] > last ||
        a[i + 1] === a[i + 2]
      )
        return false;
      if (!shared(body.blueprintPoints[a[i]].policyLocus)) return false;
    }
  }
  if (!receipt.loci.length) return true;
  const wanted = new Set(receipt.loci);
  let i = 0;
  for (const p of body.blueprintPoints) {
    if (!wanted.has(p.policyLocus)) continue;
    if (!shared(p.policyLocus) || p.policyLocus !== receipt.loci[i++]) return false;
  }
  return wanted.size === receipt.loci.length && i === receipt.loci.length;
}

// At fertilization one parent supplied the spring graph, the other the
// growth program. Their contributions to individual frame cells can differ.
export function programParent(body, frame) {
  const { parentBodyId: parent, pollenParentId: donor } = body;
  if (!id(body.id)) return;
  if (!id(parent) || !(parent < body.id)) return;
  if (donor == null) return frame === undefined ? parent : undefined;
  if (!id(donor) || donor >= body.id || donor === parent) return;
  if (frame === parent) return donor;
  if (frame === donor) return parent;
}
