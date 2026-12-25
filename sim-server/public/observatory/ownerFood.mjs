import { digestibility } from './seedDiet.mjs';
import config from '../full-sim/js/config.js';
import { FOOD_RANGE, foodTarget, foodOffer } from '../full-sim/js/classes/foodCourse.mjs';
import { NodeType as N } from '../full-sim/js/classes/constants.js';
import { feedingActivity } from '../full-sim/js/classes/dyeChemistry.mjs';
import { binRuns, wrapDelta } from '../full-sim/js/engine/topology.mjs';

// One signed mouth index (negative for a seed), displacement, drift and
// opening offer. The last three words return the final displayed stroke,
// after it has competed with prey, spacing and habitat preferences.
export const FOOD_SIZE = 9;
const pending = new WeakMap();
const scratch = {};
const state = Symbol('food observation');
const WATCH = 1, SEARCH = 2, SEEDS = 4;
const bins = [];

// Called only on a fresh thrust command with food sensing enabled. The
// motor lane reads a frozen food grid. Custom selectors run here.
export function packFood(body,d,at,cells) {
  const grid = body.spatialGrid, hooks = grid?.observeFood;
  if (!grid || hooks?.course || hooks?.seedCourse || hooks?.noCourse) return false;
  const g = body.motionGene;
  d[at] = 0;
  d[at+6] = grid.watchCourse ? WATCH : 0;
  if (!body.numEaterNodes || (g.foodApproach === .5 && g.foodCross === .5)) return true;
  const search = cells?.foodSignals && cells.foodParticles && (!grid.seedCourse || cells.seedSignals);
  if (search) d[at+6] |= SEARCH | (cells.seedSignals ? SEEDS : 0);
  const cue = search ? undefined : foodTarget(body,config,scratch);
  if (grid.watchCourse && (cue || search)) {
    let row = pending.get(body);
    if (!row) pending.set(body,row={});
    row.target = cue?.target;
    row.particles = search ? cells.foodParticles : undefined;
  }
  if (!cue) return true;
  const site = body.massPoints.indexOf(cue.mouth) + 1;
  d[at] = cue.seed ? -site : site;
  d[at+1] = cue.dx;
  d[at+2] = cue.dy;
  d[at+3] = cue.vx;
  d[at+4] = cue.vy;
  d[at+5] = g.mealBias !== undefined && g.preySense && body.numPredatorNodes
    ? foodOffer(body,cue.target,cue.seed) : 0;
  cue.target = cue.mouth = undefined;
  return true;
}

// The resident list runs forward in particle order. Keep strict comparisons
// so an equal-distance grain wins before a seed at the same mouth, while
// the seed of an earlier mouth beats a later grain. Neither spends stock.
function findMeal(body,food,d,at,withSeeds) {
  const {width,height,size,heads,next,ranks,xy,n,signals} = food;
  const seeds = withSeeds && food.seeds, values = seeds && seeds.values;
  let limit = FOOD_RANGE**2, winner = -1, mouth, dx, dy, match;
  for (let i=0; i<body.massPoints.length; i++) {
    const p = body.massPoints[i];
    if (p.nodeType !== N.EATER || p.detached || !feedingActivity(p)) continue;
    const {x,y} = p.pos, reach = Math.sqrt(limit);
    const count = binRuns(bins,x-reach,y-reach,x+reach,y+reach,width,height,size);
    for (let j=0; j<count; j+=2) for (let bin=bins[j]; bin<=bins[j+1]; bin++) {
      for (let slot=heads[bin]-1; slot>=0; slot=next[slot]-1) {
        const index = ranks[slot], pos = 2*(n+index);
        const a = wrapDelta(xy[pos]-x,width), b = wrapDelta(xy[pos+1]-y,height);
        const distance = a*a+b*b;
        if (!(distance < limit && signals[3*index+2] > 0)) continue;
        limit = distance;
        mouth = i+1;
        winner = index;
        dx = a;
        dy = b;
      }
    }
    if (seeds && limit>0) for (let j=0; j<count; j+=2) for (let bin=bins[j]; bin<=bins[j+1]; bin++) {
      for (let index=seeds.heads[bin]-1; index>=0; index=values[8*index]-1) {
        const k = 8*index;
        if (values[k+5] === body.id) continue;
        const a = wrapDelta(values[k+1]-x,width), b = wrapDelta(values[k+2]-y,height);
        const distance = a*a+b*b;
        if (distance >= limit) continue;
        const affinity = digestibility(body.dispersalGenes,values[k+6]);
        if (!(affinity>0)) continue;
        limit = distance;
        mouth = -i-1;
        winner = index;
        match = affinity;
        dx = a;
        dy = b;
      }
    }
  }
  if (winner < 0) return -1;
  d[at] = mouth;
  d[at+1] = dx;
  d[at+2] = dy;
  if (mouth<0) {
    d[at+3] = values[8*winner+3];
    d[at+4] = values[8*winner+4];
    d[at+5] = values[8*winner+7]*match;
  } else {
    d[at+3] = signals[3*winner];
    d[at+4] = signals[3*winner+1];
    d[at+5] = signals[3*winner+2];
  }
  return winner;
}

