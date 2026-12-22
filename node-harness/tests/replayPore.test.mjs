import test from 'node:test';
import assert from 'node:assert/strict';
import {ClaspPass} from '../../sim-server/public/full-sim/js/engine/clasps.mjs';
import {NodeType as N} from '../../sim-server/public/full-sim/js/classes/constants.js';
import {observeMembranes} from '../../scripts/membrane-study.mjs';
import {selectPore,trial} from '../../scripts/replay-pore.mjs';

const cfg={EVOLUTION_RULES:162,WORLD_WIDTH:100,WORLD_HEIGHT:100};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,a+' versus '+b);

function fixture(reverse=false,outward=false){
  const point=(slot,x,localReserve,nodeType)=>({policyOrigin:'cell-'+slot,
    nodeType,pos:{x,y:0},prevPos:{x,y:0},invMass:1,radius:1,adhesion:1,permeability:1,
    preference:.1,signature:.1,selectivity:1,poreBias:0,washBias:.4,cleaning:.5,dyeLoad:.1,localReserve});
  const p=point(1,0,outward?8:3,N.EATER),q=point(2,2,outward?3:8,N.PREDATOR);
  const r=point(3,6,4,N.EATER),s=point(4,8,6,N.PREDATOR);
  (reverse?p:q).adhesion=0;
  p.poreBias=.9;
  const body=(id,...massPoints)=>({id,massPoints,observation:{tick:1},generation:1,lineageRootId:id,
    getAveragePosition(){return {x:this.id,y:0}},energyCostFromBaseNodes:0,currentMaxEnergy:20,
    creatureEnergy:massPoints.reduce((v,p)=>v+p.localReserve,0)});
  const a=body(10,p,r),b=body(11,q,s),grid={},pass=new ClaspPass();
  const state={spatialGrid:grid,nextSoftBodyId:12};
  const w={seed:4,scale:12,tick:5,rules:162,state,living:new Map([[10,a],[11,b]]),step(){
    this.tick++;
    this.before?.();
    if(this.tick===6){pass.consider(a,p,b,q);pass.consider(a,r,b,s)}
    pass.finish(state,cfg,1/60);
  }};
  const run=(spec,mode,opts={})=>trial(w,{...spec,mode,parallel:false,...opts});
  return {a,b,p,q,r,s,pass,grid,w,run};
}

async function selection(reverse=false,outward=false,ticks=1){
  const f=fixture(reverse,outward);
  const data=await observeMembranes(f.w,{ticks,parallel:false});
  const id=data.sites.findIndex(s=>s.locus===f.p.policyOrigin);
  return {spec:selectPore(data,0,id),data,id};
}

test('replay the exact observed site under either anchor, neutralize only after both scrubs',async()=>{
  for(const reverse of [true,false]){
    const {spec,data}=await selection(reverse);
    const ordinary=fixture(reverse),raw=fixture(reverse),off=fixture(reverse),opposite=fixture(reverse);
    const normal=await ordinary.run(spec,'natural');
    const neutral=await off.run(spec,'neutral'),flipped=await opposite.run(spec,'opposite');
    raw.w.step();
    assert.deepEqual([ordinary.a.massPoints,ordinary.b.massPoints,ordinary.pass.rows],
      [raw.a.massPoints,raw.b.massPoints,raw.pass.rows]);
    for(const result of [neutral,flipped])assert.deepEqual(normal.opening,result.opening);
    assert.deepEqual(neutral.links,flipped.links);
    const d=data.episodes[0][reverse?'forward':'backward'];
    assert.equal(d.flow.actual,-normal.links[0].flow);
    assert.equal(d.flow.baseline,-neutral.links[0].flow);
    near(normal.links[0].flow,.1*neutral.links[0].flow);
    for(const f of [ordinary,off,opposite]){
      assert.deepEqual(f.pass.rows[1],raw.pass.rows[1]);
      assert.equal(f.p.dyeLoad,raw.p.dyeLoad);
      assert.equal(f.q.dyeLoad,raw.q.dyeLoad);
      assert.equal(f.p.poreBias,.9);
      assert.equal(f.q.poreBias,0);
      assert.deepEqual(Object.keys(f.grid),[]);
    }
  }
});

