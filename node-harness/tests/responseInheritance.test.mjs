import test from 'node:test';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { analyse,supplier } from '../../scripts/response/transmission.mjs';
import { cellKey,verifyHeader } from '../../scripts/response/checkpoint.mjs';
import { indexLog,main } from '../../scripts/response-inheritance.mjs';

const key='locus/1/0';
const body=(id,parent=null)=>({id,parent,donor:null,born:parent?5:0,kids:0,imported:[],
  cells:[key],plan:[{key,pore:.6,wash:-.4,role:2}]});
const link=(a,b)=>({a,b,i:0,j:0,forward:1,backward:0,cleanA:.1,cleanB:0});
const sample=(tick,list,links=[])=>({tick,bodies:new Map(list.map(b=>[b.id,b])),links,mutation:0,donors:[],seeds:[]});

test('Uses the receipt for a pollen frame, imported position or new locus',()=>{
  const child={...body(7,1),donor:3,frame:3,imported:[key]};
  assert.equal(supplier(child,key),1);
  assert.equal(supplier(child,'locus/1/1'),3);
  assert.equal(supplier({...child,frame:1},key),3);
  for(const k of [null,'dev/1','locus/7/0'])assert.equal(supplier(child,k),null);
});

test('Rejects ambiguous or changed tissue while allowing different roles across generations',()=>{
  const p={nodeType:2,policyOrigin:key},s={...p,policyLocus:key};
  const b={blueprintPoints:[s],massPoints:[p]};
  assert.equal(cellKey(b,p),key);
  assert.equal(cellKey({...b,massPoints:[p,p]},p),null);
  assert.equal(cellKey({...b,blueprintPoints:[s,s]},p),null);
  assert.equal(cellKey(b,{...p,nodeType:3}),null);
  assert.throws(()=>cellKey(b,{...p,poreBias:2}),/recipe/);
});

test('Counts a payer once despite repeated saves and excludes a shared bilateral link',()=>{
  const a=body(1),c=body(5,1);
  const x=sample(6,[a,c],[link(1,5)]);
  const result=analyse(3,[x,{...x,tick:7}]);
  assert.equal(result.children,1);
  assert.equal(result.pore.parentAlsoUsed,1);
  assert.equal(result.pore.differentPartners,0);
  assert.equal(result.wash.used,1);
  assert.equal(result.wash.parentAlsoUsed,0);
  assert.equal(result.draws.unknownDirectPrefix,1);
});

test('Requires a parent observation before contribution, including release before fertilization',()=>{
  const a=body(1),donor=body(3);
  const child={...body(7,1),donor:3,frame:3,released:2,fertilized:4};
  const start=sample(3,[donor,body(2)],[link(2,3)]);
  const end=sample(8,[a,child,body(4)],[link(4,7)]);
  const r=analyse(15,[start,end]);
  assert.equal(r.wash.pollenUsed,1);
  assert.equal(r.wash.differentPartners,1);
  assert.equal(r.wash.parentUsedBeforeTransmission,0);
  assert.equal(r.draws.sexual.checked,2);
  child.released=4;
  assert.equal(analyse(15,[start,end]).wash.parentUsedBeforeTransmission,1);
  child.plan[0].pore=.1;
  assert.throws(()=>analyse(15,[start,end]),/Unexpected pore/);
});

test('Refuses incompatible rules, inconsistent logs, missing saves and controls',()=>{
  const row={rules:162,mode:'normal',seed:7,scale:8,tick:10,n:1,births:0,deaths:0,live:[]};
  const text=JSON.stringify(row);
  assert.equal(indexLog(text,[10]).size,1);
  for(const next of [{seed:9,tick:11},{mode:'apart',tick:11},{rules:161,tick:11},{tick:10}])
    assert.throws(()=>indexLog(text+'\n'+JSON.stringify({...row,...next}),[10]),/increasing/);
  assert.throws(()=>indexLog(text,[5,10]),/Missing/);
  assert.throws(()=>verifyHeader({rules:161},row),/R162/);
  assert.throws(()=>verifyHeader({version:'Neurogenesis\/adaptive-1',rules:162,backend:'WebGPU',
    habitat:'archipelago',controller:'adaptive',scale:8,seed:8},row),/disagree/);
});

test('Refuses to overwrite an existing output before reading inputs',async()=>{
  await assert.rejects(main([fileURLToPath(import.meta.url),'unread','unread']),/Output already exists/);
});
