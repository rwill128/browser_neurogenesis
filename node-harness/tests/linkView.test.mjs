import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { LINK_RULES, linkRadius } from '../../sim-server/public/full-sim/js/engine/linkTissue.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { makeShapeReader } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { frayPose } from '../../sim-server/public/observatory/frayDraw.mjs';
import { showLinks } from '../../sim-server/public/observatory/linkDraw.mjs';
import { linkChoices, linkMatch, linkPanel } from '../../sim-server/public/observatory/linkView.mjs';
import { recentSevers, showSevers } from '../../sim-server/public/observatory/severView.mjs';
import { HIT_TICKS, LINK_BYTES } from '../../sim-server/public/observatory/linkPacket.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import {
  geometryBytes, packView, unpackView, unpackDisplay, unpackRecording, validateReviewGeometry,
} from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function basin(t, rules=LINK_RULES) {
  const w = await createBasin({ rules, scale:1, seed:1321, habitat:'tidelands', gpu:false });
  t.after(() => w.dispose());
  return w;
}

function injured(s,tick) {
  return Object.assign(s,{girth:0, flex:.4, conductivity:1, armor:.8, coat:.6,
    barb:.8, venom:.4, venomStock:.2, photo:.4, fray:.6, frayAt:.4,
    cutAt:.8, cutTick:tick, stingAt:.2, stingTick:tick});
}

test('a local wound stays on the shaft while the last tip and barb hits fade independently', () => {
  const s = injured({p1:{radius:3,pos:{x:2,y:1}},p2:{radius:2,pos:{x:32,y:1}}},5);
  s.cutTick = 6;
  const draw = tick => {
    const quads = [];
    showLinks([s],10,tick,[1,1,1],1,(...args)=>quads.push(args));
    return quads;
  };
  const [strip,cut,sting] = draw(6);
  assert.deepEqual(strip.slice(0,4),[37,17.5,1,12.5]);
  assert.equal(strip[8],linkRadius(s));
  assert.deepEqual(cut.slice(0,3),[38,26,1]);
  assert.deepEqual(sting.slice(0,3),[38,8,1]);
  assert.equal(frayPose(s,10).x,14);
  assert.equal(draw(5+HIT_TICKS).length,2);
  assert.deepEqual(draw(6+HIT_TICKS),[strip]);
  s.p2.pos.x = 6;
  assert.equal(frayPose(s,10),undefined);
  assert.deepEqual(draw(6+HIT_TICKS),[]);
});

test('the finder agrees on live, transferred and recorded links without materializing recorded shapes',async t=>{
  const w=await basin(t), first=w.population.find(b=>b.springs.length);
  injured(first.springs[0],0);
  const {packet,transfer}=packView(w,null,undefined,{exactGeometry:true});
  const wire=structuredClone(packet,{transfer}), c=wire.counts;
  assert.equal(c.linkTissue,c.springs);
  assert.equal(wire.buffers[1].byteLength,geometryBytes({...c,linkTissue:0})+c.springs*LINK_BYTES);
  const saved=unpackRecording(wire), read=makeShapeReader();
  for (const frame of [unpackView(wire),unpackDisplay(wire),saved]) {
    for (const [key] of linkChoices) {
      assert.equal(observeLife(frame,key).count,observeLife(w,key).count,key);
      assert.equal(linkMatch(frame,frame.living.get(first.id),key),key==='linkRing' ? linkMatch(w,first,key) : key!=='linkSever',key);
    }
    const shape=read(frame.living.get(first.id)), s=shape.springs[0];
    for (const key of ['girth','flex','conductivity','armor','coat','barb','venom','photo','venomStock',
      'frayAt','fray','cutAt','cutTick','stingAt','stingTick']) assert.equal(s[key], first.springs[0][key],key);
    const panel=linkPanel(frame,shape,(key,v)=>key+' '+v,()=> '');
    assert.match(panel,/Living links/);
    assert.match(panel,/Last fang or thorn hit Cells \d+–\d+/);
  }
  assert.ok(saved.population.every(b=>!b.shape));
  const old=unpackRecording(packView(await basin(t,LINK_RULES-1)).packet);
  assert.equal(read(old.population.find(b=>b.springCount)).springs[0].girth,undefined);
  assert.equal(read(saved.living.get(first.id)).springs[0].cutTick,0);
});

test('dropping incomplete plankton stock preserves both trailing planes and pooled marks clear on reuse',async t=>{
  const w=await basin(t), edge=w.population.flatMap(b=>b.springs).at(-1);
  injured(edge,0);
  const previous=packView(w).packet, view=unpackDisplay(previous);
  const last=()=>view.population.flatMap(b=>b.springs).at(-1);
  const slot=last();
  w.state.particles.length=2;
  delete w.state.particles[0].planktonEnergy;
  delete edge.cutTick;
  delete edge.stingTick;
  edge.fray=0;
  edge.girth=1;
  for (const packet of [packView(w,null,previous.buffers).packet,packView(w,null,undefined,{exactGeometry:true}).packet]) {
    assert.equal(packet.counts.foodStock,undefined);
    assert.equal(packet.linkMarks,undefined);
    unpackDisplay(packet,view);
    assert.equal(last(),slot);
    assert.equal(slot.girth,1);
    assert.equal(slot.frayAt,undefined);
    assert.equal(slot.stingTick,undefined);
    assert.equal(slot.cutAt,undefined);
  }
});

