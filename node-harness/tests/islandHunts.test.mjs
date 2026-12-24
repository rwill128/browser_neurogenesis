import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gzipSync} from 'node:zlib';
import {at,coast,counts,family,journeys,readHunt} from '../../scripts/report-island-hunts.mjs';

const place=i=>[1,0,2,0][i]??0;
const pos=(t,i,z=0,prey=0)=>({t,i,z,prey,x:10*i,y:0,food:0,light:2,energy:20});
const bite=(t,victim,i=2)=>({t,victim,i,amount:3});
const child=(at,i=2,born=at,origin=null)=>({id:500+born,at,i,born,origin});
function run(path,overrides={}){
  const focal={born:0,id:1,last:99,path,bites:[],children:[],...overrides};
  const resident={born:0,id:2,last:99,path:[pos(0,2)]};
  const companion={born:0,id:3,last:99,path:[pos(0,1),pos(60,2)]};
  const lives=new Map([[1,focal],[2,resident],[3,companion]]);
  return journeys({lives,rows:[focal],map:{n:4,sx:10,sy:10}},place);
}
const trip=[pos(0,0),pos(30,1,Math.fround(.82),3),pos(60,2)];

test('a continuous stay, deep passage, local meal and later offspring give one journey',()=>{
  const [t]=run(trip,{bites:[bite(20,3,0),bite(65,2),bite(66,2)],children:[child(66)]});
  assert.equal(t.outcome,'cross');
  assert.deepEqual([t.previousStay,t.longest,t.stay],[30,30,40]);
  assert.equal(t.sustained,true);
  assert.equal(t.before,3);
  assert.equal(t.atSource,3);
  assert.equal(t.majority,true);
  assert.deepEqual([t.earned,t.victims,t.newVictims,t.residentVictims],[6,1,1,1]);
  assert.deepEqual(t.bredAfterResident,[child(66)]);
});

test('arrival-tick draw, previous victims and accompanying prey are distinct from new local prey',()=>{
  const [t]=run(trip,{bites:[bite(60,2),bite(62,2),bite(63,3)],children:[child(62),child(64)]});
  assert.equal(t.meal,62);
  assert.deepEqual([t.victims,t.newVictims,t.residentVictims],[2,1,0]);
  assert.deepEqual(t.bred,[child(64)]);
  assert.deepEqual(t.bredAfterResident,[]);
});

test('seed parent must contribute after eating locally, but germination can follow death',()=>{
  const [t]=run(trip,{last:80,death:81,bites:[bite(67,2)],children:[
    child(20,2,93,2),child(66,2,90,2),child(67),child(71,0),child(70,2,87,0),child(70,2,94,2)
  ]});
  assert.deepEqual(t.bred,[child(70,2,94,2)]);
  assert.deepEqual(t.laterBirths,t.bred);
});

test('a second stay cannot complete the first, or turn a same-bank return into a crossing',()=>{
  const ts=run([...trip,pos(70,1,1),pos(75,2)],{bites:[bite(79,2)],children:[child(80)]});
  assert.equal(ts.length,2);
  assert.equal(ts[0].outcome,'cross');
  assert.equal(ts[0].earned,0);
  assert.deepEqual(ts[0].laterBirths,[child(80)]);
  assert.equal(ts[1].outcome,'return');
  assert.deepEqual(ts[1].bred,[child(80)]);
  assert.equal(counts(ts).different,1);
});

test('split deep intervals, birth at sea, death at sea and an unfinished trip',()=>{
  const ts=run([pos(0,1,1),pos(30,0),pos(60,1,1),pos(75,1,.6),pos(80,1,1),pos(95,2),pos(99,1,1)]);
  assert.equal(ts.length,2);
  assert.deepEqual([ts[0].longest,ts[0].deepTicks,ts[0].sustained],[15,30,false]);
  assert.equal(ts[1].outcome,'open');
  assert.equal(run(trip.slice(0,2),{death:100})[0].outcome,'died');
  assert.equal(run([pos(0,0),pos(30,2)])[0].deep,undefined);
});

test('shore buffer and distances wrap across the world seam',()=>{
  const m={n:6,sx:10,sy:10,sites:Array.from({length:36},()=>[0,0])};
  m.sites[0][1]=1;
  m.sites[3][1]=-2;
  const shore=coast(m,10);
  assert.deepEqual([shore(5),shore(30),shore(2),shore(7)],[1,1,-2,0]);
  assert.equal(run([pos(0,0),{...pos(30,2),x:39}])[0].distance,1);
});

test('a shared grandchild is counted once, including the pollen branch',()=>{
  const adult={path:[pos(90,2,0,1)],children:[{id:4}],bites:[]};
  const lives=new Map([
    [1,{...adult,children:[{id:2},{id:3}],bites:[bite(80,4),bite(82,4),bite(83,6)]}],
    [2,{...adult,death:91}],
    [3,{...adult,children:[{id:4,role:'pollen'},{id:5,role:'pollen'}]}],
    [4,{...adult,children:[]}],
    [5,{...adult,path:[pos(90,1)],children:[]}]
  ]);
  const rows=family({lives},1,2,place);
  assert.deepEqual(rows.map(r=>r.id),[1,2,3,4,5]);
  assert.deepEqual(rows.filter(r=>r.livingHere).map(r=>r.id),[1,3,4]);
  assert.equal(rows[0].preyShare,1/3);
  assert.deepEqual(rows[0].victims.map(v=>[v.victim,v.withinFamily,v.energy]),[[4,true,6],[6,false,3]]);
});

test('read compressed events and credit delayed offspring to both contributors at the right ticks',t=>{
  const dir=mkdtempSync(join(tmpdir(),'island-hunts-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const map={n:4,sx:10,sy:10,sites:[]};
  const start={seed:1,rules:199,scale:4,map,pop:2,births:0,deaths:0,tick:20,prey:3,events:[
    ['born',0,1,null,null,0,null,0,''],['at',0,1,0,0,0,0,20,0],
    ['born',0,2,null,null,0,null,0,''],['at',0,2,0,0,0,0,20,0],
    ['bite',2,1,2,3,0,0],['at',2,1,0,0,0,0,23,3]
  ]};
  const journey=[8,1,1,10,1,1,3,4,12,1,1,1,30,2,2];
  const end={...start,map:null,pop:1,births:1,deaths:2,tick:30,events:[
    ['death',25,1,'energy_depleted',0,3],['death',25,2,'energy_depleted',0,0],
    ['born',30,3,1,2,1,journey,0,''],['at',30,3,0,0,2,2,20,0]
  ]};
  const write=r=>writeFileSync(join(dir,r.tick+'.json.gz'),gzipSync(JSON.stringify(r)));
  write(start);write(end);
  const {lives}=readHunt(dir);
  assert.equal(lives.get(1).children[0].at,10);
  assert.equal(lives.get(2).children[0].at,8);
  assert.equal(at(lives.get(1),24).prey,3);
  assert.equal(at(lives.get(1),25),null);
  assert.equal(readHunt(dir,20).rows.length,2);
  write({...end,prey:4});
  assert.throws(()=>readHunt(dir));
});
