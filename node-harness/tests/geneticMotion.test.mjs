import test from 'node:test';
import assert from 'node:assert/strict';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { NodeType as N } from '../../js/classes/constants.js';
import config from '../../js/config.js';
import { applyGeneticMotion, motionPhenotype } from '../../sim-server/public/full-sim/js/classes/geneticMotion.mjs';
import { GRIP_SWITCHED, LATCH_RULES } from '../../sim-server/public/full-sim/js/classes/gripLatch.mjs';
import { DEPTH_DRIVE_RULES } from '../../sim-server/public/full-sim/js/classes/motionGene.mjs';
import { seedModulation } from '../../sim-server/public/full-sim/js/classes/modulation.mjs';

// Use live channel clocks, flags and material rotation, with no brain.
function fixture(t, types, gene) {
  const rules = config.EVOLUTION_RULES, muscles = config.CONTRACTILE_SPRINGS;
  config.EVOLUTION_RULES = LATCH_RULES;
  config.CONTRACTILE_SPRINGS = true;
  t.after(() => {
    config.EVOLUTION_RULES = rules;
    config.CONTRACTILE_SPRINGS = muscles;
  });
  const massPoints = types.map((nodeType, i) => ({
    nodeType, pos: { x: i, y: 0 }, policyOrigin: 'locus/20/' + i,
    activationIntervalGene: 1, predatorRadiusGene: 0.5, jetData: {}, dyeColor: [],
  }));
  return Object.assign(Object.create(SoftBody.prototype), {
    massPoints, restAxis: 0,
    blueprintPoints: massPoints.map(p => ({ relX: p.pos.x, relY: 0, policyLocus: p.policyOrigin })),
    motionGene: { pace: 1, phase: 0, drive: .5, pulse: 0, lag: .5, bearing: .5,
      sweep: 0, touch: .5, sight: .5, steer: .5, tint: 0, ...gene },
    actuationIntervalSamples: 0, actuationIntervalTotal: 0, actuationEvaluations: 0, actuationSkips: 0,
    actuationEvaluationsByNodeType: {}, actuationSkipsByNodeType: {},
  });
}

function issue(body, age = 0) {
  body.absoluteAgeTicks = age;
  body._prepareActuationStateForTick();
  return applyGeneticMotion(body, 1 / 60, null);
}

test('a shelf edge splits one rhythm across two motors and their muscle, leaving the grip and emitter alone', t => {
  const b = fixture(t, [N.SWIMMER, N.JET, N.EMITTER, N.PREDATOR],
    {drive:.8125, jetOffset:.5, motionGain:.5, depthDrive:0});
  config.EVOLUTION_RULES = DEPTH_DRIVE_RULES;
  b.surfaceGenes = {retraction:.7};
  const [s,j,d,f] = b.massPoints;
  j.canBeGrabber = true;
  j.activationIntervalGene = 2;
  const edge = {p1:s,p2:j,activationIntervalGene:1};
  b.muscles = [edge];
  const fluid = {scaleX:1,scaleY:1,IX:x=>(4+x)%4,depthField:Float32Array.of(0,.75,.75,.75)};
  function stroke() {
    b._prepareActuationStateForTick();
    applyGeneticMotion(b,1/60,fluid);
    b.absoluteAgeTicks++;
  }
  b.absoluteAgeTicks = 0;
  stroke();
  assert.equal(s.currentExertionLevel,Math.tanh(.625));
  assert.equal(j.currentExertionLevel,0);
  assert.equal(j.jetData.currentMagnitude,0);
  assert.equal(edge.excitation,Math.tanh(.625-.375));
  assert.ok(j.isGrabbing);
  const other = [d.currentExertionLevel, f.currentExertionLevel];
  // Newly sampled commands see the changing seabed. A cooling jet holds.
  fluid.depthField.fill(0);
  stroke();
  assert.equal(j.currentExertionLevel,0);
  assert.equal(edge.excitation,Math.tanh(.625));
  stroke();
  assert.equal(j.currentExertionLevel,Math.tanh(.625));
  assert.deepEqual([d.currentExertionLevel, f.currentExertionLevel],other);
  fluid.depthField.fill(1);
  b.motionGene.touch = 1;
  s.feedingContact = true;
  stroke();
  assert.equal(s.currentExertionLevel, Math.tanh(.625));
  assert.equal(edge.excitation,Math.tanh(.625));
});

