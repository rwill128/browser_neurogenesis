import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { spacingCourse } from '../../sim-server/public/full-sim/js/classes/spacingCourse.mjs';
import { applyGeneticMotion, motionPhenotype, mixPreference } from '../../sim-server/public/full-sim/js/classes/geneticMotion.mjs';
import { kinReason } from '../../sim-server/public/full-sim/js/engine/kinRecognition.mjs';

const cfg = {WORLD_WIDTH:247,WORLD_HEIGHT:259,GRID_CELL_SIZE:24,EVOLUTION_RULES:216};
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-10, a+' vs '+b);
function fixture(x=120,y=120) {
  const motionGene = {pace:.5,phase:0,lag:.5,sweep:0,pulse:0,drive:0,touch:.5,bearing:.5,sight:.5,steer:.5,
    jetOffset:.5,motionGain:.5,tint:0,spacingSense:1,spacingSimilar:1,spacingGap:1/3,spacingWeight:.75};
  const surfaceGenes = {hardness:.2,fringe:.3,mucus:.1,toxin:.25,resistance:.1,sensitivity:0,chemoreception:.3,renewal:.3};
  const grid = [];
  grid.pointCounts = new Uint32Array(121);
  grid.openingRadius = 2;
  const p = {nodeType:N.EATER,pos:{x,y},radius:2};
  const b = {id:0,absoluteAgeTicks:0,massPoints:[p],numEaterNodes:1,numEyeNodes:0,motionGene,
    surfaceGenes,spatialGrid:grid,getAveragePosition:()=>({x,y})};
  const bin = (x,y) => Math.floor(x/24)+11*Math.floor(y/24);
  function add(id,x0,y0,hardness=.2,radius0=2) {
    const i = bin(x0,y0), bodyRef = id ? {id,surfaceGenes:{...surfaceGenes,hardness}} : b;
    const entry = {x0,y0,radius0,bodyRef,pointRef:{pos:{x:x0,y:y0},radius:radius0},preyVX:0,preyVY:0};
    (grid[i]??=[]).push(entry);
    grid.pointCounts[i]++;
    grid.openingRadius = Math.max(grid.openingRadius,radius0);
    return entry;
  }
  const sample = () => spacingCourse(b,motionPhenotype(motionGene),cfg);
  return {b,p,add,bin,grid,g:motionGene,sample};
}

test('spacing selects by inherited surface resemblance independent of parentage, self and live damage',()=>{
  const {b,p,add,g,sample}=fixture();
  add(0,121,120);
  const relative=add(1,131,120,.8), stranger=add(2,165,120);
  relative.bodyRef.parentBodyId=b.id;
  assert.equal(kinReason(b,relative.bodyRef),'child');
  assert.equal(sample().owner,stranger.bodyRef);
  assert.ok(sample().x>0);
  g.spacingSimilar=0;
  assert.equal(sample().owner,relative.bodyRef);
  assert.ok(sample().x<0);
  g.spacingSense=0;
  assert.equal(sample(),null);
  g.spacingSense=1;
  g.spacingWeight=0;
  assert.equal(sample(),null);
  g.spacingWeight=1;
  p.localPower=0;
  assert.equal(sample(),null);
  p.localPower=1;
  relative.preyVX=undefined;
  assert.equal(sample(),null);
});

test('actual surface gap follows the nearest limb and incoming pose across two short seam bins',()=>{
  const {b,add,sample}=fixture(70,75);
  const arm={pos:{x:2,y:1},radius:1};
  b.massPoints.push(arm);
  add(1,11,1);
  const other=add(2,243,252,.2,5);
  const r=sample();
  assert.equal(r.point,arm);
  assert.equal(r.other,other.pointRef);
  near(r.gap,4);
  near(r.x/r.y,.75);
  assert.ok(r.x>0 && r.y>0);
  Object.assign(other.pointRef,{pos:{x:108,y:110},radius:.5,detached:true});
  near(sample().gap,4);
  arm.detached=true;
  assert.notEqual(sample()?.other,other.pointRef);
});

test('a smooth sign change at the preferred gap, a bounded stroke at overlap, no distant pull',()=>{
  const {sample,add,g}=fixture();
  const target=add(1,148,120);
  near(sample().x,0);
  target.x0+=.01;
  const x=sample().x;
  assert.ok(x>0 && x<.001);
  target.x0-=.02;
  near(sample().x,-x);
  target.x0=121;
  assert.equal(sample().gap,0);
  assert.ok(sample().x<0 && sample().x>=-g.spacingWeight);
  target.x0=120;
  near(sample().x,0);
  const edge=fixture();
  edge.add(1,220,120);
  assert.equal(edge.sample(),null);
  const course={x:1,y:0,keep:0};
  assert.equal(mixPreference(course,edge.sample()),course);
});

test('one spacing decision shares thrust with food and prey on a swimmer, jet and foot',t=>{
  const old=Object.fromEntries(Object.keys(cfg).map(k=>[k,config[k]]));
  Object.assign(config,cfg);
  t.after(()=>Object.assign(config,old));
  const {g,b,grid,add,bin}=fixture();
  Object.assign(g,{spacingGap:1,foodSense:1,foodApproach:1,foodCross:.5,foodLead:.5,
    preySense:1,preyApproach:1,preyCross:.5,preyLead:.5});
  b.numPredatorNodes=1;
  b.massPoints.push({nodeType:N.PREDATOR,pos:{x:120,y:120},radius:2});
  const motors=[N.SWIMMER,N.JET,N.FOOT].map(nodeType=>({nodeType,pos:{x:118,y:120},radius:1,
    __actuationEvaluatedThisTick:1,jetData:{},swimmerActuation:{},footActuation:{}}));
  b.massPoints.push(...motors);
  add(2,150,120);
  grid[bin(150,120)].push({particleRef:{pos:{x:150,y:120},vel:{x:0,y:0},planktonEnergy:1,life:1}});
  let calls=0,spacing,prey,food;
  grid.observeSpacing={course(){calls++}};
  grid.watchSpacing=(_,v)=>spacing=v;
  grid.watchCourse=(b,p,q,v)=>food=v;
  grid.watchPrey=(b,f,o,q,v)=>prey=v;
  const update=()=>applyGeneticMotion(b,1/60,null,{fresh:true});
  const check=direction=>{
    const total=spacing.x+food.x+prey.x;
    assert.ok(total*direction>0);
    near(food.x,prey.x);
    for(const p of motors) {
      near(p.currentExertionLevel,Math.abs(total));
      assert.ok(p.currentExertionLevel<=1);
    }
    near(Math.cos(motors[0].swimmerActuation.angle),direction);
    near(Math.cos(motors[1].jetData.currentAngle),-direction);
    near(Math.cos(motors[2].footActuation.angle),direction);
  };
  update();
  check(-1);
  g.spacingWeight=.2;
  update();
  check(1);
  assert.equal(calls,2);
  grid.observeSpacing.course=(b,r)=>{r.off=true};
  update();
  assert.equal(spacing,null);
  near(motors[0].currentExertionLevel,30/Math.hypot(30,2));
});
