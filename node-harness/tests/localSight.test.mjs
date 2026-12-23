import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import {NodeType as N,EyeTargetType as E} from '../../sim-server/public/full-sim/js/classes/constants.js';
import {combineEyes,localSight} from '../../sim-server/public/full-sim/js/classes/eyeMotion.mjs';
import {applyGeneticMotion} from '../../sim-server/public/full-sim/js/classes/geneticMotion.mjs';
import {lastLocalResponse} from '../../sim-server/public/full-sim/js/classes/localMotor.mjs';
import {TRIAL} from '../../sim-server/public/full-sim/js/classes/trialControl.mjs';

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,a+' vs '+b);
function fixture(t){
  const rules=config.EVOLUTION_RULES,springs=config.CONTRACTILE_SPRINGS;
  config.EVOLUTION_RULES=191;
  config.CONTRACTILE_SPRINGS=true;
  t.after(()=>{config.EVOLUTION_RULES=rules;config.CONTRACTILE_SPRINGS=springs});
  const eye=(target,angle)=>({nodeType:N.EYE,eyeTargetType:target,policyOrigin:'eye'+target,pos:{x:0,y:0},
    seesTarget:true,eyeTransmission:1,nearestTargetMagnitude:0,nearestTargetDirection:angle});
  const a=eye(E.PARTICLE,0),b=eye(E.FOREIGN_BODY_POINT,Math.PI);
  const motor=x=>({nodeType:N.JET,pos:{x,y:0},jetData:{},foodGain:1,bodyGain:-1});
  const left=motor(-4),right=motor(4);
  const link={p1:right,p2:a};
  const body={massPoints:[a,b,left,right],muscles:[link],spatialGrid:{surfaceTick:1},
    numEyeNodes:2,absoluteAgeTicks:0,getAveragePosition:()=>({x:0,y:0}),
    motionGene:{drive:.5,pace:.5,pulse:0,phase:0,sight:.5,touch:.5,bearing:.5,sweep:0,lag:.5},
    eyeResponses:[a,b].map(p=>({policyOrigin:p.policyOrigin,target:p.eyeTargetType,drive:0,steer:0})),
    _shouldEvaluatePointActuation:p=>!p.held};
  return {body,a,b,left,right,link};
}

test('two silent shared reflexes can drive opposite sites via independent receiving gains',t=>{
  const {body,a,b,left,right}=fixture(t);
  const scan=combineEyes(body,true);
  close(localSight(scan,left),-.5);
  close(localSight(scan,right),.5);
  close(localSight(combineEyes(body),right),0);
  a.nearestTargetDirection=Math.PI;
  b.nearestTargetDirection=0;
  applyGeneticMotion(body,1/60);
  close(left.currentExertionLevel,Math.tanh(.5));
  close(right.currentExertionLevel,0);
  left.held=true;
  left.foodGain=-1;
  right.bodyGain=1;
  body.spatialGrid.surfaceTick++;
  applyGeneticMotion(body,1/60);
  assert.equal(lastLocalResponse(left).tick,1);
  close(right.currentExertionLevel,Math.tanh(.5));
  left.held=false;
  applyGeneticMotion(body,1/60);
  close(left.currentExertionLevel,0);
  close(lastLocalResponse(right).reference,0);
  config.EVOLUTION_RULES=190;
  applyGeneticMotion(body,1/60);
  close(right.currentExertionLevel,0);
});

test('attenuation, coincident eye, lost tissue, and an individual replay mask preserve the remaining signal',t=>{
  const {body,a,b,left,right}=fixture(t);
  b.nearestTargetDirection=0;
  const full=combineEyes(body,true);
  close(localSight(full,right),0);
  body[TRIAL]={muteTissueRay:true};
  const control=combineEyes(body,true);
  close(localSight(control,right),.5);
  close(control.total,full.total);
  close(control.drive,full.drive);
  delete body[TRIAL];
  b.detached=true;
  a.eyeTransmission=.5;
  a.nearestTargetMagnitude=.5;
  close(localSight(combineEyes(body,true),right),.25);
  close(localSight(combineEyes(body,true),left),0);
  right.pos.x=0;
  close(localSight(combineEyes(body,true),right),.125);
  a.seesTarget=false;
  close(localSight(combineEyes(body,true),right),0);
});

test('a muscle uses its two living endpoints, including on an animal without jets',t=>{
  const {body,a,b,left,right,link}=fixture(t);
  for(const p of [left,right])p.nodeType=N.PHOTOSYNTHETIC;
  b.seesTarget=false;
  a.foodGain=-.5;
  applyGeneticMotion(body,1/60);
  close(link.excitation,Math.tanh(.375));
  body.spatialGrid.omitLocalSight=true;
  applyGeneticMotion(body,1/60);
  close(link.excitation,0);
});
