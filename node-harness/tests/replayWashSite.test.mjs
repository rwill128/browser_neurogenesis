import test from 'node:test';
import assert from 'node:assert/strict';
import {ClaspPass} from '../../sim-server/public/full-sim/js/engine/clasps.mjs';
import {NodeType as N} from '../../sim-server/public/full-sim/js/classes/constants.js';
import {washSite,verifyIntervention,verifyNatural,chooseWash,reportWash,
  washPrices,firstWashDifferences} from '../../scripts/replay-wash-site.mjs';

const cfg={EVOLUTION_RULES:161,WORLD_WIDTH:100,WORLD_HEIGHT:100};
const options={seed:1,scale:2,from:5,to:7,cleaner:{id:0,origin:'mouth',role:'Mouth'},
  target:{id:1,origin:'thorn',role:'Thorn'},parallel:false};

function encounter(reverse=false){
  const cell=(policyOrigin,x,nodeType,r)=>({policyOrigin,nodeType,pos:{x,y:0},prevPos:{x,y:0},radius:1,
    invMass:1,thorn:true,localReserve:r,cleaning:.5,adhesion:1,permeability:1,
    preference:.1,signature:.1,selectivity:1,venomLoad:.1,toxinLoad:.1,dyeLoad:.1,fouling:.1});
  function shell(id,...massPoints){
    const s={id,massPoints,observation:{path:{length:0,lostLight:0}},growthProgramState:{},
      currentMaxEnergy:20,creatureEnergy:massPoints.reduce((v,p)=>v+p.localReserve,0),
      energyGainedFromEating:0,energyGainedFromPhotosynthesis:0,energyGainedFromPredation:0,totalGrowthEnergySpent:0};
    for(const role of ['Base','Emitter','Predator','Photosynthetic','Eater','Neuron','Eye','Grabbing','Jet',
      'Swimmer','Attractor','Repulsor'])s['energyCostFrom'+role+'Nodes']=0;
    return s;
  }
  const p=cell('mouth',0,N.EATER,6),q=cell('thorn',2,N.PREDATOR,9);
  (reverse?p:q).adhesion=0;
  const a=shell(0,p,cell('other',6,N.EATER,6)),b=shell(1,q,cell('sibling',8,N.PREDATOR,9));
  const pass=new ClaspPass(),grid={},state={spatialGrid:grid,nextSoftBodyId:2};
  const w={seed:1,scale:2,rules:161,controller:'adaptive',tick:5,state,living:new Map([[0,a],[1,b]]),
    dispersal:{motes:[],stats:{pollinated:0}},step(){
      this.tick++;
      if(this.tick===6){
        pass.consider(a,p,b,q);
        pass.consider(a,a.massPoints[1],b,b.massPoints[1]);
      }else a.massPoints.reverse();
      pass.finish(state,cfg,1/60);
    }};
  return {w,grid,a,b,p,q,pass,run:(mode,extra)=>washSite(w,{...options,mode,...extra})};
}

test('reciprocal strokes and simultaneous second site settle while the paid direction alone is inert',async()=>{
  for(const reverse of [false,true]){
    const raw=encounter(reverse),x=encounter(reverse),y=encounter(reverse),z=encounter(reverse);
    const normal=await x.run('natural'),inert=await y.run('inert'),skip=await z.run('skip');
    raw.w.step();raw.w.step();
    assert.deepEqual([x.a,x.b,x.pass.rows],[raw.a,raw.b,raw.pass.rows]);
    verifyIntervention(normal,inert);
    verifyIntervention(normal,skip);
    assert.deepEqual(normal.grips.filter(g=>g.anchor>=2),inert.grips.filter(g=>g.anchor>=2));
    assert.deepEqual(normal.grips.filter(g=>g.anchor>=2),skip.grips.filter(g=>g.anchor>=2));
    assert.ok(x.q.dyeLoad<.1);
    for(const key of ['dyeLoad','toxinLoad','venomLoad','fouling']){
      assert.equal(y.q[key],.1);
      assert.equal(z.q[key],.1);
      // The target has the same first reverse stroke, then its own
      // chemistry can affect the next one.
      assert.equal(normal.frames[1].cleaner.cell[key],inert.frames[1].cleaner.cell[key]);
      assert.equal(normal.frames[1].cleaner.cell[key],skip.frames[1].cleaner.cell[key]);
    }
    assert.equal(z.p.cleaning,.5);
    assert.deepEqual(Object.keys(y.grid),[]);
    const report=reportWash(inert);
    assert.equal(report.removed,0);
    assert.equal(report.strokes,2);
    assert.ok(report.cost>0 && report.received>0);
    assert.equal(reportWash(skip).cost,0);
  }
});

