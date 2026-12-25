import {test} from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import {NodeType as N} from '../../sim-server/public/full-sim/js/classes/constants.js';
import {preyCourse, PREY_RANGE} from '../../sim-server/public/full-sim/js/classes/preyCourse.mjs';
import {applyGeneticMotion, motionPhenotype} from '../../sim-server/public/full-sim/js/classes/geneticMotion.mjs';
import {preyTrial} from '../../sim-server/public/observatory/preyTrial.mjs';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' differs from '+b);
const cfg={WORLD_WIDTH:247, WORLD_HEIGHT:259, GRID_CELL_SIZE:24, EVOLUTION_RULES:210};
const gene={
  pace:.5,phase:0,lag:.5,sweep:0,pulse:0,drive:0,touch:.5,bearing:.5,sight:.5,steer:.5,
  jetOffset:.5,motionGain:.5,tint:0,foodSense:1,foodApproach:1,foodCross:.5,foodLead:.5,
  preySense:1,preyApproach:1,preyCross:.5,preyLead:.5,
};
function scene(x=120,y=120) {
  const grid=[];
  grid.pointCounts=[];
  const fang={nodeType:N.PREDATOR,pos:{x,y},radius:2,spareKin:true};
  const b={id:0,motionGene:{...gene},massPoints:[fang],numPredatorNodes:1,numEyeNodes:0,
    spatialGrid:grid,absoluteAgeTicks:1,getAveragePosition:()=>({x,y})};
  const bin=(x,y)=>Math.floor(x/24)+Math.ceil(cfg.WORLD_WIDTH/24)*Math.floor(y/24);
  function add(id,x0,y0,other={},preyVX=0,preyVY=0) {
    const i=bin(x0,y0);
    const entry={bodyRef:id===0?b:{id,...other},pointRef:{pos:{x:x0,y:y0}},x0,y0,preyVX,preyVY};
    (grid[i]??=[]).push(entry);
    grid.pointCounts[i]=grid[i].length;
    return entry;
  }
  const sample=()=>preyCourse(b,motionPhenotype(b.motionGene),cfg);
  return {grid,b,fang,add,sample,bin};
}

test('prey search uses the open grid across both seams and respects the sampling fang’s kin switch',()=>{
  const {fang,b,add,sample}=scene(1,1);
  add(0,2,2);
  const child=add(1,3,1,{parentBodyId:0});
  const stranger=add(2,245,255);
  add(3,18,18);
  let cue=sample();
  assert.equal(cue.owner,stranger.bodyRef);
  assert.equal(cue.dx,-3);
  assert.equal(cue.dy,-5);
  fang.spareKin=false;
  assert.equal(sample().owner,child.bodyRef);
  b.motionGene.preySense=0;
  assert.equal(sample(),null);
  b.motionGene.preySense=1;
  for(const state of [{detached:true},{thorn:true},{localPower:0},{dyeLoad:1},{rootStrain:1}]) {
    b.massPoints=[{...fang,...state}];
    assert.equal(sample(),null);
  }
});

test('movement of an earlier animal cannot leak into the next sample, and lead is signed in ticks',()=>{
  const {add,b,sample}=scene();
  add(4,120+PREY_RANGE,120);
  assert.equal(sample(),null);
  const q=add(2,150,120,{},0,1);
  b.motionGene.preyLead=1;
  const before=sample();
  near(before.x,before.y);
  q.pointRef.pos.y=90;
  q.pointRef.prevPos={x:150,y:110};
  q.y=90;
  assert.equal(sample().y,before.y);
  b.motionGene.preyLead=0;
  near(sample().y,-before.y);
  b.motionGene.preyLead=.5;
  b.motionGene.preyCross=1;
  b.motionGene.preyApproach=.5;
  near(sample().x,0);
  assert.ok(sample().y>.9);
  b.motionGene.preyCross=.5;
  b.motionGene.preyApproach=0;
  assert.ok(sample().x<-.9);
  b.motionGene.preyApproach=.5;
  assert.equal(sample(),null);
});

