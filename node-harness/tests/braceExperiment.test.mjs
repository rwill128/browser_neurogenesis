import assert from 'node:assert/strict';
import test from 'node:test';
import {observeBrace} from '../../scripts/replay-brace.mjs';
import {prepareBrace} from '../../sim-server/public/observatory/braceExperiment.mjs';
import {lossIfRemoved} from '../../sim-server/public/observatory/structuralLoss.mjs';
import {createReefs} from '../../sim-server/public/observatory/reefs.mjs';
import {NodeType as N} from '../../sim-server/public/full-sim/js/classes/constants.js';
import {setMotorFlow} from '../../sim-server/public/full-sim/js/classes/motorFlow.mjs';

// The pivot at index 0 joins two pieces of three and two cells. Both
// candidate lines are six units long. The support crosses x=0.
function animal(id=11,x=0) {
  const massPoints=[[0,0],[-3,4],[3,4],[-9,4],[-3,10],[9,4]].map(([dx,dy],i)=>({
    pos:{x:x+dx,y:20+dy},radius:1,ageTicks:5000,maxAgeTicks:i?5800:5002,
    nodeType:i===2?N.PHOTOSYNTHETIC:i===5?N.JET:N.NEURON,policyOrigin:'locus/'+id+'/'+i,
  }));
  const blueprintPoints=massPoints.map(p=>({policyLocus:p.policyOrigin}));
  const springs=[[1,0],[0,2],[1,3],[3,4],[2,5]].map(([i,j],k)=>({
    p1:massPoints[i],p2:massPoints[j],stiffness:160+80*k,dampingFactor:6+4*k,activationIntervalGene:3+k,
  }));
  return {id,massPoints,springs,blueprintPoints,blueprintSprings:[],absoluteAgeTicks:5000,
    creatureEnergy:200,currentMaxEnergy:600,energyGainedFromPhotosynthesis:12,
    energyGainedFromEating:9,energyGainedFromPredation:5,energyLostToShedding:2,
    observation:{path:{length:42}},getAveragePosition:()=>({x,y:20})};
}

function basin(b=animal(),rocks=[]) {
  const config={EVOLUTION_RULES:159,WORLD_WIDTH:100,WORLD_HEIGHT:100,
    NEW_EDGE_STIFFNESS_MIN:60,NEW_EDGE_STIFFNESS_MAX:180};
  const reefs=createReefs({config,state:{softBodyPopulation:[]},snapshot:rocks});
  return {seed:123,scale:12,rules:159,controller:'adaptive',width:100,height:100,tick:9000,
    population:[b],living:new Map([[b.id,b]]),fluid:{config},reefs,
    state:{spatialGrid:{},claspPass:{links:[]},nextSoftBodyId:30},
    step(){this.tick++}};
}
const arms=['original','control','support'];
const observe=(w,mode,ticks=1,options={})=>observeBrace(w,{parallel:false,mode,ticks,...options});

test('all arms track the same threatened tissue and only support bridges the break',()=>{
  for(const mode of arms){
    const b=animal(),w=basin(b),p=b.massPoints;
    const {pivot,branch,edge}=prepareBrace(w,b.id,mode);
    assert.equal(pivot,p[0]);
    assert.deepEqual(branch,[p[2],p[5]]);
    assert.deepEqual(lossIfRemoved(b,0),mode==='support'?[]:[2,5]);
    assert.equal(b.creatureEnergy,200);
    assert.equal(b.blueprintSprings.length,0);
    if(mode==='original'){
      assert.equal(edge,null);
      assert.equal(b.springs.length,5);
      continue;
    }
    assert.equal(edge,b.springs[5]);
    assert.equal(edge.p1,p[1]);
    assert.equal(edge.p2,p[mode==='support'?2:4]);
    assert.deepEqual([edge.restLength,edge.stiffness,edge.dampingFactor,edge.activationIntervalGene],[6,180,8,4]);
    assert.equal(edge.isRigid,false);
    assert.equal(edge.contractility,undefined);
    assert.deepEqual(edge.actuationCooldownByChannel,{edge:0});
  }
});