test('the exact pair cannot drift to another point, even one taking a former slot',async()=>{
  const x=encounter(),step=x.w.step;
  x.w.step=function(){
    if(this.tick===6){
      const fresh={...x.p,policyOrigin:'another',detached:false};
      x.p.detached=true;
      x.a.massPoints[0]=fresh;
      x.pass.busy.clear();
      x.pass.links.length=0;
      x.pass.consider(x.a,fresh,x.b,x.q);
    }
    step.call(this);
  };
  const r=await x.run('inert');
  assert.equal(reportWash(r).strokes,1);
  assert.equal(reportWash(r).cleaner.lostCell,7);
  assert.ok(r.washes.some(row=>row.tick===7&&row.removed>0&&row.target===1&&row.cleaner!==0));
  const y=encounter();
  y.q.nodeType=N.EATER;
  await assert.rejects(y.run('skip'),/ambiguous/);
  const z=encounter();
  z.a.massPoints.push({...z.p});
  await assert.rejects(z.run('inert'),/ambiguous/);
});

test('matching receipts debits at settlement, preserves the reverse stroke and stops at the natural release',async()=>{
  for(const reverse of [false,true]){
    const normal=await encounter(reverse).run('natural'),prices=washPrices(normal);
    const trial=encounter(reverse);
    const priced=await trial.run('priced',{prices});
    verifyIntervention(normal,priced);
    assert.equal(prices.length,2);
    assert.equal(reportWash(priced).cost,reportWash(normal).cost);
    assert.equal(reportWash(priced).cleaner.washCost,reportWash(normal).cleaner.washCost);
    assert.equal(reportWash(priced).debits,2);
    assert.equal(reportWash(priced).strokes,0);
    assert.equal(reportWash(priced).removed,0);
    assert.equal(trial.q.dyeLoad,.1);
    assert.equal(trial.p.cleaning,.5);
    const first=firstWashDifferences(normal,priced);
    assert.equal(first.activity.tick,6);
    assert.equal(first.cost,null);
    assert.equal(first.cleaner_position,null);
    assert.equal(first.target_prevPos,null);
    assert.deepEqual(normal.grips.filter(g=>g.anchor>=2),priced.grips.filter(g=>g.anchor>=2));

    // End the reference episode early. The selected link is still
    // attached in the counterfactual. No more debits can be applied.
    const copy=structuredClone(normal);
    copy.grips.find(g=>g.tick===7&&g.attempt!==undefined).age=1;
    const short=washPrices(copy);
    assert.deepEqual(short,[prices[0]]);
    const after=await encounter(reverse).run('priced',{prices:short});
    verifyIntervention(copy,after);
    assert.equal(reportWash(after).grips,2);
    assert.equal(reportWash(after).cost,prices[0]);
    after.grips.find(g=>g.tick===7&&g.attempt!==undefined).cost=.001;
    assert.throws(()=>verifyIntervention(copy,after));
  }
});

test('a fixed-price control censors before physical separation or an unaffordable debit',async()=>{
  const normal=await encounter().run('natural'),prices=washPrices(normal);
  for(const reason of ['detached','unaffordable']){
    const f=encounter(),step=f.w.step;
    f.w.step=function(){
      if(this.tick===6){
        if(reason==='detached')f.q.pos.x+=10;
        else f.p.localReserve=prices[1]/2;
      }
      step.call(this);
    };
    const r=await f.run('priced',{prices});
    verifyIntervention(normal,r);
    assert.equal(r.to,6);
    assert.deepEqual(r.blocked,{tick:7,reason});
    assert.equal(reportWash(r).cost,prices[0]);
    assert.equal(reportWash(r).target.pendingSeeds,null);
    assert.ok(r.grips.every(g=>g.tick===6));
    assert.equal(f.p.cleaning,.5);
    assert.deepEqual(Object.keys(f.grid),[]);
  }
  for(const bad of [[],undefined,[0,1],[NaN],[1,-1],[1,1,1]])
    await assert.rejects(encounter().run('priced',{prices:bad}),/price/);
  await assert.rejects(encounter().run('priced',{prices:[7]}),/Cannot pay/);
});

