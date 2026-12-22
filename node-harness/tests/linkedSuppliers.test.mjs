import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { claspPanel, claspChoices } from '../../sim-server/public/observatory/claspView.mjs';
import { currentPartnerPair, gripNetwork } from '../../sim-server/public/observatory/gripNetwork.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';

const key='claspLinked';
const row=(a,b,flow,i=0,j=0)=>({a,b,i,j,flow,age:1,forward:Math.max(flow,0),backward:Math.max(-flow,0),
  tension:.1,match:.8,conductance:.04,cleanA:0,cleanB:0,scrubA:0,scrubB:0});
const reverse=({a,b,i,j,flow})=>row(b,a,-flow,j,i);
const graph=(rows,id)=>gripNetwork(rows,id,23707,null,n=>n.toFixed(3));
function fixture(clasps) {
  const population=[...new Set(clasps.flatMap(r=>[r.a,r.b]))].map(id=>({id,observation:{regionId:1}}));
  return {rules:168,clasps,population,living:new Map(population.map(b=>[b.id,b]))};
}

test('24× Archipelago 1341 at tick 23,707 retains directions regardless of the initiating cell',()=>{
  // Actual positive payments. Payment logs identify the sender, not the initiator.
  const rows=[row(47819,47618,.25226658136447383,1,8),row(45207,46266,.31137684385357167,8,5),
    row(45207,47819,.255955615228583,4,4),row(45207,47618,1.2289318091810342,5,2)];
  assert.equal(new Map(claspChoices).get(key),'Receiving from two linked suppliers now');
  const panel=graph(rows,47618);
  assert.match(panel,/Between partners.*data-grip-between="45207-47819" data-owner="47618"/);
  assert.match(panel,/Watch #45207 with #47819, 1 grip. This tick #45207 sent 0.256 energy/);
  assert.match(panel,/Both supply #47618/);
  assert.doesNotMatch(panel,/#46266/);
  for (let mask=0;mask<16;mask++) {
    const sample=rows.map((r,i)=>mask & (1<<i)?reverse(r):r).reverse();
    const w=fixture(sample);
    const result=observeLife(w,'claspReceiving',1,null,false,key);
    assert.equal(result.count,1);
    assert.equal(result.body.id,47618);
    assert.equal(graph(sample,47618),panel);
  }
});

test('the chain at 19,900, a wash-only grip and two payments by the same supplier do not qualify',()=>{
  const rows=[row(30543,32784,.195,5,2),row(32784,37689,.203,6,1),row(32784,37689,.230,5,2)];
  const w=fixture(rows);
  assert.equal(observeLife(w,'claspDifferent').body.id,32784);
  assert.equal(observeLife(w,key).count,0);
  assert.doesNotMatch(graph(rows,32784),/Between partners/);
  rows[2]=row(37689,32784,.230,2,5); // Give the middle body two suppliers.
  const extra={...row(30543,37689,0,0,0),age:5,forward:.23,backward:.5};
  rows.push(extra);
  assert.match(graph(rows,32784),/Between partners.*gn-idle">Attached/);
  assert.equal(observeLife(w,key).count,0);
  extra.scrubB=extra.cleanB=.01;
  assert.match(graph(rows,32784),/Between partners.*washed #37689/);
  assert.equal(observeLife(w,key).count,0);
  extra.flow=.02;
  assert.equal(observeLife(w,key).count,2);
  w.rules=154;
  assert.equal(observeLife(w,key).count,0);
});

test('equal opposing payments, separate washes, several distinct links and ID zero',()=>{
  const rows=[row(0,7,.2),row(7,0,.2),row(4,7,.2),row(7,4,.2),
    {...row(4,0,.3),scrubA:.1},{...row(0,4,.3),scrubA:.1},row(7,1,.5),row(1,4,.5)];
  const w=fixture(rows);
  assert.equal(observeLife(w,key).count,3);
  const html=graph(rows,7);
  const links=html.slice(html.indexOf('Between partners'));
  assert.match(links,/data-grip-between="0-4".*#0 sent 0.300 energy, received 0.300 energy, washed #4 \(0.1 load removed from #4\), was washed by #4/);
  assert.match(links,/gn-wire grip-received gn-in/);
  assert.equal(links.match(/data-grip-between=/g).length,2);
  assert.equal(links.match(/<span>Both supply #7/g).length,1);
  assert.equal(graph(rows.slice().reverse(),7),html);
  assert.deepEqual(currentPartnerPair(w,7,'0-4'),[0,4]);
  assert.deepEqual(currentPartnerPair(w,0,'4-7'),[4,7]);
});

test('a click rechecks all attachments and living IDs without replacing either partner',()=>{
  const rows=[row(0,2,.1),row(1,2,.2),row(0,1,.3)];
  const w=fixture(rows);
  const clicked=()=>currentPartnerPair(w,2,'0-1');
  assert.deepEqual(clicked(),[0,1]);
  for (const [i,r] of rows.entries()) {
    w.clasps=rows.with(i,row(r.a,3,.33));
    assert.equal(clicked(),undefined);
  }
  w.clasps=rows.map(reverse);
  assert.deepEqual(clicked(),[0,1]);
  assert.equal(currentPartnerPair(w,0,'0-1'),undefined);
  assert.equal(currentPartnerPair(w,2,'1-1'),undefined);
  w.living.delete(2);
  assert.equal(clicked(),undefined);
});

test('finder indexes the roster once and never requests geometry',()=>{
  const w=fixture([row(0,2,.1),row(1,2,.2),row(0,1,.3)]);
  for (let id=3;id<2000;id++) w.population.push({id,observation:{}});
  for (const b of w.population) Object.defineProperty(b,'massPoints',{get(){assert.fail('mesh expanded');}});
  const {clasps}=w;
  let passes=0;
  Object.defineProperty(w,'clasps',{get(){passes++;return clasps;}});
  assert.equal(observeLife(w,key,null,null,false,'claspReceiving').count,1);
  assert.equal(passes,1);
});

test('the selected tree includes unselected partner links in the live packet and through backward NGV seeks',async t=>{
  const w=await createBasin({rules:155,seed:1321,scale:1,controller:'adaptive',habitat:'archipelago',gpu:false});
  t.after(()=>w.dispose());
  const dir=await mkdtemp(join(tmpdir(),'grip-network-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'links.ngv'), writer=await openReviewWriter(file);
  t.after(()=>writer.abort());
  w.step();
  const [a,b,c]=w.population.filter(x=>x.massPoints.length>1).map(x=>x.id).sort((x,y)=>x-y);
  const supply=[row(a,c,.1),row(c,b,-.2,1,0)], edge=row(b,a,-.25,1,1);
  const check=(world,linked)=>{
    const result=observeLife(world,key);
    assert.equal(result.count,linked?1:0);
    if(linked)assert.equal(result.body.id,c);
    const line=()=>'',body=world.living.get(c);
    const html=claspPanel(world,body,null,line,line).html;
    assert.equal(html.includes('data-grip-between="'+a+'-'+b+'"'),linked);
    if(world.buffers)for(const id of [a,b])assert.ok(!world.living.get(id).shape);
  };
  for (const linked of [true,false]) {
    w.clasps.splice(0,w.clasps.length,...supply);
    if (linked) w.clasps.push(edge);
    check(w,linked);
    check(unpackDisplay(packView(w,c).packet),linked);
    await writer.capture(w);
    w.clasps.length=0;
    if(linked)w.step();
  }
  await writer.finish();
  const film=await openReview(new Blob([await readFile(file)]));
  for (const i of [1,0,1,0]) check((await film.frame(i)).view,i===0);
});