test('a disk or crossing spring across the seam disqualifies all arms before editing',()=>{
  const disk=y=>({pos:{x:99,y},radius:.25});
  const p1=disk(22),p2=disk(26);
  for(const foreign of [
    {massPoints:[disk(24.5)],springs:[]},
    {massPoints:[p1,p2],springs:[{p1,p2}]},
  ]){
    const b=animal(),w=basin(b);
    w.population.push(foreign);
    for(const mode of arms)assert.throws(()=>prepareBrace(w,b.id,mode),/obstructed/);
    assert.equal(b.springs.length,5);
    w.population.pop();
    assert.doesNotThrow(()=>prepareBrace(w,b.id,'original'));
  }
});

test('both proposed struts must clear nonterminal cells and the periodic rock index',()=>{
  const b=animal();
  // Only the control line, at x=-3, intersects this rock's periodic image.
  const blocked=basin(b,[{id:1,x:97.5,y:27,radius:.25,fixed:true}]);
  for(const mode of arms)assert.throws(()=>prepareBrace(blocked,b.id,mode),/obstructed/);
  // The centerline misses the pivot disk but its physical width does not.
  b.massPoints[0].pos.y=22.8;
  assert.throws(()=>prepareBrace(basin(b),b.id,'support'),/obstructed/);
  assert.equal(b.springs.length,5);
});

test('choose by remaining wear then ID after obstruction checks, or honor a requested ID',async()=>{
  const b=animal(),w=basin(b);
  b.massPoints[0].maxAgeTicks++;
  for(const other of [animal(25,33),animal(15,66)]){
    w.population.push(other);
    w.living.set(other.id,other);
  }
  const first=await observe(w,'original');
  assert.deepEqual(first.considered,[11,25,15]);
  assert.deepEqual(first.eligible,[15,25,11]);
  assert.equal(first.candidate.id,15);
  w.population.push({massPoints:[{pos:{x:66,y:24},radius:.25}],springs:[]});
  const second=await observe(w,'original');
  assert.deepEqual(second.considered,first.considered);
  assert.deepEqual(second.eligible,[25,11]);
  assert.equal(second.candidate.id,25);
  await assert.rejects(observe(w,'original',1,{id:15}),/No matched/);
  const explicit=await observe(w,'original',1,{id:11});
  assert.deepEqual(explicit.eligible,[11]);
  assert.equal(explicit.candidate.id,11);
});

test('activity before shedding counts on the loss tick, retained tissue only after the step',async()=>{
  for(const mode of arms){
    const b=animal(),w=basin(b),grid=w.state.spatialGrid;
    const [pivot,other,leaf,,,jet]=b.massPoints;
    w.step=()=>{
      ++w.tick;
      for(const p of b.massPoints)p.ageTicks++;
      b.observation.path.length+=2;
      b.fluidCouplingSwimToFluidImpulse=3;
      grid.renewalTrial.light(b,other,7);
      grid.renewalTrial.light({},leaf,13);
      if(!leaf.detached){
        b.energyGainedFromPhotosynthesis+=2;
        grid.renewalTrial.light(b,leaf,2);
        jet.currentExertionLevel=.25;
        setMotorFlow(jet,3,4);
      }
      if(w.tick===9002){
        for(const i of [0,...lossIfRemoved(b,0)])b.massPoints[i].detached=true;
        b.massPoints=b.massPoints.filter(p=>!p.detached);
        b.springs=b.springs.filter(s=>!s.p1.detached&&!s.p2.detached);
        if(leaf.detached)b.energyLostToShedding+=10;
      }
      w.state.claspPass.links=[];
      if(w.tick===9003){
        assert.equal(pivot.detached,true);
        const copy={...leaf,detached:false};
        grid.renewalTrial.light(b,copy,11);
        const peer={id:16},row={flow:2,scrubA:.3,scrubB:.4};
        w.state.claspPass.links.push({a:b,p:copy,b:peer,q:{},row});
        if(!leaf.detached)w.state.claspPass.links.push(
          {a:b,p:leaf,b:peer,q:{},row},{a:peer,p:{},b,q:jet,row});
      }
    };
    const r=await observe(w,mode,4);
    const saved=mode==='support';
    assert.equal(r.loss,9002);
    assert.equal(r.death,null);
    assert.equal(r.afterLoss.start,9002);
    assert.deepEqual(r.activity.cells.map(c=>c.slot),[2,5]);
    assert.deepEqual(r.afterLoss.cells.map(c=>c.slot),saved?[2,5]:[]);
    assert.deepEqual(r.frames.map(f=>f.retained),saved?[2,2,2,2,2]:[2,2,0,0,0]);
    assert.equal(r.retained,saved?8:2);
    assert.deepEqual([r.solar,r.laterSolar],saved?[8,4]:[4,0]);
    assert.deepEqual([r.activity.cellTicks,r.activity.pushTicks,r.activity.waterImpulse],saved?[8,4,20]:[4,2,10]);
    assert.deepEqual([r.afterLoss.cellTicks,r.afterLoss.effort,r.afterLoss.waterImpulse],saved?[4,.5,10]:[0,0,0]);
    assert.equal(r.frames.at(-1).shed,saved?0:10);
    assert.equal(r.frames.at(-1).path,8);
    assert.equal(r.frames.at(-1).wake,12);
    assert.deepEqual(r.contacts,saved?[
      {tick:9003,slot:2,partner:16,flow:2,washed:.4,receivedWash:.3},
      {tick:9003,slot:5,partner:16,flow:-2,washed:.3,receivedWash:.4},
    ]:[]);
    assert.equal(Object.hasOwn(grid,'renewalTrial'),false);
  }
});

