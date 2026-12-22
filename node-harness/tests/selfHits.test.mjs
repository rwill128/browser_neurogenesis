import test from 'node:test';
import assert from 'node:assert/strict';
import {createBasin} from '../../sim-server/public/observatory/world.mjs';
import {packView,unpackDisplay,unpackRecording} from '../../sim-server/public/observatory/viewPacket.mjs';
import {HIT_TICKS} from '../../sim-server/public/observatory/thornHits.mjs';
import {startSelfHits,snapshotSelfHits,readSelfHits} from '../../sim-server/public/observatory/selfHits.mjs';
import {drawSelfHits,drawThornHits} from '../../sim-server/public/observatory/thornDraw.mjs';
import {defenseMatch,defensePanel} from '../../sim-server/public/observatory/defenseView.mjs';
import {reviewDescription} from '../../scripts/review-writer.mjs';

function fixture(rules=168,grid={}){
  const p={nodeType:0},q={nodeType:6},r={nodeType:0};
  const a={id:0,massPoints:[p,q,r]};
  const w={tick:100,rules,living:new Map([[0,a]]),state:{spatialGrid:grid}};
  startSelfHits(w);
  function hit(target,loss,thorn=false){
    target.selfWound=(target.selfWound??0)+loss;
    grid.observeSelfStrike(a,p,target,{thorn},{nx:0,ny:1},.4,0,loss);
  }
  return {w,a,p,q,r,grid,hit};
}

test('the last positive withdrawal on a cell pair survives later dry contacts, never thorns',()=>{
  const {w,a,q,r,hit}=fixture(153);
  hit(q,0);
  assert.equal(snapshotSelfHits(w),undefined);
  hit(q,3);
  const [old]=snapshotSelfHits(w);
  w.tick++;
  hit(r,1);
  w.tick++;
  hit(q,2);
  w.tick++;
  hit(q,0);
  hit(q,4,true);
  const rows=readSelfHits(snapshotSelfHits(w),w,3);
  assert.deepEqual(rows,[{a:a.id,i:0,j:2,tick:101,loss:1,angle:-Math.PI/2},
    {a:a.id,i:0,j:1,tick:102,loss:2,angle:-Math.PI/2}]);
  assert.equal(old.loss,3);
  w.tick=101+HIT_TICKS;
  assert.deepEqual(snapshotSelfHits(w),rows.slice(1));
  w.tick++;
  assert.equal(snapshotSelfHits(w),undefined);
});

test('material identity survives slot shifts and never transfers to another cell or body',()=>{
  const {w,a,p,q,hit}=fixture();
  hit(q,4);
  a.massPoints.unshift({...p});
  const [event]=snapshotSelfHits(w);
  assert.deepEqual([event.i,event.j],[1,2]);
  a.massPoints[2]={...q};
  assert.equal(snapshotSelfHits(w),undefined);
  a.massPoints[2]=q;
  p.detached=true;
  assert.equal(snapshotSelfHits(w),undefined);
  p.detached=false;
  w.living.set(a.id,{...a});
  assert.equal(snapshotSelfHits(w),undefined);
});

test('pre-mechanics worlds, archived older packets and private observers are left alone',()=>{
  assert.equal(fixture(152).grid.observeSelfStrike,undefined);
  assert.equal(readSelfHits(undefined,fixture(152).w,3),undefined);
  const old=()=>{};
  const held=fixture(168,{observeSelfStrike:old});
  assert.equal(held.grid.observeSelfStrike,old);
  assert.equal(snapshotSelfHits(held.w),undefined);
  const {grid,w}=fixture(168,{observeLoad:old,observeThorn:old,observeBiteFlow:old});
  const before=grid.observeSelfStrike;
  startSelfHits(w);
  assert.equal(grid.observeSelfStrike,before);
  assert.deepEqual([grid.observeLoad,grid.observeThorn,grid.observeBiteFlow],[old,old,old]);
});

test('reject stale, malformed, duplicate and misidentified hits in both recording layouts',()=>{
  const {w,hit,q,r}=fixture();
  hit(q,2);
  r.selfWound=4;
  const [good]=snapshotSelfHits(w),check=rows=>readSelfHits(rows,w,3);
  const bad=rows=>assert.throws(()=>check(rows),/self-bite/);
  bad([]);bad(null);bad([null]);
  for(const mod of [{a:100},{i:1},{j:9},{i:0,j:0},{i:-1},{j:.5},{tick:101},{tick:76},{tick:-1},
    {tick:0},{loss:0},{loss:2.01},{loss:Infinity},{loss:-1},{angle:4},{angle:NaN}]){
    bad([{...good,...mod}]);
  }
  bad([good,{...good,j:2}]);
  bad([{...good,tick:99},good]);
  bad([good,{...good,j:2,tick:99}]);
  check([{...good,j:2,tick:99},good]);
  const b={id:0,source:{points:[0,0,0,0,0,0,0,0,0,6<<2,0,0]},cellCount:2,pointOffset:0,
    fangState:[0,false,1,1,0,0,0,2]};
  w.living.set(0,b);
  check([good]);
  b.weaponState=[0,0,0,true,.1,0,0];
  bad([good]);
  b.weaponState=undefined;b.fangState=undefined;
  bad([good]);
  w.rules=152;
  bad([good]);
});

