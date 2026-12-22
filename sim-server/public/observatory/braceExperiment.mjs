// Private restored worlds only. The edit is somatic, has no muscle or
// genetic representation and must never be written to a continuation.
import { Spring } from '../full-sim/js/classes/Spring.js';
import { meshClear, STRUT_RADIUS } from '../full-sim/js/engine/meshClearance.mjs';
import { braceCandidate } from './braceCandidates.mjs';
import { lossIfRemoved } from './structuralLoss.mjs';

function clear(world, body, a, b) {
  const config=world.fluid.config;
  const span={massPoints:[a,b],springs:[{p1:a,p2:b}]};
  // Self intersections were checked in the proposal. Include the width
  // of the actual strut when testing against nonterminal disks.
  const others=body.massPoints.filter(p=>p!==a && p!==b);
  if(!meshClear(span,{massPoints:others},0,0,config))return false;
  for(const foreign of world.population)
    if(foreign!==body && !meshClear(span,foreign,0,0,config))return false;
  const {x,y}=a.pos,{x:u,y:v}=b.pos;
  const pad=STRUT_RADIUS*Math.min(a.radius,b.radius);
  const rocks=world.reefs.visible(Math.min(x,u)-pad,Math.min(y,v)-pad,Math.max(x,u)+pad,Math.max(y,v)+pad);
  for(const r of rocks){
    const dx=u-x,dy=v-y;
    const t=Math.max(0,Math.min(1,((r.x-x)*dx+(r.y-y)*dy)/(dx*dx+dy*dy)));
    if(Math.hypot(x+t*dx-r.x,y+t*dy-r.y)<r.radius+pad)return false;
  }
  return true;
}

export function prepareBrace(world,id,mode) {
  if(!['original','support','control'].includes(mode) || ![158,159,160].includes(world.rules) ||
      !['adaptive','genetic'].includes(world.controller))throw Error('Expected a private R158–160 rhythm replay and brace arm');
  const body=world.living.get(id), candidate=braceCandidate(body);
  if(!candidate)throw Error('No matched support and control for #'+id);
  const {first,nearest,control}=candidate, pivot=body.massPoints[first];
  const branch=lossIfRemoved(body,first).map(i=>body.massPoints[i]);
  if(branch.length!==candidate.drop)throw Error('Inconsistent branch');
  const at=link=>[body.massPoints[link.i],body.massPoints[link.j]];
  const support=at(nearest), comparison=at(control);
  // Reject all three arms if either opening line is obstructed. No retries
  // after seeing who survived. Use the same material on both new links.
  if(!clear(world,body,...support) || !clear(world,body,...comparison))
    throw Error('An opening brace is obstructed for #'+id);
  const endpoints=mode==='control'?comparison:support;
  let edge=null;
  if(mode!=='original'){
    const spoke=p=>body.springs.find(s=>(s.p1===p && s.p2===pivot)||(s.p2===p && s.p1===pivot));
    const [left,right]=support.map(spoke), cfg=world.fluid.config;
    const stiffness=Math.min(cfg.NEW_EDGE_STIFFNESS_MAX,Math.max(cfg.NEW_EDGE_STIFFNESS_MIN,
      (left.stiffness+right.stiffness)/2));
    const damping=(left.dampingFactor+right.dampingFactor)/2;
    const interval=Math.round((left.activationIntervalGene+right.activationIntervalGene)/2);
    if(![stiffness,damping,interval].every(v=>Number.isFinite(v) && v>0))
      throw Error('Missing spring properties');
    const [a,b]=endpoints, dx=a.pos.x-b.pos.x,dy=a.pos.y-b.pos.y;
    edge=new Spring(a,b,stiffness,damping,Math.sqrt(dx*dx+dy*dy),false);
    edge.activationIntervalGene=interval;
    edge.actuationCooldownByChannel={edge:0};
    body.springs.push(edge);
  }
  return {body,candidate,pivot,branch,edge,endpoints};
}
