import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { makeShapeReader } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { claspPanel, claspKeys, gripLabels, showClaspWatch } from '../../sim-server/public/observatory/claspView.mjs';
import { showClasps, canvasClasps, canvasArmor } from '../../sim-server/public/observatory/claspDraw.mjs';

const link = {a:0,b:1,i:0,j:0,age:3,flow:-.5,forward:1,backward:.75,tension:.18,
  cleanA:.5,cleanB:0,scrubA:.05,scrubB:0,match:.9,conductance:.025};
const line=(label,value) => label+' '+value+'\n';
const read=makeShapeReader();

async function fixture(t,rules=155) {
  const w=await createBasin({rules,seed:1321,scale:1,controller:'adaptive',habitat:'archipelago',gpu:false});
  t.after(()=>w.dispose());
  for (let i=0;i<3;i++) w.step();
  if (rules>=155) {
    w.clasps.push({...link});
    const p=w.living.get(0).massPoints[0];
    p.adhesion=.75;
    p.reactionArmor=.42;
    p.hardening=.6;
  }
  return w;
}

test('both sides of the grip have consistent, independent flow and cleaning records', async t=>{
  const w=await fixture(t);
  const packet=packView(w,0).packet;
  const display=unpackDisplay(packet);
  for (const world of [w,display,unpackRecording(packet)]) {
    const selected=world.living.get(0), other=world.living.get(1);
    const matches=key=>observeLife(world,key);
    assert.equal(matches('clasped').count,2);
    assert.equal(matches('claspBoth').count,2);
    assert.equal(matches('claspReceiving').body,selected);
    assert.equal(matches('claspGiving').body,other);
    assert.equal(matches('claspTip').body,selected);
    assert.equal(matches('claspCleaned').body,selected);
    assert.equal(matches('claspCleaning').body,other);
    assert.equal(matches('claspReturn').body,other);
    assert.equal(matches('hardened').body,selected);
    assert.equal(observeLife(world,'claspTip',null,null,false,'claspGiving').count,0);
    showClasps(world,4,null,()=>{});
    assert.ok(!selected.shape && !other.shape);
    assert.equal(read(selected).massPoints[0].reactionArmor,.42);
    assert.equal(read(other).massPoints[0].reactionArmor,undefined);
    const panel=claspPanel(world,selected,world.development,line,line).html;
    assert.match(panel,/Receiving 0.500/);
    assert.match(panel,/Cleaned by partner 0.500 · active/);
    assert.match(panel,/Sent \/ received 1.00 \/ 0.750/);
    const reverse=claspPanel(world,other,null,line,line).html;
    assert.match(reverse,/Sending 0.500/);
    assert.match(reverse,/Cleaned partner 0.500 · active/);
    assert.match(reverse,/Sent \/ received 0.750 \/ 1.00/);
  }
  assert.equal(display.development.claspSites[0].adhesion,.75);
  w.clasps[0].flow=0;
  assert.equal(packet.clasps[0].flow,-.5);
  w.clasps.length=0;
  w.living.get(0).massPoints[0].reactionArmor=0;
  const after=unpackDisplay(packView(w,0).packet,display);
  assert.equal(after.living.get(0).massPoints[0].reactionArmor,undefined);
  assert.equal(after.clasps,undefined);
  for (const key of claspKeys) assert.equal(observeLife(after,key).count,0,key);
});

test('a cleaning site and a separate receiving pore can share a partner but cannot pool strangers',async t=>{
  const w=await fixture(t);
  const r=w.clasps[0];
  Object.assign(r,{scrubA:0,forward:0});
  const receipt={...link,a:1,b:2,i:1,j:1,scrubA:0,cleanA:0};
  w.clasps.push(receipt);
  assert.equal(observeLife(w,'claspReturn').count,0);
  receipt.b=0;
  assert.equal(observeLife(w,'claspReturn').body.id,1);
  w.clasps.pop();
  assert.equal(observeLife(w,'claspReturn').count,0);
  // The attaching end can also act as cleaner and receiver.
  r.cleanB=.1;
  assert.equal(observeLife(w,'claspReturn').count,1);
  assert.equal(observeLife(w,'claspReturn').body.id,0);
});

