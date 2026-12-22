import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { inspectDevelopment } from '../../sim-server/public/observatory/development.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { makeShapeReader } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { claspPanel, claspKeys, gripLabels, showClaspWatch } from '../../sim-server/public/observatory/claspView.mjs';
import { showClasps, canvasClasps, canvasArmor } from '../../sim-server/public/observatory/claspDraw.mjs';

const link = {a:0,b:1,i:0,j:0,age:3,flow:-.5,forward:1,backward:.75,tension:.18,
  cleanA:.5,cleanB:0,scrubA:.05,scrubB:0,match:.9,conductance:.025};
const line=(label,value) => label+' '+value+'\n';
const read=makeShapeReader();

function washPanel(point,series,bite) {
  const a={id:3,massPoints:[{nodeType:2}]}, b={id:8,massPoints:[point]};
  const row={tick:40,a:3,i:0,b:8,j:0,clean:.04,venomRemoved:0,series,bite,
    wash:{dyeBefore:.4,dyeAfter:.36,mucus:0,toxin:0,cost:.08}};
  const w={rules:159,tick:40,surfacePulses:[row],living:new Map([[3,a],[8,b]])};
  const render=body=>claspPanel(w,body,null,line,line).html;
  assert.equal(render(a),render(b));
  return render(a);
}

