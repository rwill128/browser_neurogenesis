// Development addresses belong to the blueprint. Only the final rotation
// and translation into the water come from the current, deforming mesh.
import { MovementType } from '../classes/constants.js';
import { depthOf, sectionOf } from './segmentPlan.mjs';
import { carryBud, clearGrowthSite } from './growthSites.mjs';
import { mulberry32 } from './random.mjs';
import { withRandomSource } from './randomScope.mjs';

const mobile = [MovementType.FLOATING, MovementType.NEUTRAL];
const tau = Math.PI * 2;
const clamp = (x, low, high) => Math.max(low, Math.min(high, x));

// Choose a complete row, never a different "outermost" cell after a
// sibling flexes, dies or grows. The side of a paired limb sets chirality.
function homologs(plan, offset) {
  const rows = new Map(), spine = [];
  for (const p of plan) {
    if (p.segmentSite && !depthOf(p)) {
      spine.push(p);
      continue;
    }
    if (!p.frameSite && !p.segmentSite) continue;
    const row = p.segmentSite ? Math.abs(p.segmentSite) : Math.abs(p.frameSite) & 15;
    if (!rows.has(row)) rows.set(row, []);
    rows.get(row).push(p);
  }
  const tips = [...rows.values()].filter(group => group.length > 1 && group.length <= 8 &&
    !group.some(p => plan.some(q => p.segmentSite
      ? q.segmentSite && sectionOf(q) === sectionOf(p) && depthOf(q) > depthOf(p)
      : q.frameSite && (Math.abs(q.frameSite) >> 4) === (Math.abs(p.frameSite) >> 4) &&
        (Math.abs(q.frameSite) & 7) > (Math.abs(p.frameSite) & 7))));
  if (tips.length) {
    const group = tips[Math.floor(offset * tips.length)];
    return group.map(p => ({p, hand:(p.segmentSite ?? p.frameSite) < 0 ? -1 : 1}));
  }
  // A bare segment can bud on both sides of the same longitudinal rod.
  if (spine.length > 1) {
    spine.sort((a,b) => sectionOf(a) - sectionOf(b));
    const i = 1 + Math.floor(offset * (spine.length-1));
    return [-1,1].map(hand => ({p:spine[i], axis:spine[i-1], hand, turn:hand*Math.PI/2}));
  }
}

// For an unpatterned animal or an explicit copy count, sample the convex
// outline of the *inherited* shape. A corner can support more than one ray.
function rays(plan, gene) {
  const result = [], count = gene.copies || 1;
  for (let i=0; i<count; i++) {
    const bearing = tau * (gene.offset + i/count);
    const x = Math.cos(bearing), y = Math.sin(bearing);
    let best = -Infinity, p;
    for (const q of plan) {
      const score = q.relX*x + q.relY*y;
      if (score > best) { best = score; p = q; }
    }
    if (p) result.push({p, bearing, hand:1});
  }
  return result;
}

export function stageRoots(body, gene) {
  const plan = body.blueprintPoints;
  const roots = (!gene.copies && homologs(plan,gene.offset)) || rays(plan,gene);
  for (const root of roots) {
    if (root.axis) continue;
    const {p} = root;
    const i = plan.indexOf(p);
    let best = -Infinity;
    for (const s of body.blueprintSprings) {
      const q = plan[s.p1Index === i ? s.p2Index : s.p2Index === i ? s.p1Index : -1];
      if (!q) continue;
      const dx = p.relX-q.relX, dy = p.relY-q.relY;
      // A radial spoke points away from its hub. A segmented appendage
      // extends along its own shaft, regardless of the spine's orientation.
      const angle = Math.atan2(dy,dx);
      const turn = root.bearing == null ? 0 : root.bearing-angle;
      const score = root.bearing != null ? Math.cos(turn) : p.segmentSite
        ? Number(sectionOf(q) === sectionOf(p) && depthOf(q) === depthOf(p)-1)
        : -Math.hypot(q.relX - plan[0].relX, q.relY - plan[0].relY);
      if (score > best) { best = score; root.axis = q; root.turn = turn; }
    }
  }
  return roots;
}