test('a failure mid-stroke restores the cleaner and original observer descriptors',async()=>{
  const f=encounter();
  const prior=()=>{throw Error('Interrupted')};
  Object.defineProperty(f.grid,'observeSurfacePulse',{configurable:true,value:prior});
  const before=Object.getOwnPropertyDescriptors(f.grid);
  await assert.rejects(f.run('skip'),/Interrupted/);
  assert.equal(f.p.cleaning,.5);
  assert.deepEqual(Object.getOwnPropertyDescriptors(f.grid),before);
  const other=encounter();
  other.q.pos.x=100;
  await assert.rejects(other.run('natural'),/Expected exact opening/);
  assert.deepEqual(Object.keys(other.grid),[]);
  await assert.rejects(encounter().run('unsupported'),/Expected a matched/);
});

test('thorn activity is read before shell contact can foul the point, without omitting friction',async()=>{
  const {w,a,b,p,q,grid,run}=encounter(),step=w.step;
  w.step=function(){
    step.call(this);
    assert.equal(grid.omitFangFriction(b,a,q,p),undefined);
    q.fouling=1;
    grid.observeThorn(b,a,q,p,{}, {work:.1,penetration:0},.1,0,0);
  };
  const r=await run('natural');
  assert.equal(r.spines[0].active,r.grips[0].after.activity);
  assert.ok(r.spines[0].active>0);
  assert.equal(r.frames[1].target.cell.activity,0);
  assert.equal(r.spines[0].paid,0);
});

test('a cohort excludes earlier seed releases but counts later parentage through either parent',async()=>{
  const f=encounter(),step=f.w.step;
  f.w.step=function(){
    step.call(this);
    const journey=(...events)=>({tick:this.tick,...(events.length?{journey:events}:{})});
    const admit=(parentBodyId,pollenParentId,observation)=>{
      const id=this.state.nextSoftBodyId++;
      this.living.set(id,{id,parentBodyId,pollenParentId,observation});
    };
    if(this.tick===6){
      admit(7,0,journey(4,0,0,5));
      admit(0,null,journey());
    }else{
      admit(9,1,journey(6,0,0,6));
      admit(3,null,journey());
      this.living.delete(2);
    }
  };
  const r=await f.run('natural'),s=reportWash(r);
  assert.equal(s.cleaner.admitted,2);
  assert.equal(s.cleaner.newChildren,1);
  assert.equal(s.cleaner.aliveChildren,1);
  assert.equal(s.cleaner.reproducing,1);
  assert.equal(s.target.newChildren,1);
});

test('the reference comparison rejects changed grip and pulse records even at equal total cost',async()=>{
  const r=await encounter().run('natural'),c=r.frames[0].cleaner;
  const raw={...r,mode:'natural',id:0,opening:{tick:5,path:c.path,growth:c.growth,food:c.food,light:c.light,prey:c.prey},
    grips:r.grips.filter(g=>g.anchor===0).map(g=>({...g,sent:g.flow,washed:g.scrubB,receivedWash:g.scrubA})),
    frames:r.frames.map(f=>({tick:f.tick,...f.cleaner}))};
  assert.equal(chooseWash(raw,0,1).from,5);
  assert.throws(()=>chooseWash(raw,1,0),/Expected a natural/);
  verifyNatural(raw,0,1,r);
  const changed=structuredClone(r);
  changed.grips[0].flow+=1;
  assert.throws(()=>verifyNatural(raw,0,1,changed),/Exact grip/);
  changed.grips[0].flow-=1;
  changed.washes[0].tick++;
  assert.throws(()=>verifyNatural(raw,0,1,changed),/washes/);
});