function capture(body,mouth,target,vector) {
  body.spatialGrid[state].vector = mouth ? vector : null;
}

export function readFood(body,d,at,cells) {
  const grid = body.spatialGrid;
  const cue = grid[state] ??= {};
  const mode = d[at+6];
  if ((mode & SEARCH) && !cells?.food?.signals) return false;
  if ((mode & SEEDS) && !cells.food.seeds) return false;
  cue.index = mode & SEARCH ? findMeal(body,cells.food,d,at,mode & SEEDS) : -1;
  cue.vector = undefined;
  grid.watchCourse = mode & WATCH ? capture : undefined;
  const site = d[at];
  grid.foodSample = site ? cue : null;
  if (!site) return true;
  cue.mouth = body.massPoints[Math.abs(site)-1];
  cue.seed = site < 0;
  cue.dx = d[at+1];
  cue.dy = d[at+2];
  cue.vx = d[at+3];
  cue.vy = d[at+4];
  cue.offer = d[at+5];
  return true;
}

export function writeFood(body,d,at) {
  const grid = body.spatialGrid;
  const vector = grid[state].vector;
  grid.foodSample = grid.watchCourse = undefined;
  // A held command keeps its previous arrow. A fresh miss clears it.
  d[at+6] = (d[at+6] & (SEARCH|SEEDS)) * 4 + (vector === undefined ? 0 : vector === null ? 1 : 2);
  if (vector) {
    // The unmixed stroke also has a residual rhythm fraction. Reuse
    // the displacement slot now that the controller has consumed it.
    d[at+1] = vector.keep ?? NaN;
    d[at+2] = grid[state].index;
    d[at+7] = vector.x;
    d[at+8] = vector.y;
  }
}

export function commitFood(body,d,at,stats) {
  if (stats && (d[at+6] & (SEARCH*4))) {
    stats.foodSearches++;
    if (d[at+6] & (SEEDS*4)) stats.seedSearches++;
  }
  const grid = body.spatialGrid;
  if (!grid.watchCourse) return;
  const mode = d[at+6] & 3, site = d[at];
  const row = pending.get(body), index = d[at+2];
  const target = mode === 2 && index >= 0
    ? site < 0 ? grid.seedCourse.mote(index) : row.particles[index]
    : row?.target;
  if (row) row.target = row.particles = undefined;
  if (mode === 1) grid.watchCourse(body);
  else if (mode === 2 && target) {
    const v = {x:d[at+7],y:d[at+8]};
    if (!Number.isNaN(d[at+1])) v.keep = d[at+1];
    grid.watchCourse(body,body.massPoints[Math.abs(site)-1],target,v,site<0);
  }
}