function supports(body, site, stage) {
  const gene = site.sequence;
  const roots = stageRoots(body,gene);
  const live = new Map(), built = new Map(), prefix = 'dev/'+site.id+'/';
  for (const p of body.massPoints) {
    if (p.detached || !p.policyOrigin) continue;
    live.set(p.policyOrigin,p);
    if (p.policyOrigin.startsWith(prefix)) {
      const [step,slot] = p.policyOrigin.slice(prefix.length).split('/',2);
      built.set(step+'/'+slot,p);
    }
  }
  const result = [];
  for (const [slot,root] of roots.entries()) {
    const prior = i => i < 0 ? live.get(root.p.policyLocus) : built.get(i+'/'+slot);
    const base = prior(stage.from);
    const axis = stage.from < 0 ? live.get(root.axis?.policyLocus) : prior(gene.stages[stage.from].from);
    if (!base || !axis) continue;
    const source = body.springs.find(s => !s.detached &&
      ((s.p1 === base && s.p2 === axis) || (s.p2 === base && s.p1 === axis)));
    if (source) result.push({slot, base, axis, source, hand:root.hand, turn:stage.from < 0 ? root.turn : 0});
  }
  return result;
}

// A blocked set rolls back as a unit. There is no extra copy on the
// unblocked side and no reroll of role, support or material on a retry.
// The usual paid maturation pass rechecks each bud as the animal moves.
export function proposeStage(body, site, profile, development, config, reefs) {
  const gene = site.sequence, stage = gene.stages[development.use];
  const roots = supports(body,site,stage);
  const first = body.massPoints.length, edge = body.springs.length;
  if (!roots.length || first + roots.length > config.GROWTH_MAX_POINTS_PER_CREATURE)
    return {nodesAdded:0};
  const seed = site.seed ^ Math.imul(development.use + 1, 0x9e3779b9);
  // Variation is per individual and stage, not per attempt. Reflections
  // keep opposite turns even if that individual expresses a different bend.
  const turn = stage.angle + (gene.spread ?
    gene.spread * (2*mulberry32(seed ^ Math.imul(body.id+1,0x85ebca6b))()-1) : 0);
  const scale = config.BODY_LENGTH_SCALE ?? 1, length = stage.length * scale;
  const pad = Math.max(1, config.GROWTH_MIN_POINT_CLEARANCE_FACTOR);
  const tipAxes = new Map();
  const growthProfile = {...profile, edgeTypeWeights:[{type:stage.rigidLink ? 'rigid' : 'soft',weight:1}]};
  for (const root of roots) {
    const {base,axis,source,hand,slot} = root;
    const dx = base.pos.x-axis.pos.x, dy = base.pos.y-axis.pos.y;
    const angle = Math.atan2(dy,dx) + root.turn + hand*turn;
    const x = base.pos.x + length*Math.cos(angle), y = base.pos.y + length*Math.sin(angle);
    const radius = clamp(base.radius * stage.scale, .5*scale, 12*scale);
    const mass = clamp(base.mass * (radius/base.radius)**2, .1, 2.5);
    const depth = (base.branchDepth ?? 0) + 1;
    const free = depth <= 8 && dx*dx+dy*dy > 1e-12 && body.massPoints.every(p =>
      (x-p.pos.x)**2 + (y-p.pos.y)**2 >= (pad*(p.radius+radius))**2);
    if (!free || !clearGrowthSite(body,[base],x,y,radius,config,reefs)) {
      body.massPoints.length = first;
      body.springs.length = edge;
      return {nodesAdded:0};
    }
    // Reuse the real tissue and spring constructors with the same draw
    // stream per homolog. Never reset the organism's other random streams.
    withRandomSource(mulberry32(seed), () => {
      const p = body._createGrowthPoint({x,y,mass,radius,nodeType:stage.role,anchor:base,
        growthProfile,movementChoices:mobile});
      const bud = {depth, source};
      carryBud(p,base,bud);
      tipAxes.set(p,axis);
      development.mark(p,base,axis,slot,'tip',hand < 0);
      body.massPoints.push(p);
      body._appendGrowthSprings(p,{anchor:base,springAnchors:[base],targetRestLength:length,
        growthProfile,bud});
    });
  }
  return {nodesAdded:roots.length,totalEdgeLength:length*roots.length,tipAxes};
}
