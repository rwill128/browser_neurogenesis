import test from 'node:test';
import assert from 'node:assert/strict';
import { regionalForms } from '../../sim-server/public/observatory/regionalForms.mjs';
import { RecordedBody } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { pointColor } from '../../sim-server/public/observatory/tissues.mjs';

function body(id, regionId, count=1) {
  const massPoints = Array.from({length:count}, (_,i) =>
    ({nodeType:1, pos:{x:12+i*5, y:20}, radius:1}));
  return {id, observation:{regionId}, massPoints, springs:[],
    getAveragePosition:()=>({x:12+(count-1)*2.5,y:20})};
}

function frame(population) {
  const areas = Array.from({length:4}, (_,id) => ({id, name:'Bay '+(id+1), population:999}));
  return {population, seed:1355, tick:9772, rules:161, regions:{areas}, width:100, height:100};
}

test('current residents determine rank and medians, while pinned regions keep their order across extinction', () => {
  const w=frame([body(11,3),body(12,3,5),body(13,3,2),body(14,2,11),body(15,2,4),body(16,0),body(17,0,3)]);
  const p=regionalForms(w,{size:2});
  assert.deepEqual(p.areas.map(a=>[a.id,a.count,a.median]),[[3,3,2],[0,2,2],[2,2,7.5]]);
  assert.deepEqual(p.regions.map(a=>a.id),[3,0]);
  assert.equal(p.total,3);
  assert.equal(p.population,7);
  assert.equal(p.pages,2);
  assert.equal(p.width,22);
  assert.equal(p.height,2);
  const last=regionalForms(w,{size:2,page:18});
  assert.equal(last.page,1);
  assert.equal(last.regions[0].id,2);
  assert.equal(last.width,52);
  const earlier=structuredClone(p);
  w.population[0].observation.regionId=1;
  w.population[0].massPoints[0].radius=3;
  w.tick++;
  const next=regionalForms(w,{ids:[1,0,1,3,92]});
  assert.deepEqual(next.regions.map(a=>[a.id,a.count]),[[1,1],[0,2],[3,2]]);
  assert.equal(next.areas.length,4);
  assert.deepEqual(p,earlier);
  w.population=[];
  const empty=regionalForms(w,{page:2});
  assert.equal(empty.pages,0);
  assert.equal(empty.page,0);
  assert.equal(empty.width,0);
  assert.deepEqual(empty.regions,[]);
  assert.deepEqual(regionalForms(w,{ids:[0]}).regions,[{id:0,name:'Bay 1',count:0,median:null,samples:[]}]);
  assert.throws(()=>regionalForms(w,{size:0}),RangeError);
});

test('eight distinct priorities stay stable under reordering, time, size and other regions', () => {
  const w=frame(Array.from({length:300},(_,i)=>body(i,1,1+i%10)));
  const sample=salt=>regionalForms(w,{ids:[1],salt}).regions[0].samples.map(b=>b.id);
  const original=sample(0);
  assert.equal(original.length,8);
  assert.equal(new Set(original).size,8);
  assert.equal(regionalForms(w).regions[0].median,5.5);
  w.population.reverse();
  w.tick+=100;
  for(const b of w.population){b.massPoints.length=1;b.massPoints[0].nodeType=2}
  w.population.push(body(301,3,3));
  assert.deepEqual(sample(0),original);
  assert.notDeepEqual(sample(1),original);
  assert.deepEqual(sample(1),sample(1));
  w.population=w.population.filter(b=>b.id!==original[0]);
  assert.deepEqual(sample(0).filter(id=>original.includes(id)),original.slice(1));
});

test('the camera wraps as one body and a live spring follows actual endpoints, including at a seam', () => {
  const b=body(0,2,3), w=frame([b]);
  const [p,q,r]=b.massPoints;
  Object.assign(p,{pos:{x:-4,y:99},radius:2,nodeType:0,thorn:true,venomStock:.6});
  Object.assign(q,{pos:{x:0,y:102},nodeType:0,thorn:false});
  Object.assign(r,{pos:{x:1,y:102},nodeType:1,thorn:true});
  b.springs=[{p1:r,p2:p},{p1:q,p2:r},{p1:p,p2:q,detached:true}];
  b.getAveragePosition=()=>({x:-1,y:101});
  const s=regionalForms(w).regions[0].samples[0];
  assert.deepEqual([s.x,s.y,s.width,s.height],[99,1,8,6]);
  assert.deepEqual(s.links,[[2,0],[1,2]]);
  assert.deepEqual(s.points.map(c=>[c.x,c.y,c.radius,c.role,c.thorn,c.name]),
    [[-2,-1,2,0,true,'Thorn'],[2,2,1,0,false,'Fang'],[3,2,1,1,false,'Mouth']]);
  assert.deepEqual(s.points.map(c=>c.color),[p,q,r].map(pointColor));
  w.rules=85;
  assert.equal(regionalForms(w).regions[0].samples[0].x,-1);
});

test('sampling a movie keeps off-page geometry cold and copies scratch-backed links and weapon state', () => {
  const first=new RecordedBody(7,{points:Float32Array.from([0,0,0,0,0,0, 5,8,2,0,0,0, 9,8,1,4,0,0]),
    links:Uint32Array.from([0,0,1,0])},6,2);
  first.weaponState=[0,0,.1,true,.3,.2,0];
  Object.assign(first,{cellCount:2,springCount:1});
  first.observation.regionId=1;
  const second=new RecordedBody(9,{points:Float32Array.from([7,2,3,0,0,0]),links:new Uint32Array()},0,0);
  second.cellCount=1;
  second.observation.regionId=2;
  const hidden=new RecordedBody(10,{get points(){throw Error('off page')}},0,0);
  hidden.cellCount=6;
  hidden.observation.regionId=0;
  const w=frame([first,second,hidden]);
  const p=regionalForms(w,{ids:[1,2,0],size:2});
  assert.deepEqual(p.areas.map(a=>a.median),[6,2,1]);
  assert.deepEqual(w.population.map(b=>b.shape),[null,null,null]);
  first.source.points.fill(0);
  first.source.links.fill(0);
  const [a,b]=p.regions.map(r=>r.samples[0]);
  assert.equal(a.points[0].name,'Thorn');
  assert.equal(a.points[1].name,'Mouth');
  assert.equal(b.points[0].name,'Fang');
  assert.deepEqual(a.links,[[1,0]]);
  assert.equal(a.width,7);
  assert.equal(b.width,6);
});

test('the same packet yields equal live and recorded plates, independent of later buffer reuse', async t => {
  const w=await createBasin({seed:1321,scale:2,rules:161,habitat:'archipelago',controller:'adaptive',gpu:false});
  t.after(()=>w.dispose());
  const first=packView(w).packet;
  const live=unpackDisplay(first), movie=unpackRecording(structuredClone(first));
  const p=regionalForms(live),saved=structuredClone(p);
  assert.equal(p.seed,w.seed);
  assert.equal(p.tick,w.tick);
  assert.deepEqual(p,regionalForms(movie));
  assert.deepEqual(p.areas,regionalForms(w).areas);
  assert.equal(p.population,w.population.length);
  assert.ok(movie.population.every(b=>b.shape===null));
  w.step();
  const next=unpackDisplay(packView(w,null,live.buffers).packet,live);
  assert.equal(regionalForms(next).tick,w.tick);
  assert.deepEqual(p,saved);
  assert.deepEqual(regionalForms(movie),saved);
});