test('a blind swimmer, jet and foot share one prey observation and one bounded stroke with food',t=>{
  const old=Object.fromEntries(Object.keys(cfg).map(k=>[k,config[k]]));
  Object.assign(config,cfg);
  t.after(()=>Object.assign(config,old));
  const {grid,b,add,bin}=scene();
  const motors=[N.SWIMMER,N.JET,N.FOOT].map(nodeType=>({nodeType,pos:{x:118,y:120},radius:1,
    __actuationEvaluatedThisTick:1,jetData:{},swimmerActuation:{},footActuation:{}}));
  b.massPoints.push(...motors);
  add(1,150,120);
  let calls=0,arrow,food;
  grid.observePrey={course(){calls++}};
  grid.watchPrey=(b,f,v,q,a)=>{arrow=a};
  grid.watchCourse=(b,m,g,a)=>{food=a};
  const update=()=>applyGeneticMotion(b,1/60,null,{fresh:true});
  update();
  assert.equal(calls,1);
  const speed=30/Math.hypot(30,2);
  for(const p of motors) near(p.currentExertionLevel,speed);
  near(motors[0].swimmerActuation.angle,0);
  near(motors[1].jetData.currentAngle,Math.PI);
  near(motors[2].footActuation.angle,0);
  b.massPoints.push({nodeType:N.EATER,pos:{x:120,y:120},radius:2});
  b.numEaterNodes=1;
  const i=bin(90,120);
  grid[i]=[{particleRef:{pos:{x:90,y:120},vel:{x:0,y:0},planktonEnergy:1,life:1}}];
  grid.pointCounts[i]=0;
  update();
  near(arrow.x,speed/2);
  near(arrow.x,-food.x);
  for(const p of motors) near(p.currentExertionLevel,0);
  b.motionGene.preySense=0;
  update();
  near(food.x,-speed);
  near(motors[0].currentExertionLevel,speed);
  assert.equal(calls,2);
});

test('replay interventions affect just one animal after the requested boundary and count only its receipts',()=>{
  for (const [mode,key] of [['normal',null],['off','off'],['no-thrust','omitThrust'],['no-jaw','omitJaw']]) {
    const {grid,b,add,sample}=scene();
    const q=add(1,150,120);
    const w={tick:5,rules:210,state:{spatialGrid:grid}};
    const trial=preyTrial(w,0,1,mode);
    assert.ok(sample());
    assert.equal(trial.intercepted,0);
    w.tick++;
    const r=sample();
    if (mode==='off') assert.equal(r,null);
    else if (key) assert.equal(r[key],true);
    else assert.ok(!r.omitJaw && !r.omitThrust);
    grid.observePrey.course(q.bodyRef,{});
    assert.equal(trial.intercepted,1);
    grid.observeExchange(q.bodyRef,b,11);
    grid.observeExchange(b,{id:2},3);
    grid.observeExchange(b,q.bodyRef,5);
    assert.equal(trial.fromTarget,5);
    assert.equal(trial.paid.length,2);
  }
});


test('each fang forgets its aim at its own next decision without a suitable observation',t=>{
  const old=Object.fromEntries(Object.keys(cfg).map(k=>[k,config[k]]));
  Object.assign(config,cfg,{EVOLUTION_RULES:212});
  t.after(()=>Object.assign(config,old));
  const {grid,b,fang,add}=scene();
  const support={nodeType:N.PHOTOSYNTHETIC,pos:{x:114,y:120},radius:2};
  b.massPoints.push(support);
  b.springs=[{p1:support,p2:fang,stiffness:220,restLength:6}];
  b.surfaceGenes={retraction:.2};
  b._sanitizePredatorRadiusGene=()=>config.PREDATOR_RADIUS_GENE_MAX/2;
  const target=add(1,123,124);
  const decide=(issue=true)=>{
    b.absoluteAgeTicks++;
    fang.__actuationEvaluatedThisTick=Number(issue);
    applyGeneticMotion(b,1/60,null,{fresh:true});
    return fang.jawCommand;
  };
  const aim=decide();
  assert.ok(aim>0);
  target.preyVX=undefined;
  assert.equal(decide(false),aim);
  assert.equal(decide(),undefined);
  target.preyVX=0;
  assert.equal(decide(),aim);
  grid.observePrey={course(_,cue){cue.omitJaw=true}};
  assert.equal(decide(),undefined);
  delete grid.observePrey;
  assert.equal(decide(),aim);
  b.motionGene.preySense=0;
  assert.equal(decide(),undefined);
});

