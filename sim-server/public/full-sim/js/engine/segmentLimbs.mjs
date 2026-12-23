// Recruit one existing organ into a new bilateral row. The local tangent
// comes from the inherited mesh, including at a bent or asymmetric spine.
import { newOrganLocus } from '../classes/neuralInheritance.mjs';
import { expressOrgan } from './organPattern.mjs';
import { clearGeometry } from './inheritedGeometry.mjs';
import { room } from './linkGenes.mjs';
import { depthOf } from './segmentPlan.mjs';

export function sproutPairs(body, config, draw) {
  const { blueprintPoints:points, blueprintSprings:springs }=body;
  if (body.planChange) return false;
  const bare=new Map();
  for (const [i,p] of points.entries()) {
    if (p.segmentSite && !depthOf(p)) {
      if (!bare.has(p.segmentGroup)) bare.set(p.segmentGroup,[]);
      bare.get(p.segmentGroup).push(i);
    }
  }
  for (const p of points) if (depthOf(p)) bare.delete(p.segmentGroup);
  const choices=[...bare.values()].filter(row=>points.length+2*row.length<=config.GROWTH_MAX_POINTS_PER_CREATURE);
  if (!choices.length) return false;
  const row=choices[Math.floor(draw()*choices.length)];
  const template=points[Math.floor(draw()*points.length)];
  const next=points.slice(), edges=springs.slice();
  const sweep=(draw()-.5)*1.1, reach=.85+.42*draw();
  const radius=Math.max(.5,template.radius*.78);
  let material;
  for (const i of row) {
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
    if (length>Math.min(config.GROWTH_DISTANCE_MAX,config.NEW_SPRING_REST_LENGTH_MAX)) return false;
    const along=length*Math.sin(sweep)/norm, out=length*Math.cos(sweep)/norm;
    for (const hand of [1,-1]) {
      const p=newOrganLocus(structuredClone(template));
      p.segmentSite=hand*(center.segmentSite+1);
      p.segmentGroup=center.segmentGroup;
      p.organRepeat=true;
      expressOrgan(p,template);
      p.relX=center.relX+along*dx-hand*out*dy;
      p.relY=center.relY+along*dy+hand*out*dx;
      p.radius=radius;
      p.mass=Math.max(.1,Math.min(2.5,template.mass*(radius/template.radius)**2));
      edges.push({...material,p1Index:i,p2Index:next.push(p)-1,restLength:length});
    }
  }
  if (!clearGeometry(next,edges) || !edges.every(s=>room(next,s))) return false;
  body.blueprintPoints=next;
  body.blueprintSprings=edges;
  return true;
}
