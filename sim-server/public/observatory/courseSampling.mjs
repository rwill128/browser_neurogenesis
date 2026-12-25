// Spacing and prey both see the opening contact grid. Search it while water,
// dispersal and chemistry run. The workers return cell indices, never motor
// commands. Current tissue power and target memory still belong to the turn.
import { spacingTarget } from '../full-sim/js/classes/spacingCourse.mjs';
import { preyTarget } from '../full-sim/js/classes/preyCourse.mjs';
import { markers } from '../full-sim/js/engine/kinRecognition.mjs';
import { SPACING_RULES } from '../full-sim/js/classes/motionGene.mjs';
import { NodeType as N } from '../full-sim/js/classes/constants.js';
import { localPower } from '../full-sim/js/classes/tissuePower.mjs';
import { tissueActivity } from '../full-sim/js/classes/dyeChemistry.mjs';

const POINT=5, BODY=7+markers.length, OUT=11;
const SPACING=1, SIMILAR=2, PREY=4;
const shared = n => new Float64Array(new SharedArrayBuffer(8*n));
const optional = n => Number.isNaN(n) ? undefined : n;
const roles = p => p.detached ? -1 : p.nodeType!==N.PREDATOR || p.thorn ? 0 : p.spareKin===true ? 2 : 1;

// One reusable view per lane. These are the same two target selectors used
// by serial turns, including short end bins, tie order and kin exclusion.
// Only the read-only fields those selectors inspect are projected here.
const cache = new WeakMap();
export function searchCourses(field,job) {
  let lanes=cache.get(field);
  if (!lanes) cache.set(field,lanes=[]);
  const lane = lanes[job.lane] ??= {grid:[], bodies:[], points:[]};
  if (job.arena) lane.arena=job.arena;
  const {grid,bodies,points,arena:{cells,info,out,remaining}}=lane;
  const {count,bins,radius,part,parts,config}=job;
  if (!grid.pointCounts || grid.pointCounts.length<bins) grid.pointCounts=new Uint32Array(bins);
  const sizes=grid.pointCounts;
  sizes.fill(0);
  grid.openingRadius=radius;
  for (let i=0,k=0; i<count; i++,k+=BODY) {
    const b=bodies[i] ??= {massPoints:[],spatialGrid:grid,surfaceGenes:{}};
    b.id=info[k+1];
    b.parentBodyId=optional(info[k+2]);
    b.pollenParentId=optional(info[k+3]);
    for (let m=0; m<markers.length; m++) b.surfaceGenes[markers[m]]=info[k+7+m];
    const first=info[k], end=info[k+BODY];
    b.massPoints.length=end-first;
    for (let n=first, at=first*POINT; n<end; n++,at+=POINT) {
      const p=points[n] ??= {index:n,pos:{}};
      b.massPoints[n-first]=p;
      p.bodyRef=b;
      p.pos.x=p.x0=cells[at];
      p.pos.y=p.y0=cells[at+1];
      p.radius=p.radius0=cells[at+2];
      const bin=cells[at+3], role=cells[at+4];
      p.detached=role<0;
      p.preyVX=p.detached ? undefined : 0;
      p.nodeType=role>0 ? N.PREDATOR : -1;
      p.spareKin=role===2;
      (grid[bin] ??= [])[sizes[bin]++]=p;
    }
  }
  for (let i=part; i<count; i+=parts) {
    const k=i*BODY, mode=info[k+4], b=bodies[i], at=i*OUT;
    if (mode & SPACING) {
      const s=spacingTarget(b,!!(mode & SIMILAR),config);
      out[at]=s ? s.point.index : -1;
      if (s) {
        out[at+1]=s.target.index;
        out[at+2]=s.best;
        out[at+3]=s.dx;
        out[at+4]=s.dy;
        out[at+5]=s.distance;
      }
    }
    if (mode & PREY) {
      const p=preyTarget(b,optional(info[k+5]),info[k+6],config);
      out[at+6]=p ? p.fang.index : -1;
      if (p) {
        out[at+7]=p.target.index;
        out[at+8]=p.dx;
        out[at+9]=p.dy;
        out[at+10]=p.nearest;
      }
    }
  }
  Atomics.sub(remaining,0,1);
}

export class CourseBatch {
  constructor(pool,workers,stats) {
    this.pool=pool;
    this.workers=workers;
    this.stats=stats;
  }

