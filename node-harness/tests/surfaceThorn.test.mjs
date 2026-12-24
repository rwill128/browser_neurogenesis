import assert from 'node:assert/strict';
import test from 'node:test';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames,loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { isSurfaceThorn,isThorn,tissueBasalRate,surfaceThornCost,mutateFangBias } from '../../sim-server/public/full-sim/js/classes/weaponGenes.mjs';
import { mutateKin } from '../../sim-server/public/full-sim/js/classes/kinGene.mjs';
import { validFouling } from '../../sim-server/public/full-sim/js/classes/filterGenes.mjs';
import { venomCapacity } from '../../sim-server/public/full-sim/js/classes/thornVenom.mjs';
import { toothReach } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { FangPass } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { lastSpared } from '../../sim-server/public/full-sim/js/engine/kinRecognition.mjs';

test('a repeated organ can acquire a dry point on both sides while an independent copy stays smooth',()=>{
  const plan=[17,-33,49].map((frameSite,i)=>({frameSite,nodeType:N.EATER,organRepeat:i!==2,
    thorn:true,venom:1,fangBias:.55,spareKin:false}));
  const body={blueprintPoints:plan,massPoints:structuredClone(plan)};
  assert.ok(!plan.some(p=>isSurfaceThorn(p,202)));
  const draws=[0,.8,.8,1];
  mutateFangBias(body,.5,()=>draws.shift());
  const kin=[0,1];
  mutateKin(body,.5,()=>kin.shift());
  for(const points of [plan,body.massPoints]){
    assert.deepEqual(points.map(p=>isSurfaceThorn(p,202)),[true,true,false]);
    assert.deepEqual(points.map(p=>p.spareKin),[true,true,false]);
    assert.ok(points.every(p=>p.nodeType===N.EATER && !isSurfaceThorn(p,201) && !venomCapacity(p)));
    assert.equal(toothReach(points[0],202),1.75);
  }
  const dedicated={...plan[0],nodeType:N.PREDATOR};
  assert.equal(isSurfaceThorn(dedicated,202),false);
  assert.equal(toothReach(dedicated,202),2.2);
  assert.equal(venomCapacity(dedicated),1);
  assert.equal(tissueBasalRate(100,dedicated,201),100);
  assert.equal(tissueBasalRate(100,dedicated,202),35);
  assert.equal(tissueBasalRate(100,plan[0],202),100);
  assert.equal(surfaceThornCost(100,0),5);
  assert.equal(surfaceThornCost(100,1),10);
});

function wound(nodeType,rules,spareKin,relation){
  const cell=x=>({pos:{x,y:40},prevPos:{x,y:40},radius:1,nodeType:N.EATER,invMass:1,mass:1,localReserve:20,linkCount:1});
  function animal(id,...massPoints){
    return {id,massPoints,springs:[],creatureEnergy:20*massPoints.length,currentMaxEnergy:100,
      energyGainedFromPredation:0,energyCostFromPredatorNodes:0,surfaceGenes:{hardness:.2,toxin:0,resistance:.5},
      _resolveDyeEffectScale:()=>1,_sanitizePredatorRadiusGene:n=>n};
  }
  const p=Object.assign(cell(40),{radius:2,nodeType,thorn:true,venom:1,fangBias:.8,spareKin,predatorRadiusGene:5});
  p.prevPos.x-=.2;
  const root=cell(35), target=cell(44);
  const a=animal(0,p,root), b=animal(1,target);
  a.springs.push({p1:p,p2:root,restLength:5,stiffness:160});
  if(relation==='child')b.parentBodyId=0;
  if(relation==='self'){a.massPoints.push(target);a.creatureEnergy+=20}
  const grid={surfaceTick:4};
  const victim=relation==='self'?a:b, before=victim.creatureEnergy;
  new FangPass().finish(a===victim?[a]:[a,b],{EVOLUTION_RULES:rules,WORLD_WIDTH:600,WORLD_HEIGHT:440,
    GRID_CELL_SIZE:24,PREDATOR_RADIUS_GENE_MAX:10,ENERGY_SAPPED_PER_PREDATION_BASE:2,ENERGY_SAPPED_PER_PREDATION_MAX_BONUS:0},grid);
  assert.equal(a.energyGainedFromPredation,0);
  assert.equal(target.venomLoad,undefined);
  return [before>victim.creatureEnergy,lastSpared(p)?.reason];
}

