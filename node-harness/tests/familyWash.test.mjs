import test from 'node:test';
import assert from 'node:assert/strict';
import {familyReport,pairReport,checkFamilyFilm} from '../familyWash.mjs';

function trial() {
  const person=id=>({id,start:10,end:20,alive:3,children:[],seeds:[]});
  const a=person(0),b={...person(7),parent:6,donor:0};
  b.children=[
    {id:9,born:13,release:7,fertilized:9,offspring:[10],alive:false},
    {id:11,born:13,release:9,fertilized:12,offspring:[],alive:true},
    {id:12,born:13,release:null,fertilized:null,offspring:[13],alive:true}
  ];
  b.seeds=[{pending:true}];
  const sites=[{body:0},{body:7},{body:7},{body:0}];
  const row={a:0,b:7,i:5,j:3,age:1,scrubA:.5,scrubB:0};
  const links=[
    {tick:11,row,i:0,j:1,radiusP:3,radiusQ:2},
    {tick:11,row:{a:7,b:0,i:0,j:7,age:1,scrubA:.25,scrubB:0},i:2,j:3,radiusP:2,radiusQ:1},
    {tick:12,row:{...row,scrubA:0,scrubB:.5,age:2},i:0,j:1,radiusP:3,radiusQ:4}
  ];
  const budgets=[0,7].map(id=>({id,opening:10,closing:20,light:19,lost:9,endCapacity:20}));
  return {seed:24,scale:12,rules:166,from:10,to:13,mode:'normal',
    measure:{links,sites,budgets,strikes:[],frames:[{tick:11},{tick:12},{tick:13}]},
    results:[{a,b,first:11,attached:2,ab:0,ba:1}]};
}

test('one parent can pay at two cells, including a grip initiated by the child',()=>{
  const r=trial(), c=trial();
  c.mode='unclean';
  for(const l of c.measure.links) l.row.scrubA=l.row.scrubB=0;
  const {firstWash,reports}=familyReport([r,c]);
  const [parent,child]=reports.normal.people;
  assert.equal(firstWash,11);
  assert.equal(reports.normal.contacts,3);
  assert.equal(reports.normal.linkedTicks,2);
  assert.equal(parent.strokes,2);
  assert.equal(parent.paid,2+16);
  assert.equal(child.paid,9);
  assert.equal(child.retainedLight,10);
  assert.equal(child.reproducing,2);
  assert.equal(child.formedAfter,2);
  assert.equal(child.reproducingAfter,1);
  assert.equal(child.pending,1);
  assert.ok(reports.unclean.sameContacts);
  c.measure.links[0].row.i++;
  assert.equal(familyReport([r,c]).reports.unclean.sameContacts,false);
});

test('reject unrelated subjects, late openings, unmatched snapshots and contaminated controls',()=>{
  const bad=fn=>{const r=trial();fn(r);assert.throws(()=>familyReport([r]))};
  bad(r=>r.results[0].b.donor=null);
  bad(r=>r.results[0].first++);
  bad(r=>r.measure.links.pop());
  bad(r=>r.measure.frames[1].tick++);
  for(const mode of ['unclean','closed','apart'])
    assert.throws(()=>familyReport([trial(),{...trial(),mode}]));
});

test('nonfamily pairs can wash, release and strike the same partner',()=>{
  const r=trial();
  r.results[0].b.donor=null;
  r.measure.strikes=[{tick:13,attacker:7,target:0,thorn:true,attached:false,removed:4,credited:0}];
  const {ids,reports:{normal}}=pairReport([r]);
  assert.deepEqual(ids,[0,7]);
  assert.deepEqual(normal.sent,[0,1]);
  assert.equal(normal.people[1].injuredAfterWashing,true);
  assert.equal(normal.people[0].injuredAfterWashing,false);
  assert.equal(normal.people[1].thornHits,1);
  assert.equal(normal.people[1].removed,4);
  assert.equal(normal.people[1].credited,0);
  assert.throws(()=>familyReport([r]));
  r.measure.strikes[0].tick=11;
  assert.equal(pairReport([r]).reports.normal.people[1].injuredAfterWashing,false);
  for(const patch of [{target:8},{tick:10},{tick:14},{removed:0},{credited:-1}]){
    const invalid=structuredClone(r);
    Object.assign(invalid.measure.strikes[0],patch);
    assert.throws(()=>pairReport([invalid]));
  }
});

