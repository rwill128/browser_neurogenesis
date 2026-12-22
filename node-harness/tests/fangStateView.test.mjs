import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { makeShapeReader } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { visibleFang } from '../../sim-server/public/observatory/fangGeometry.mjs';
import { inspectFangs, fangPanel } from '../../sim-server/public/observatory/fangView.mjs';
import { defenseKeys, defenseMatch, defensePanel, fangLinks } from '../../sim-server/public/observatory/defenseView.mjs';
import { canvasSocket, showTeeth } from '../../sim-server/public/observatory/toothView.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const row = (label,value) => label+' '+value+'\n';
async function setup(t,rules=153) {
  const w=await createBasin({rules,seed:1321,scale:1,habitat:'archipelago',controller:'adaptive',gpu:false});
  t.after(()=>w.dispose());
  const b=w.living.get(4), p=b.massPoints[6];
  assert.equal(p.nodeType,0);
  assert.ok(visibleFang(b,p,rules)?.tip);
  return {w,b,p};
}

test('extension shortens the exposed portion of a fixed-width tooth and opposing joints prevent strikes',async t=>{
  const {w,b,p}=await setup(t);
  const full=visibleFang(b,p,153);
  p.fangExtension=.4;
  const partial=visibleFang(b,p,153);
  assert.equal(full.tip,partial.tip);
  assert.ok(Math.abs(partial.length+partial.tip-p.radius-.4*(full.length+full.tip-p.radius))<1e-8);
  const [selected]=inspectFangs(b,153);
  assert.ok(selected.axial>0);
  assert.ok(Math.abs(partial.length-Math.hypot(selected.dx,selected.dy))<1e-8);
  assert.equal(visibleFang(b,p,152).length,full.length);
  p.fangExtension=0;
  assert.equal(visibleFang(b,p,153),undefined);
  assert.match(fangPanel(b,inspectFangs(b,153),153,row),/Withdrawn/);
  p.fangExtension=1;
  for(const key of ['edgeWear','rootStrain','toxinLoad']) {
    p[key]=1;
    assert.equal(visibleFang(b,p,153),undefined);
    assert.equal(inspectFangs(b,153)[0].impaired,true);
    p[key]=0;
  }
  b.springs=[];
  assert.equal(inspectFangs(b,153)[0].unsupported,true);
  assert.equal(visibleFang(b,p,153),undefined);
  const folded=showTeeth(w,{x:p.pos.x,y:p.pos.y,z:7,w:100,h:100},null,makeShapeReader(),null,null,()=>{});
  assert.equal(folded.get(b)[6],true);
});

test('two neighbors alone do not close a triangle and stored toxin alone does not mean exposure',async t=>{
  const {w,b,p}=await setup(t);
  const [a,c]=b.massPoints;
  b.springs=[{p1:p,p2:a},{p1:c,p2:p}];
  assert.equal(fangLinks(b,p).pair,undefined);
  assert.equal(defenseMatch(w,b,'fangBrace'),false);
  b.springs.push({p1:c,p2:a});
  assert.deepEqual(fangLinks(b,p).pair,[2,1]);
  assert.equal(defenseMatch(w,b,'fangBrace'),true);
  b.springs[2].detached=true;
  assert.equal(defenseMatch(w,b,'fangBrace'),false);
  a.toxinStock=.2;
  assert.ok(defenseMatch(w,b,'toxinStored'));
  assert.equal(defenseMatch(w,b,'fangPoison'),false);
});

test('injury, exposure and retraction survive worker transfer, proxy reuse and backwards seeking', async t=>{
  const {w,b,p}=await setup(t);
  const dir=await mkdtemp(join(tmpdir(),'fang-view-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'state.ngv'), writer=await openReviewWriter(file);
  t.after(()=>writer.abort());
  Object.assign(p,{fangExtension:.4,edgeWear:.12,rootStrain:.26,toxinLoad:.44});
  b.massPoints[2].selfWound=3.5;
  b.massPoints[0].toxinStock=.3;
  const {packet,transfer}=packView(w,b.id);
  const [r]=packet.fangRows;
  assert.deepEqual(r,[4,true,2,1,0,0,0,3.5,6,.4,.12,.26,.44,0]);
  for (const fangRows of [[],[r,r],[[4,false]],[[4,null]],[[4,true,1]],[[4,false,2,0,0,0,0,0]],
    [r.with(10,NaN)], [r.with(11,1.5)], [r.with(8,2)], [r.with(7,-.1)], [r.with(9,-.1)]])
    assert.throws(()=>unpackRecording({...packet,fangRows}),/fang/);
  function check(view,marked,lazy) {
    const body=view.living.get(b.id);
    for (const key of ['fangWithdrawn','fangWorn','fangStrain','fangPoison','selfWound'])
      assert.equal(defenseMatch(view,body,key),marked,key);
    if(lazy) assert.ok(!body.shape);
    const shape=makeShapeReader()(body), tip=visibleFang(shape,shape.massPoints[6],view.rules);
    assert.equal(shape.massPoints[6].fangExtension,marked ? .4 : undefined);
    assert.ok(tip && tip.tip>0);
    if(marked) {
      const {html}=defensePanel(view,body,view.development,row);
      assert.match(html,/Fang 7 40% extended/);
      assert.match(html,/Root strain 26%/);
      assert.match(html,/Toxin load 44%/);
      assert.match(html,/Cell 3 · total self-injury 3.50 lost/);
      if (view.development) assert.match(html,/Axial compliance/);
    }
  }
  check(unpackRecording(packet),true,true);
  const display=unpackDisplay(structuredClone(packet,{transfer}));
  check(display,true,false);
  await writer.capture(w);
  w.step();
  for(const field of ['fangExtension','edgeWear','rootStrain','toxinLoad']) delete p[field];
  delete b.massPoints[2].selfWound;
  check(unpackDisplay(packView(w,b.id).packet,display),false,false);
  await writer.capture(w);
  await writer.finish();
  const movie=await openReview(new Blob([await readFile(file)]));
  for(const i of [0,1,0]) check((await movie.frame(i)).view,i===0,true);
});

test('unmodified live and recorded finder results agree, and rules 152 still have passive fangs',async t=>{
  for(const rules of [152,153]) {
    const {w}=await setup(t,rules);
    for(let i=0;i<40;i++) w.step();
    const packet=packView(w,4).packet;
    const views=[unpackDisplay(packet),unpackRecording(packet)];
    for(const key of defenseKeys) for(const view of views)
      assert.equal(observeLife(view,key).count,rules===152?0:observeLife(w,key).count,key);
    if (rules===152) {
      assert.equal(packet.fangRows,undefined);
      assert.equal(views[0].development.defense,undefined);
    } else assert.ok(observeLife(w,'fangWithdrawn').count>0);
  }
});

test('Canvas marks strain, wear, toxin and blocked reach independently',()=>{
  const colors=[];
  const ctx={ globalAlpha:1,save(){},restore(){},beginPath(){},moveTo(){},lineTo(){},arc(){},
    stroke(){colors.push(this.strokeStyle)},fill(){colors.push(this.fillStyle)} };
  canvasSocket(ctx,{pos:{x:0,y:0},radius:2,rootStrain:.5,edgeWear:.8,toxinLoad:.7},true,8);
  assert.deepEqual(colors,['#ffce64','#fff2c1','#c0ff45','#d4edff']);
});