test('lateral drift changes the inferred interception point while the signed response and stroke stay bounded',async()=>{
  const {intercept}=await import('../../sim-server/public/full-sim/js/classes/pursuit.mjs');
  const {b,add,sample}=scene();
  Object.assign(b.motionGene,{interceptGain:1,targetFidelity:0,gripDraw:.5,pursuitTurn:0});
  const target=add(2,180,120,{},0,.5);
  const sampleBearing=(speed=0)=>{
    const c=sample();
    intercept(b,motionPhenotype(b.motionGene),c,[0,speed,0],219);
    assert.ok(Math.hypot(c.x,c.y)<=1);
    return c;
  };
  assert.ok(sampleBearing().y>.5);
  near(sampleBearing(.5).y,0);
  assert.ok(sampleBearing(.8).y<0);
  b.motionGene.preyApproach=0;
  const away=sampleBearing();
  assert.ok(away.x<0 && away.y<0);
  b.motionGene.preyApproach=1;
  target.x0=122;
  near(sampleBearing().y,0);
  target.x0=180;
  b.motionGene.interceptGain=0;
  near(sampleBearing().y,0);
});

test('a supported fang can divert part of the prey stroke to opposing turns on swimmers, feet and jets',t=>{
  const old=Object.fromEntries(Object.keys(cfg).map(k=>[k,config[k]]));
  Object.assign(config,cfg,{EVOLUTION_RULES:219});
  t.after(()=>Object.assign(config,old));
  for (const type of [N.SWIMMER,N.JET,N.FOOT]) {
    const {grid,b,add,fang}=scene();
    Object.assign(b.motionGene,{interceptGain:0,pursuitTurn:1,targetFidelity:0,gripDraw:.5,foodSense:0});
    const motors=[-6,6].map(d=>({nodeType:type,pos:{x:120+d,y:120},radius:1,
      __actuationEvaluatedThisTick:1,jetData:{},swimmerActuation:{},footActuation:{}}));
    b.massPoints.push(...motors);
    b.springs=[{p1:fang,p2:motors[0]}];
    b._sanitizePredatorRadiusGene=()=>5;
    const v=add(1,120,170);
    const y=p=>Math.sin(type===N.JET?p.jetData.currentAngle-Math.PI:
        type===N.FOOT?p.footActuation.angle:p.swimmerActuation.angle)*p.currentExertionLevel;
    const update=()=>{
      applyGeneticMotion(b,1/60,null,{fresh:true});
      for (const p of motors) assert.ok(p.currentExertionLevel>=0 && p.currentExertionLevel<=1);
      return motors.map(y);
    };
    let [left,right]=update();
    assert.ok(left<-.8 && right>.8);
    const w={rules:219,tick:0,state:{spatialGrid:grid}};
    const trial=preyTrial(w,b.id,v.bodyRef.id,'no-turn');
    w.tick++;
    [left,right]=update();
    near(left,right);
    assert.ok(left>.9);
    assert.equal(trial.omissions,1);
    delete grid.omitPursuitTurn;
    fang.fangAngle=Math.PI/2;
    [left,right]=update();
    near(left,right);
    fang.fangAngle=0;
    b.springs[0].detached=true;
    [left,right]=update();
    near(left,right);
  }
});
