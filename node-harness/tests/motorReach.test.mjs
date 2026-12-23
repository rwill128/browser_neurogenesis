import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './fixtures/eyeSwimmer.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { applyGeneticMotion } from '../../sim-server/public/full-sim/js/classes/geneticMotion.mjs';
import { seedEyeResponses, rebindEyes } from '../../sim-server/public/full-sim/js/classes/eyeResponses.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { inspectMotorReach, motorReachPanel } from '../../sim-server/public/observatory/motorReach.mjs';

function issue(body,fluid=null){
  body._prepareActuationStateForTick();
  applyGeneticMotion(body,1/60,fluid);
  body.absoluteAgeTicks++;
}

test('depth can enable a new stroke while a negative response leaves the shallow bound intact', t => {
  const b=fixture(t,false,false,196);
  seedEyeResponses(b,mulberry32(3),true);
  for(const r of b.dyeReceptors)r.enabled=false;
  Object.assign(b.motionGene,{drive:.25,jetOffset:.5,motionGain:.5,depthDrive:.875});
  const wet={depthField:[1],IX:()=>0,scaleX:1,scaleY:1};
  const r=inspectMotorReach(b,196);
  assert.equal(r.depth,.75);
  assert.doesNotMatch(motorReachPanel(r),/Trend|Gradient/);
  assert.equal(r.upper,.25);
  assert.equal(r.blocked,false);
  assert.match(motorReachPanel(r),/Depth \+0\.750/);
  assert.equal(motorReachPanel({...r,depth:NaN}),'');
  b._prepareActuationStateForTick();
  applyGeneticMotion(b,1/60,wet);
  assert.equal(b.massPoints[2].currentExertionLevel,Math.tanh(r.upper));
  b.motionGene.depthDrive=0;
  const shallow=inspectMotorReach(b,196);
  assert.equal(shallow.depth,0);
  assert.equal(shallow.upper,-.5);
  assert.ok(shallow.held && shallow.blocked);
  delete b.motionGene.depthDrive;
  const legacy=inspectMotorReach(b,195);
  assert.equal(legacy.depth,undefined);
  assert.doesNotMatch(motorReachPanel(legacy),/Depth/);
});

test('both signs of temporal and spatial contrast can lift drive above zero, steering alone cannot', t => {
  const b=fixture(t,false,false,197), motor=b.massPoints[2];
  seedEyeResponses(b,mulberry32(3),true);
  for(const r of b.dyeReceptors)r.enabled=false;
  Object.assign(b.motionGene,{drive:.125,jetOffset:.5,motionGain:.5,depthDrive:.5,
    depthMemory:.5,trendTurn:0,gradientTurn:1});
  for(const deepening of [false,true]){
    delete b.depthSense;
    const start=deepening ? 0 : 1, gain=deepening ? .875 : .125;
    Object.assign(b.motionGene,{trendDrive:gain,gradientDrive:gain});
    const f={depthField:[start,start,start],IX:x=>x,scaleX:1,scaleY:1};
    issue(b,f);
    assert.equal(motor.currentExertionLevel,0);
    const r=inspectMotorReach(b,197);
    assert.equal(r.upper,.75);
    assert.equal(r.blocked,false);
    assert.match(motorReachPanel(r),/Trend \+0\.750 · Gradient \+0\.750/);
    for(const bad of [{trend:NaN},{gradient:undefined},{gradient:-1},{depth:undefined}])
      assert.equal(motorReachPanel({...r,...bad}),'');
    // The swimmer is to the right of both eyes. Reverse the slope and
    // the change through time together. Each offset alone is too small.
    f.depthField=[start,.5,1-start];
    issue(b,f);
    assert.ok(motor.currentExertionLevel>0 && motor.currentExertionLevel<=Math.tanh(r.upper));
    Object.assign(b.motionGene,{trendDrive:.5,gradientDrive:.5});
    const steering=inspectMotorReach(b,197);
    assert.equal(steering.upper,-.75);
    assert.ok(steering.blocked && steering.held);
    issue(b,f);
    assert.equal(motor.currentExertionLevel,0);
  }
});

