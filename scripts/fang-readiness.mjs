// Read a checkpoint without resuming it. The geometric bound ignores the
// angle, support, shell and obstructions. Real feeding is measured separately.
import {createReadStream} from 'node:fs';
import {censusStream} from '../node-harness/ecosystemCensus.mjs';
import {dimensions} from '../sim-server/public/observatory/dimensions.mjs';
import {tissueName} from '../sim-server/public/observatory/tissues.mjs';
import {EyeTargetType,NodeType as N} from '../sim-server/public/full-sim/js/classes/constants.js';
import {fangProjection,fangTarget} from '../sim-server/public/full-sim/js/classes/fangControl.mjs';
import {motionPhenotype} from '../sim-server/public/full-sim/js/classes/geneticMotion.mjs';
import {expressedTouch} from '../sim-server/public/full-sim/js/classes/touchResponse.mjs';
import {activeModulation} from '../sim-server/public/full-sim/js/classes/modulation.mjs';
import {TOOTH_REACH} from '../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import {wrapDelta} from '../sim-server/public/full-sim/js/engine/topology.mjs';

if(!process.argv[2])throw Error('Expected WORLD.ngz');
const targets=[],fangs=[];
let living=0,green=0,bare=0,carriers=0,fed=0,plantFangs=0,plantFed=0;
let inherited=0,inheritedFed=0,eyes=0,preyEyes=0,thrust=0,both=0,canTrack=0;
let simple=0,locked=0,lockedFed=0,needsContact=0,lockedNeutral=0;
const {seed,tick,scale,habitat,rules,controller}=await censusStream(createReadStream(process.argv[2]),b=>{
  living++;
  const plan=b.blueprintPoints;
  const plant=plan.length===3 && plan.filter(p=>tissueName(p)==='Chloroplast').length>=2;
  const paid=b.energyGainedFromPredation>0;
  if(plant){
    green++;
    if(plan.some(p=>tissueName(p)==='Fang')){inherited++;if(paid)inheritedFed++;}
    if(b.massPoints.some(p=>tissueName(p)==='Chloroplast' && !p.shell))bare++;
    for(const p of b.massPoints)targets.push({id:b.id,x:p.pos.x,y:p.pos.y,r:p.radius});
  }
  const teeth=b.massPoints.filter(p=>tissueName(p)==='Fang');
  if(!teeth.length)return;
  carriers++;
  const eye=b.massPoints.some(p=>p.nodeType===N.EYE);
  const animalEye=b.massPoints.some(p=>p.nodeType===N.EYE && p.eyeTargetType===EyeTargetType.FOREIGN_BODY_POINT);
  const motor=b.massPoints.some(p=>p.nodeType===N.SWIMMER || p.nodeType===N.JET);
  if(eye)eyes++;
  if(animalEye)preyEyes++;
  if(motor)thrust++;
  if(motor && eye)both++;
  if(motor && animalEye)canTrack++;
  if(paid)fed++;
  if(plant){plantFangs++;if(paid)plantFed++;}
  for(const p of teeth)fangs.push({id:b.id,x:p.pos.x,y:p.pos.y,r:p.radius,extension:fangProjection(p)});
  // Only these rhythms have a known upper bound without predicting eye
  // inputs and neural changes. Maximize the phase and allow either touch state.
  if(!b.motionGene || eye || activeModulation(b))return;
  simple++;
  const g=motionPhenotype(b.motionGene),r=b.surfaceGenes.retraction;
  const silent=(touch,neutral)=>teeth.every(p=>{
    const steady=neutral?0:(p.fangBias??g.drive);
    const response=touch?Math.max(0,expressedTouch(g.touch,p.touchBias)):0;
    return fangTarget(r,steady+g.pulse+response)===0;
  });
  if(silent(false,false))needsContact++;
  if(silent(true,false)){locked++;if(paid)lockedFed++;}
  if(silent(true,true))lockedNeutral++;
});
if(rules<187 || !['adaptive','genetic'].includes(controller))throw Error('Requires Adaptive or Genetic rhythms, rules 187 or newer');
const {width,height}=dimensions(scale,rules,habitat);
const near=fangs.filter(p=>targets.some(q=>{
  if(q.id===p.id)return false;
  const dx=wrapDelta(q.x-p.x,width),dy=wrapDelta(q.y-p.y,height);
  return dx*dx+dy*dy<=(TOOTH_REACH*p.r+q.r)**2;
}));
const closed=teeth=>teeth.filter(p=>p.extension===0).length;
console.log(JSON.stringify({seed,tick,scale,habitat,rules,controller,living,green,bare,carriers,fed,plantFangs,plantFed,
  inherited,inheritedFed,eyes,preyEyes,thrust,both,preyEyeAndThrust:canTrack,
  fangs:fangs.length,retracted:closed(fangs),near:near.length,nearRetracted:closed(near),
  simple,needsContact,locked,lockedFed,lockedNeutral}));
