// The opening searches already ran on two lanes. Hand each motor lane the
// winning sites, never a second copy of the neighborhood or a live animal.
import { grippedAnimal } from '../full-sim/js/engine/clasps.mjs';
import { MAX_SPACING_GAP } from '../full-sim/js/classes/spacingCourse.mjs';

const PREY = 0, SPACE = 9, WATCH = 15, CHASE = 16, GAP = 18, MEAL = 20;
export const TARGET_SIZE = 28;
const P = 1, S = 2, A = 4, P_CLEAR = 8, S_CLEAR = 16, A_CLEAR = 32;
const pending = new WeakMap();

export function packTargets(body, cells, d, at, turning = true, fang = true) {
  const grid = body.spatialGrid, g = body.motionGene;
  if (grid.observePrey || grid.observeSpacing || grid.observePursuit || grid.observeGripDraw ||
      grid.omitGripDraw || grid.omitPursuitTurn || grid.omitIntercept || grid.omitTargetFidelity ||
      grid.flipKinAt || grid.spareKinOverride !== undefined) return false;

  // An adhesive muscle can react to a real partner even without a fresh
  // thrust command. A target ID cannot replace the clasp or its kin test.
  if (body.muscles?.length && body.numPredatorNodes && g.gripDraw !== undefined && g.gripDraw !== .5) {
    for (const p of body.massPoints) if (p.adhesion > 0 && grippedAnimal(p)) return false;
  }

  d[at+PREY] = d[at+SPACE] = -1;
  let prey, space;
  if ((turning || fang) && g.preySense && body.numPredatorNodes &&
      (g.preyApproach !== .5 || g.preyCross !== .5)) {
    const previous = g.targetFidelity === undefined ? undefined : body.preyTargetId;
    const bias = previous === undefined ? 1 : (1+g.targetFidelity)**2;
    prey = cells?.courses?.prey(cells.slot,body,previous,bias);
    if (prey === undefined) return false; // late, impaired or changed
    if (prey) {
      const {target} = prey;
      const i = body.massPoints.indexOf(prey.fang);
      if (i < 0) return false;
      d[at+PREY] = i;
      d[at+1] = prey.dx;
      d[at+2] = prey.dy;
      d[at+3] = prey.nearest;
      d[at+4] = target.bodyRef.id;
      d[at+5] = target.preyVX;
      d[at+6] = target.preyVY;
      d[at+7] = target.reserve0 ?? target.pointRef?.localReserve ?? 0;
      d[at+8] = target.shell0 ?? target.pointRef?.shell ?? 0;
    }
  }
  if (turning && g.spacingSense && g.spacingWeight > 0) {
    space = cells?.courses?.spacing(cells.slot,body,!!g.spacingSimilar);
    if (space === undefined) return false;
    if (space) {
      const k = at + SPACE, i = body.massPoints.indexOf(space.point);
      if (i < 0) return false;
      d[k] = i;
      d[k+1] = space.best;
      d[k+2] = space.dx;
      d[k+3] = space.dy;
      d[k+4] = space.distance;
      d[k+5] = space.target.bodyRef.id;
    }
  }

  // Only the live inspector needs references to the original two cells.
  // The contact grid keeps those entries stable through all body turns.
  const watch = (grid.watchPrey ? P : 0) | (grid.watchSpacing ? S : 0) | (grid.watchAppetite ? A : 0);
  d[at+WATCH] = watch;
  if ((prey && (watch & P)) || (space && (watch & S))) {
    let row = pending.get(body);
    if (!row) pending.set(body,row={});
    row.prey = prey?.target;
    row.space = space?.target;
  }
  return true;
}

const recorder = Symbol();
class Targets {
  hunt = { target:{bodyRef:{}} };
  near = { target:{bodyRef:{}} };
  spacing() { return this.near.point ? this.near : null; }
  prey() { return this.hunt.fang ? this.hunt : null; }
}

