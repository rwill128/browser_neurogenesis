import assert from 'node:assert/strict';
import test from 'node:test';
import {observeKin} from '../../scripts/survey-kin.mjs';
import {createBasin} from '../../sim-server/public/observatory/world.mjs';
import {checkpointFrames} from '../../sim-server/public/observatory/checkpoints.mjs';
import {NodeType as N} from '../../sim-server/public/full-sim/js/classes/constants.js';
import {withholdBite} from '../../sim-server/public/full-sim/js/engine/kinRecognition.mjs';

test('normal kin survey leaves a full Tidelands simulation unchanged',async t=>{
  const options={rules:192,seed:1321,habitat:'tidelands',scale:4,controller:'adaptive',gpu:false};
  const w=await createBasin(options),plain=await createBasin(options);
  t.after(()=>{w.dispose();plain.dispose()});
  const study=observeKin(w);
  assert.ok(!('spareKinOverride' in w.state.spatialGrid));
  const q=study.report();
  const {fangs,spareFangs}=q.genes.founders;
  assert.ok(spareFangs>0 && spareFangs<fangs);
  assert.deepEqual(q.genes.living,q.genes.founders);
  for(let step=0;step<5;step++){study.step();plain.step()}
  study.close();
  const bytes=async world=>{
    const chunks=[];
    for await(const frame of checkpointFrames(world))chunks.push(frame);
    return Buffer.concat(chunks);
  };
  assert.ok((await bytes(w)).equals(await bytes(plain)));
});

function fixture(){
  const body=(id,parents={})=>({id,...parents,energyGainedFromPredation:0,energyGainedFromEating:0,
    energyGainedFromPhotosynthesis:0,blueprintPoints:[],massPoints:[]});
  const [parent,donor]=[body(0),body(1)];
  const grid={},state={spatialGrid:grid,nextSoftBodyId:2,instabilityTelemetry:{totalPhysicsRemoved:0},
    globalEnergyGains:{photosynthesis:0,eating:0,predation:0}};
  return {state,population:[parent,donor],tick:0,births:0,living:new Map(),step(){
    const b=body(state.nextSoftBodyId++,this.tick?{pollenParentId:1}:{parentBodyId:0,pollenParentId:1});
    b.massPoints=[{nodeType:N.PREDATOR,spareKin:true},{nodeType:N.PREDATOR,spareKin:false},
      {nodeType:N.PREDATOR,spareKin:true,thorn:true},{nodeType:N.PREDATOR,spareKin:true,detached:true}];
    this.living.set(b.id,b);
    this.population.push(b);
    this.births++;
    this.tick++;
  }};
}
test('overrides change the treatment alone, and spared contacts never count as receipts',()=>{
  for(const arm of ['on','off']){
    const w=fixture(),grid=w.state.spatialGrid,study=observeKin(w,arm);
    assert.equal(grid.spareKinOverride,arm==='on');
    study.step();
    const before=study.report();
    study.step();
    const [parent,donor,a,b]=w.population;
    if(arm==='on'){
      for(let i=0;i<3;i++)grid.observeSpared(a,b,a.massPoints[0],{},'sibling');
      grid.observeSpared(a,a,a.massPoints[0],{},'self');
    }else{
      for(const target of [parent,parent,donor,b]){
        a.energyGainedFromPredation+=5;
        grid.observeExchange(a,target,5,a.massPoints[1]);
      }
      for(const fang of [a.massPoints[1],a.massPoints[2]])
        grid.observeSelfStrike(a,fang,{},null,null,0,0,4);
    }
    const q=study.report();
    assert.equal(before.genes.births.carriers,1);
    assert.deepEqual(q.genes.births,{carriers:2,any:2,mixed:2,fangs:4,spareFangs:2});
    if(arm==='on'){
      assert.equal(q.relations.sibling.spared,3);
      assert.equal(q.relations.sibling.sparedPairs,1);
      assert.equal(q.relations.self.spared,1);
      assert.equal(q.selfLoss,0);
      assert.equal(q.pred,0);
    }else{
      assert.equal(q.relations.parent.draws,3);
      assert.equal(q.relations.parent.pairs,2);
      assert.equal(q.relations.parent.energy,15);
      assert.equal(q.relations.sibling.energy,5);
      assert.equal(q.selfHits,1);
      assert.equal(q.selfLoss,4);
      assert.equal(q.pred,20);
    }
    study.close();
    assert.deepEqual(grid,{});
  }
});

test('family permits self injury and similar strangers stay outside the pedigree',()=>{
  const w=fixture(),grid=w.state.spatialGrid,study=observeKin(w,'family');
  assert.equal(grid.spareKinOverride,true);
  assert.equal(grid.allowSelfStrike,true);
  study.step();
  const [a,b,child]=w.population;
  a.massPoints.push({nodeType:N.PREDATOR,spareKin:false});
  a.surfaceGenes=b.surfaceGenes={hardness:.5,fringe:.5,mucus:.5,toxin:.5,resistance:.5,
    sensitivity:.5,chemoreception:.5,renewal:.5};
  const contact=bodyRef=>withholdBite(a,a.massPoints[0],{item:{bodyRef}},grid);
  assert.equal(contact(child),true);
  assert.equal(contact(b),true);
  assert.equal(contact(a),false);
  grid.observeSelfStrike(a,a.massPoints[0],{},null,null,0,0,2);
  const q=study.report();
  assert.equal(q.selfLoss,2);
  assert.equal(q.relations.self.spared,0);
  assert.equal(q.relations.child.spared,1);
  assert.equal(q.relations.similar.spared,1);
  study.close();
  assert.deepEqual(grid,{});

  const plain=fixture(),off=observeKin(plain,'off'),[x,y]=plain.population;
  x.massPoints.push({nodeType:N.PREDATOR,spareKin:true});
  x.surfaceGenes=y.surfaceGenes=a.surfaceGenes;
  x.energyGainedFromPredation=4;
  plain.state.spatialGrid.observeExchange(x,y,4,x.massPoints[0]);
  const other=off.report();
  assert.equal(other.relations.similar.energy,4);
  assert.equal(other.relations.other.energy,0);
  assert.equal(other.all.other,4);
  assert.equal(other.all.nonkin,1);
  off.close();
});
