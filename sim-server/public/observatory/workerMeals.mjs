import { feedingRadius } from '../full-sim/js/classes/mouthFringe.mjs';
import config from '../full-sim/js/config.js';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { MAX_PARTICLE_RADIUS } from '../full-sim/js/classes/Particle.js';
import { binRuns, wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { findLinkMeals } from '../full-sim/js/engine/linkFeeding.mjs';

// Relative to the mesh header. An empty range is a proven miss. A negative
// end means the host must search both kinds of mouths, including any prefix
// that did fit. Offsets count doubles, not contacts.
export const NODE_END = 24, LINK_END = 25, FIRST = 26, MEAL_WORDS = 4 * 12;
const runs = [];

function findNodeMeals(body, food, visit) {
  const {width, height, size, heads, next, ranks, xy, n} = food;
  for (let i=0; i<body.massPoints.length; ++i) {
    const p = body.massPoints[i];
    if (p.nodeType !== NodeType.EATER) continue;
    const {x,y} = p.pos, r = feedingRadius(p.radius,body.surfaceGenes?.fringe,config.EVOLUTION_RULES) + MAX_PARTICLE_RADIUS;
    const seam = x<r || x+r>=width || y<r || y+r>=height;
    const count = binRuns(runs,x-r,y-r,x+r,y+r,width,height,size);
    for (let a=0; a<count; a+=2) for (let bin=runs[a]; bin<=runs[a+1]; ++bin) {
      for (let slot=heads[bin]-1; slot>=0; slot=next[slot]-1) {
        const grain = ranks[slot], j = 2*(n+grain);
        let dx=x-xy[j], dy=y-xy[j+1];
        if (seam) {
          dx=wrapDelta(dx,width);
          dy=wrapDelta(dy,height);
        }
        const distSq=dx*dx+dy*dy;
        if (distSq<=r*r && !visit(i,grain,0,distSq,bin)) return false;
      }
    }
  }
  return true;
}

// Workers only propose intersections. The host debits the live particle
// in turn order, so earlier mouths can empty or shrink it before this turn.
export function searchMeals(body, food, d, start) {
  let at = d[start+FIRST];
  if (!at) {
    d[start+NODE_END] = d[start+LINK_END] = 0;
    return;
  }
  d[start+NODE_END] = d[start+LINK_END] = -1;
  if (!food) return;
  const limit = at + MEAL_WORDS;
  let from=at, lastBin=-1, lastOrgan=-1;
  // The resident lists run forward. Only the particles WITHIN each bucket
  // are visited in reverse in the ordinary node and link feeding loops.
  function flush() {
    for (let a=from, b=at-4; a<b; a+=4,b-=4) {
      for (let k=0; k<4; ++k) {
        const tmp=d[a+k];
        d[a+k]=d[b+k];
        d[b+k]=tmp;
      }
    }
    from=at;
  }
  function visit(i, grain, t, distSq, bin) {
    if (at>=limit) return false;
    if (lastBin!==bin || lastOrgan!==i) {
      flush();
      lastBin=bin;
      lastOrgan=i;
    }
    d[at++]=i;
    d[at++]=grain;
    d[at++]=t;
    d[at++]=distSq;
    return true;
  }
  if (!findNodeMeals(body,food,visit)) return;
  flush();
  const nodes=at;
  if (!findLinkMeals(body,food,visit)) return;
  flush();
  d[start+NODE_END]=nodes;
  d[start+LINK_END]=at;
}
