import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { FangPass } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { localFangTarget, lastLocalResponse } from '../../sim-server/public/full-sim/js/classes/localMotor.mjs';
import { fangTarget } from '../../sim-server/public/full-sim/js/classes/fangControl.mjs';
import { foldSignal } from '../../sim-server/public/full-sim/js/engine/fangFold.mjs';

const config={WORLD_WIDTH:600,WORLD_HEIGHT:440,GRID_CELL_SIZE:24,PREDATOR_RADIUS_GENE_MAX:10,
  ENERGY_SAPPED_PER_PREDATION_BASE:2,ENERGY_SAPPED_PER_PREDATION_MAX_BONUS:0,EVOLUTION_RULES:192};
function jaw(id,x,direction){
  const cell=x=>({pos:{x,y:100},prevPos:{x,y:100},radius:2,nodeType:N.EATER,invMass:1,localReserve:20});
  const fang=Object.assign(cell(x),{nodeType:N.PREDATOR,predatorRadiusGene:5,fangExtension:0,spareKin:false});
  const support=cell(x-4*direction);
  return {id,massPoints:[fang,support],springs:[{p1:fang,p2:support,stiffness:160}],
    creatureEnergy:40,currentMaxEnergy:60,energyCostFromPredatorNodes:0,energyGainedFromPredation:0,
    surfaceGenes:{hardness:.5,retraction:.5},_resolveDyeEffectScale:()=>1,_sanitizePredatorRadiusGene:n=>n};
}

test('a closed fang releases its hold without tracing a stroke, and remains a target across a seam',()=>{
  const a=jaw(1,598,1),b=jaw(2,3,-1),pass=new FangPass(),p=a.massPoints[0];
  p.embedded={id:2,site:'unused'};
  a._sanitizePredatorRadiusGene=()=>assert.fail('traced a closed fang');
  b.massPoints[0].fangExtension=1;
  let loaded=false;
  pass.finish([a,b],config,{surfaceTick:1,observeLoad:(body,target,fang,q)=>{
    loaded=true;
    assert.ok(body===b && target===a && q===p);
  }});
  assert.equal(p.embedded,undefined);
  assert.ok(loaded);
  assert.equal(pass.neighbors[0][0],1);
  assert.equal(a.energyGainedFromPredation,0);
});

test('a thorn, a legacy fang and even the smallest nonzero extension retain their contact scan',()=>{
  for(const [rules,thorn,extension] of [[192,true,0],[152,false,0],[192,false,Number.MIN_VALUE],[192,false,undefined]]){
    const a=jaw(1,80,1),b=jaw(2,85,-1);
    Object.assign(a.massPoints[0],{thorn,fangExtension:extension});
    let traces=0;
    a._sanitizePredatorRadiusGene=n=>{traces++;return n};
    new FangPass().finish([a,b],{...config,EVOLUTION_RULES:rules},{surfaceTick:2});
    assert.equal(traces,1);
  }
});

test('reuse of the attempted stroke preserves commands and observer references at saturation',()=>{
  const b=jaw(1,80,1),p=b.massPoints[0],q=jaw(2,85,-1).massPoints[1];
  b.massPoints.push(q);
  const grid=b.spatialGrid={surfaceTick:0};
  for(const x of [84,85.7,90])for(const drive of [-1,-.5,-0,.2,.5,1])for(const sight of [-.25,0,.25])
    for(const gain of [-1,0,.6])for(const additive of [false,true]){
      q.pos.x=x;
      p.foldGain=gain;
      grid.surfaceTick++;
      grid.additiveFold=additive;
      const scale=additive?1:fangTarget(.5,drive+sight);
      const fold=scale && gain ? scale*gain*foldSignal(b,p,config) : 0;
      const expected=fangTarget(.5,drive+sight+fold);
      const reference=fangTarget(.5,drive);
      assert.equal(localFangTarget(b,p,config,drive,sight),expected);
      const sample=lastLocalResponse(p);
      assert.equal(sample?.tick===grid.surfaceTick,expected!==reference);
      if(expected!==reference)assert.deepEqual(sample,{tick:grid.surfaceTick,sight,fold,reference,command:expected});
    }
});