test('every pictured link and empty frame agree with the uninterrupted record',()=>{
  const r=trial();
  const film={seed:24,scale:12,rules:166,follow:0,partner:7,originTick:10,frames:4,ticksPerFrame:1,
    samples:[10,11,12,13].map(tick=>({tick,exchange:{links:r.measure.links.filter(l=>l.tick===tick).map(l=>l.row)}}))};
  assert.deepEqual(checkFamilyFilm(r,film),{frames:4,links:3,last:13});
  const control={...film,gripControl:'closed'};
  assert.throws(()=>checkFamilyFilm(r,control));
  assert.deepEqual(checkFamilyFilm({...r,mode:'closed'},control),{frames:4,links:3,last:13});
  assert.throws(()=>checkFamilyFilm({...r,mode:'closed'},film));
  assert.throws(()=>checkFamilyFilm(r,{...film,ticksPerFrame:1.5}));
  film.samples[1].exchange.links.reverse();
  assert.throws(()=>checkFamilyFilm(r,film));
});

test('the camera can follow the second animal while retaining solver order and proving both arrows',()=>{
  const r=trial();
  r.measure.links.forEach((link,i)=>link.row.flow=[3,1,-2][i]);
  const film={seed:24,scale:12,rules:166,follow:7,partner:0,originTick:10,frames:3,ticksPerFrame:1,
    samples:[10,11,12].map((tick,i)=>({tick,exchange:{a:7,b:0,out:[0,1,2][i],back:[0,3,0][i],
      sent:[0,1,3][i],received:[0,3,3][i],links:r.measure.links.filter(l=>l.tick===tick).map(l=>l.row)}}))};
  assert.deepEqual(checkFamilyFilm(r,film),{frames:3,links:3,last:12});
  const sparse={...film,frames:2,ticksPerFrame:2,samples:[film.samples[0],film.samples[2]]};
  assert.deepEqual(checkFamilyFilm(r,sparse),{frames:2,links:1,last:12});
  const missed=structuredClone(sparse);
  missed.samples[1].exchange.received=0;
  assert.throws(()=>checkFamilyFilm(r,missed));
  for(const bad of [{a:0,b:7},{out:3,back:1},{sent:3},{received:1}]){
    const copy=structuredClone(film);
    Object.assign(copy.samples[1].exchange,bad);
    assert.throws(()=>checkFamilyFilm(r,copy));
  }
  assert.throws(()=>checkFamilyFilm(r,{...film,partner:2}));
});

test('the first receipt selects a motor, excluding earlier work and the first wash',()=>{
  const r=trial(), {sites,frames,links}=r.measure;
  Object.assign(sites[0],{body:0,slot:5,kind:'JET',locus:'new',first:11,index:0});
  links[0].row.flow=-1;
  links[0].row.scrubA=links[1].row.scrubA=0;
  links[2].tick=13;
  frames[0].cells=[{site:0,impulse:7}];
  frames[1].cells=[{site:1,impulse:5},{site:0,impulse:2}];
  frames[2].cells=[{site:0,impulse:3}];
  const c=structuredClone(r);
  c.mode='closed';
  c.results[0].ba=0;
  c.measure.links[0].row.flow=0;
  c.measure.frames[1].cells[1].impulse=0;
  const {reports}=familyReport([r,c]);
  const motor={kind:'JET',body:0,cell:6,from:12,to:12,active:1,measured:1,impulse:2};
  assert.deepEqual(reports.normal.openingMotors,[motor]);
  assert.deepEqual(reports.closed.openingMotors,[{...motor,active:0,impulse:0}]);
  c.measure.sites[0].locus='other';
  assert.throws(()=>familyReport([r,c]));
});

test('turning off a different pair keeps the focal washes and rejects overlapping controls',()=>{
  const other={...trial(),control:[4,9],mode:'unclean',affected:2};
  const {reports}=pairReport([trial(),other]);
  assert.equal(reports['other-4-9'].people[0].paid,18);
  assert.equal(reports['other-4-9'].sameContacts,true);
  for(const patch of [{affected:0},{control:[0,4]},{control:[2,7]},{control:[4,4]},{mode:'closed'}])
    assert.throws(()=>pairReport([trial(),{...other,...patch}]));
  const bad=trial();delete bad.measure.strikes;
  assert.throws(()=>pairReport([bad]),/Missing strike/);
});
