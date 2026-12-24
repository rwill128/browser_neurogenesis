import {test} from 'node:test';
import assert from 'node:assert/strict';
import {NodeType as N, EyeTargetType as E} from '../../sim-server/public/full-sim/js/classes/constants.js';
import {applyGeneticMotion,mixThrust} from '../../sim-server/public/full-sim/js/classes/geneticMotion.mjs';
import {combineEyes} from '../../sim-server/public/full-sim/js/classes/eyeMotion.mjs';
import {TRIAL} from '../../sim-server/public/full-sim/js/classes/trialControl.mjs';
import {selectImages,compareApproach} from '../../scripts/approach-bearing.mjs';
import {startWeaponAudit} from '../../sim-server/public/observatory/weaponAudit.mjs';

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' vs '+b);
function fixture() {
  const eye=(i,target)=>({nodeType:N.EYE,eyeTargetType:target,policyOrigin:'locus/'+i,
    seesTarget:true,eyeTransmission:.8,nearestTargetMagnitude:.5,nearestTargetDirection:Math.PI,
    pos:{x:1,y:0},radius:1});
  const first=eye(1,E.FOREIGN_BODY_POINT),second=eye(2,E.PARTICLE);
  const motor=nodeType=>({nodeType,pos:{x:-1,y:0},radius:1,__actuationEvaluatedThisTick:1,
    jetData:{},swimmerActuation:{},footActuation:{}});
  const motors=[N.SWIMMER,N.JET,N.FOOT].map(motor);
  const body={massPoints:[first,second,...motors],numEyeNodes:2,absoluteAgeTicks:0,
    getAveragePosition:()=>({x:0,y:0}),
    motionGene:{pace:.5,phase:0,lag:.5,sweep:0,pulse:0,drive:0,touch:.5,bearing:.5,sight:.5,
      steer:.5,jetOffset:.5,motionGain:.5,tint:0},
    eyeResponses:[first,second].map((p,i)=>({policyOrigin:p.policyOrigin,target:p.eyeTargetType,
      steer:0,drive:0,radial:i?-1:1,lateral:0}))};
  return {body,first,second,motors};
}

test('a signal behind a resting animal can start a paid motor request in any direction',()=>{
  const {body,second,motors}=fixture();
  second.seesTarget=false;
  for(const [radial,lateral,x,y] of [[1,0,-1,0],[-1,0,1,0],[0,1,0,-1],[0,-1,0,1]]) {
    Object.assign(body.eyeResponses[0],{radial,lateral});
    applyGeneticMotion(body,1/60,null,{fresh:true});
    const [swimmer,jet,foot]=motors;
    const angles=[swimmer.swimmerActuation.angle,jet.jetData.currentAngle-Math.PI,foot.footActuation.angle];
    for (const [i,p] of motors.entries()) {
      close(p.currentExertionLevel,2/3);
      close(Math.cos(angles[i]),x);close(Math.sin(angles[i]),y);
    }
  }
  body.massPoints[0].seesTarget=false;
  applyGeneticMotion(body,1/60,null,{fresh:true});
  assert.ok(motors.every(p=>p.currentExertionLevel===0));
});

test('individual optical responses cancel, fade, and leave the previous drive, steering and chemical signal intact',()=>{
  const {body,first,second}=fixture();
  const row=body.eyeResponses[0];
  Object.assign(row,{steer:.5,drive:.5});
  body.dyeReceptors=[{...row,steer:.2,drive:.15}];
  Object.assign(first,{dyeSignal:.5,dyeX:.5,dyeY:0});
  const r=combineEyes(body,true);
  assert.equal(r.thrustX,undefined);
  body[TRIAL]={bearingScale:p=>p===second?0:1};
  const s=combineEyes(body,true);
  close(s.thrustX,-.4);
  for(const k of ['drive','x','y','rays','total'])assert.deepEqual(s[k],r[k]);
  delete body[TRIAL];
  second.detached=true;
  first.eyeTransmission=.00001;
  assert.ok(Math.abs(combineEyes(body).thrustX)<.0001);
  first.eyeTransmission=0;
  assert.equal(combineEyes(body).thrustX,undefined);
  first.eyeTransmission=1;
  delete row.radial;delete row.lateral;
  assert.equal(combineEyes(body).thrustX,undefined);
});

test('opposing pushes cancel and the combined command stays within normal capacity',()=>{
  assert.equal(mixThrust(Math.PI,.6,.6,0).effort,0);
  close(mixThrust(0,.6,.7,.3).effort,1);
  const lateral=mixThrust(0,.3,0,.4);
  close(lateral.effort,.5);close(lateral.angle,Math.atan2(4,3));
});

test('pair selection excludes touching animals and movement is compared before the first contact in either arm',()=>{
  const item=(id,radial,signal,d)=>({id,radial,signal,gap:{all:d}});
  const images=[item(1,1,.8,1),item(2,-1,.4,4),item(3,.8,.7,4),item(4,.1,.9,5)];
  assert.deepEqual(selectImages(images).map(i=>i.id),[3,2]);
  const start={tick:10,x:0,y:0,u:10,v:0,fang:8};
  const live=[start,{tick:11,x:1,y:0,u:6,v:0,fang:3},{tick:12,x:5,y:0,u:5,v:0,fang:0}];
  const still=[start,{tick:11,x:0,y:0,u:6,v:0,fang:4},{tick:12,x:0,y:0,u:6,v:0,fang:4}];
  const [a,b]=compareApproach([{path:live,hit:12},{path:still}]);
  assert.deepEqual([a.own,a.peer,b.own,b.peer,a.steps,b.steps],[1,4,0,4,1,1]);
});

test('first image and victim intake include held meals without credit for a later glimpse',()=>{
  const {body,first}=fixture();
  body.id=1;
  const fang={nodeType:N.PREDATOR},cell={nodeType:N.EATER},other={nodeType:N.EATER};
  body.massPoints.push(fang);
  const a={id:2,massPoints:[cell]},b={id:3,massPoints:[other]};
  const grid={},w={population:[body,a,b],state:{spatialGrid:grid},rules:204,tick:0};
  const audit=startWeaponAudit(w,3);
  w.tick++;
  grid.observeFood.tissue(body,first,cell);
  grid.observeExchange(body,b,4,fang,other);
  w.tick++;
  grid.observeFood.tissue(body,first,other);
  grid.observeExchange(body,a,2,fang,cell);
  w.tick++;
  grid.observeEmbeddedMeal(body,a,fang,cell,5);
  grid.observeExchange(body,a,5,fang,cell);
  assert.deepEqual(audit.owners.get(1).victims,[{id:3,first:1,seen:null,energy:4},{id:2,first:2,seen:1,energy:7}]);
});
