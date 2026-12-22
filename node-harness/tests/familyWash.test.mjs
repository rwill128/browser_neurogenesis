import test from 'node:test';
import assert from 'node:assert/strict';
import {familyReport,checkFamilyFilm} from '../familyWash.mjs';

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
    measure:{links,sites,budgets,frames:[{tick:11},{tick:12},{tick:13}]},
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