test('1329 #2167 cannot start thrust even with full contact, strong learned responses and an active neuron',t=>{
  // The envelope uses the measured drive genes, one inhibitory food eye
  // and one living neuron from tick 14,976. Exercise both motor types.
  const b=fixture(t,true,false,158);
  const [eye,jet,swimmer]=b.massPoints;
  jet.nodeType=N.JET;
  b.eyeResponses.length=1;
  b.eyeResponses[0].drive=-.24271629112772644;
  seedEyeResponses(b,mulberry32(3),true);
  b.dyeReceptors[0].enabled=false;
  Object.assign(b.motionGene,{drive:0,touch:(1+.886939151212573)/2,pulse:0});
  b.modulation.gene.reliance=.06676653423346579;
  const r=inspectMotorReach(b,158);
  assert.equal(r.motors,2);
  assert.equal(r.upper,-.04629431455396116);
  assert.equal(r.blocked,true);
  assert.match(motorReachPanel(r),/−0\.046/);
  jet.impactLoad=swimmer.impactLoad=1;
  eye.seesTarget=true;
  b.eyeResponses[0].learned=Array(6).fill(2);
  for(let i=0;i<50;i++){
    eye.eyeTransmission=i/50;
    issue(b);
    assert.equal(swimmer.swimmerActuation.magnitude,0);
    assert.equal(jet.jetData.currentMagnitude,0);
  }
  assert.equal(b.modulation.samples,50);
  // Increasing neural influence really can cross zero despite the same
  // inhibitory direct signal. A bound on the inherited rhythm alone fails.
  b.modulation.gene.reliance=1;
  eye.eyeTransmission=1;
  b.eyeResponses[0].learned.fill(2);
  issue(b);
  assert.ok(swimmer.swimmerActuation.magnitude>0 && jet.jetData.currentMagnitude>0);
  assert.equal(inspectMotorReach(b,158).blocked,false);
  assert.equal(r.blocked,true);
});

test('normalized sight and dye use the largest living gain, including late eyes and matching material',t=>{
  const b=fixture(t,false,false,158);
  const [food,other,motor]=b.massPoints;
  b.motionGene.drive=.2; // signed drive −0.6
  b.eyeResponses[0].drive=.4;
  b.eyeResponses[1].drive=-1;
  seedEyeResponses(b,mulberry32(3),true);
  Object.assign(b.dyeReceptors[0],{enabled:true,drive:.5});
  Object.assign(b.dyeReceptors[1],{enabled:false,drive:1});
  food.seesTarget=true;
  food.dyeSignal=1;
  food.dyeX=food.dyeY=0;
  assert.equal(inspectMotorReach(b,158).senses,.5);
  assert.ok(inspectMotorReach(b,158).blocked);
  issue(b);
  assert.equal(motor.currentExertionLevel,0);
  // Add a new receptor after birth. A dormant entry with the same label
  // but another physical identity must not stand in for this eye.
  const late={...other,policyOrigin:'dev/new',materialProof:'new',dyeSignal:1,dyeX:0,dyeY:0};
  b.massPoints.push(late);
  rebindEyes(b,false);
  const row=b.dyeReceptors.at(-1);
  Object.assign(row,{enabled:true,drive:1});
  b.dyeReceptors.unshift({...row,materialProof:'old',drive:-1});
  food.dyeSignal=0;
  food.seesTarget=false;
  const active=inspectMotorReach(b,158);
  assert.equal(active.senses,1);
  assert.equal(active.blocked,false);
  issue(b);
  assert.ok(motor.currentExertionLevel>0);
  other.seesTarget=true;
  issue(b);
  assert.equal(motor.currentExertionLevel,0);
  late.detached=true;
  assert.equal(inspectMotorReach(b,158).blocked,true);
});

