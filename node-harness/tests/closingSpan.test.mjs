import assert from 'node:assert/strict';
import test from 'node:test';
import { closingSpan } from '../../sim-server/public/full-sim/js/engine/closingSpan.mjs';
import { createBirthSpace } from '../../sim-server/public/full-sim/js/engine/birthSpace.mjs';
import { buildReproductionIndex } from '../../sim-server/public/full-sim/js/engine/reproductionIndex.mjs';
import { advanceMaturation } from '../../sim-server/public/full-sim/js/engine/maturation.mjs';

const config = {
  EVOLUTION_RULES: 159, GROWTH_DISTANCE_MIN: 4, GROWTH_DISTANCE_MAX: 9,
  WORLD_WIDTH: 600, WORLD_HEIGHT: 440, GRID_CELL_SIZE: 24, BODY_REPULSION_RADIUS_FACTOR: 1.65,
};
const cell = (x,y,radius=1) => ({ pos:{x,y}, radius });
const link = (p1,p2) => ({ p1,p2,restLength:Math.hypot(p1.pos.x-p2.pos.x,p1.pos.y-p2.pos.y) });
function mesh(massPoints, springs=[]) {
  return { massPoints, springs, getAveragePosition() {
    const mean = k => this.massPoints.reduce((sum,p)=>sum+p.pos[k],0) / this.massPoints.length;
    return {x:mean('x'),y:mean('y')};
  }};
}

// The host spans the seam. Test the same two clearance queries as a
// large world's growth pass, including actual pending newborns.
function fork(foreign = []) {
  const root = cell(600,104), tip = cell(604,100), other = cell(596,100);
  const stem = link(root,tip), spoke = link(other,root);
  const body = mesh([root,other,tip],[stem,spoke]);
  const active = { point:tip, seconds:1, elapsed:1,
    rods:[{s:stem,start:3,end:stem.restLength}], startMass:.5, grownMass:1, radius:.4, grownRadius:1 };
  const space = createBirthSpace(config);
  body.spatialGrid = { growthSpace: space };
  const all = [body,...foreign];
  const index = buildReproductionIndex(all,all,config);
  space.clearLiveLinks = (...args) => index.isBudClear(...args);
  const report = {};
  const find = (reach=9, reefs) => closingSpan(body,active,reach,config,reefs,report);
  return {body,active,root,tip,other,stem,spoke,find,report,space,index};
}

test('at full growth use only surviving geometry and leave the body, spring order and reserves untouched', () => {
  const {body,active,root,tip,other,stem,spoke,find,report} = fork();
  body.maturation = {active,pending:[]};
  body._updateBlueprintRadiusFromCurrentPhenotype = () => {};
  active.elapsed = .5;
  assert.equal(find(),null);
  assert.equal(report.code,'growing');
  advanceMaturation(body,.5,config);
  assert.equal(active.elapsed,active.seconds);
  assert.equal(body.maturation,null);
  for (const p of body.massPoints) {
    for (const key of ['ageTicks','maxAgeTicks','policyOrigin','nodeType','localReserve'])
      Object.defineProperty(p,key,{get(){throw Error('not a geometric input');}});
    Object.freeze(p.pos);
    Object.freeze(p);
  }
  Object.freeze(body.springs);
  Object.freeze(body.massPoints);
  const result = find();
  for (const [key,value] of Object.entries({p1:other,p2:tip,root,stem,spoke,length:8}))
    assert.equal(result[key],value);
  assert.deepEqual(report,{code:'clear',neighbors:1,inRange:1,tried:1});
  assert.equal(find(0),null);
  assert.deepEqual(report,{code:'reach',neighbors:0,inRange:0,tried:0});
});

test('reach is a center distance, bounded by the world and by the existing disks', () => {
  const {other,find} = fork();
  assert.equal(find(7.999),null);
  assert.equal(find(8).length,8);
  other.pos.x = 595;
  assert.equal(find(20).length,9);
  other.pos.x -= .01;
  assert.equal(find(20),null);
  other.pos.x = 600;
  assert.equal(find(4).length,4);
  other.radius = 3;
  assert.equal(find(),null);
  other.radius = 1;
  other.pos.x += .01;
  assert.equal(find(),null);
});

test('one live rod by identity, a live root, a free tip, and both placement indices are required', () => {
  for (const [code,change] of [
    ['multiple',f=>f.active.rods.push({s:f.spoke})],
    ['detached',f=>f.root.detached=true],
    ['detached',f=>f.tip.detached=true],
    ['detached',f=>f.body.massPoints.shift()],
    ['detached',f=>f.body.springs[0]={...f.stem}],
    ['attached',f=>f.body.springs.push(link(f.tip,f.other))],
    ['isolated',f=>f.body.springs.pop()],
    ['isolated',f=>f.other.detached=true],
    ['space',f=>delete f.space.clearNewLinks],
    ['space',f=>delete f.space.clearLiveLinks],
  ]) {
    const f = fork();
    change(f);
    assert.equal(f.find(),null);
    assert.equal(f.report.code,code);
  }
});

test('the nearest clear spoke wins, with stable ties and a fallback if rock touches the strut rim', () => {
  const {body,root,other,find,report} = fork();
  const second = cell(604,108);
  body.massPoints.push(second);
  body.springs.push(link(root,second));
  assert.equal(find().p1,other);
  second.pos.y = 106;
  assert.equal(find().p1,second);
  const reefs = {visible(x0,y0,x1,y1) {
    return x1 >= 604.3 && y1 >= 103 ? [{x:604.8,y:103,radius:.51}] : [];
  }};
  assert.equal(find(9,reefs).p1,other);
  assert.deepEqual(report,{code:'clear',neighbors:2,inRange:2,tried:2});
  assert.equal(find(7,reefs),null);
  assert.equal(report.code,'rock');
});

test('reject self overlaps at finite strut width, crossings and a coincident rod from a shared pin', () => {
  for (const points of [[cell(600,101.31)], [cell(601,90),cell(601,111)], [cell(610,100)]]) {
    const {body,other,find,report} = fork();
    body.massPoints.push(...points);
    if (points.length === 2) body.springs.push(link(...points));
    if (points[0].pos.x === 610) body.springs.push(link(other,points[0]));
    assert.equal(find(),null);
    assert.equal(report.code,'self');
  }
});

test('actual periodic indices reject a crossing even with all foreign endpoints far from the tip', () => {
  const a = cell(0,20), b = cell(0,180), foreign = mesh([a,b],[link(a,b)]);
  const pending = fork();
  pending.space.reserve(foreign);
  assert.equal(pending.find(),null);
  assert.equal(pending.report.code,'pending');
  const live = fork([foreign]);
  assert.equal(live.find(),null);
  assert.equal(live.report.code,'live');
  a.pos.x = b.pos.x = 150;
  live.index.refresh(1);
  assert.ok(live.find());
});

test('the existing tip also has to clear the ordinary live growth envelope', () => {
  const foreign = mesh([cell(6.9,100)]);
  const {find,report} = fork([foreign]);
  assert.equal(find(),null);
  assert.equal(report.code,'live');
  const pending = fork();
  pending.space.reserve(foreign);
  assert.ok(pending.find()); // Waiting disks are tested at their actual radii.
});