test('outward gradient is unaltered by neutralizing a positive bias, but restricted by its opposite',async()=>{
  const {spec}=await selection(false,true);
  const n=await fixture(false,true).run(spec,'natural');
  const u=await fixture(false,true).run(spec,'neutral');
  const o=await fixture(false,true).run(spec,'opposite');
  assert.ok(n.links[0].flow>0);
  assert.deepEqual(n.links,u.links);
  near(o.links[0].flow,.1*n.links[0].flow);
});

test('retain point identity through renumbering and never apply treatment to a replacement with the same locus',async()=>{
  const {spec}=await selection(false,false,3);
  const {a,b,p,q,pass,w,run}=fixture();
  w.before=function(){
    if(w.tick===7){a.massPoints.reverse();b.massPoints.reverse()}
    if(w.tick!==8)return;
    const replacement={...q};
    q.detached=true;
    b.massPoints[b.massPoints.indexOf(q)]=replacement;
    pass.links.length=0;
    pass.busy.clear();
    pass.consider(a,p,b,replacement);
  };
  const r=await run(spec,'neutral');
  assert.deepEqual(r.links.map(t=>t.tick),[6,7]);
  assert.equal(r.frames.at(-1).b.cell,null);
  near(pass.rows[0].conductance,.1*r.links[0].conductance);
});

test('opening wounds precede payment and earlier gamete releases remain separate from fresh births',async()=>{
  const {spec}=await selection(false,false,2);
  const {a,b,p,q,r,s,w,run,grid}=fixture();
  let count=0;
  const prior=grid.observePartnerWound=()=>{count++};
  w.before=function(){
    const first=w.tick===6;
    grid.observePartnerWound(b,a,first?q:s,first?p:r,1,.9,false);
    const id=w.state.nextSoftBodyId++;
    const child={id,parentBodyId:a.id,observation:{}};
    if(first){
      child.pollenParentId=b.id;
      child.observation.journey=[3,0,0,4];
    }
    w.living.set(id,child);
  };
  const result=await run(spec,'neutral');
  assert.equal(grid.observePartnerWound,prior);
  assert.equal(count,2);
  assert.deepEqual(result.openingWounds.map(t=>[t.tick,t.exact]),[[6,true]]);
  assert.deepEqual(result.wounds.map(t=>[t.tick,t.exact]),[[7,false]]);
  assert.deepEqual(result.births.map(t=>[t.parent,t.at,t.via]),[[10,4,'seed'],[11,3,'pollen'],[10,7,'direct']]);
});

test('refuse held contacts, ambiguous cells, wrong phenotype, incomplete timing and active treatments',async()=>{
  const {spec,data,id}=await selection();
  data.episodes[0].heldAtLoad=true;
  assert.throws(()=>selectPore(data,0,id));
  await assert.rejects(fixture().run(spec,'neutral',{to:6.1}),/Invalid/);
  await assert.rejects(fixture().run(spec,'neutral',{scale:8}),/Invalid/);
  const f=fixture();
  f.r.policyOrigin=f.p.policyOrigin;
  await assert.rejects(f.run(spec,'neutral'),/Nonunique/);
  const g=fixture();
  g.q.thorn=true;
  await assert.rejects(g.run(spec,'neutral'),/unavailable/);
  const h=fixture();
  h.grid.omitExchange=()=>true;
  await assert.rejects(h.run(spec,'neutral'),/Existing intervention/);
  const k=fixture();
  k.pass.consider(k.a,k.p,k.b,k.q);
  k.pass.finish(k.w.state,cfg,1/60);
  await assert.rejects(k.run(spec,'neutral'),/fresh attachment/);
  assert.equal(k.p.poreBias,.9);
});

test('an interruption inside exchange restores the original allele and prior hooks',async()=>{
  const {spec}=await selection();
  const {p,grid,run}=fixture();
  let v=p.localReserve;
  Object.defineProperty(p,'localReserve',{set:n=>{v=n},get(){
    if(this.poreBias===0)throw Error('Interrupted');
    return v;
  }});
  grid.observePartnerWound=()=>{};
  const desc=Object.getOwnPropertyDescriptors(grid);
  await assert.rejects(run(spec,'neutral'),/Interrupted/);
  assert.equal(p.poreBias,.9);
  assert.deepEqual(Object.getOwnPropertyDescriptors(grid),desc);
});
