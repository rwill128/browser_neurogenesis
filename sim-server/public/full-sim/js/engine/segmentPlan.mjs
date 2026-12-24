// A section is a position along a body, a group is a shared set of
// instructions. The sign identifies the side. Neither is a policy ID.
export const SEGMENT_RULES = 186;
export const LONG_SEGMENT_RULES = 187;
export const SPINE_RECRUITMENT_RULES = 189;
export const MAX_SECTIONS = 40;
export const maxSections = (rules = LONG_SEGMENT_RULES) => rules >= LONG_SEGMENT_RULES ? MAX_SECTIONS : 24;
export const sectionOf = p => Math.abs(p.segmentSite) >> 3;
export const depthOf = p => Math.abs(p.segmentSite) & 7;

export function validSegmentSite(site, rules = LONG_SEGMENT_RULES) {
  return rules >= SEGMENT_RULES && Number.isInteger(site) && Math.abs(site) >= 8 &&
    Math.abs(site) < (maxSections(rules)+1)*8 &&
    (Math.abs(site)&7) <= 2 && (site > 0 || (site&7) !== 0);
}

// Pruning, fusion and independent branches can interrupt a row. A
// surviving address still identifies exactly one inherited position.
export function validSegments(points, rules) {
  let groups, seen, radial = false;
  for (const p of points) {
    if (p?.frameSite !== undefined) radial = true;
    if (p?.segmentSite === undefined && p?.segmentGroup === undefined) continue;
    if (!validSegmentSite(p.segmentSite, rules) ||
        !Number.isInteger(p.segmentGroup) || p.segmentGroup < 1 || p.segmentGroup > maxSections(rules))
      return false;
    if (!groups) { groups = []; seen = new Set(); }
    const group = groups[sectionOf(p)] ??= p.segmentGroup;
    if (group !== p.segmentGroup || seen.has(p.segmentSite)) return false;
    seen.add(p.segmentSite);
  }
  return !(groups && radial);
}

// Check inherited links, including every interval after the first hinge.
// This says nothing about whether the corresponding tissue is still alive.
export function hasIntactSpine({blueprintPoints, blueprintSprings}) {
  const centers = [];
  let count = 0;
  for (const [i,p] of blueprintPoints.entries()) if (p.segmentSite && !depthOf(p)) {
    centers[sectionOf(p)] = i;
    count++;
  }
  if (count < 3 || centers.length !== count+1) return false;
  for (let i=1; i<count; i++) {
    const a = centers[i], b = centers[i+1];
    if (a === undefined || b === undefined || !blueprintSprings?.some(({p1Index:x,p2Index:y}) =>
      a===x && b===y || a===y && b===x)) return false;
  }
  return true;
}

// After pruning, a surviving section can still regulate its neighbors.
// Extend that axis along an unbranched chain of existing joints. Never
// dismantle a working axis or unlink a paired or repeating limb row.
export function recruitSpine(points, springs, draw) {
  const n = points.length;
  if (n < 3 || n > MAX_SECTIONS || points.some(p=>p.fork) || springs?.length !== n-1 ||
      !validSegments(points, SPINE_RECRUITMENT_RULES)) return false;
  const center = p => p.segmentSite && !depthOf(p);
  const centers = points.filter(center);
  if (!centers.length || centers.length > 2) return false;
  const rows = new Set();
  for (const p of points) if (depthOf(p)) {
    if (points.some(q => q.segmentSite === -p.segmentSite)) return false;
    if (!p.organRepeat) continue;
    const row = 3*p.segmentGroup + depthOf(p);
    if (rows.has(row)) return false;
    rows.add(row);
  }

  const links = points.map(() => []);
  for (const {p1Index:a, p2Index:b} of springs) {
    if (!Number.isInteger(a) || !Number.isInteger(b) || !links[a] || !links[b] || a === b) return false;
    links[a].push(b);
    links[b].push(a);
    if (links[a].length > 2 || links[b].length > 2) return false;
  }
  let i = links.findIndex(a => a.length === 1), prior = -1;
  if (i === -1) return false;
  const path = [];
  while (i !== undefined) {
    path.push(points[i]);
    const next = links[i].find(j => j !== prior);
    prior = i;
    i = next;
  }
  if (path.length !== n) return false;
  const [first, last] = path.filter(center);
  if (last ? sectionOf(first) > sectionOf(last) : draw() < .5) path.reverse();

  // Keep the surviving centers' expression groups. Newly recruited
  // positions inherit their own organs, even when the chain bends back.
  const used = new Set(centers.map(p => p.segmentGroup));
  let group = 1;
  for (const [index,p] of path.entries()) {
    if (!center(p)) {
      while (used.has(group)) group++;
      p.segmentGroup = group++;
      p.organRepeat = true;
    }
    p.segmentSite = (index+1)*8;
  }
  return true;
}

// A spoke, its extension, a diagonal support and a spinal joint are
// separate materials. Their mirror images share a starting draw.
export function segmentLinkKey(a,b) {
  if (!a.segmentSite || !b.segmentSite) return;
  if (sectionOf(a) > sectionOf(b) || (sectionOf(a) === sectionOf(b) && depthOf(a)>depthOf(b)))
    [a,b]=[b,a];
  const kind = sectionOf(a) === sectionOf(b) ? 'local' : 'span';
  return kind + '/' + a.segmentGroup + '/' + b.segmentGroup + '/' + depthOf(a) + '/' + depthOf(b);
}

// Compare inherited positions, never the current number of living cells.
// A rotated or pruned cell may change array index. A splice shifts the
// rear of the axis while preserving the identity of both terminal cells.
export function segmentEdit(before, after) {
  const centers=points=>points.filter(p=>p.segmentSite && !depthOf(p)).sort((a,b)=>sectionOf(a)-sectionOf(b));
  const a=centers(before), b=centers(after);
  if (!a.length && b.length>=3 && !before.some(p=>p.segmentSite)) return {kind:'axis',to:b.length};
  if (a.length<3 || b.length<3 || !a[0].policyLocus || a[0].policyLocus!==b[0].policyLocus ||
      a.at(-1).policyLocus!==b.at(-1).policyLocus) return;
  if (a.length===b.length && a.every((p,i)=>p.policyLocus===b[i].policyLocus)) {
    const added=after.filter(p=>depthOf(p) && !before.some(q=>q.segmentSite===p.segmentSite));
    if (!added.length || !added.every(p=>added.some(q=>q.segmentSite===-p.segmentSite))) return;
    if (added.every(p=>depthOf(p)===1)) return {kind:'row',pairs:added.length/2};
    if (added.every(p=>depthOf(p)===2 && before.some(q=>q.segmentSite===p.segmentSite-Math.sign(p.segmentSite))))
      return {kind:'tips',pairs:added.length/2};
    return;
  }
  if (Math.abs(a.length-b.length)!==1 || sectionOf(a.at(-1))===sectionOf(b.at(-1))) return;
  const [short,long]=a.length<b.length ? [a,b] : [b,a];
  const at=short.findIndex((p,i)=>p.policyLocus!==long[i].policyLocus);
  if (at<=0 || !short.every((p,i)=>p.policyLocus===long[i+Number(i>=at)].policyLocus)) return;
  return {kind:'splice',from:a.length,to:b.length,section:sectionOf(long[at])};
}