  launch(scratch,population,cfg) {
    this.active=false;
    const {contactGrid:grid,points,starts,cells:bins}=scratch;
    if (!this.pool.stats.workers || cfg.EVOLUTION_RULES<SPACING_RULES ||
        !grid.contactBounds || grid.flipKinAt || grid.spareKinOverride!==undefined || grid.omitTargetFidelity ||
        !points.length || (this.arena && Atomics.load(this.arena.remaining,0))) return;
    const count=population.length, n=points.length;
    if (!this.arena || this.arena.cells.length<POINT*n || this.arena.info.length<BODY*count+1) {
      const capacity=count+128;
      this.arena={cells:shared(POINT*(n+1024)),info:shared(BODY*capacity+1),out:shared(OUT*capacity),
        remaining:new Int32Array(new SharedArrayBuffer(4))};
      this.bound=false;
    }
    const {cells,info,remaining}=this.arena;
    let needed=0;
    for (let i=0,k=0; i<count; i++,k+=BODY) {
      const body=population[i], g=body.motionGene, genes=body.surfaceGenes;
      if (!genes || starts[i+1]-starts[i]!==body.massPoints.length) return;
      let mode=0;
      if (g?.spacingSense && g.spacingWeight>0) mode=SPACING | (g.spacingSimilar ? SIMILAR : 0);
      if (g?.preySense && body.numPredatorNodes) mode|=PREY;
      info[k]=starts[i];
      info[k+1]=body.id;
      info[k+2]=body.parentBodyId ?? NaN;
      info[k+3]=body.pollenParentId ?? NaN;
      info[k+4]=mode;
      info[k+5]=g?.targetFidelity===undefined ? NaN : body.preyTargetId ?? NaN;
      info[k+6]=Number.isNaN(info[k+5]) ? 1 : (1+g.targetFidelity)**2;
      for (let m=0; m<markers.length; m++) info[k+7+m]=genes[markers[m]];
      if (mode) needed++;
    }
    if (!needed) return;
    if (this.stats.courseJobs === undefined)
      Object.assign(this.stats,{courseJobs:0,courseLate:0,spacingSearches:0,preySearches:0});
    info[BODY*count]=n;
    for (let i=0,k=0; i<n; i++,k+=POINT) {
      const p=points[i];
      cells[k]=p.x0;
      cells[k+1]=p.y0;
      cells[k+2]=p.radius0;
      cells[k+3]=bins[i]/5;
      cells[k+4]=roles(p.pointRef);
    }
    const config={GRID_CELL_SIZE:cfg.GRID_CELL_SIZE,WORLD_WIDTH:cfg.WORLD_WIDTH,
      WORLD_HEIGHT:cfg.WORLD_HEIGHT,EVOLUTION_RULES:cfg.EVOLUTION_RULES};
    // The first two workers may already have pending optical and sun jobs.
    const parts=Math.min(2,this.workers.length);
    Atomics.store(remaining,0,parts);
    try {
      for (let part=0; part<parts; part++) {
        const lane=this.workers.length-1-part;
        this.workers[lane].postMessage({cells:true,courses:true,lane,part,parts,
          arena:this.pool.retainBuffers && this.bound ? undefined : this.arena,
          count,bins:grid.length,radius:grid.openingRadius,config});
      }
    } catch {
      this.pool.close();
      return;
    }
    this.bound=true;
    this.active=true;
    this.published=false;
    this.points=points;
    this.population=population;
    this.stats.courseJobs++;
  }

  // A late job never stalls motion or owns grid memory. Its private arena
  // remains leased through the next launch until both readers are done.
  ready(i,b) {
    if (!this.active || this.population[i]!==b) return false;
    if (this.published) return true;
    if (Atomics.load(this.arena.remaining,0)) {
      this.stats.courseLate++;
      return false;
    }
    this.published=true;
    return true;
  }

  spacing(i,body,similar) {
    if (!this.ready(i,body)) return;
    const {info,out}=this.arena, mode=info[i*BODY+4], at=i*OUT;
    if (!(mode & SPACING) || similar!==!!(mode & SIMILAR)) return;
    // Exposure and venom may disable a receptor after indexing. Re-run the
    // serial selector with the narrower outline if even one site is lost.
    for (const p of body.massPoints) if (p.detached || !(localPower(p)>0)) return;
    this.stats.spacingSearches++;
    if (out[at]<0) return null;
    return {point:this.points[out[at]].pointRef,target:this.points[out[at+1]],
      best:out[at+2],dx:out[at+3],dy:out[at+4],distance:out[at+5]};
  }

  prey(i,body,previous,bias) {
    if (!this.ready(i,body)) return;
    const {info,out}=this.arena,k=i*BODY,at=i*OUT+6;
    if (!(info[k+4] & PREY) || optional(info[k+5])!==previous || info[k+6]!==bias) return;
    for (const p of body.massPoints)
      if (p.nodeType===N.PREDATOR && !p.thorn && (p.detached || !(tissueActivity(p)>0))) return;
    this.stats.preySearches++;
    if (out[at]<0) return null;
    return {fang:this.points[out[at]].pointRef,target:this.points[out[at+1]],
      dx:out[at+2],dy:out[at+3],nearest:out[at+4]};
  }
}