test('a held command survives sensory loss, and the bound covers only new decisions',t=>{
  const b=fixture(t,false);
  const [eye,,motor]=b.massPoints;
  b.motionGene.drive=.25;
  b.eyeResponses[0].drive=1;
  eye.seesTarget=true;
  issue(b);
  assert.ok(motor.currentExertionLevel>0);
  eye.detached=true;
  motor.actuationCooldownByChannel.node=1;
  const before=structuredClone({...b});
  const r=inspectMotorReach(b,148);
  assert.deepEqual({...b},before);
  assert.ok(r.blocked && r.held);
  assert.match(motorReachPanel(r),/earlier command/);
  issue(b);
  assert.ok(motor.currentExertionLevel>0);
  issue(b);
  assert.equal(motor.currentExertionLevel,0);
  assert.equal(inspectMotorReach(b,148).held,false);
});

test('legacy shared sight and pulse can drive an otherwise silent motor',t=>{
  const b=fixture(t,false,false,147);
  delete b.eyeResponses;
  Object.assign(b.motionGene,{drive:.25,sight:1,touch:0});
  b.massPoints[0].seesTarget=true;
  issue(b);
  assert.equal(inspectMotorReach(b,147).senses,1);
  assert.ok(b.massPoints[2].currentExertionLevel>0);
  b.motionGene.sight=0;
  assert.equal(inspectMotorReach(b,147).blocked,true);
  b.motionGene.pulse=1;
  b.absoluteAgeTicks=4;
  issue(b);
  assert.equal(inspectMotorReach(b,147).blocked,false);
  assert.equal(b.massPoints[2].currentExertionLevel,0); // inhibitory sight still active
  b.massPoints[0].seesTarget=false;
  issue(b);
  assert.ok(b.massPoints[2].currentExertionLevel>0);
  Object.assign(b.massPoints[0],{seesTarget:true,detached:true});
  assert.equal(inspectMotorReach(b,147),undefined);
});

test('actual fresh commands stay within the ceiling across mixed sights, dye, local contact and learning',t=>{
  const b=fixture(t,true,false,158), draw=mulberry32(21);
  const motor=b.massPoints[2];
  seedEyeResponses(b,draw,true);
  let quiet=0,strokes=0;
  for(let n=0;n<512;n++){
    Object.assign(b.motionGene,{drive:draw()**3,pulse:draw()**2,touch:draw(),lag:draw()});
    b.modulation.gene.reliance=draw()**2;
    b.creatureEnergy=draw()*100;
    motor.impactLoad=draw()<.5?1:undefined;
    for(let i=0;i<2;i++){
      b.eyeResponses[i].drive=2*draw()-1;
      Object.assign(b.dyeReceptors[i],{enabled:true,drive:2*draw()-1});
      const signal=draw();
      Object.assign(b.massPoints[i],{seesTarget:true,eyeTransmission:draw(),nearestTargetMagnitude:draw(),
        dyeSignal:signal,dyeX:signal,dyeY:0});
    }
    const r=inspectMotorReach(b,158);
    issue(b);
    assert.ok(motor.currentExertionLevel<=Math.max(0,Math.tanh(r.upper)));
    if(r.blocked)quiet++;
    if(motor.currentExertionLevel>0)strokes++;
  }
  assert.ok(quiet>0 && strokes>0);
});

test('optional reports reject missing sensors and malformed display values, and do not infer a brain from its gene',t=>{
  const b=fixture(t);
  b.massPoints.pop();
  b.motionGene.drive=.5;
  const r=inspectMotorReach(b,148);
  assert.equal(r.neural,0);
  assert.equal(r.upper,0);
  assert.ok(r.blocked);
  assert.equal(motorReachPanel(), '');
  for(const change of [{drive:'<script>'},{upper:1},{blocked:false},{pulse:NaN}])
    assert.equal(motorReachPanel({...r,...change}),'');
  assert.equal(inspectMotorReach(b,149),undefined);
  assert.equal(inspectMotorReach({...b,motionGene:null},148),undefined);
  assert.equal(inspectMotorReach({...b,eyeResponses:[]},148),undefined);
  b.massPoints[2].detached=true;
  assert.equal(inspectMotorReach(b,148),undefined);
});
