// Recruit one existing organ into a new bilateral row. The local tangent
// comes from the inherited mesh, including at a bent or asymmetric spine.
import { newOrganLocus } from '../classes/neuralInheritance.mjs';
import { expressOrgan } from './organPattern.mjs';
import { clearGeometry } from './inheritedGeometry.mjs';
import { room } from './linkGenes.mjs';
import { depthOf, LONG_SEGMENT_RULES, sectionOf, validSegments } from './segmentPlan.mjs';

// A row may gain its first pair at each center, or (from rules 187)
// extend intact one-cell pairs. Both use the same mutation opportunity.
function candidates(points,config) {
  const bare=new Map();
  for (const [i,p] of points.entries()) {
    if (p.segmentSite && !depthOf(p)) {
      if (!bare.has(p.segmentGroup)) bare.set(p.segmentGroup,[]);
      bare.get(p.segmentGroup).push(i);
    }
  }
  for (const p of points) if (depthOf(p)) bare.delete(p.segmentGroup);
  const fits=row=>points.length+2*row.length<=config.GROWTH_MAX_POINTS_PER_CREATURE;
  const choices=[...bare.values()].filter(fits);
  if (config.EVOLUTION_RULES >= LONG_SEGMENT_RULES) {
    const roots=new Map();
    for (const [i,p] of points.entries()) if (depthOf(p)===1 && p.segmentSite>0) {
      if (!roots.has(p.segmentGroup)) roots.set(p.segmentGroup,[]);
      roots.get(p.segmentGroup).push(i);
    }
    // A distal tissue already in use may have its own pattern. Never
    // silently replace it or restore a missing half of an asymmetric pair.
    for (const p of points) if (depthOf(p)===2 ||
        (depthOf(p)===1 && !points.some(q=>q.segmentSite===-p.segmentSite))) roots.delete(p.segmentGroup);
    for (const row of roots.values()) if (fits(row)) choices.push(row);
  }
  return choices;
}

export function sproutPairs(body, config, draw) {
  const { blueprintPoints:points, blueprintSprings:springs }=body;
  if (body.planChange || (config.EVOLUTION_RULES>=LONG_SEGMENT_RULES && !validSegments(points,config.EVOLUTION_RULES))) return false;
  const choices=candidates(points,config);
  if (!choices.length) return false;
  const row=choices[Math.floor(draw()*choices.length)];
  const extend=depthOf(points[row[0]])===1;
  const template=points[Math.floor(draw()*points.length)];
  const next=points.slice(), edges=springs.slice();
  const sweep=(draw()-.5)*1.1, reach=.85+.42*draw();
  const radius=Math.max(.5,template.radius*.78);
  const max=Math.min(config.GROWTH_DISTANCE_MAX,config.NEW_SPRING_REST_LENGTH_MAX);
  function bud(i,site,x,y,length,source) {
    const p=newOrganLocus(structuredClone(template));
    p.segmentSite=site;
    p.segmentGroup=points[i].segmentGroup;
    p.organRepeat=true;
    expressOrgan(p,template);
    p.relX=x;
    p.relY=y;
    p.radius=radius;
    p.mass=Math.max(.1,Math.min(2.5,template.mass*(radius/template.radius)**2));
    edges.push({...source,p1Index:i,p2Index:next.push(p)-1,restLength:length});
  }
  let material;
  for (const i of row) {
    if (extend) {
      const axis=points.findIndex(p=>p.segmentSite===sectionOf(points[i])*8);
      if (axis<0) return false;
      for (const hand of [1,-1]) {
        const j=hand>0 ? i : points.findIndex(q=>q.segmentSite===-points[i].segmentSite);
        const source=springs.find(s=>s.p1Index===axis && s.p2Index===j || s.p2Index===axis && s.p1Index===j);
        if (!source) return false;
        // Mirror the turn relative to each incoming joint. A previously
        // bent or asymmetric limb keeps its own reach and orientation.
        const p=points[j], dx=p.relX-points[axis].relX, dy=p.relY-points[axis].relY;
        const norm=Math.hypot(dx,dy);
        const length=Math.max(config.GROWTH_DISTANCE_MIN,p.radius+radius+.2,reach*norm);
        if (!(norm>1e-6 && length<=max)) return false;
        const along=length*Math.cos(sweep)/norm, turn=hand*length*Math.sin(sweep)/norm;
        bud(j,p.segmentSite+hand,p.relX+along*dx-turn*dy,p.relY+along*dy+turn*dx,length,source);
      }
      continue;
    }
    const center=points[i];
    let dx=0, dy=0, pitch=0, links=0;
    for (const edge of springs) {
      const j=edge.p1Index===i ? edge.p2Index : edge.p2Index===i ? edge.p1Index : -1;
      if (j<0 || !points[j].segmentSite) continue;
      const neighbor=points[j], side=(neighbor.segmentSite-center.segmentSite)/8;
      if (Math.abs(side)!==1) continue;
      const x=neighbor.relX-center.relX, y=neighbor.relY-center.relY;
      const dist=Math.hypot(x,y);
      dx+=side*x/dist;
      dy+=side*y/dist;
      pitch+=dist;
      links++;
      material ??= edge;
    }
    const norm=Math.hypot(dx,dy);
    if (!(norm>1e-6)) return false;
    const length=Math.max(config.GROWTH_DISTANCE_MIN,center.radius+radius+.2,reach*pitch/links);
    if (length>max) return false;
    const along=length*Math.sin(sweep)/norm, out=length*Math.cos(sweep)/norm;
    for (const hand of [1,-1]) {
      bud(i,hand*(center.segmentSite+1),center.relX+along*dx-hand*out*dy,center.relY+along*dy+hand*out*dx,length,material);
    }
  }
  if (!clearGeometry(next,edges) || !edges.every(s=>room(next,s))) return false;
  body.blueprintPoints=next;
  body.blueprintSprings=edges;
  body._bumpMutationStat?.(extend ? 'limbPairsExtended' : 'limbPairsAdded');
  return true;
}