test('a powered neuron can sense deep water and drive a shallow swimmer with neutral inherited depth response', t => {
  const b = fixture(t, [N.SWIMMER,N.NEURON,N.NEURON], {jetOffset:.5,motionGain:.5,depthDrive:.5});
  config.EVOLUTION_RULES = DEPTH_DRIVE_RULES;
  const m = b.modulation = seedModulation(()=>.5,()=>.5);
  Object.assign(m.gene,{enabled:true, reliance:1, plasticity:0});
  m.gene.network[48] = m.gene.network[10] = 1;
  Object.assign(b,{absoluteAgeTicks:0,creatureEnergy:10,currentMaxEnergy:20});
  b.massPoints[2].localPower = 0;
  const fluid = {depthField:[0,1,0],IX(){assert.fail('missed worker tile')}};
  const plan = {fresh:false, turning:false, impaired:false, neurons:0};
  b._prepareActuationStateForTick(plan);
  applyGeneticMotion(b,1/60,fluid,plan,{index:i=>i,ground:()=>0});
  assert.equal(m.state.hidden[0],.4*Math.tanh(1));
  assert.ok(b.massPoints[0].currentExertionLevel > 0);
});

test('a rhythm survives reproduction, rotates with the mesh and leaves feeding passive', t => {
  const b = fixture(t, [N.SWIMMER, N.JET, N.EATER, N.PREDATOR], { pulse: 1 });
  const [s, jet, mouth, tooth] = b.massPoints;
  assert.equal(motionPhenotype(b.motionGene).period, 16);
  assert.equal(issue(b, 4), 2);
  assert.equal(s.swimmerActuation.magnitude, Math.tanh(1) * config.MAX_SWIMMER_OUTPUT_MAGNITUDE);
  assert.equal(jet.jetData.currentMagnitude, Math.tanh(1) * config.MAX_JET_OUTPUT_MAGNITUDE);
  assert.equal(jet.jetData.currentAngle, 0);
  assert.equal(mouth.__actuationEvaluatedThisTick, false);
  assert.equal(tooth.__actuationEvaluatedThisTick, false);
  b.ticksSinceBirth = 0;
  issue(b, 12);
  assert.equal(s.swimmerActuation.magnitude, 0);
  for (const p of b.massPoints) p.pos = { x: 0, y: p.pos.x };
  issue(b, 20);
  assert.equal(s.swimmerActuation.angle, Math.PI / 2);
  assert.equal(jet.jetData.currentAngle, Math.PI / 2);
});

test('locus lag survives an unrelated loss and reversed muscle endpoints', t => {
  const b = fixture(t, [N.PHOTOSYNTHETIC, N.SWIMMER, N.SWIMMER], { lag: 1, drive: 1, pulse: .5, sweep: .5 });
  const [, p1, p2] = b.massPoints;
  const spring = { p1, p2, activationIntervalGene: 1 };
  b.muscles = [spring];
  assert.equal(issue(b), 3);
  const first = { ...p1.swimmerActuation }, tension = spring.excitation;
  assert.ok(tension > 0);
  assert.notDeepEqual(first, p2.swimmerActuation);
  b.massPoints.shift();
  Object.assign(spring, { p1: p2, p2: p1 });
  assert.equal(issue(b), 3);
  assert.deepEqual(first, p1.swimmerActuation);
  assert.equal(spring.excitation, tension);
});

test('a fully cooling tick preserves dye, field and muscle commands without a new decision', t => {
  const b = fixture(t, [N.EMITTER, N.ATTRACTOR, N.REPULSOR], { pulse: 1 });
  const [p1, p2] = b.massPoints;
  const s = { p1, p2, activationIntervalGene: 2 };
  b.muscles = [s];
  assert.equal(issue(b, 4), 4);
  const dye = [...p1.dyeColor], drive = p1.currentExertionLevel;
  assert.ok(dye[0] > dye[1] && drive > .5);
  b.motionGene.tint = .5;
  assert.equal(issue(b, 12), 0);
  assert.equal(b.actuationEvaluations, 4);
  assert.equal(b.actuationSkips, 4);
  assert.deepEqual(p1.dyeColor, dye);
  for (const p of b.massPoints) assert.equal(p.currentExertionLevel, drive);
  assert.equal(s.excitation, Math.tanh(1));
  assert.equal(s.__actuationEvaluatedThisTick, false);
  assert.equal(issue(b, 13), 4);
  assert.notDeepEqual(p1.dyeColor, dye);
  assert.equal(s.excitation, 0);
});