test('review frames preserve real endpoints, reversible transfer and armor on backward seeks',async t=>{
  const w=await fixture(t);
  const dir=await mkdtemp(join(tmpdir(),'grip-review-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'test.ngv'), writer=await openReviewWriter(file);
  t.after(()=>writer.abort());
  await writer.capture(w);
  w.clasps.length=0;
  w.living.get(0).massPoints[0].reactionArmor=0;
  w.step();
  await writer.capture(w);
  await writer.finish();
  const film=await openReview(new Blob([await readFile(file)]));
  for (const frame of [0,1,0]) {
    const sample=await film.frame(frame);
    assert.deepEqual(sample.view.clasps,frame===0 ? [link] : undefined);
    const body=sample.view.living.get(0);
    assert.equal(body.shape,null);
    assert.equal(read(body).massPoints[0].reactionArmor,frame===0 ? .42 : undefined);
    const report=await sample.detail(0);
    assert.equal(report.development.claspSites[0].adhesion,.75);
  }
});

test('legacy rules, duplicate endpoints and invalid chemistry cannot invent a grip',async t=>{
  const legacy=await fixture(t,154), old=packView(legacy,0).packet;
  assert.equal(old.detail.development.claspSites,undefined);
  assert.throws(()=>unpackRecording({...old,clasps:[link]}),/clasp/);
  assert.throws(()=>unpackRecording({...old,armorRows:[[0,0,.5]]}),/hardened/);
  const w=await fixture(t), packet=packView(w).packet;
  for (const bad of [{a:1},{a:98765},{j:-1},{i:20.5},{j:999},{tension:2},{forward:-1},{backward:.25},
    {scrubA:.8},{scrubB:-.1},{match:NaN},{conductance:Infinity},{age:0},{age:w.tick+1},{age:1.2}])
    assert.throws(()=>unpackRecording({...packet,clasps:[{...link,...bad}]}),/clasp/);
  for (const clasps of [[],[link,{...link,b:2}],[link,{...link,a:1,b:2}]])
    assert.throws(()=>unpackRecording({...packet,clasps}),/clasp/);
  for (const armorRows of [[],[[0]],[[0,0,-.1]],[[0,0,1.1]],[[0,0,.2,0,.7]],[[999,0,.5]]])
    assert.throws(()=>unpackRecording({...packet,armorRows}),/hardened/);
});

test('watch and pair tags distinguish one-way energy, reversals and simultaneous contacts',()=>{
  const label={},names={};
  const button={dataset:{},querySelector:tag=>tag==='span'?names:label};
  const w={rules:155,clasps:[]};
  showClaspWatch(button,w);
  assert.ok(button.disabled);
  const other={...link,a:1,b:2,age:100,forward:0};
  w.clasps=[other,link];
  showClaspWatch(button,w);
  assert.equal(names.textContent,'#0 & #1');
  assert.equal(label.textContent,'1 grip · Flow reversed');
  assert.deepEqual(gripLabels(w.clasps,1,0),['Sending','Receiving']);
  assert.deepEqual(gripLabels(w.clasps,0,1),['Receiving','Sending']);
  assert.deepEqual(gripLabels([{...link,flow:0}],0,1),['Being cleaned','Cleaning']);
  assert.deepEqual(gripLabels([link,{...link,i:1,j:1,flow:.5}],0,1),['Exchanging','Exchanging']);
  assert.equal(gripLabels(w.clasps,0,2),undefined);
  w.rules=154;
  showClaspWatch(button,w);
  assert.ok(button.hidden);
});

test('cables cross the periodic seam, reverse with actual flow and freeze at the recorded age',()=>{
  const cell=x=>({pos:{x,y:15},radius:4,reactionArmor:.4});
  const body=x=>({massPoints:[cell(x)]});
  const world={width:100,height:30,clasps:[{...link}],living:new Map([[0,body(96)],[1,body(4)]])};
  function mark() {
    const all=[];
    showClasps(world,4,null,(...row)=>all.push(row));
    assert.equal(all.length,1);
    return all[0];
  }
  const first=mark();
  assert.deepEqual(mark(),first);
  assert.equal(first[0],100);
  assert.ok(first[3]<4);
  assert.equal(first[2],Math.PI);
  assert.equal(first[8],false);
  assert.equal(first[9],true);
  world.clasps[0].flow=.25;
  const next=mark();
  assert.equal(next[2],0);
  assert.equal(next[8],true);
  assert.equal(next[9],false);
  const centers=[];
  const ctx={save(){},restore(){},beginPath(){},translate(x,y){centers.push([x,y]);},rotate(){},
    scale(){},moveTo(){},lineTo(){},arc(){},stroke(){},fill(){},globalAlpha:1};
  canvasClasps(ctx,{width:100,height:30,left:0,top:0,right:100,bottom:30},world,4,null);
  assert.deepEqual(centers,[[0,15],[100,15]]);
  canvasArmor(ctx,cell(96),4);
  world.clasps[0].flow=0;
  assert.equal(mark()[7],-1);
});
