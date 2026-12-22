import test from 'node:test';
import assert from 'node:assert/strict';
import {admittedChildren,recoveryArgs,recoverySummary} from '../../scripts/wash-recovery.mjs';

test('separate earlier seeds from later conceptions and count a child who is also a grandchild once',()=>{
  const born=[
    {tick:101,id:8,parent:3,donor:4,fertilized:92},
    {tick:103,id:9,parent:3},
    {tick:112,id:10,parent:8,donor:3,fertilized:107},
  ];
  assert.deepEqual(admittedChildren({born,opening:{a:3,b:4},closing:[[9],[10]],start:100}),[
    {id:3,admitted:3,formedAfter:2,alive:2,reproduced:1},
    {id:4,admitted:1,formedAfter:0,alive:0,reproduced:1},
  ]);
});

test('distinguishes an opening slot from an exact inherited site and an unopened grip',()=>{
  const argv='start.ngz out 2 0 8 4565 locus/52/9 --age=0 --check=end.ngz natural'.split(' ');
  const {request,check,arms}=recoveryArgs(argv);
  assert.deepEqual(request,{ticks:2,aId:0,bId:4565,from:8,to:'locus/52/9',expectedAge:0});
  assert.equal(check,'end.ngz');
  assert.deepEqual(arms,['natural']);
  assert.deepEqual(recoveryArgs(argv.slice(0,7)).arms,['natural','noWash','paid']);
  for(const [i,v] of [[2,'2.5'],[4,'0'],[5,'0'],[6,''],[7,'--age=-1'],[9,'noWash']])
    assert.throws(()=>recoveryArgs(argv.map((x,n)=>n===i?v:x)));
  assert.throws(()=>recoveryArgs([...argv,'natural']));
});

function sample(){
  const b={closing:4,death:null,ledger:{residual:0}};
  const site={origin:'locus/52/9',light:.012,usableMin:.009,usableMax:.012};
  const prior={x:1,y:2,vx:3,vy:4,slot:2};
  const fresh=(dye,activity)=>({dye,activity,delta:0,atFloor:-.001,predicted:dye});
  const link={cost:.1,flow:-.01,pre:{dye:.81},post:{dye:.79}};
  return {
    seed:1,mode:'natural',start:10,missed:[],opening:{target:prior,toSite:site.origin},
    study:{a:b,b:{...b,sites:[{},site]}},limb:{waterImpulse:0,cells:[{lostAt:null}]},
    frames:[
      {tick:11,fresh:fresh(.81,0),link,target:prior,light:0},
      {tick:12,fresh:fresh(.79,0),release:1,target:prior,light:0},
      {tick:13,fresh:fresh(.79,.001),target:prior,light:.012},
      {tick:14,fresh:fresh(.80,0),target:prior,light:0}
    ]
  };
}
test('threshold crossing can precede an active opening, output and later rebinding',()=>{
  const n=sample(),s=recoverySummary(n,null);
  assert.deepEqual([s.washCross,s.freshDyeCleared,s.restored,s.firstOutput,s.rebound],[11,12,13,13,14]);
  assert.equal(s.received,.01);
  assert.deepEqual(s.usableLight,[.009,.012]);
  assert.equal(s.outputTicks,1);
  n.frames[2].light=0;
  assert.throws(()=>recoverySummary(n,null));
});
test('check price on the exact tick and flag impossible charges without charging detached points',()=>{
  const n=sample(),p=structuredClone(n);
  p.mode='paid';
  p.frames[0].link.cost=.09;
  assert.throws(()=>recoverySummary(p,n));
  delete p.frames[0].link;
  p.missed=[{tick:11,price:.1,why:'no grip'}];
  const s=recoverySummary(p,n);
  assert.equal(s.divergedGrip,11);
  assert.equal(s.paid,0);
  assert.equal(s.missed.tick,11);
  p.opening.toSite='other';
  assert.throws(()=>recoverySummary(p,n));
});
test('jet output sums physical injections instead of commands or net impulse',()=>{
  const n=sample();
  n.frames[2].light=0;
  n.study.b.sites[1].light=0;
  n.frames[0].jet={effort:1,x:0,y:0};
  n.frames[2].jet={x:.03,y:.04};
  n.frames.push({tick:15,jet:{x:-.03,y:-.04}});
  n.limb.waterImpulse=.1;
  const s=recoverySummary(n,null);
  assert.equal(s.firstOutput,13);
  assert.equal(s.impulse,.1);
  assert.equal(s.outputTicks,2);
  n.limb.waterImpulse=0;
  assert.throws(()=>recoverySummary(n,null));
});