test('cooling grips hold, only transitions get flagged, and local touch can change the next command', t => {
  const b = fixture(t, [N.SWIMMER], { touch: 1 });
  const p = b.massPoints[0];
  p.canBeGrabber = true;
  p.reefContact = {};
  assert.equal(issue(b), 2);
  assert.ok(p.isGrabbing && (p.__actuationEvaluatedThisTick & GRIP_SWITCHED));
  delete p.reefContact;
  assert.equal(issue(b), 1);
  assert.ok(p.isGrabbing && !(p.__actuationEvaluatedThisTick & GRIP_SWITCHED));
  assert.equal(p.currentExertionLevel, 0);
  assert.equal(issue(b), 2);
  assert.ok(p.isGrabbing && !(p.__actuationEvaluatedThisTick & GRIP_SWITCHED));
  b.motionGene.drive = 0;
  issue(b);
  issue(b);
  assert.ok(!p.isGrabbing && (p.__actuationEvaluatedThisTick & GRIP_SWITCHED));
});

test('eye proximity and transmission can raise or suppress a pulse and turn the commanded bearing', t => {
  const b = fixture(t, [N.EYE, N.SWIMMER], { sight: 1, steer: 1 });
  const [eye, p] = b.massPoints;
  Object.assign(eye, { seesTarget: true, nearestTargetDirection: Math.PI / 2, nearestTargetMagnitude: .5, eyeTransmission: .5 });
  issue(b);
  assert.equal(p.currentExertionLevel, Math.tanh(.25));
  assert.equal(p.swimmerActuation.angle, Math.PI / 4);
  b.motionGene.sight = b.motionGene.steer = 0;
  issue(b);
  assert.equal(p.currentExertionLevel, 0);
  assert.equal(p.swimmerActuation.angle, -Math.PI / 4);
  eye.seesTarget = false;
  issue(b);
  assert.equal(p.swimmerActuation.angle, 0);
});

import { TOUCH_RULES, expressedTouch, oppositeMotors } from '../../sim-server/public/full-sim/js/classes/touchResponse.mjs';

test('local touch is silent on an uncontacted jet, sampled on the other, and held on cooldown', t=>{
  const b=fixture(t,[N.JET,N.JET],{touch:.25,drive:.625});
  config.EVOLUTION_RULES=TOUCH_RULES;
  const [a,c]=b.massPoints;
  a.touchBias=.5;c.touchBias=0;
  a.activationIntervalGene=c.activationIntervalGene=2;
  const seen=[];
  b.spatialGrid={surfaceTick:55,observeMotorContact:(body,p,...args)=>seen.push([p,...args])};
  assert.ok(oppositeMotors(b));
  assert.equal(issue(b),2);
  assert.equal(a.currentExertionLevel,Math.tanh(.25));
  assert.equal(c.currentExertionLevel,a.currentExertionLevel);
  assert.equal(seen.length,0);
  a.impactLoad=.4;
  c.shellHit=54;
  assert.equal(issue(b),0);
  assert.equal(seen.length,0);
  assert.equal(issue(b),2);
  assert.equal(a.currentExertionLevel,Math.tanh(.75));
  assert.equal(c.currentExertionLevel,0);
  assert.deepEqual(seen,[[a,.25,-.5,.5,Math.tanh(.75)],[c,.25,-.5,-.5,0]]);
  c.detached=true;
  assert.ok(!oppositeMotors(b));
  c.detached=false;c.nodeType=N.SWIMMER;
  assert.ok(!oppositeMotors(b));
  config.EVOLUTION_RULES=TOUCH_RULES-1;
  issue(b);issue(b);
  assert.equal(a.currentExertionLevel,0);
});

test('muscles use only touched ends and average two contacts in either order',t=>{
  const b=fixture(t,[N.EMITTER,N.ATTRACTOR,N.REPULSOR],{touch:0});
  const [x,y,z]=b.massPoints;
  config.EVOLUTION_RULES=TOUCH_RULES;
  x.touchBias=1;y.touchBias=.25;z.touchBias=-1;
  const s={p1:x,p2:y,activationIntervalGene:1};
  b.muscles=[s];
  x.feedingContact=true;
  issue(b);
  assert.equal(s.excitation,Math.tanh(1));
  assert.ok(x.currentExertionLevel>.5);
  y.impactLoad=.2;z.reefContact={};
  issue(b);issue(b);
  assert.equal(s.excitation,Math.tanh(.25));
  assert.ok(y.currentExertionLevel<.5&&z.currentExertionLevel<.5);
  Object.assign(s,{p1:y,p2:x});
  issue(b);
  assert.equal(s.excitation,Math.tanh(.25));
  x.feedingContact=false;
  issue(b);
  assert.equal(s.excitation,0);
});