function recordChase(body, fang, owner, point, vector) {
  const row = body.spatialGrid[recorder];
  row.flags |= vector ? P : P_CLEAR;
  if (vector) { row.px = vector.x; row.py = vector.y; }
}
function recordSpacing(body, cue) {
  const row = body.spatialGrid[recorder];
  row.flags |= cue ? S : S_CLEAR;
  if (cue) { row.sx = cue.x; row.sy = cue.y; }
}
function recordAppetite(body, cue) {
  const row = body.spatialGrid[recorder];
  row.flags |= cue ? A : A_CLEAR;
  row.meal = cue;
}

export function readTargets(body, cells, d, at) {
  const grid = body.spatialGrid, watch = d[at+WATCH];
  const row = grid[recorder] ??= new Targets();
  cells.courses = row;
  const prey = row.hunt, space = row.near;
  row.flags = 0;
  grid.watchPrey = watch & P ? recordChase : undefined;
  grid.watchSpacing = watch & S ? recordSpacing : undefined;
  grid.watchAppetite = watch & A ? recordAppetite : undefined;
  const f = d[at+PREY];
  prey.fang = f < 0 ? undefined : body.massPoints[f];
  if (prey.fang) {
    prey.dx = d[at+1];
    prey.dy = d[at+2];
    prey.nearest = d[at+3];
    const target = prey.target;
    target.bodyRef.id = d[at+4];
    target.preyVX = d[at+5];
    target.preyVY = d[at+6];
    target.reserve0 = d[at+7];
    target.shell0 = d[at+8];
  }
  const k = at + SPACE;
  const i = d[k];
  space.point = i < 0 ? undefined : body.massPoints[i];
  if (space.point) {
    space.best = d[k+1];
    space.dx = d[k+2];
    space.dy = d[k+3];
    space.distance = d[k+4];
    space.target.bodyRef.id = d[k+5];
  }
}

// A held motor should leave its last sample alone. An attempted movement
// with no target must clear it. Neither action reaches the live grid until
// the coordinator accepts this particular motor decision.
export function writeTargets(body, d, at) {
  const row = body.spatialGrid[recorder], flags = row.flags;
  d[at+WATCH] = flags;
  if (flags & P) { d[at+CHASE] = row.px; d[at+CHASE+1] = row.py; }
  if (flags & S) { d[at+GAP] = row.sx; d[at+GAP+1] = row.sy; }
  if (flags & A) {
    const r = row.meal;
    let k = at + MEAL;
    d[k++] = r.hunger;
    d[k++] = r.foodValue;
    d[k++] = r.preyValue;
    d[k++] = r.exposure;
    d[k++] = +r.seed;
    d[k++] = r.preyShare;
    d[k++] = r.baseline;
    d[k] = r.weight;
  }
}

export function commitTargets(body, d, at) {
  const flags = d[at+WATCH], grid = body.spatialGrid;
  const row = d[at+PREY] >= 0 || d[at+SPACE] >= 0 ? pending.get(body) : undefined;
  if (flags & A_CLEAR) grid.watchAppetite?.(body,null);
  if (flags & P) {
    const target = row.prey;
    grid.watchPrey?.(body,body.massPoints[d[at+PREY]],target.bodyRef,target.pointRef,
      {x:d[at+CHASE],y:d[at+CHASE+1],dx:d[at+1],dy:d[at+2]});
  } else if (flags & P_CLEAR) grid.watchPrey?.(body);
  if (flags & A) {
    const k = at + MEAL;
    grid.watchAppetite?.(body,{hunger:d[k],foodValue:d[k+1],preyValue:d[k+2],exposure:d[k+3],
      seed:!!d[k+4],preyId:d[at+4],preyShare:d[k+5],baseline:d[k+6],weight:d[k+7]});
  }
  if (flags & S) {
    const g = body.motionGene, target = row.space;
    grid.watchSpacing?.(body,{point:body.massPoints[d[at+SPACE]],owner:target.bodyRef,
      other:target.pointRef,gap:d[at+SPACE+1],preferred:MAX_SPACING_GAP*g.spacingGap,
      similar:!!g.spacingSimilar,weight:g.spacingWeight,x:d[at+GAP],y:d[at+GAP+1]});
  } else if (flags & S_CLEAR) grid.watchSpacing?.(body,null);
  if (row) row.prey = row.space = undefined;
}
