import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { digest } from '../../scripts/replay-world.mjs';
import { openReviewWriter, reviewDescription } from '../../scripts/review-writer.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { lossCounts } from '../../sim-server/public/observatory/structuralLoss.mjs';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import {
  BRANCH_LOSS_TICKS, BRANCH_LOSS_LIMIT,
  startBranchLosses, snapshotBranchLosses, readBranchLosses,
} from '../../sim-server/public/observatory/branchLoss.mjs';

const view = () => ({rules:158,tick:400,width:100,height:100,state:{spatialGrid:{}},living:new Map()});
function chain(world,id=43,cuts=[1,4]) {
  const massPoints = [0,1,2,3,4,5,0].map((nodeType,i)=>({
    pos:{x:5*i-4,y:20},radius:1,nodeType,thorn:i===6,policyOrigin:'locus/'+id+'/'+i,
    ageTicks:10,maxAgeTicks:cuts.includes(i)?11:20,
  }));
  const springs = massPoints.slice(1).map((p,i)=>({p1:massPoints[i],p2:p}));
  return {massPoints,springs,id,spatialGrid:world.state.spatialGrid,creatureEnergy:600,energyLostToShedding:8};
}

test('concurrent expirations distinguish a disconnected branch from the retained piece in a tie',async t=>{
  // Install the production rule set, then call just its ordinary aging pass.
  const w=await createBasin({scale:1,rules:158,gpu:false,seed:1321});
  t.after(()=>w.dispose());
  const v=view();
  startBranchLosses(v);
  const age=b=>SoftBody.prototype._applyNodeAgingAndSenescence.call(b);
  age(chain(v,2,[0]));
  assert.equal(snapshotBranchLosses(v),undefined);
  const b=chain(v);
  const before=b.massPoints;
  age(b);
  const [r]=readBranchLosses(snapshotBranchLosses(v),v);
  assert.deepEqual(b.massPoints,before.slice(2,4));
  assert.deepEqual(r.cells.map(p=>p.loss),['shed','expired','kept','kept','expired','shed','shed']);
  assert.deepEqual(r.cells.map(p=>p.role),['Fang','Mouth','Chloroplast','Neuron','Emitter','Swimmer','Thorn']);
  assert.deepEqual(r.links,[[0,1],[1,2],[2,3],[3,4],[4,5],[5,6]]);
  // 100 above the remaining capacity and 300 disconnected, with no scatter callback.
  assert.equal(r.energy,400);
  assert.equal(b.energyLostToShedding,408);
  before[0].pos.x=80;
  b.massPoints[0].pos.x=81;
  assert.equal(r.cells[0].x,-4);
  assert.equal(r.cells[2].x,6);
  assert.equal(r.id,b.id);
});

test('lost grips preserve the two directions across cuts, even if the partner was pruned first',()=>{
  const v=view();
  startBranchLosses(v);
  const a=chain(v,0),b=chain(v,1);
  const connect=(i,j,age)=>{
    const p=a.massPoints[i],q=b.massPoints[j];
    return {a,p,b,q,row:{i,j,a:a.id,b:b.id,age,forward:3,backward:.25}};
  };
  const links=[connect(2,3,200),connect(1,6,87),connect(5,4,1)];
  v.state.claspPass={links,busy:new Set(links.flatMap(({p,q})=>[p,q]))};
  for (const body of [a,b]) {
    v.state.spatialGrid.observeBranchLoss(body,new Set([1,4,0,5,6].map(i=>body.massPoints[i])),2,10);
    body.massPoints=body.massPoints.slice(2,4);
  }
  links[1].row.forward=40;
  const [second,first]=readBranchLosses(snapshotBranchLosses(v),v);
  assert.deepEqual(first.grips,[
    {site:1,partner:1,role:'Thorn',age:87,sent:3,received:.25},
    {site:5,partner:1,role:'Emitter',age:1,sent:3,received:.25},
  ]);
  assert.deepEqual(second.grips,[
    {site:6,partner:0,role:'Mouth',age:87,sent:.25,received:3},
    {site:4,partner:0,role:'Swimmer',age:1,sent:.25,received:3},
  ]);
  assert.ok(Object.isFrozen(first.grips) && Object.isFrozen(first.grips[0]));
  const [g]=first.grips;
  for (const grips of [[],null,[g,g],[{...g,site:2}],[{...g,site:7}],[{...g,site:.5}],
    [{...g,partner:0}],[{...g,partner:-1}],[{...g,role:'<b>'}],[{...g,age:400}],
    [{...g,age:0}],[{...g,sent:-1}],[{...g,received:Infinity}],[{...g,extra:0}]])
    assert.throws(()=>readBranchLosses([{...first,grips}],v),/branch loss/);
});

test('a split with only surviving attachments does not search unrelated contacts',()=>{
  const v=view(),a=chain(v);
  startBranchLosses(v);
  v.state.claspPass={busy:new Set([a.massPoints[2]]),get links(){throw Error('unexpected search')}};
  v.state.spatialGrid.observeBranchLoss(a,new Set([1,4,0,5,6].map(i=>a.massPoints[i])),2,10);
  assert.ok(!('grips' in readBranchLosses(snapshotBranchLosses(v),v)[0]));
});