test('contact can close one latch and retract a fang at another site, without changing feeding',t=>{
  const b=fixture(t,[N.SWIMMER,N.PREDATOR,N.EATER,N.PREDATOR],{touch:.5});
  config.EVOLUTION_RULES=TOUCH_RULES;
  b.surfaceGenes={retraction:.5};
  const [swimmer,fang,mouth,thorn]=b.massPoints;
  swimmer.canBeGrabber=true;
  thorn.thorn=true;
  for(const p of b.massPoints){p.touchBias=p===fang?-.5:.5;p.reefContact={}}
  assert.equal(issue(b),3);
  assert.equal(swimmer.isGrabbing,true);
  assert.equal(fang.currentExertionLevel,0);
  assert.ok(!mouth.__actuationEvaluatedThisTick&&!thorn.__actuationEvaluatedThisTick);
  assert.equal(expressedTouch(-.5,1),1);
  assert.equal(expressedTouch(.5,-1),-1);
  assert.equal(expressedTouch(-0,0),-0);
});

test('scheduled controls keep independent motor and grip clocks through held commands', t => {
  const b = fixture(t, [N.SWIMMER, N.JET], { drive: .85, pulse: .75 });
  config.EVOLUTION_RULES = 181;
  const [swimmer, jet] = b.massPoints;
  swimmer.canBeGrabber = true;
  swimmer.activationIntervalGene = 4;
  jet.activationIntervalGene = 5;
  const reference = Object.assign(Object.create(SoftBody.prototype), structuredClone(b));
  let holds = 0;
  for (let age = 0; age < 35; age++) {
    const plan = { fresh: false, turning: false, neurons: 0, impaired: false };
    b.absoluteAgeTicks = age;
    b._prepareActuationStateForTick(plan);
    const n = applyGeneticMotion(b, 1/60, null, plan);
    if (!n) holds++;
    assert.equal(n, issue(reference, age));
    assert.deepEqual(b.massPoints, reference.massPoints);
    assert.deepEqual(b.actuationSkipsByNodeType, reference.actuationSkipsByNodeType);
    assert.deepEqual(b.actuationEvaluationsByNodeType, reference.actuationEvaluationsByNodeType);
  }
  assert.ok(holds > 0);
});

test('a shared push can align, oppose or cant a jet without increasing drive', t => {
  const b = fixture(t, [N.SWIMMER, N.JET], {drive:1, jetOffset:.5, motionGain:.5});
  const [s,j] = b.massPoints;
  for (const offset of [.5,0,.75,1]) {
    b.motionGene.jetOffset = offset;
    issue(b);
    assert.equal(s.swimmerActuation.angle,0);
    assert.equal(j.jetData.currentAngle,2*Math.PI*offset);
    assert.equal(j.jetData.currentMagnitude,Math.tanh(1)*config.MAX_JET_OUTPUT_MAGNITUDE);
    assert.equal(s.swimmerActuation.magnitude,Math.tanh(1)*config.MAX_SWIMMER_OUTPUT_MAGNITUDE);
  }
  for (const [sweep,fraction] of [[0,0],[.5,.25],[1,1]]) {
    b.motionGene.sweep=sweep;
    assert.equal(motionPhenotype(b.motionGene).sweep,Math.PI*fraction);
  }
});

test('momentum can steer either way but cannot start a stroke, or supply a heading at rest', t => {
  const b = fixture(t, [N.SWIMMER,N.JET], {drive:1, motionGain:1, jetOffset:.5});
  const [s,j]=b.massPoints;
  for(const p of b.massPoints) Object.assign(p,{mass:2,ageTicks:1,prevPos:{x:p.pos.x,y:-.05}});
  issue(b);
  const turn=Math.atan(Math.SQRT2);
  assert.ok(Math.abs(s.swimmerActuation.angle-turn)<1e-12);
  assert.ok(Math.abs(j.jetData.currentAngle-turn-Math.PI)<1e-12);
  b.motionGene.motionGain=0;
  issue(b);
  assert.ok(Math.abs(s.swimmerActuation.angle+turn)<1e-12);
  b.motionGene.drive=0;
  issue(b);
  assert.equal(s.swimmerActuation.magnitude,0);
  assert.equal(j.jetData.currentMagnitude,0);
  b.motionGene.drive=1;
  for(const p of b.massPoints) p.prevPos={...p.pos};
  issue(b);
  assert.equal(s.swimmerActuation.angle,0);
  assert.equal(j.jetData.currentAngle,Math.PI);
});

