// Tandem duplication and deletion operate on the inherited rest mesh.
// Segment numbers describe order, never an organ's neural identity.
import { newOrganLocus } from '../classes/neuralInheritance.mjs';
import { clearGeometry } from './inheritedGeometry.mjs';
import { sproutPairs } from './segmentLimbs.mjs';
import { room } from './linkGenes.mjs';
import { maxSections, SEGMENT_RULES, sectionOf, validSegments } from './segmentPlan.mjs';

const span = (a,b) => Math.hypot(a.relX-b.relX, a.relY-b.relY);

// A later, unlabelled branch may travel with its only attachment. A bridge
// between sections, or a gap in the backbone, makes this edit ambiguous.
function partition(points, springs, rules) {
  if (!validSegments(points, rules)) return;
  const section = points.map(sectionOf), axis = [];
  for (const [i,p] of points.entries()) {
    if (p.segmentSite && !(p.segmentSite & 7)) axis[section[i]] = i;
  }
  const count = axis.length-1;
  for (let n=1; n<=count; n++) if (axis[n] === undefined) return;
  const spine = new Set();
  let changed;
  do {
    changed = false;
    for (const {p1Index:a,p2Index:b} of springs) {
      if (!points[a] || !points[b] || a === b) return;
      if (!!section[a] !== !!section[b]) {
        section[a] = section[b] = section[a] || section[b];
        changed = true;
      }
      if (section[a] === section[b]) continue;
      if (Math.abs(section[a]-section[b]) !== 1 ||
          !points[a].segmentSite || !points[b].segmentSite) return;
      const centerA = axis[section[a]] === a, centerB = axis[section[b]] === b;
      if (centerA && centerB) spine.add(Math.min(section[a],section[b]));
      else if (!centerA && !centerB) return; // Only a spine or a diagonal brace at a seam.
    }
  } while (changed);
  if (spine.size !== count-1 || section.some(n => !n || n > count)) return;
  return { section, axis, count };
}

function splice(body, config, at, step) {
  const {blueprintPoints:points, blueprintSprings:springs} = body;
  if (body.planChange || !Number.isInteger(at) || at < 2) return false;
  const plan = partition(points,springs,config.EVOLUTION_RULES);
  if (!plan || at >= plan.count || plan.count+step < 3 || plan.count+step > maxSections(config.EVOLUTION_RULES)) return false;
  const {section,axis} = plan;
  const copying = step > 0;
  const size = points.length + step * section.filter(n => n===at).length;
  if (size > config.GROWTH_MAX_POINTS_PER_CREATURE || size < config.OFFSPRING_MIN_BLUEPRINT_POINTS) return false;

  // Move the entire rear assembly one local pitch. Even on a crooked
  // backbone all its internal lengths, orientations and strains survive.
  const center = axis[at], prior = axis[at-1], following = axis[at+1];
  const dx = step * (points[center].relX-points[prior].relX);
  const dy = step * (points[center].relY-points[prior].relY);
  const next = [], edges = [], kept = [], copied = [];
  function shifted(p) {
    const q = {...p, relX:p.relX+dx, relY:p.relY+dy};
    if (q.segmentSite) q.segmentSite += Math.sign(q.segmentSite) * 8 * step;
    return q;
  }
  for (const [i,p] of points.entries()) {
    if (section[i] === at && !copying) continue;
    kept[i] = next.push(section[i] > at ? shifted(p) : p)-1;
  }
  // Append new loci so the old channel order is stable. The copied tissue
  // gets its own control identity when setOrganLoci runs at instantiation.
  if (copying) for (const [i,p] of points.entries()) if (section[i] === at) {
    const q = newOrganLocus(structuredClone(p));
    if (p.segmentSite) {
      q.segmentSite = p.segmentSite;
      q.segmentGroup = p.segmentGroup;
      if (p.flexGene) q.flexGene = {...p.flexGene};
      if (p.organRepeat) q.organRepeat = true;
    }
    copied[i] = next.push(shifted(q))-1;
  }

  // A diagonal belongs to its limb and follows it to the new neighboring
  // center. Duplicate the incoming spinal interval with all its material.
  function add(edge, a, b) {
    const old = span(points[edge.p1Index], points[edge.p2Index]);
    const now = span(next[a], next[b]);
    const restLength = Math.abs(now-old) < 1e-10 ? edge.restLength : edge.restLength * now/old;
    if (!(Number.isFinite(restLength) && restLength >= Math.max(1,next[a].radius+next[b].radius) &&
          restLength <= Math.max(config.NEW_SPRING_REST_LENGTH_MAX,edge.restLength))) return false;
    edges.push({...edge,p1Index:a,p2Index:b,restLength});
    return true;
  }
  for (const edge of springs) {
    const {p1Index:a,p2Index:b} = edge;
    const left = section[a] < section[b] ? a : b, right = left === a ? b : a;
    const join = (l,r) => left === a ? add(edge,l,r) : add(edge,r,l);
    if (section[left] === at && section[right] === at) {
      if (copying && !(add(edge,kept[a],kept[b]) && add(edge,copied[a],copied[b]))) return false;
    } else if (section[right] === at) {
      if (copying) {
        if (!add(edge,kept[a],kept[b])) return false;
        if (left === prior && !join(kept[center],copied[right])) return false;
      } else if (left !== prior && !join(kept[left],kept[following])) return false;
    } else if (section[left] === at) {
      if (copying) {
        if (!join(copied[left],kept[right])) return false;
        if (left !== center && !join(kept[left],copied[center])) return false;
      } else if (left === center && !join(kept[prior],kept[right])) return false;
    } else if (!add(edge,kept[a],kept[b])) return false;
  }
  if (edges.length < Math.floor(size*(config.OFFSPRING_MIN_SPRING_TO_POINT_RATIO ?? 0))) return false;
  // Reject an isolated fragment even when it carries a valid address.
  const reached = new Set([0]);
  for (let n=0; n!==reached.size;) {
    n = reached.size;
    for (const {p1Index:a,p2Index:b} of edges) {
      if (reached.has(a)) reached.add(b);
      if (reached.has(b)) reached.add(a);
    }
  }
  if (reached.size !== size || !clearGeometry(next,edges) || !edges.every(s => room(next,s))) return false;
  body.blueprintPoints = next;
  body.blueprintSprings = edges;
  return true;
}

export const duplicateSegment = (body,config,at) => splice(body,config,at,1);
export const deleteSegment = (body,config,at) => splice(body,config,at,-1);

export function varySegments(body,config,draw,chance) {
  const strength = config.GLOBAL_MUTATION_RATE_MODIFIER;
  if (!(strength > 0) || config.EVOLUTION_RULES < SEGMENT_RULES || config.VARY_ANATOMY === false) return false;
  let count = 0;
  for (const p of body.blueprintPoints) if (p.segmentSite && !(p.segmentSite & 7))
    count = Math.max(count,p.segmentSite>>3);
  if (count < 3) return false;
  chance ??= draw();
  if (chance >= .105*strength) return false;
  if (chance >= .06*strength) return sproutPairs(body,config,draw);
  const at = 2+Math.floor(draw()*(count-2));
  const copy = chance < .038*strength;
  const edit = copy ? duplicateSegment : deleteSegment;
  if (!edit(body,config,at)) return false;
  body._bumpMutationStat?.(copy ? 'segmentDuplicated' : 'segmentLost');
  return true;
}