test('death in the same step still reports a detached pivot, without post-loss activity',async()=>{
  const b=animal(),w=basin(b);
  w.step=()=>{
    w.tick++;
    b.massPoints[0].detached=true;
    w.living.delete(b.id);
  };
  const r=await observe(w,'original',1);
  assert.deepEqual([r.death,r.loss,r.afterLoss],[9001,9001,null]);
});

test('observation continues tracking a prior seed and descendants after death',async()=>{
  const b=animal(),w=basin(b);
  w.step=()=>{
    w.tick++;
    if(w.tick===9001)w.living.delete(b.id);
    if(w.tick===9002)w.living.set(30,{id:w.state.nextSoftBodyId++,parentBodyId:19,
      pollenParentId:b.id,observation:{journey:[8500,0,0,8700]}});
    if(w.tick===9003)w.living.set(31,{id:w.state.nextSoftBodyId++,parentBodyId:30,observation:{}});
  };
  const r=await observe(w,'original',4);
  assert.deepEqual([r.death,r.loss,r.afterLoss,r.frames.length,r.to],[9001,null,null,1,9004]);
  assert.deepEqual(r.children,[{id:30,tick:9002,seed:true,fertilized:8700,children:[31],alive:true}]);
});

test('reject invalid options, an occupied observer and corrupt spring properties before edits',async()=>{
  const b=animal(),w=basin(b),g=w.state.spatialGrid;
  for(const ticks of [0,-1,1.5])await assert.rejects(observe(w,'support',ticks),/positive/);
  await assert.rejects(observe(w,'unmatched'),/brace arm/);
  await assert.rejects(observe(w,'control',1,{id:16}),/No matched/);
  assert.throws(()=>prepareBrace({...w,controller:'neural'},b.id,'control'),/rhythm/);
  assert.throws(()=>prepareBrace({...w,rules:157},b.id,'control'),/rhythm/);
  const previous=g.renewalTrial={light(){}};
  await assert.rejects(observe(w,'support'),/Another experiment/);
  assert.equal(g.renewalTrial,previous);
  b.springs[0].stiffness=NaN;
  assert.throws(()=>prepareBrace(w,b.id,'support'),/spring properties/);
  assert.equal(b.springs.length,5);
  assert.equal(w.tick,9000);
});

test('a failed step releases the temporary light observer',async()=>{
  const w=basin();
  w.step=()=>{throw Error('fixture failure')};
  await assert.rejects(observe(w,'original'),/fixture failure/);
  assert.equal(Object.hasOwn(w.state.spatialGrid,'renewalTrial'),false);
});
