import { mulberry32 } from '../full-sim/js/engine/random.mjs';
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { DEEP_WATER } from '../full-sim/js/engine/deepPassage.mjs';
import { MAX_PARTICLE_RADIUS } from '../full-sim/js/classes/Particle.js';

export const VENT_RADIUS = 144;
const COAST_MARGIN = 12;

// Each tile has equal area. Sample the open parts of the bed directly,
// so a rock cuts a hole in the release area without losing a food pulse.
// Build after ocean widening, in the same coordinates as the GPU field.
export function ventTiles({width,height,fluid,state,rocks=[]}, site) {
  const {size:n, land} = fluid;
  const depth = fluid.depthField ?? state.depthField;
  const dx=width/n, dy=height/n, margin=Math.hypot(dx,dy)/2;
  // Shrink only near shores. Keep whole tiles inside the radius and
  // enough room for launch jitter and the largest grain around rocks.
  const radius=Math.min(VENT_RADIUS,(site.clearance ?? Infinity)-COAST_MARGIN);
  const reach=radius-margin;
  const nearby=[];
  for (const rock of rocks) {
    const x=wrapDelta(rock.x-site.x,width), y=wrapDelta(rock.y-site.y,height);
    const gap=rock.radius+MAX_PARTICLE_RADIUS+margin;
    if (x*x+y*y < (reach+gap)**2) nearby.push({x,y,gap2:gap*gap});
  }
  const tiles=[];
  for (let row=Math.ceil((site.y-reach)/dy-.5);row<=Math.floor((site.y+reach)/dy-.5);row++) {
    const y=(row+.5)*dy-site.y;
    const span=Math.sqrt(Math.max(0,reach*reach-y*y));
    nextTile: for (let col=Math.ceil((site.x-span)/dx-.5);col<=Math.floor((site.x+span)/dx-.5);col++) {
      const i=((row+n)%n)*n+(col+n)%n;
      if (depth[i]<DEEP_WATER || state.lightField[i]>.05 || land?.[i]>.01) continue;
      const x=(col+.5)*dx-site.x;
      for (const rock of nearby) {
        if ((rock.x-x)**2+(rock.y-y)**2 < rock.gap2) continue nextTile;
      }
      tiles.push(i);
    }
  }
  return Uint32Array.from(tiles);
}

// Pick a few isolated sources in permanent darkness. Use the opening bed,
// before any regional dimming, so an eclipse cannot create a new vent.
// The same seed regenerates this list on load without advancing the world RNG.
export function foodVents({seed, area, width, height, fluid, state, rocks=[]}) {
  if (!area) return [];
  const {size:n, land} = fluid;
  const depth = fluid.depthField ?? state.depthField, light = state.lightField;
  const dx = width/n, dy = height/n;
  const rng = mulberry32(seed ^ 0x56454e54);
  const candidates = [], sites = [];
  const limit = Math.ceil(area/2);
  // A lower bound on the distance to any bright, dry or shallow tile.
  // Check nearby rectangles first and wrap both axes at the world seam.
  const offsets = [];
  for (let y=-Math.ceil(260/dy); y<=Math.ceil(260/dy); y++) {
    for (let x=-Math.ceil(260/dx); x<=Math.ceil(260/dx); x++) {
      const distance = Math.hypot(Math.max(0,Math.abs(x)-.5)*dx,Math.max(0,Math.abs(y)-.5)*dy);
      if (distance<260) offsets.push({x,y,distance});
    }
  }
  offsets.sort((a,b)=>a.distance-b.distance);
  for (let k=0; k<64*limit; k++) {
    const col=Math.floor(n*rng()), row=Math.floor(n*rng()), i=row*n+col;
    if (depth[i]<.9 || light[i]>.015) continue;
    let clearance=260;
    for (const q of offsets) {
      const j=((row+q.y+n)%n)*n+(col+q.x+n)%n;
      if (depth[j]<DEEP_WATER || light[j]>.05 || land?.[j]>.01) {
        clearance=q.distance;
        break;
      }
    }
    if (clearance>=112) candidates.push({x:(col+.5)*dx,y:(row+.5)*dy,clearance});
  }
  candidates.sort((a,b)=>b.clearance-a.clearance);
  for (const p of candidates) {
    const near=(q,r)=>wrapDelta(p.x-q.x,width)**2+wrapDelta(p.y-q.y,height)**2<r*r;
    if (sites.some(q=>near(q,410)) || rocks.some(q=>near(q,q.radius+18))) continue;
    sites.push({...p,period:Math.floor(136+154*rng()),phase:rng()*2*Math.PI});
    if (sites.length===limit) break;
  }
  return sites;
}
