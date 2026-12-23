import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter, reviewDescription } from '../../scripts/review-writer.mjs';
import { AFFINITY_RULES, setAffinity } from '../../sim-server/public/full-sim/js/classes/dyeAffinity.mjs';
import { DYE_FLOW_TICKS, dyeFlowAges, noteDyeFlow } from '../../sim-server/public/full-sim/js/classes/dyeFlow.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { showAffinity, showFlow } from '../../sim-server/public/observatory/affinityDraw.mjs';
import { affinityChoices, affinityPanel } from '../../sim-server/public/observatory/affinityView.mjs';
import { makeShapeReader } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import {
  packView, unpackView, unpackDisplay, unpackRecording, validateReviewGeometry,
} from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const code = setAffinity(setAffinity(0,0,.5),5,-1);
async function basin(t,rules=AFFINITY_RULES) {
  const w = await createBasin({rules, scale:1, seed:1321, habitat:'tidelands', gpu:false});
  t.after(() => w.dispose());
  return w;
}

test('a gene by itself gives no movement arrow and opposite flows expire independently', () => {
  const p = {pos:{x:0,y:0}, radius:6, dyeAffinity:code};
  const draw = (tick,selected=false) => {
    const quads = [];
    showAffinity([p],tick,4,1,selected,(...args)=>quads.push(args));
    return quads;
  };
  assert.equal(showFlow({rules:AFFINITY_RULES},0,3),true);
  assert.equal(showFlow({rules:AFFINITY_RULES},5,3),true);
  assert.equal(showFlow({rules:AFFINITY_RULES},1,3),false);
  assert.equal(showFlow({rules:AFFINITY_RULES},0,.3),false);
  noteDyeFlow(p,0,0,0);
  assert.equal(draw(0).length,0);
  assert.ok(draw(0,true).every(q=>q[9]===0));
  noteDyeFlow(p,0,.01,1);
  noteDyeFlow(p,5,1,3);
  assert.equal(dyeFlowAges(p,0),0);
  assert.equal(dyeFlowAges(p,1),1);
  assert.equal(dyeFlowAges(p,3),3+(1<<25));
  const arrows = draw(3);
  assert.equal(arrows.length,4);
  for (const [kind,x,y,,,rgb,,angle,,moving] of arrows) {
    assert.equal(kind,40);
    assert.equal(moving,1);
    const outward = x*Math.cos(angle)+y*Math.sin(angle)>0;
    assert.equal(outward,rgb[2]>rgb[0]);
  }
  assert.equal(dyeFlowAges(p,DYE_FLOW_TICKS+1),(DYE_FLOW_TICKS-1)<<25);
  assert.equal(draw(DYE_FLOW_TICKS+3).length,0);
});

test('finder and inspector separate inherited strength from realized movement on live, transferred and archived cells', async t=>{
  const w = await basin(t);
  for (const b of w.population) for (const p of b.massPoints) p.dyeAffinity=0;
  const b=w.population.at(-1), p=b.massPoints.at(-1);
  p.dyeAffinity=code;
  noteDyeFlow(p,5,.3,w.tick);
  const {packet,transfer} = packView(w,null,undefined,{exactGeometry:true});
  const wire = structuredClone(packet,{transfer});
  assert.deepEqual(wire.affinityRows,[wire.counts.points-1,code,1<<25]);
  const saved=unpackRecording(wire), display=unpackDisplay(wire), read=makeShapeReader();
  for (const frame of [w,unpackView(wire),display,saved]) {
    for (const [key] of affinityChoices) {
      const expected=['dyePushRecent','dyePull','dyePush','dyePullRed','dyePushViolet'].includes(key);
      assert.equal(observeLife(frame,key).count,+expected,key);
    }
    const shape=read(frame.living.get(b.id)), q=shape.massPoints.at(-1);
    assert.equal(q.dyeAffinity,code);
    assert.equal(dyeFlowAges(q,w.tick),1<<25);
    const panel=affinityPanel(frame,shape);
    assert.match(panel,/Red[\s\S]*50%[\s\S]*—/);
    assert.match(panel,/Violet[\s\S]*100%[\s\S]*Now/);
  }
  assert.ok(saved.population.every(b=>!b.shape));
  const prior=display.living.get(b.id).massPoints.at(-1);
  p.dyeAffinity=0;
  const next=packView(w).packet;
  assert.equal(next.affinityRows,undefined);
  unpackDisplay(next,display);
  assert.equal(display.living.get(b.id).massPoints.at(-1),prior);
  assert.equal(dyeFlowAges(prior,w.tick),0);
  assert.equal(prior.dyeAffinity,0);
  const legacy=unpackRecording(packView(await basin(t,AFFINITY_RULES-1)).packet);
  assert.equal(legacy.hasAffinity,false);
  assert.equal(affinityPanel(legacy,read(legacy.population[0])), '');
  assert.equal(read(saved.living.get(b.id)).massPoints.at(-1).dyeAffinity,code);
});

test('packet readers reject malformed genes, bad slots and unearned flows',async t=>{
  const packet=packView(await basin(t)).packet;
  for (const decode of [unpackDisplay,unpackView,unpackRecording,validateReviewGeometry]) {
    for (const affinityRows of [[],[0,code],[0,code,1,0,code,1],[packet.counts.points,code,1],
      [0,2**48,0],[0,128,0],[0,0,0],[0,code,2],[0,code,1<<5],[0,code,2**30],[0,code,-1]])
      assert.throws(()=>decode({...packet,affinityRows}),/Invalid dye affinity/);
  }
  const {description,affinitySkipped} = reviewDescription({meta:{rules:AFFINITY_RULES},
    affinityRows:new Array(300).fill(1)},100);
  assert.equal(affinitySkipped,'description size limit');
  const limited = JSON.parse(new TextDecoder().decode(description));
  assert.equal(unpackDisplay({...packet,affinityRows:undefined,affinitySkipped:limited.affinitySkipped}).hasAffinity,false);
});

test('recording seeks recover the last movement without leaking it to an earlier frame',async t=>{
  const w=await basin(t), dir=await mkdtemp(join(tmpdir(),'ng-affinity-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=join(dir,'affinity.ngv'), writer=await openReviewWriter(path);
  t.after(()=>writer.abort());
  const b=w.population[0],p=b.massPoints[0];
  p.dyeAffinity=code;
  await writer.capture(w);
  w.step();
  noteDyeFlow(p,5,1,w.tick);
  await writer.capture(w);
  await writer.finish();
  const review=await openReview(new Blob([await readFile(path)]));
  for (const i of [1,0,1]) {
    const {view}=await review.frame(i);
    const point=view.living.get(b.id).massPoints[0];
    assert.equal(point.dyeAffinity,code);
    assert.equal(dyeFlowAges(point,view.tick)>>25,i);
    assert.equal(view.hasAffinity,true);
  }
});
