import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { FangPass } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { LINK_RULES } from '../../sim-server/public/full-sim/js/engine/linkTissue.mjs';

const settings = { EVOLUTION_RULES:LINK_RULES, WORLD_WIDTH:600, WORLD_HEIGHT:440,
  GRID_CELL_SIZE:24, PREDATOR_RADIUS_GENE_MAX:10, ENERGY_SAPPED_PER_PREDATION_BASE:2,
  ENERGY_SAPPED_PER_PREDATION_MAX_BONUS:0 };

function foldedArm() {
  const cell = (x,y,fang=false) => ({pos:{x,y},prevPos:{x,y},localReserve:10,
    nodeType:fang ? N.PREDATOR : N.EATER, radius:fang ? 2 : 1,
    linkCount:1, predatorRadiusGene:5, invMass:1});
  const fang = cell(70,80,true), base = cell(66,80);
  const tip = cell(80,80), left = cell(74,68), right = cell(74,92);
  const distant = cell(58,68), back = cell(52,92,true), tail = cell(56,92);
  const link = (p1,p2) => ({p1,p2,stiffness:160});
  const span = link(left,distant);
  const body = {id:7,massPoints:[fang,base,tip,left,right,distant,back,tail],
    springs:[link(fang,base),link(back,tail),span], creatureEnergy:80,currentMaxEnergy:160,
    surfaceGenes:{hardness:.5},energyCostFromBaseNodes:0,energyGainedFromPredation:0,
    _resolveDyeEffectScale:()=>1,_sanitizePredatorRadiusGene:v=>v};
  const pass = new FangPass();
  function strike() {
    let hit;
    const grid = {fangSurvey:{pose(){},contact(b,p,tooth){
      if (p===fang) hit=tooth.item.link??tooth.item.pointRef;
    }}};
    pass.finish([body],settings,grid);
    return hit;
  }
  return {body,fang,tip,left,right,span,pass,strike};
}

test('a moving arm enters and leaves its own fang even without any neighboring organism',()=>{
  const {body,tip,pass,strike}=foldedArm();
  assert.equal(strike(),undefined);
  const row = pass.poses[0].rows[0];
  assert.ok(!row.points.includes(2));
  tip.pos.x = tip.prevPos.x = 74;
  assert.equal(strike(),tip);
  assert.ok(row.points.includes(2));
  // Same shortlist, different exact answer. A near miss must not keep hitting.
  tip.pos.x = tip.prevPos.x = 75.5;
  assert.equal(strike(),undefined);
  tip.radius = 2;
  assert.equal(strike(),tip);
  tip.detached = true;
  assert.equal(strike(),undefined);
  body.massPoints.splice(2,1);
  assert.equal(strike(),undefined);
});

test('an equal-size rewire can put a long strut across a fang or change its support',()=>{
  const {body,span,left,right,pass,strike}=foldedArm();
  assert.equal(strike(),undefined);
  const row = pass.poses[0].rows[0];
  assert.deepEqual(row.links,[]);
  span.p2 = right;
  assert.equal(strike(),span);
  assert.deepEqual(row.links,[2]);
  assert.ok(!row.points.includes(3) && !row.points.includes(4));
  body.springs[0].p2 = left;
  assert.equal(strike(),undefined);
  body.springs.reverse();
  assert.equal(strike(),undefined);
  assert.deepEqual(row.supports,[2]);
});

test('wrapping a whole animal preserves its shortlist and does not freeze the fang direction',()=>{
  const {body,span,right,fang,pass,strike}=foldedArm();
  span.p2 = right;
  assert.equal(strike(),span);
  const bounds = pass.poses[0].bounds.slice();
  for (const p of body.massPoints) {
    p.pos.x -= settings.WORLD_WIDTH;
    p.prevPos.x -= settings.WORLD_WIDTH;
  }
  assert.equal(strike(),span);
  assert.deepEqual(pass.poses[0].bounds,bounds);
  fang.fangAngle = Math.PI / 2;
  assert.equal(strike(),undefined);
  fang.fangAngle = 0;
  assert.equal(strike(),span);
});