test('both kinds of spine can spare their own folded tissue or offspring without losing contact with strangers',()=>{
  for(const role of [N.PREDATOR,N.EATER,N.PHOTOSYNTHETIC]){
    for(const relation of ['self','child']){
      assert.deepEqual(wound(role,202,true,relation),[false,relation]);
      assert.deepEqual(wound(role,202,false,relation),[true,undefined]);
      assert.deepEqual(wound(role,201,true,relation),[role===N.PREDATOR,undefined]);
    }
    assert.deepEqual(wound(role,202,true,'unrelated'),[true,undefined]);
  }
});

test('a working cell pays for its own point and resumes local fouling and cleaning exactly',async t=>{
  const w=await createBasin({seed:17,habitat:'tidelands',scale:4,rules:202,gpu:false,controller:'adaptive'});
  t.after(()=>w.dispose());
  const find=p=>isSurfaceThorn(p,202) && p.nodeType===N.PHOTOSYNTHETIC;
  const b=w.population.find(v=>v.massPoints.some(find) && !v.massPoints.some(p=>p.nodeType===N.PREDATOR));
  const p=b.massPoints.find(find),i=b.massPoints.indexOf(p);
  const bill=b.energyCostFromPredatorNodes;
  let gain=0;
  w.state.spatialGrid.renewalTrial={light:(v,q,n)=>{ if(q===p)gain+=n }};
  w.step();
  delete w.state.spatialGrid.renewalTrial;
  assert.ok(gain>0);
  assert.ok(b.energyCostFromPredatorNodes>bill);
  assert.ok(b.energyGainedFromPhotosynthesis>0);
  p.fouling=.5;
  assert.equal(validFouling(p,false,201),false);
  assert.equal(validFouling(p,false,202),true);
  const copy=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>copy.dispose());
  const q=copy.living.get(b.id).massPoints[i];
  assert.equal(q.fouling,.5);
  assert.ok(!isThorn(q) && isSurfaceThorn(q,202));
  w.step();copy.step();
  assert.ok(q.fouling<.5 && q.fouling===p.fouling);
  assert.equal(await digest(copy),await digest(w));
});

test('a mouth can catch the far side of its own bowed filter without counting the anchor mass twice',()=>{
  for(const reversed of [true,false]){
    const point=x=>({pos:{x,y:40},prevPos:{x,y:40},radius:1,nodeType:N.EATER,
      invMass:1,mass:1,localReserve:20,linkCount:1});
    const p=Object.assign(point(40),{radius:2,thorn:true,fangBias:.8,predatorRadiusGene:5,fangAngle:.38});
    p.prevPos.x-=.2;
    const q=point(44),root=point(35);
    const b={id:1,massPoints:[p,q,root],springs:[{p1:p,p2:root,restLength:5,stiffness:160}],
      surfaceGenes:{mucus:.4},filterWeb:{a:+reversed,b:+!reversed,bow:reversed?-1.5:1.5,integrity:1},
      creatureEnergy:60,currentMaxEnergy:100,_sanitizePredatorRadiusGene:n=>n};
    let work;
    const grid={surfaceTick:4,observeFilterCut:(u,v,tip,web,before,after,load)=>{
      assert.equal(u,v);
      assert.equal(tip,p);
      assert.ok(before>after);
      work=load.work;
    }};
    function motion(){
      return b.massPoints.reduce((s,t)=>{
        const x=t.pos.x-t.prevPos.x,y=t.pos.y-t.prevPos.y;
        s.x+=x;s.y+=y;s.L+=t.pos.x*y-t.pos.y*x;s.E+=.5*(x*x+y*y);
        return s;
      },{x:0,y:0,L:0,E:0});
    }
    const before=motion();
    new FangPass().finish([b],{EVOLUTION_RULES:202,WORLD_WIDTH:600,WORLD_HEIGHT:440,
      GRID_CELL_SIZE:24,PREDATOR_RADIUS_GENE_MAX:10},grid);
    assert.ok(work>0);
    const after=motion();
    for(const key of ['x','y','L'])assert.ok(Math.abs(before[key]-after[key])<1e-9);
    assert.ok(Math.abs(before.E-after.E-work)<1e-9);
  }
});
