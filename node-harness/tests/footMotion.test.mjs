import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { MassPoint } from '../../sim-server/public/full-sim/js/classes/MassPoint.js';
import { Spring } from '../../sim-server/public/full-sim/js/classes/Spring.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { NodeType as N, MovementType as M } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { FOOT_RULES } from '../../sim-server/public/full-sim/js/engine/land.mjs';
import { footStroke } from '../../sim-server/public/full-sim/js/engine/footing.mjs';
import { motorCapacity } from '../../sim-server/public/full-sim/js/classes/propulsion.mjs';
import { dyeTarget } from '../../sim-server/public/full-sim/js/classes/dyeChemistry.mjs';
import { applyGeneticMotion } from '../../sim-server/public/full-sim/js/classes/geneticMotion.mjs';
import { validCommands } from '../../sim-server/public/full-sim/js/classes/commandFeedback.mjs';

const near=(n,m)=>assert.ok(Math.abs(n-m)<1e-8,n+' differs from '+m);
function foot(){
  return Object.assign(new MassPoint(100,100,.5,1),{nodeType:N.FOOT, movementType:M.NEUTRAL,
    currentExertionLevel:1,footActuation:{angle:0,magnitude:0},activationIntervalGene:1,policyOrigin:'pad'});
}

test('a foot pays only for usable traction, scales with remaining work and clears an old stroke',()=>{
  const p=foot(), a=p.footActuation;
  const stroke=(ground=1,power=1,budget=100)=>footStroke(p,{land:[1]},ground,power,DT,budget,1);
  const full=stroke();
  assert.ok(full>0);
  near(a.magnitude,1);
  near(stroke(.25),.25*full);
  near(a.magnitude,.25);
  near(stroke(1,.5),.25*full);
  near(a.magnitude,.5);
  near(stroke(1,1,DT*full/4),full/4);
  near(a.magnitude,.5);
  near(stroke(0),0);
  near(a.magnitude,0);
  for(const changed of [{movementType:M.FIXED},{detached:true},{canBeGrabber:true,isGrabbing:true},
    {invMass:0},{currentExertionLevel:0}]){
    const point=Object.assign(foot(),changed);
    point.footActuation.magnitude=.5;
    assert.equal(footStroke(point,{land:[1]},1,1,DT,10,1),0);
    assert.equal(point.footActuation.magnitude,0);
  }
  for(const args of [[1,0],[1,1,0]]){
    near(stroke(...args),0);
    near(a.magnitude,0);
  }
  near(footStroke(p,{},1,1,DT,10,1),0);
  p.prevPos.x-=1;
  near(stroke(),0);
  a.angle=Math.PI;
  near(stroke(),full);
  assert.equal(dyeTarget(N.FOOT),'Violet');
  p.dyeLoad=.8;
  near(motorCapacity({_getNodeSenescenceScale:()=>1},p),0);
});

// Two passive cells can move with a single powered cell. No muscle,
// grip, eye cues, fluid flow or changes to the stored coordinates.
test('changing only the inherited bearing reverses whole-body motion over dry ground',async t=>{
  const w=await createBasin({seed:1321,scale:1,habitat:'tidelands',controller:'genetic',gpu:false,rules:FOOT_RULES});
  t.after(()=>w.dispose());
  const f=w.fluid;
  f.land.fill(1);
  const run=(bearing,stiffness=250,power=1)=>{
    const points=[foot(), new MassPoint(107,100,.5,1),new MassPoint(114,100,.5,1)];
    const springs=[new Spring(points[0],points[1],stiffness,20),new Spring(points[1],points[2],stiffness,20)];
    const b=Object.assign(Object.create(SoftBody.prototype),{massPoints:points,springs,
      creatureEnergy:1000,currentMaxEnergy:1000,numFootNodes:1,
      actuationEvaluationsByNodeType:{}, actuationSkipsByNodeType:{},
      motionGene:{pace:.5,phase:0,drive:.87,pulse:0,lag:.5,bearing,sweep:0,touch:.5,sight:.5,steer:0,tint:0}});
    for(let i=0;i<120;i++){
      b.absoluteAgeTicks=i;
      b._prepareActuationStateForTick();
      applyGeneticMotion(b,DT,f);
      b.creatureEnergy-=DT*footStroke(points[0],f,undefined,power,DT,b.creatureEnergy,1);
      b._performPhysicalUpdates(DT,f,null);
    }
    assert.ok(!b.isUnstable);
    return points.map((p,i)=>p.pos.x-(100+7*i));
  };
  for(const k of [250,3500]){
    const a=run(.5,k),b=run(1,k);
    assert.ok(a.every((x,i)=>Math.abs(x)>15 && x*b[i]<0),JSON.stringify([a,b]));
    for(const x of run(.5,k,0))near(x,0);
  }
});

test('independent neural foot targets have two action distributions each, survive learning and reject older layouts',async t=>{
  const w=await createBasin({seed:1321,scale:1,habitat:'tidelands',controller:'neural',gpu:false,rules:FOOT_RULES});
  t.after(()=>w.dispose());
  for(let i=0;i<80;i++)w.step();
  const b=w.population.find(b=>b.numFootNodes>=2&&b.brain.brainNode);
  assert.ok(b);
  const nd=b.brain.brainNode.neuronData;
  const outputs=nd.policyLayout.outputs.filter(k=>k.includes('/FOOT/'));
  assert.equal(outputs.length,b.numFootNodes*4);
  assert.equal(new Set(outputs).size,outputs.length);
  assert.ok(validCommands(b,FOOT_RULES));
  assert.ok(validCommands(b));
  assert.ok(!validCommands(b,FOOT_RULES-1));
});
