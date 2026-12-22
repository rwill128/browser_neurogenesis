import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parentSurfaces, surfaceExample, surfaceCard, validParentSurfaces} from '../../sim-server/public/observatory/surfaceTrace.mjs';
import {applyViewDetail, inspectView, packView, unpackDisplay} from '../../sim-server/public/observatory/viewPacket.mjs';
import {createBasin} from '../../sim-server/public/observatory/world.mjs';

const cell=(name='locus/1/3',extra={})=>({
  policyOrigin:name,nodeType:1,pos:{x:5,y:3},radius:2,signature:.1,preference:.6,hardening:0,
  adhesion:1,permeability:.2,cleaning:.3,selectivity:0,poreBias:.4,washBias:-.7,...extra
});
const site=p=>({...p,policyLocus:p.policyOrigin});
function fixture(){
  const p=cell(),q=cell(undefined,{nodeType:7}),other=cell('locus/0/2');
  const shape={getAveragePosition:()=>({x:5,y:3}),springs:[]};
  const b={id:12,parentBodyId:1,pollenParentId:4,absoluteAgeTicks:4,massPoints:[p],...shape};
  const parent={id:4,massPoints:[other,q],blueprintPoints:[site(q),site(other)],...shape};
  const link={a:12,i:0,b:2,j:4,cleanB:.3,cleanA:0,forward:0,backward:1};
  const prior={a:6,i:1,b:4,j:1,cleanB:0,cleanA:.02,forward:0,backward:0};
  const w={rules:162,tick:15,width:100,height:100,living:new Map([[12,b],[4,parent]]),clasps:[link,prior]};
  const d={claspSources:{id:12,tick:15,age:4,from:[4],surfaces:parentSurfaces(w.living,b,[4])},claspSites:[p]};
  return {w,b,p,q,parent,d,link,prior};
}
const relation=(action,id)=>action+' #'+id;

test('a jet and a mouth at the same inherited site wash separate partners on opposite grip ends',()=>{
  const {w,b,d,prior,link}=fixture();
  const render=()=>surfaceCard(w,b,d,relation);
  const card=render();
  assert.match(card,/Pollen parent #4/);
  assert.match(card,/Same wash response/);
  assert.match(card,/Jet 2/);
  assert.match(card,/Mouth 1/);
  assert.match(card,/Washed #6/);
  assert.match(card,/Washed #2/);
  assert.match(card,/up to 70% as their cells fill/);
  assert.match(card,/Inspect pollen parent #4/);
  assert.equal(card.match(/<svg/g).length,2);
  prior.cleanB=prior.cleanA;prior.cleanA=0;
  assert.doesNotMatch(render(),/Washed #6/);
  link.cleanA=.2;link.cleanB=0;
  assert.match(render(),/Same pore restriction/);
  link.backward=0;
  assert.equal(render(),'');
});

test('same sign with a different magnitude counts as changed, a silent parent has no active patch',()=>{
  const {w,b,d,p}=fixture();
  p.washBias=-.4;
  assert.match(surfaceCard(w,b,d,relation),/Changed wash response/);
  d.claspSources.surfaces[0][5]=0;
  w.clasps.pop();
  const html=surfaceCard(w,b,d,relation);
  assert.match(html,/New cleaning patch/);
  assert.match(html,/No cleaning patch/);
  assert.doesNotMatch(html,/Both slow/);
});

test('never borrow a similar-looking, duplicated, damaged or lost parent position',()=>{
  for(const replace of [
    ({q})=>{q.policyOrigin='other'},({q})=>{q.detached=true},({q})=>{q.cleaning=.2},
    ({q})=>{q.poreBias=0},({q})=>{q.nodeType=6},
    ({parent,q})=>{parent.massPoints.push({...q})},
    ({parent,q})=>{parent.blueprintPoints.push(site(q))},
    ({w})=>w.living.delete(4),
  ]){
    const f=fixture();replace(f);
    assert.equal(parentSurfaces(f.w.living,f.b,[4]),undefined);
  }
});

test('missing optional rows keep older recordings usable, stale or malformed mappings never draw',()=>{
  const {w,b,d}=fixture();
  const old=structuredClone(d);
  delete old.claspSources.surfaces;
  assert(validParentSurfaces(w,b,old));
  assert.equal(surfaceExample(w,b,old),undefined);
  for(const corrupt of [
    s=>s.tick++,s=>s.age++,s=>s.id++,s=>s.from[0]=3,s=>s.surfaces.push([...s.surfaces[0]]),
    s=>s.surfaces[0][1]=2,s=>s.surfaces[0][2]=NaN,s=>s.surfaces[0][3]=-1.2,
    s=>s.surfaces[0][4]=false,s=>s.surfaces[0][5]=Infinity,
  ]){
    const copy=structuredClone(d);corrupt(copy.claspSources);
    assert(!validParentSurfaces(w,b,copy));
    assert.equal(surfaceExample(w,b,copy),undefined);
  }
  w.buffers=[];w.selectedId=12;w.development=d;
  assert(surfaceExample(w,b,d));
  assert.equal(surfaceExample(w,b,structuredClone(d)),undefined);
  w.selectedId=4;
  assert.equal(surfaceExample(w,b,d),undefined);
});

test('selection carries only matching sites and rejects a malformed donor slot before installation',async t=>{
  const w=await createBasin({rules:162,seed:1337,controller:'adaptive',habitat:'archipelago',scale:1,gpu:false});
  t.after(()=>w.dispose());
  const [a,b]=w.population;
  const p=a.massPoints[0], q=b.massPoints[0];
  Object.assign(q,{policyOrigin:p.policyOrigin,cleaning:.4,washBias:.5});
  const bp=b.blueprintPoints[0];
  Object.assign(bp,{policyLocus:q.policyOrigin,cleaning:.4,washBias:.5});
  b.parentBodyId=a.id;
  const d=inspectView(w,b.id);
  assert.equal(d.development.claspSources.surfaces[0][1],0);
  const view=unpackDisplay(packView(w).packet);
  const corrupt=structuredClone(d);
  corrupt.development.claspSources.surfaces[0][1]=-1;
  assert.throws(()=>applyViewDetail(view,corrupt),/clasp site/);
  assert.equal(view.selectedId,null);
  applyViewDetail(view,d);
  assert.equal(view.selectedId,b.id);
});