test('reversing the sensed slope reverses steering while equal effort and held commands stay intact', t => {
  const b = fixture(t,[N.SWIMMER,N.JET,N.EMITTER],{drive:.75,jetOffset:.5,motionGain:.5,depthDrive:.5,
    trendDrive:.5,trendTurn:.5,gradientDrive:.5,gradientTurn:1,depthMemory:.5,bearing:.75});
  config.EVOLUTION_RULES = 197;
  const [s,j] = b.massPoints;
  j.activationIntervalGene = 2;
  const water={depthField:[.2,.5,.8],IX:x=>x,scaleX:1,scaleY:1};
  const stroke=(age)=>{
    b.absoluteAgeTicks=age;
    b._prepareActuationStateForTick();
    applyGeneticMotion(b,1/60,water);
  };
  stroke(0);
  const first=s.swimmerActuation.angle, jet=j.jetData.currentAngle;
  assert.ok(first>0 && first<Math.PI/4);
  assert.equal(jet,first+Math.PI);
  assert.equal(b.depthSense.trend,0);
  water.depthField.reverse();
  stroke(1);
  assert.equal(j.jetData.currentAngle,jet);
  assert.ok(Math.abs(s.swimmerActuation.angle+first-Math.PI)<1e-10);
  assert.equal(s.currentExertionLevel,Math.tanh(.5));
  b.motionGene.gradientTurn=0;
  stroke(2);
  assert.ok(Math.abs(j.jetData.currentAngle-jet)<1e-10);
  b.motionGene.gradientTurn=.5;
  stroke(3);
  assert.equal(s.swimmerActuation.angle,Math.PI/2);
});

test('a temporal change modulates effort and sweep independently of spatial contrast', t => {
  const b=fixture(t,[N.SWIMMER,N.EMITTER],{drive:.75,jetOffset:.5,motionGain:.5,depthDrive:.5,
    trendDrive:1,trendTurn:0,gradientDrive:.5,gradientTurn:.5,depthMemory:.5});
  const [p,d]=b.massPoints;
  b.muscles=[{p1:p,p2:d,activationIntervalGene:1}];
  const step=(age,z)=>{
    b.absoluteAgeTicks=age;
    b._prepareActuationStateForTick();
    applyGeneticMotion(b,1/60,{depthField:[z],scaleX:1,scaleY:1,IX:()=>0});
  };
  step(0,.3);
  const initial=d.currentExertionLevel;
  assert.equal(p.currentExertionLevel,Math.tanh(.5));
  step(16,.7);
  assert.ok(p.swimmerActuation.angle<-2);
  assert.ok(p.currentExertionLevel>.85);
  assert.equal(b.muscles[0].excitation,p.currentExertionLevel);
  step(32,.3);
  assert.equal(p.currentExertionLevel,0);
  assert.equal(b.muscles[0].excitation,0);
  assert.equal(d.currentExertionLevel,initial);
});

test('the same drive gene can excite one side and suppress the opposite muscle without a brain', t => {
  const b=fixture(t,[N.SWIMMER,N.EATER,N.JET],{drive:.75,jetOffset:.5,motionGain:.5,depthDrive:.5,
    trendDrive:.5,trendTurn:.5,gradientDrive:1,gradientTurn:.5,depthMemory:.5});
  const [s,c,j]=b.massPoints;
  b.muscles=[{p1:s,p2:c,activationIntervalGene:1},{p1:c,p2:j,activationIntervalGene:1}];
  b.absoluteAgeTicks=0;
  b._prepareActuationStateForTick();
  applyGeneticMotion(b,1/60,{depthField:[0,.5,1],scaleX:1,scaleY:1,IX:x=>x});
  assert.equal(s.currentExertionLevel,0);
  assert.ok(j.currentExertionLevel>Math.tanh(.5));
  assert.ok(b.muscles[0].excitation<Math.tanh(.5));
  assert.ok(b.muscles[1].excitation>Math.tanh(.5));
});