function emit(v,id) {
  const b=chain(v,id);
  v.state.spatialGrid.observeBranchLoss(b,new Set([1,4,0,5,6].map(i=>b.massPoints[i])),2,0);
}

test('only the latest sixteen cuts survive gaps in the display stream, even for deceased bodies',()=>{
  const v=view(),old={...view(),rules:157};
  startBranchLosses(old);
  assert.equal(old.state.spatialGrid.observeBranchLoss,undefined);
  startBranchLosses(v);
  emit(v,0);
  const before=snapshotBranchLosses(v);
  startBranchLosses(v);
  assert.equal(Object.keys(v.state.spatialGrid).length,0);
  for(let id=1;id<=20;id++)emit(v,id);
  v.tick++;
  emit(v,20);
  const rows=readBranchLosses(snapshotBranchLosses(v),v);
  assert.equal(rows.length,BRANCH_LOSS_LIMIT);
  assert.deepEqual(rows.slice(0,3).map(r=>[r.id,r.tick]),[[20,401],[20,400],[19,400]]);
  assert.deepEqual(before.map(r=>r.id),[0]);
  v.tick=400+BRANCH_LOSS_TICKS;
  assert.deepEqual(snapshotBranchLosses(v),rows.slice(0,1));
  v.tick++;
  assert.equal(snapshotBranchLosses(v),undefined);
  assert.equal(rows.length,16);
});

test('reject unbounded, stale or impossible event geometry and prefer existing records when space is tight',()=>{
  const v=view();
  startBranchLosses(v);
  emit(v,1);
  const [event]=snapshotBranchLosses(v);
  for (const alter of [
    r=>r.tick++, r=>r.tick-=BRANCH_LOSS_TICKS, r=>r.id=-1, r=>r.energy=NaN, r=>r.energy=-1,
    r=>r.cells[0].role='Limb',r=>r.cells[0].x=Infinity,r=>r.cells[0].y=1e30,r=>r.cells[0].radius=0,
    r=>r.cells[0].loss='kept',r=>r.cells[2].loss='unknown',r=>r.cells[1].loss='shed',
    r=>r.links.pop(),r=>r.links[0][0]=1,r=>r.links[0][0]=-1,r=>r.links[0][0]=.1,
    r=>r.links[0][0]=7,r=>r.links.push([3,5]),r=>r.links.push([1,2,3]),r=>r.extra={},
    r=>r.cells=Array(65).fill(r.cells[0]),r=>r.links=Array(257).fill([0,1]),
  ]) {
    const r=structuredClone(event);
    alter(r);
    assert.throws(()=>readBranchLosses([r],v),/branch loss/,String(alter));
  }
  for(const rows of [[],[event,event],[{...event,tick:399},event],Array(17).fill(event),null])
    assert.throws(()=>readBranchLosses(rows,v),/branch loss/);
  assert.throws(()=>readBranchLosses([event],{...v,rules:157}),/branch loss/);
  const prior={meta:{rules:158},fieldForces:[1]};
  const result=reviewDescription({...prior,branchLosses:[event]},Buffer.byteLength(JSON.stringify(prior)));
  assert.deepEqual(JSON.parse(result.description),prior);
  assert.equal(result.branchLossesSkipped,'description size limit');
});

test('a restored observed world matches an unobserved control and a review in both seek directions',async t=>{
  const original=await createBasin({scale:1,seed:1321,controller:'adaptive',rules:158,gpu:false});
  t.after(()=>original.dispose());
  const subject=original.population.find(b=>lossCounts(b).some(n=>n>0));
  const cut=lossCounts(subject).findIndex(n=>n>0);
  subject.massPoints[cut].maxAgeTicks=1;
  const file=await new Response(saveStream(original)).blob();
  const w=await loadStream(file.stream(),undefined,{gpu:false});
  const control=await loadStream(file.stream(),undefined,{gpu:false});
  t.after(()=>{w.dispose();control.dispose()});
  const dir=await mkdtemp(join(tmpdir(),'branch-loss-')),path=join(dir,'loss.ngv');
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const writer=await openReviewWriter(path);
  try {
    assert.equal(w.state.spatialGrid.observeBranchLoss,undefined);
    const before=packView(w).packet;
    await writer.capture(w);
    w.step();
    control.step();
    assert.equal(control.state.spatialGrid.observeBranchLoss,undefined);
    const {packet}=packView(w,null,null,{exactGeometry:true});
    const live=unpackDisplay(packet), rows=live.branchLosses;
    assert.equal(rows.length,1);
    assert.equal(rows[0].id,subject.id);
    assert.equal(rows[0].cells[cut].loss,'expired');
    assert.equal(rows[0].cells.filter(p=>p.loss==='shed').length,lossCounts(subject)[cut]);
    assert.deepEqual(unpackRecording(packet).branchLosses,rows);
    assert.equal(unpackDisplay(before,live).branchLosses,undefined);
    await writer.capture(w);
    await writer.finish();
    assert.equal(await digest(w),await digest(control));
    const review=await openReview(new Blob([await readFile(path)]));
    for (const i of [1,0,1])assert.deepEqual((await review.frame(i)).view.branchLosses,i ? rows : undefined);
    const restored=await loadStream(saveStream(w),undefined,{gpu:false});
    t.after(()=>restored.dispose());
    assert.equal(packView(restored).packet.branchLosses,undefined);
  } finally {
    await writer.abort();
  }
});
