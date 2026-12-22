import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createBasin, nodeNames } from '../../sim-server/public/observatory/world.mjs';
import { Spring } from '../../sim-server/public/full-sim/js/classes/Spring.js';
import { compactOrigin } from '../../sim-server/public/full-sim/js/engine/materialIdentity.mjs';
import { filterGroups, observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { inspectSites, sitePanel, siteMarks, sitePlot } from '../../sim-server/public/observatory/growthSites.mjs';
import { bodyComparison } from '../../sim-server/public/observatory/development.mjs';
import { tipSpring, readTipEdges, checkTipDetail } from '../../sim-server/public/observatory/tipSupportView.mjs';
import { applyViewDetail, inspectView, packView, unpackDisplay, unpackRecording }
  from '../../sim-server/public/observatory/viewPacket.mjs';
import { openReviewWriter, reviewDescription } from '../../scripts/review-writer.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';

const key = 'tipSupport';
const find = world => observeLife(world,key);
function origin(id,root,side) {
  const a = root.policyOrigin+'.'+root.nodeType, b = side.policyOrigin+'.'+side.nodeType;
  return 'dev/'+id+'/0/0/0/tip/1/'+a.length+'_'+a+'/'+b.length+'_'+b;
}
function mesh(compact=false) {
  const site={id:'site-12-1',closingReach:8.2};
  const [root,side,tip,next] = [2,1,6,7].map((nodeType,i)=>({
    pos:{x:8*i,y:0},radius:1,nodeType,policyOrigin:'locus/12/'+i,
  }));
  const record=origin(site.id,root,side);
  tip.policyOrigin=compact ? compactOrigin(tip,root,side,record) : record;
  const spoke={p1:side,p2:root}, stem={p1:root,p2:tip};
  const link={p1:side,p2:tip,closingSite:site.id,restLength:8};
  const bud={p1:tip,p2:next};
  const body={id:65,massPoints:[root,side,tip,next],springs:[spoke,stem,link,bud],
    growthGenome:{growthProgram:[{op:'GROW',site}]},
    growthProgramState:{siteUses:new Map([[site.id,2]])}};
  return {body,site,root,side,tip,next,link,bud};
}

test('a paid spring survives root loss and reindexing, without mistaking a later bud for the stem',()=>{
  for (const compact of [false,true]) {
    const {body,root,side,tip,next,link,bud}=mesh(compact);
    const [row]=inspectSites(body);
    assert.equal(row.closingReach,8.2);
    assert.deepEqual(row.supports,[[2,2,1,0,8]]);
    assert.match(sitePanel([row],row.key,body),/Eye 3 ↔ Mouth 2.*Root · Chloroplast 1/s);
    const lines=[];
    const trace=pin=>siteMarks({},body,pin,()=>{},(...line)=>lines.push(line));
    trace(row.key+'/2');
    assert.equal(lines.length,0);
    trace(row.key+'/1');
    assert.deepEqual(lines,[[14.75,0,9.25,0,'#66ebcb']]);
    root.detached=true;
    body.massPoints=[side,tip,next];
    body.springs=[link,bud];
    const [after]=inspectSites(body);
    assert.deepEqual(after.supports,[[0,1,0,null,8]]);
    assert.match(sitePanel([after],row.key,body),/Eye 2 ↔ Mouth 1.*Original root gone/s);
    body.springs[0]={p1:side,p2:tip,restLength:8};
    assert.equal(inspectSites(body)[0].supports,undefined);
    trace(row.key);
    assert.equal(lines.length,1);
  }
});

test('reach alone, untraceable material, detached endpoints and duplicate sites never count',()=>{
  const {body,site,tip,link}=mesh();
  for (const reach of [0,3.999]) {
    site.closingReach=reach;
    assert.equal(tipSpring(body,link),false);
    const [row]=inspectSites(body);
    assert.equal(row.closingReach,reach);
    assert.match(sitePanel([row],null,body),/inactive below 4/);
  }
  site.closingReach=8;
  assert.equal(tipSpring(body,link),true);
  body.maturation={active:{point:tip}};
  assert.equal(tipSpring(body,link),false);
  body.maturation=null;
  link.p1.detached=true;
  assert.equal(tipSpring(body,link),false);
  link.p1.detached=false;
  body.growthGenome.growthProgram.push({op:'GROW',site:{...site}});
  assert.equal(tipSpring(body,link),false);
  body.growthGenome.growthProgram.pop();
  tip.policyOrigin='dev/site-12-10/0/0/0/tip/1/'+tip.policyOrigin;
  assert.equal(tipSpring(body,link),false);
  const dormant={growthGenome:{growthProgram:[{op:'GROW',site}]},massPoints:[]};
  assert.match(sitePanel(inspectSites(dormant),null,dormant),/Tip reach · 8.00 units/);
  delete site.closingReach;
  assert.equal(sitePanel(inspectSites(dormant),null,dormant),'');
});

test('a compacted triangle carries the surviving edge, with no stale connection to its root',()=>{
  const {body,site,side,tip,next,link,bud}=mesh();
  const view={rules:161}, original=inspectSites(body);
  body.tipEdges=readTipEdges([1,2,site.id],[2,1,1,0,0,2,1,2,2,3],2,4,4);
  checkTipDetail(view,body,original);
  body.massPoints=[side,tip,next];
  body.springs=[link,bud];
  body.tipEdges=readTipEdges([1,0,site.id],[0,1,1,2],0,3,2);
  checkTipDetail(view,body,inspectSites(body));
  assert.throws(()=>checkTipDetail(view,body,original),/Invalid tip support/);
  for(const links of [[0,1,1,1],[0,1,0,1],[0,1,0,2,1,2,2,1,3,1]]) {
    assert.throws(()=>readTipEdges([1,0,site.id],links,0,4,links.length/2),/Invalid tip support/);
  }
});

test('a repeated site has one exact reach in a body, with distinct values allowed at other sites',()=>{
  const read=(second,reaches)=>readTipEdges([0,0,'site-1-0',1,second],[0,1,0,2],0,3,2,reaches);
  assert.throws(()=>read('site-1-0',[4,9]),/Invalid tip support/);
  assert.equal(read('site-1-0',[4,4]).get(1).reach,4);
  const edges=read('site-1-1',[4,9]);
  assert.equal(edges.get(0).reach,4);
  assert.equal(edges.get(1).reach,9);
});

test('growth labels distinguish thorns from fangs and the mint key only counts the pinned build',()=>{
  const {body,tip}=mesh();
  Object.assign(tip,{nodeType:0,thorn:true,venomStock:.1});
  const [row]=inspectSites(body);
  const html=sitePanel([row],row.key,body);
  assert.match(html,/background:#cb80ff[^>]*><\/i>Thorn/);
  assert.match(html,/Thorn 3 ↔ Mouth 2/);
  assert.doesNotMatch(html,/Fang/);
  const fields={span:{},strong:{},i:{style:{},parentElement:{}},small:{}};
  const plot=sitePlot({querySelector:key=>fields[key]});
  plot({},body,row.key+'/1');
  assert.equal(fields.small.textContent,'Mint · 1 added spring\nTip reach · 8.20 units');
  assert.equal(fields.i.parentElement.hidden,true);
  plot({},body,row.key+'/2');
  assert.equal(fields.small.textContent,'No traced cells left');
  assert.equal(fields.i.parentElement.hidden,false);
});

async function basin(t,rules=161) {
  const w=await createBasin({seed:1321,rules,scale:1,habitat:'archipelago',controller:'adaptive',gpu:false});
  t.after(()=>w.dispose());
  return w;
}

// A deliberately marked triangle on a real packet. No step runs with the
// fixture installed. The growth mechanism has separate engine tests.
function install(w,skip) {
  const body=w.population.find(b=>b!==skip && b.massPoints.length>=3 && b.growthGenome.growthProgram.some(op=>op.op==='GROW'));
  const {site}=body.growthGenome.growthProgram.find(op=>op.op==='GROW');
  const [root,side,tip]=body.massPoints;
  const {springs,growthProgramState}=body;
  const oldReach=site.closingReach, oldOrigin=tip.policyOrigin;
  tip.policyOrigin=origin(site.id,root,side);
  site.closingReach=8.5;
  body.growthProgramState={siteUses:new Map([[site.id,1]])};
  const link=new Spring(side,tip,120,6,8);
  link.closingSite=site.id;
  body.springs=[new Spring(side,root,120,6,5),new Spring(root,tip,120,6,5),link];
  return {body,site,slot:w.population.indexOf(body),restore(){
    body.springs=springs;
    body.growthProgramState=growthProgramState;
    tip.policyOrigin=oldOrigin;
    site.closingReach=oldReach;
  }};
}

test('Finder follows current supports through live selection, replay and proxy reuse',async t=>{
  const w=await basin(t);
  const empty=packView(w).packet;
  assert.deepEqual(empty.tipSupports,[]);
  assert.ok(!('tipReaches' in empty));
  assert.ok(filterGroups.find(([label])=>label==='Development')[1].some(([k])=>k===key));
  const {body,site,slot,restore}=install(w);
  const {packet,transfer}=packView(w,body.id);
  assert.deepEqual(packet.tipSupports,[[slot,2,site.id]]);
  assert.deepEqual(packet.tipReaches,[[8.5]]);
  assert.ok(!('tipOwners' in packet));
  const frame=structuredClone(packet,{transfer}), view=unpackDisplay(frame);
  const proxy=view.living.get(body.id), owners=view.tipOwners;
  const movie=unpackRecording(structuredClone(frame));
  for (const world of [w,view,movie]) {
    assert.equal(find(world).count,1);
    assert.equal(find(world).body.id,body.id);
  }
  assert.equal(movie.tipOwners.length,1);
  assert.equal(movie.tipOwners[0],movie.living.get(body.id));
  assert.equal(movie.tipOwners[0].tipEdges.get(2).reach,8.5);
  assert.ok(movie.population.every(b=>!b.shape));
  const row=view.development.sites.find(r=>r.supports);
  assert.deepEqual(row.supports,[[2,2,1,0,8]]);
  assert.match(bodyComparison(proxy,view.development,nodeNames,true,row.key),/Trace tip spring · Site/);
  const detail=inspectView(w,body.id);
  restore();
  const after=packView(w,body.id).packet;
  const legacy={...frame};
  delete legacy.tipReaches;
  const oldMovie=unpackRecording(legacy);
  assert.ok(!('reach' in oldMovie.tipOwners[0].tipEdges.get(2)));
  assert.ok(oldMovie.population.every(b=>!b.shape));
  for (const f of [after,frame,legacy,empty,legacy,frame,after]) {
    unpackDisplay(f,view);
    assert.equal(view.living.get(body.id),proxy);
    const supported=f===frame || f===legacy;
    assert.equal(find(view).count,supported?1:0);
    assert.equal(!!proxy.tipEdges,supported);
    assert.equal(view.tipOwners,owners);
    assert.equal(owners.length,supported?1:0);
    if (supported) {
      assert.equal(owners[0],proxy);
      assert.equal(proxy.tipEdges.get(2).reach,f===frame?8.5:undefined);
    }
  }
  assert.throws(()=>applyViewDetail(view,detail),/Invalid tip support/);
  assert.ok(!view.development.sites.some(r=>r.supports));
  const old=unpackDisplay({...empty,tipSupports:undefined},view);
  assert.equal(old.hasTipSupports,false);
  assert.equal(owners.length,0);
  assert.equal(find(old).count,0);
});

test('sparse owners and reaches stay aligned when the first of two supported bodies loses its spring',async t=>{
  const w=await basin(t);
  const first=install(w), second=install(w,first.body);
  second.site.closingReach=8.659234;
  const {packet}=packView(w);
  assert.deepEqual(packet.tipReaches,[[8.5],[8.659234]]);
  const view=unpackDisplay(packet), owners=view.tipOwners;
  const a=view.living.get(first.body.id), b=view.living.get(second.body.id);
  assert.equal(owners.length,2);
  assert.equal(owners[0],a);
  assert.equal(owners[1],b);
  first.restore();
  unpackDisplay(packView(w).packet,view);
  assert.equal(owners.length,1);
  assert.equal(owners[0],b);
  assert.equal(a.tipEdges,null);
  assert.equal(b.tipEdges.get(2).reach,8.659234);
  applyViewDetail(view,inspectView(w,second.body.id));
  second.restore();
});

test('packet rejects duplicate, stale and misattributed edges and mismatched site details',async t=>{
  const w=await basin(t);
  const {body,site,slot,restore}=install(w);
  const {packet}=packView(w,body.id);
  restore();
  const good=[slot,2,site.id];
  for (const tipSupports of [
    null,{},[null],[good,good],[[slot]],[[slot,1.1,site.id]],[[slot,-1,site.id]],[[slot,3,site.id]],
    [[slot,2,site.id,1,site.id]],[[slot,1,site.id,2,site.id]],[[slot,2,'unknown']],
    [[slot,2,'site-1-1']],[[slot,0,site.id]],[],undefined,
  ]) assert.throws(()=>unpackRecording({...packet,tipSupports}),/Invalid tip support/);
  for (const tipReaches of [
    null,{},[],[[8.5],[8.5]],[null],[undefined],[[]],[[true]],[['8.5']],[[NaN]],[[Infinity]],
    [[3.999]],[[9.001]],[[8,8]],[[8.4]],
  ]) assert.throws(()=>unpackRecording({...packet,tipReaches}),/Invalid tip support/);
  const delayed=unpackRecording({...packet,detail:null,tipReaches:[[8.4]]});
  assert.throws(()=>applyViewDetail(delayed,packet.detail),/Invalid tip support/);
  for (const change of [
    row=>row.closingReach=7, row=>row.closingReach=8.4, row=>row.closingReach=10, row=>row.closingReach=NaN, row=>row.supports=[],
    row=>row.supports[0][4]=3, row=>row.supports[0][3]=null, row=>row.supports[0][1]=1,
    row=>row.supports.push(row.supports[0]),row=>row.cells=[],
  ]) {
    const detail=structuredClone(packet.detail);
    change(detail.development.sites.find(r=>r.supports));
    assert.throws(()=>unpackRecording({...packet,detail}),/Invalid tip support/);
  }
});

test('older worlds and omitted rosters are readable without inventing tip springs',async t=>{
  const w=await basin(t,160);
  const {packet}=packView(w,w.population[0].id);
  assert.equal(packet.tipSupports,undefined);
  assert.equal(unpackDisplay(packet).hasTipSupports,false);
  assert.equal(find(unpackRecording(packet)).count,0);
  assert.throws(()=>unpackRecording({...packet,tipSupports:[]}),/Invalid tip support/);
  assert.throws(()=>unpackRecording({...packet,tipReaches:[]}),/Invalid tip support/);
});

test('a file recording can seek across a marked spring without reading every mesh',async t=>{
  const w=await basin(t);
  const dir=await mkdtemp(fileURLToPath(new URL('./.tip-replay-',import.meta.url)));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=join(dir,'tip.ngv'), writer=await openReviewWriter(path);
  t.after(()=>writer.abort());
  await writer.capture(w);
  w.step();
  const {body,restore}=install(w);
  await writer.capture(w);
  restore();
  w.step();
  await writer.capture(w);
  await writer.finish();
  const movie=await openReview(new Blob([await readFile(path)]));
  for (const i of [1,2,0,1]) {
    const {view,detail}=await movie.frame(i);
    assert.equal(find(view).count,i===1?1:0);
    assert.equal(view.tipOwners.length,i===1?1:0);
    if (i===1) {
      assert.equal(view.tipOwners[0],view.living.get(body.id));
      assert.equal(view.tipOwners[0].tipEdges.get(2).reach,8.5);
    }
    applyViewDetail(view,await detail(body.id));
    assert.equal(!!view.development.sites.find(r=>r.supports),i===1);
    assert.ok(view.population.every(b=>!b.shape));
  }
});
test('a full recording keeps physical edges and receipts ahead of optional reach labels',async()=>{
  const prior={meta:{rules:161},tipSupports:[[1,2]],branchLosses:[1],surfacePulses:[2]};
  const limit=Buffer.byteLength(JSON.stringify(prior));
  const {description,tipReachesSkipped}=reviewDescription({...prior,tipReaches:[[5]]},limit);
  assert.equal(tipReachesSkipped,'description size limit');
  assert.deepEqual(JSON.parse(description),prior);
});