test('the last wash explains potential work only for cells with a measured gain',()=>{
  // Between washes activity fell. This stroke still improved the cell.
  const series={start:39,first:.8,before:.5,after:.55,paid:.16};
  for(const [point,meaning] of [
    [{nodeType:0},'could drain more energy'],
    [{nodeType:0,thorn:true},'could do more damage'],
    [{nodeType:1},'how much of a loose particle'],
    [{nodeType:2},'could make more energy'],
    [{nodeType:5},'could push harder'],
    [{nodeType:7},'could produce more thrust'],
  ]){
    const html=washPanel(point,series);
    assert.ok(html.includes(meaning));
    assert.match(html,/2 washes · #3 paid 0.160 energy in total/);
    assert.doesNotMatch(html,/bitten cell lost/);
  }
  // A gain since the first wash alone cannot be credited to the last one.
  const unchanged=washPanel({nodeType:2},{...series,first:.1,after:.5});
  assert.doesNotMatch(unchanged,/could make/);
  assert.match(washPanel({nodeType:1},{...series,before:0,after:0}),/still inactive/);
  assert.doesNotMatch(washPanel({nodeType:4},series),/could/);
});

test('wash captions reserve zero and full activity for measured endpoints',()=>{
  // The first stroke on #24486 in Archipelago 1341 would round to 100% on both sides.
  const series={start:40,first:.9998692644549837,before:.9998692644549837,after:1,paid:.08};
  const last=washPanel({nodeType:1},series);
  assert.match(last,/Before wash.*&gt;99.9%.*After wash.*<b>100%<\/b>/);
  assert.match(last,/Dye load 40.00% → 36.00%/);
  const first=washPanel({nodeType:1},{...series,first:0,before:0,after:.00001});
  assert.match(first,/Before wash.*<b>0%<\/b>.*After wash.*&lt;0.1%/);
  assert.doesNotMatch(first,/width:[&<>]/);
});

test('a bite reports the actual loss separately and an old wash has no inferred activity',()=>{
  const fang={nodeType:0},bite={tick:40,washed:39,removed:7};
  const html=washPanel(fang,{start:40,first:.5,before:.5,after:.55,paid:.08},bite);
  assert.match(html,/tick 40 this fang bit the cell that washed it at tick 39/);
  assert.match(html,/bitten cell lost 7.00 energy/);
  assert.equal(html.match(/0.080 energy/g)?.length,1);
  const legacy=washPanel(fang,undefined,bite);
  assert.match(legacy,/bitten cell lost 7.00 energy/);
  assert.doesNotMatch(legacy,/activity|white arc|could drain/);
});

test('both inspectors report the original wash and later puncture, even if cleaning continued',()=>{
  const thorn={nodeType:0,thorn:true},hit={tick:39,washed:37,removed:7,thorn:true};
  const html=washPanel(thorn,{start:37,first:.5,before:.6,after:.65,paid:.32},hit);
  assert.match(html,/tick 39 this thorn pierced the cell that washed it at tick 37/);
  assert.match(html,/The cleaner lost 7.00 energy/);
  assert.match(html,/4 washes · #3 paid 0.320 energy in total/);
  assert.doesNotMatch(html,/could do more damage|bitten|gain|fang|credited/i);
});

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
    assert.match(panel,/Load washed off this cell 0.500 · active/);
    assert.match(panel,/Sent \/ received 1.00 \/ 0.750/);
    const reverse=claspPanel(world,other,null,line,line).html;
    assert.match(reverse,/Sending 0.500/);
    assert.match(reverse,/Load washed off partner 0.500 · active/);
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

async function crossedSites(t) {
  const w=await fixture(t,159);
  const b=w.population.find(x=>x.id>2 && x.massPoints.length>=2);
  const cells=b.massPoints.slice(0,2), [p,q]=cells;
  const plan=cells.map(p=>b.blueprintPoints.find(x=>x.policyLocus===p.policyOrigin));
  // The inherited positions are deliberately out of live cell order.
  for(const [i,site] of plan.entries()){
    site.policyLocus='locus/0/'+i;
    cells[i].policyOrigin=site.policyLocus;
    site.cleaning=cells[i].cleaning=.7;
    site.permeability=cells[i].permeability=.3;
  }
  b.parentBodyId=0;
  b.pollenParentId=1;
  b.alleleSource={frame:1,loci:[plan[0].policyLocus]};
  b.massPoints[0]=q;
  b.massPoints[1]=p;
  w.clasps.length=0;
  w.clasps.push({...link,a:b.id,b:1,i:1,forward:0,backward:0,flow:0,cleanA:0,scrubA:0,cleanB:.5,scrubB:.05},
    {...link,a:0,b:b.id,j:0,cleanA:0,scrubA:0});
  return {w,b,p,q,plan};
}

test('active surface plans follow the actual locus through a pollen frame, imports and reordered cells',async t=>{
  const {w,b,p,plan}=await crossedSites(t);
  const render=(world,body,d)=>claspPanel(world,body,d,line,line).html;
  for(const frame of [1,0]){
    b.alleleSource.frame=frame;
    const d=inspectDevelopment(b,w.rules,w.fluid);
    const packet=packView(w,b.id).packet;
    for(const world of [w,unpackDisplay(packet),unpackRecording(packet)]){
      const selected=world.living.get(b.id);
      const html=render(world,selected,world===w?d:world.development);
      assert.ok(html.includes('Cell 2 plan '+(frame?'Seed parent #0':'Pollen parent #1')));
      assert.ok(html.includes('Cell 1 plan '+(frame?'Pollen parent #1':'Seed parent #0')));
      assert.equal((html.match(/ plan /g)??[]).length,2);
    }
  }
  b.pollenParentId=null;
  delete b.alleleSource;
  const direct=()=>inspectDevelopment(b,w.rules,w.fluid);
  w.clasps[1].flow=0;
  assert.doesNotMatch(render(w,b,direct()),/Cell 1 plan/);
  w.surfacePulses=[{tick:w.tick,a:b.id,b:1,i:1,j:0,clean:.05,wash:{cost:.2,dyeBefore:.1,dyeAfter:.05}}];
  const html=render(w,b,direct());
  assert.equal(html.match(/Cell 2 plan Parent #0/g)?.length,1);
  assert.ok(html.indexOf('Cell 2 plan')<html.indexOf('Grip flow'));
  w.clasps.length=0;
  assert.match(render(w,b,direct()),/Cell 2 plan Parent #0/);
  p.cleaning=p.permeability=plan[0].cleaning=plan[0].permeability=0;
  Object.assign(w.surfacePulses[0],{a:1,b:b.id,i:0,j:1});
  assert.match(render(w,b,direct()),/Cell 2 plan Parent #0/);
  p.policyOrigin='dev/1/1/1';
  assert.doesNotMatch(render(w,b,direct()),/Cell 2 plan/);
});

test('missing, ambiguous, novel and stale sites cannot acquire a plan label',async t=>{
  const {w,b,p,q,plan}=await crossedSites(t);
  const inspect=()=>inspectDevelopment(b,w.rules,w.fluid);
  const render=(d=inspect())=>claspPanel(w,b,d,line,line).html;
  const old=inspect();
  assert.match(render(old),/Cell 2 plan/);
  for(const bad of [undefined,{frame:2,loci:[]},{frame:0,loci:['locus/0/9']},{frame:0,loci:null}]){
    b.alleleSource=bad;
    assert.doesNotMatch(render(),/ plan /);
  }
  b.alleleSource={frame:1,loci:[]};
  p.policyOrigin=plan[0].policyLocus='locus/'+b.id+'/0';
  assert.doesNotMatch(render(),/Cell 2 plan/);
  p.policyOrigin=plan[0].policyLocus='locus/2/0';
  assert.doesNotMatch(render(),/Cell 2 plan/);
  p.policyOrigin=q.policyOrigin;
  assert.doesNotMatch(render(),/ plan /);
  p.policyOrigin='locus/0/0';
  plan[0].policyLocus=plan[1].policyLocus;
  assert.doesNotMatch(render(),/ plan /);
  plan[0].policyLocus=p.policyOrigin;
  p.cleaning=.1;
  assert.doesNotMatch(render(),/Cell 2 plan/);
  const d=inspect();
  delete d.claspSources;
  assert.doesNotMatch(render(d),/ plan /);
  const view=unpackDisplay(packView(w,b.id).packet);
  const selected=view.living.get(b.id);
  assert.match(claspPanel(view,selected,view.development,line,line).html,/Cell 1 plan/);
  assert.doesNotMatch(claspPanel(view,selected,old,line,line).html,/ plan /);
  view.selectedId=1;
  assert.doesNotMatch(claspPanel(view,selected,view.development,line,line).html,/ plan /);
  old.claspSources.tick++;
  assert.doesNotMatch(render(old),/ plan /);
  old.claspSources.tick--;
  b.absoluteAgeTicks++;
  assert.doesNotMatch(render(old),/ plan /);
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
