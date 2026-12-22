import assert from 'node:assert/strict';
import test from 'node:test';
import {opening,match,sameActor,windows} from '../../scripts/first-wash.mjs';

const point={active:1,energy:1,load:.15,dye:.08,role:'Red',selectivity:1,signature:.5,preference:.5};
const prior=new Map(Array.from({length:20},(_,id)=>[id,{region:2,n:2,sites:[point]}]));
const pair=(a,b,first=4000,d=0)=>({a,b,first,bornA:1000,bornB:1500,close:false,
  washAB:d?{first}:null,washBA:d===2?{first}:null});
const row=(...args)=>opening(pair(...args),prior,3000,1339);

test('Only the strict prior archive and receipts on the first grip tick count',()=>{
  const p=pair(1,2,6000,1);
  assert.throws(()=>opening(p,prior,6000,1339),/preceding archive/);
  const r=opening(p,prior,3000,1339);
  assert.equal(r.directions,1);
  assert.deepEqual(r.endpoints.map(x=>x.pays),[true,false]);
  assert.equal(r.loaded,2);
  assert.equal(r.impaired,2);
  assert.equal(r.recognition,1);
  assert.deepEqual(opening({...p,washBA:{first:6001},eligible:900,simultaneous:700,
    last:6900,ticks:901,contacts:990},prior,3000,1339),r);
  assert.equal(opening(p,new Map([[1,prior.get(1)]]),3000,1339),undefined);
  assert.equal(opening(p,new Map([[1,prior.get(1)],[2,{region:2,n:2,sites:[]}]]),3000,1339),undefined);
  assert.equal(opening({...p,first:6001},prior,6000,1339).stamp,6000);
});

test('Matching is chronological, rejects later controls, and never reuses an animal',()=>{
  const p=row(1,2,4000,2), next=row(3,4,4001,2);
  const a=row(5,6,3401), b=row(7,8,3991), c=row(9,10,4020);
  const bad=[row(1,9,3999),row(8,12,3399),{...a,close:true},{...a,region:'2/3'},
    {...a,coverage:.01},{...a,shape:5},{...a,ageB:100}];
  assert.deepEqual(match([p,c,...bad]),[]);
  const m=match([next,p,a,b,c,row(7,9,3990),row(7,11,4002,2)]);
  assert.deepEqual(m,[{p,q:b},{p:next,q:a}]);
  assert.equal(match([p,{...a,impaired:1}],{burden:true}).length,0);
  assert.equal(match([{...p,pre:1},{...a,pre:0}],{history:true,window:true}).length,0);
  assert.equal(match([p,a],{window:true}).length,0);
});

test('A different earlier partner is eligible even if that partner paid in reverse',()=>{
  const p=row(5,9,4000,1), q=row(1,5,3900,1);
  assert.deepEqual(sameActor([p,q,row(5,10,4001,1)]).ids,[[5,9,4000,1,3900]]);
  assert.equal(sameActor([p,{...q,first:4000}]).n,0);
  assert.equal(sameActor([p,{...q,first:3399}]).n,0);
  const unloaded={...q,endpoints:[{...q.endpoints[0],loaded:false},q.endpoints[1]]};
  assert.equal(sameActor([unloaded,p],true).n,0);
});

test('Both windows require complete clocks, include each new joint child once, exclude the pair and pre-existing pollen',()=>{
  const r={a:0,b:1,first:1200};
  const roster=[
    {born:0,parents:[],children:[1,2,3,4,5,6]},
    {born:600,parents:[0],children:[4,7,8,9]},
    {born:1199,parents:[0]},                   // sole pre
    {born:1200,parents:[0]},                   // contact tick
    {born:1280,parents:[0,1],release:1201},    // both, one admission
    {born:1300,parents:[0,2],release:1200},    // too early
    {born:1801,parents:[0]},                   // too late
    {born:1800,parents:[1]},                   // inclusive boundary
    {born:1199,parents:[1,0],release:599},     // too early
    {born:1201,parents:[1]},                   // first after
  ];
  assert.deepEqual(windows(r,roster,1800),{pre:1,post:3,preBoth:0,postBoth:1});
  assert.equal(windows(r,roster,1799),undefined);
  roster[1].born=601;
  assert.equal(windows(r,roster,1800),undefined);
});
