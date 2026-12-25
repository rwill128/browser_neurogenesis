import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { fieldTarget, settleFields } from '../../sim-server/public/full-sim/js/engine/pairedFields.mjs';

const cfg = {WORLD_WIDTH:39,WORLD_HEIGHT:19,GRID_CELL_SIZE:10,
  ATTRACTION_RADIUS_MULTIPLIER_BASE:2, ATTRACTION_RADIUS_MULTIPLIER_MAX_BONUS:4,
  REPULSION_RADIUS_MULTIPLIER_BASE:2, REPULSION_RADIUS_MULTIPLIER_MAX_BONUS:6,
  ATTRACTOR_MAX_FORCE:12,REPULSOR_MAX_FORCE:8};

function encounter(type,ready) {
  const a = {_getNodeSenescenceScale:()=>1}, b = {};
  const point = (bodyRef,x0) => ({bodyRef,x0,y0:1,radius0:1,
    pointRef:{force:{x:0,y:0},pos:{x:20,y:10}}});
  // The short last bin wraps, the closer cell is our own, and a food
  // particle added to the same bucket is outside its cell prefix.
  const points = [point(a,1),point(a,0),point(b,38),point(b,5)];
  const contactGrid = [[points[0],points[1],points[3],point({},1.1)],[],[],[points[2]],[],[],[],[]];
  contactGrid.pointCounts = [3,0,0,1,0,0,0,0];
  const source = points[0].pointRef, target = points[2].pointRef;
  source.nodeType=type;
  source.currentExertionLevel=1;
  const fieldSearch={fieldTargets:()=> ready ? Int32Array.of(2,-1,-1,-1) : undefined};
  return {source,target,points,contactGrid,fieldSites:[0],fieldSearch};
}

test('both ends of a paid force see the same opening pose across a seam, including on a late search',()=>{
  for (const [type,expected] of [[N.ATTRACTOR,-8],[N.REPULSOR,6]]) for (const ready of [true,false]) {
    const scene=encounter(type,ready);
    const {points,source,target,contactGrid}=scene;
    assert.equal(fieldTarget(contactGrid,points[0],8,cfg),points[2]);
    settleFields(scene,cfg);
    assert.ok(Math.abs(source.force.x-expected)<1e-10);
    assert.equal(target.force.x,-source.force.x);
    assert.equal(target.force.y,0);
    assert.equal(points[3].pointRef.force.x,0);
  }
});

test('losing tissue or power cancels the pair, fixed cells absorb their own reaction',()=>{
  for (const change of [
    s=>s.target.detached=true, s=>s.source.detached=true, s=>s.source.localPower=0,
    s=>s.points[2].bodyRef.isUnstable=true, s=>s.contactGrid.omitFieldForce=()=>true,
    s=>s.fieldSearch.fieldTargets=()=>Int32Array.of(-1),
    s=>{s.source.currentExertionLevel=.25;s.points[2].x0=36;}
  ]) {
    const s=encounter(N.ATTRACTOR,true);
    change(s);
    settleFields(s,cfg);
    assert.equal(s.source.force.x,0);
    assert.equal(s.target.force.x,0);
  }
  const scene=encounter(N.REPULSOR,true);
  scene.target.isFixed=true;
  settleFields(scene,cfg);
  assert.equal(scene.target.force.x,0);
  assert.equal(scene.source.force.x,6);
});