test('bad offsets, future contacts and partial link rows are rejected',async t=>{
  const packet=packView(await basin(t)).packet;
  const {counts}=packet;
  for (const decode of [unpackDisplay,unpackView,unpackRecording,validateReviewGeometry]) {
    assert.throws(()=>decode({...packet,counts:{...counts,linkTissue:counts.springs-1}}),/Invalid connection/);
    for (const linkMarks of [[0,12], [counts.springs,15,-1,-1,-1,-1], [0,256,-1,-1,-1,-1],
      [0,-1,-1,0,-1,-1], [0,-1,1,-2,-1,-1], [0,5,-1,-1,1,1], [0,3,-1,-1,-1,-1,0,1,-1,-1,-1,-1]])
      assert.throws(()=>decode({...packet,linkMarks}),/Invalid connection/);
  }
});

test('review seeks recover the same armor loss, wound and two distinct impacts',async t=>{
  const w=await basin(t),dir=await mkdtemp(join(tmpdir(),'ng-link-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=join(dir,'links.ngv'), writer=await openReviewWriter(path);
  t.after(()=>writer.abort());
  await writer.capture(w);
  w.step();
  const b=w.population.find(b=>b.springs.length);
  injured(b.springs[0],w.tick);
  await writer.capture(w);
  await writer.finish();
  const review=await openReview(new Blob([await readFile(path)]));
  for (const i of [1,0,1]) {
    const {view}=await review.frame(i), s=view.living.get(b.id).springs[0];
    assert.equal(s.cutTick,i ? w.tick : undefined);
    assert.equal(s.stingAt,i ? .2 : undefined);
    assert.equal(s.frayAt,i ? .4 : undefined);
    if(i) assert.equal(s.coat,.6);
  }
});

test('cutting one side of a triangle leaves two retracting ends on the same cells in live and replay',async t=>{
  const w=await basin(t), dir=await mkdtemp(join(tmpdir(),'ng-sever-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=join(dir,'cuts.ngv'), writer=await openReviewWriter(path);
  t.after(()=>writer.abort());
  const pair=w.population.flatMap(b=>b.springs.map(s=>({b,s}))).find(({b,s})=>{
    const linked=(x,y)=>b.springs.some(r=>r.p1===x && r.p2===y || r.p1===y && r.p2===x);
    return !s.isRigid && b.massPoints.some(p=>linked(p,s.p1)&&linked(p,s.p2)) &&
      Math.hypot(s.p2.pos.x-s.p1.pos.x,s.p2.pos.y-s.p1.pos.y)>s.p1.radius+s.p2.radius+1;
  });
  assert.ok(pair);
  const {b,s}=pair;
  await writer.capture(w);
  s.fray=1;
  s.frayAt=.52;
  w.step();
  assert.ok(!b.springs.includes(s) && b.massPoints.includes(s.p1) && b.massPoints.includes(s.p2));
  const before=recentSevers(w).get(b.id);
  const pose=age=>{
    const strokes=[];
    showSevers(before,b.massPoints,w.tick+age,5,1,(...args)=>strokes.push(args));
    return strokes;
  };
  assert.equal(pose(0).length,6);
  assert.ok(pose(0)[0][3]>pose(12)[0][3]);
  const packet=packView(w).packet;
  assert.deepEqual(unpackDisplay(packet).severedLinks.get(b.id),before);
  assert.throws(()=>unpackDisplay({...packet,severedLinks:[...before,...before]}),/Duplicate severed link/);
  await writer.capture(w);
  for(let i=0;i<HIT_TICKS;i++)w.step();
  assert.ok(!recentSevers(w)?.has(b.id));
  await writer.capture(w);
  await writer.finish();
  const review=await openReview(new Blob([await readFile(path)]));
  for(const i of [1,0,2,1]){
    const {view}=await review.frame(i);
    assert.deepEqual(recentSevers(view)?.get(b.id), i===1?before:undefined);
    assert.equal(linkMatch(view,view.living.get(b.id),'linkSever'),i===1);
  }
});


test('the outer ring finder needs a live loop beyond the shoulders even if arm IDs are permuted',()=>{
  const hub={frameSite:0,pos:{x:0,y:0}};
  const b={massPoints:[hub],springs:[]}, w={rules:183};
  const rim=[];
  for (const [i,r] of [1,3,2,4].entries()) {
    const x=Math.cos(i*Math.PI/2), y=Math.sin(i*Math.PI/2);
    const a={frameSite:16*r+1,pos:{x,y}};
    const p={frameSite:16*r+2,pos:{x:2*x,y:2*y}};
    b.massPoints.push(a,p);
    b.springs.push({p1:hub,p2:a},{p1:a,p2:p});
    rim.push(p);
  }
  const found=()=>linkMatch(w,b,'linkRing');
  for (let i=0; i<4; ++i)
    b.springs.push({p1:b.massPoints[2*i+1],p2:b.massPoints[2*((i+1)%4)+1]});
  assert.equal(found(),false);
  for (let i=0;i<4;i++) b.springs.push({p1:rim[i],p2:rim[(i+1)%4]});
  assert.equal(found(),true);
  // Tidelands #715 lost two inward spokes but retained its entire rim.
  b.springs.splice(0,4);
  assert.equal(found(),true);
  b.springs.pop();
  assert.equal(found(),false);
});
