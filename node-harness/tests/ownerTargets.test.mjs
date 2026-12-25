import assert from 'node:assert/strict';
import test from 'node:test';
import { packTargets, readTargets, writeTargets, commitTargets, TARGET_SIZE } from '../../sim-server/public/observatory/ownerTargets.mjs';
import { spacingCourse } from '../../sim-server/public/full-sim/js/classes/spacingCourse.mjs';
import { preyCourse, shareCourses } from '../../sim-server/public/full-sim/js/classes/preyCourse.mjs';
import { motionPhenotype } from '../../sim-server/public/full-sim/js/classes/geneticMotion.mjs';
import { ClaspPass } from '../../sim-server/public/full-sim/js/engine/clasps.mjs';

const config = {WORLD_WIDTH:247,WORLD_HEIGHT:259,EVOLUTION_RULES:221};
const at = 7;
function setup() {
  const body = {motionGene:{preySense:1,preyApproach:1,preyLead:.67,preyCross:.45,spacingSense:1,
      spacingGap:.2,spacingWeight:.6,spacingSimilar:0,interceptGain:.8,targetFidelity:1,
      preyExposure:.4,hungerBias:.7,mealValue:.8,mealBias:.4,gripDraw:1},
    id:1, preyTargetId:0, massPoints:[{radius:2},{radius:2}], spatialGrid:{}, numPredatorNodes:1,
    creatureEnergy:45, currentMaxEnergy:90};
  const draft = structuredClone(body);
  const data = new Float64Array(new SharedArrayBuffer((at+TARGET_SIZE+1)*8));
  data.fill(-23);
  const prey = {bodyRef:{id:0},pointRef:{},preyVX:246,preyVY:2,reserve0:77,shell0:.1};
  const neighbor = {bodyRef:{id:2},pointRef:{}};
  const cells = {slot:0,courses:{
    prey(slot,b,previous,bias) {
      assert.equal(slot,0);
      assert.equal(previous,0);
      assert.equal(bias,4);
      return {fang:b.massPoints[1],target:prey,nearest:2,dx:-21,dy:4};
    },
    spacing(slot,b,similar) {
      assert.equal(similar,false);
      return {point:b.massPoints[0],target:neighbor,best:1,dx:4,dy:3,distance:5};
    },
  }};
  const reports = [];
  for (const hook of ['watchPrey','watchSpacing','watchAppetite'])
    body.spatialGrid[hook] = (b,...args)=>{ assert.equal(b,body); reports.push([hook,...args]); };
  return {body,draft,data,prey,neighbor,cells,reports};
}

function issue(body,cells) {
  const g = motionPhenotype(body.motionGene);
  const prey = preyCourse(body,g,config,cells);
  const spacing = spacingCourse(body,g,config,cells);
  const food = {seed:true,mouth:body.massPoints[0],offer:31,x:.2,y:.7,keep:.15};
  const course = shareCourses(body,food,prey,.5,g);
  body.spatialGrid.watchSpacing(body,spacing);
  return {course,preferred:prey?.preferred};
}

test('a motor lane uses opening velocity and reserves, and only an accepted stroke becomes visible',()=>{
  const {body,draft,data,prey,neighbor,cells,reports} = setup();
  const expected = issue(body,cells), events = reports.splice(0);
  assert.equal(expected.preferred,true);
  assert.ok(packTargets(body,cells,data,at));
  prey.reserve0 = prey.shell0 = prey.preyVX = 0;
  const worker = {};
  readTargets(draft,worker,data,at);
  assert.deepEqual(issue(draft,worker),expected);
  writeTargets(draft,data,at);
  assert.equal(reports.length,0);
  commitTargets(body,data,at);
  assert.deepEqual(reports,events);
  assert.equal(reports[0][1],body.massPoints[1]);
  assert.equal(reports[0][2],prey.bodyRef);
  assert.equal(reports[0][3],prey.pointRef);
  assert.equal(reports[2][1].other,neighbor.pointRef);
  assert.equal(data[at-1],-23);
  assert.equal(data[at+TARGET_SIZE],-23);
});

test('a rejected stroke leaves no report behind, held clocks preserve samples and fresh misses clear them',()=>{
  const {body,draft,data,cells,reports} = setup();
  const worker = {};
  assert.ok(packTargets(body,cells,data,at));
  readTargets(draft,worker,data,at);
  issue(draft,worker);
  writeTargets(draft,data,at);
  // The coordinator discards this late proposal. The next command has
  // only a latch to evaluate, so neither search lane is required.
  assert.ok(packTargets(body,{},data,at,false,false));
  readTargets(draft,worker,data,at);
  writeTargets(draft,data,at);
  commitTargets(body,data,at);
  assert.deepEqual(reports,[]);
  cells.courses.prey = cells.courses.spacing = () => null;
  assert.ok(packTargets(body,cells,data,at));
  readTargets(draft,worker,data,at);
  issue(draft,worker);
  writeTargets(draft,data,at);
  commitTargets(body,data,at);
  assert.deepEqual(reports,[['watchAppetite',null],['watchPrey'],['watchSpacing',null]]);
});

test('a late search, altered pursuit or muscle drawing from a real clasp requires the local controller',()=>{
  const {body,cells,data} = setup();
  assert.equal(packTargets(body,{},data,at),false);
  cells.courses.spacing = () => undefined;
  assert.equal(packTargets(body,cells,data,at),false);
  assert.equal(packTargets(body,cells,data,at,false,true),true);
  body.spatialGrid.omitPursuitTurn = () => true;
  assert.equal(packTargets(body,cells,data,at,false,true),false);
  delete body.spatialGrid.omitPursuitTurn;
  body.muscles = [{}];
  Object.assign(body.massPoints[0],{adhesion:1,pos:{x:4,y:1}});
  const partner = {id:2,massPoints:[{radius:2,pos:{x:8,y:1}}]};
  const row = {a:1,b:2,i:0,j:0,age:1,flow:0,forward:0,backward:0,tension:0,
    cleanA:0,cleanB:0,match:0,conductance:0,scrubA:0,scrubB:0};
  new ClaspPass().restore([row],new Map([[1,body],[2,partner]]),1,assert.ok,247,259);
  assert.equal(packTargets(body,{},data,at,false,false),false);
});