test('a recorded frame carries a hit into live and recording views and a backward seek clears it',async t=>{
  const w=await createBasin({scale:4,seed:1338,rules:168,habitat:'archipelago',controller:'adaptive',gpu:false});
  t.after(()=>w.dispose());
  // No solver step. Inject a synthetic receipt only after finding a real
  // sender on this frame, reproducing the already-updated victim counter.
  const opening=packView(w).packet;
  const fang=p=>p.nodeType===0&&!p.thorn;
  const a=w.population.find(x=>x.massPoints.length>1&&x.massPoints.some(fang));
  const p=a.massPoints.find(fang),q=a.massPoints.find(x=>x!==p);
  w.tick=1;
  q.selfWound=7;
  w.state.spatialGrid.observeSelfStrike(a,p,q,{},{nx:-1,ny:0},0,0,7);
  const {packet}=packView(w,null,null,{exactGeometry:true});
  const live=unpackDisplay(packet),movie=unpackRecording(packet);
  assert.deepEqual(movie.selfHits,live.selfHits);
  for(const view of [live,movie]){
    const b=view.living.get(a.id);
    assert.ok(defenseMatch(view,b,'selfHit'));
    assert.ok(defenseMatch(view,b,'selfWound'));
  }
  assert.deepEqual(live.selfHits.map(r=>[r.a,r.i,r.j,r.tick,r.loss]),
    [[a.id,a.massPoints.indexOf(p),a.massPoints.indexOf(q),1,7]]);
  assert.equal(unpackDisplay(opening,live).selfHits,undefined);
  assert.equal(unpackRecording(opening).selfHits,undefined);
  assert.throws(()=>unpackRecording({...packet,selfHits:[{...packet.selfHits[0],loss:8}]}),/self-bite/);
});

test('self-injury finder and inspector distinguish a recent wound from a scrape or total',()=>{
  const {w,a,p,q,r,hit}=fixture();
  a.springs=[];
  r.thorn=true;
  for(const [i,z] of a.massPoints.entries()){
    z.pos={x:i,y:5};z.radius=1;
  }
  hit(q,4);
  w.selfHits=snapshotSelfHits(w);
  const html=()=>defensePanel(w,a,null,(label,value)=>label+' '+value).html;
  w.tick++;
  const thorn={a:0,b:0,i:2,j:1,tick:w.tick,loss:0};
  w.thornHits=[thorn,{...thorn,b:1,loss:9}];
  assert.match(html(),/Fang 1 → Eye 2 4.00 lost/);
  thorn.loss=2;q.selfWound+=2;
  assert.match(html(),/Thorn 3 → Eye 2 2.00 lost/);
  assert.match(html(),/total self-injury 6.00 lost/);
  w.tick+=HIT_TICKS;
  assert.equal(defenseMatch(w,a,'selfHit'),false);
  assert.equal(defenseMatch(w,a,'selfWound'),true);
  assert.doesNotMatch(html(),/own-wound/);
});

test('a self-hit stays on the injured cell across a seam and does not imply feeding',()=>{
  const {w,q,hit}=fixture();
  Object.assign(w,{width:100,height:100});
  Object.assign(q,{pos:{x:99,y:5},radius:1});
  hit(q,5);
  const rows=snapshotSelfHits(w),v={x:1,y:5,w:160,h:120,z:5};
  const calls=[];
  const ctx=new Proxy({},{get:(_,k)=>(...args)=>calls.push([k,...args])});
  assert.equal(drawSelfHits(ctx,w,v,rows,1),false);
  assert.equal(drawSelfHits(ctx,w,v,rows,0,true),true);
  assert.deepEqual(calls[1],['translate',70,60]);
  const still=calls.splice(0);
  w.tick++;
  assert.ok(drawThornHits(ctx,w,v,[{...rows[0],b:0}],null,0,true));
  assert.deepEqual(calls.splice(0),still);
  assert.ok(drawSelfHits(ctx,w,v,rows,0));
  assert.notDeepEqual(calls,still);
  w.tick+=HIT_TICKS;
  assert.equal(drawSelfHits(ctx,w,v,rows,0),false);
});

test('optional self-hits give way before older activity when a recording header fills',()=>{
  const prior={meta:{rules:168},thornHits:[{a:2,b:1,loss:1}]};
  const full={...prior,selfHits:[{a:2,loss:2}]};
  const limit=Buffer.byteLength(JSON.stringify(prior));
  assert.deepEqual(reviewDescription(full,limit),{
    ...reviewDescription(prior,limit),selfHitsSkipped:'description size limit'
  });
  assert.deepEqual(JSON.parse(reviewDescription(full).description),full);
});
