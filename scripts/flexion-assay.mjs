// A matched mechanical test, outside the evolving population. The reservoir
// removes wakes and supplies no currents. Keep the actual mesh, normal mass,
// bending, elastic substeps and passive water response. Exclude other motors.
import { activateFlexion, inspectFlexion } from '../sim-server/public/full-sim/js/engine/flexion.mjs';
import { openLocal } from '../sim-server/public/full-sim/js/engine/localEnergy.mjs';

export function calmBath() {
  return { scaleX:6.25,scaleY:1760/384,IX:()=>0,Vx:[0],Vy:[0],addVelocity(){},addDensity(){} };
}
function center(body) {
  let x=0,y=0,m=0;
  for (const p of body.massPoints) {
    x+=p.mass*p.pos.x;
    y+=p.mass*p.pos.y;
    m+=p.mass;
  }
  return {x:x/m,y:y/m};
}

export function assay(body,{ticks=900,warmup=180,field=calmBath(),control='live',sample}={}) {
  const points=body.massPoints;
  const dt=1/60;
  const axis=body.blueprintPoints.filter(p=>p.segmentSite && !(p.segmentSite&7)).sort((a,b)=>a.segmentSite-b.segmentSite);
  const front=points.find(p=>p.policyOrigin===axis[0].policyLocus);
  const tail=points.find(p=>p.policyOrigin===axis.at(-1).policyLocus);
  if (!front || !tail) throw Error('Missing end');
  const x=front.pos.x-tail.pos.x,y=front.pos.y-tail.pos.y,span=Math.hypot(x,y);
  const initial=center(body);
  for (const p of points) {
    p.prevPos.x=p.pos.x;p.prevPos.y=p.pos.y;
    p.force.x=p.force.y=0;
    p.isGrabbing=false;
    p.currentExertionLevel=0;
    if(p.swimmerActuation)p.swimmerActuation.magnitude=0;
    if(p.jetData)p.jetData.currentMagnitude=0;
    p.senescenceScale=1;
  }
  for(const s of body.springs)s.muscleTension=0;
  for(const j of body.bends??[]) if(j.flexor) {
    const f=j.flexor;
    f.phase=f.drive=f.effort=0;
    if(control==='off')f.gene.strength=0;
    if(control==='sync'){
      f.gene.offset=.5;
      f.gene.feedback=.5;
      f.gene.pace=body.bends.find(x=>x.flexor).flexor.gene.pace;
    }
    if(control==='reverse')f.gene.offset=1-f.gene.offset;
    if(control==='uncoupled')f.gene.coupling=0;
  }
  openLocal(body);
  const budget=body.creatureEnergy;
  const muscleCost=()=> (body.energyCostFromMuscleTension??0)+(body.energyCostFromMuscleWork??0);
  const paid=muscleCost();
  const clamps=body.motionGuardAccelerationClampEvents;
  // Removing the midpoint sample leaves the existing point drag intact.
  if (control==='isotropic') field={...field,Vx:undefined,Vy:undefined};
  let start=initial, travel=0, prior=initial;
  for(let t=0;t<ticks;t++) {
    if(t===warmup)start=center(body);
    body.creatureEnergy-=activateFlexion(body,dt)*dt;
    body._performPhysicalUpdates(dt,field,{});
    field.step?.(t);
    if(body.isUnstable || !(body.creatureEnergy>0))throw Error('Invalid test trajectory');
    const now=center(body);
    if(t>=warmup)travel+=Math.hypot(now.x-prior.x,now.y-prior.y);
    prior=now;
    if(sample) sample(t,body,inspectFlexion(body));
  }
  const dx=prior.x-start.x, dy=prior.y-start.y;
  return {id:body.id,control,span,forward:(dx*x+dy*y)/(span*span),lengths:Math.hypot(dx,dy)/span,
    travel:travel/span,cost:budget-body.creatureEnergy,muscles:muscleCost()-paid,clamps:body.motionGuardAccelerationClampEvents-clamps};
}
