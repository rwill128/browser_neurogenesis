// Attractors and repulsors see the same opening pose as steering.
// Every paid pair is applied after motion, so an organism's slot cannot
// make it react a step earlier than its partner.
import { NodeType as N } from '../classes/constants.js';
import { localPower } from '../classes/tissuePower.mjs';
import { binRuns, wrapDelta } from './topology.mjs';

export { FIELD_ORGAN_RULES as PAIRED_FIELD_RULES } from './fieldRules.mjs';
export const maximumFieldRange = cfg => Math.max(
  cfg.ATTRACTION_RADIUS_MULTIPLIER_BASE+cfg.ATTRACTION_RADIUS_MULTIPLIER_MAX_BONUS,
  cfg.REPULSION_RADIUS_MULTIPLIER_BASE+cfg.REPULSION_RADIUS_MULTIPLIER_MAX_BONUS);
const runs = [];

// Distance order is independent of the motor command. Look as far as
// full effort can reach, then gate the winner against the paid effort.
// A body dying or losing this target during the turn loses the contact.
export function fieldTarget(grid,site,range,config) {
  const {WORLD_WIDTH:w,WORLD_HEIGHT:h,GRID_CELL_SIZE:size}=config;
  const {x0:x,y0:y,bodyRef:body}=site;
  const n=binRuns(runs,x-range,y-range,x+range,y+range,w,h,size);
  let best=range*range, result;
  for (let j=0; j<n; j+=2) for (let bin=runs[j]; bin<=runs[j+1]; ++bin) {
    const count=grid.pointCounts[bin];
    if (!count) continue;
    const bucket=grid[bin];
    if (bucket[0].bodyRef===body && bucket[count-1].bodyRef===body) continue;
    for (let k=0;k<count;k++) {
      const q=bucket[k];
      if (q.bodyRef===body) continue;
      const dx=wrapDelta(x-q.x0,w),dy=wrapDelta(y-q.y0,h);
      const dist=dx*dx+dy*dy;
      if (dist<best) {
        best=dist;
        result=q;
      }
    }
  }
  return result;
}

export function settleFields(scratch,cfg) {
  const {points,contactGrid:grid,fieldSites:sites,fieldSearch}=scratch;
  const targets=fieldSearch?.fieldTargets();
  for (let i=0; i<sites.length; i++) {
    const index=sites[i], source=points[index], a=source.bodyRef, p=source.pointRef;
    if (p.detached || a.isUnstable) continue;
    const attract=p.nodeType===N.ATTRACTOR;
    if (!attract && p.nodeType!==N.REPULSOR) continue;
    const effort=(p.currentExertionLevel || 0)*a._getNodeSenescenceScale(p)*localPower(p);
    if (!(effort>.01)) continue;
    const reach=source.radius0*(attract
      ? cfg.ATTRACTION_RADIUS_MULTIPLIER_BASE+cfg.ATTRACTION_RADIUS_MULTIPLIER_MAX_BONUS*effort
      : cfg.REPULSION_RADIUS_MULTIPLIER_BASE+cfg.REPULSION_RADIUS_MULTIPLIER_MAX_BONUS*effort);
    const target=targets && effort<=1 ? points[targets[index]] : fieldTarget(grid,source,Math.max(reach,source.radius0*maximumFieldRange(cfg)),cfg);
    if (!target) continue;
    const b=target.bodyRef,q=target.pointRef;
    if (b.isUnstable || q.detached || (p.isFixed && q.isFixed)) continue;
    const x=wrapDelta(source.x0-target.x0,cfg.WORLD_WIDTH);
    const y=wrapDelta(source.y0-target.y0,cfg.WORLD_HEIGHT);
    const d2=x*x+y*y;
    if (!(d2>0 && d2<reach*reach)) continue;
    const d=Math.sqrt(d2);
    const force=(attract ? -cfg.ATTRACTOR_MAX_FORCE : cfg.REPULSOR_MAX_FORCE)*effort*(1-d/reach);
    const fx=x/d*force,fy=y/d*force;
    if (!(fx || fy) || grid.omitFieldForce?.(a,p,b,q,fx,fy,effort,reach)) continue;
    if (!p.isFixed) { p.force.x+=fx; p.force.y+=fy; }
    if (!q.isFixed) { q.force.x-=fx; q.force.y-=fy; }
    grid.observeFieldForce?.(a,p,b,q,fx,fy,effort,reach);
  }
}
