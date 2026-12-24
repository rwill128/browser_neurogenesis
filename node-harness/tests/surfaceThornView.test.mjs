import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { isSurfaceThorn } from '../../sim-server/public/full-sim/js/classes/weaponGenes.mjs';
import { withholdBite } from '../../sim-server/public/full-sim/js/engine/kinRecognition.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { readWeaponRow, readWeaponPoint } from '../../sim-server/public/observatory/weaponState.mjs';
import { makeShapeReader } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { tipMatch } from '../../sim-server/public/observatory/tipView.mjs';
import { showTeeth } from '../../sim-server/public/observatory/toothView.mjs';
import { defenseMatch, defensePanel } from '../../sim-server/public/observatory/defenseView.mjs';
import { filterPanel } from '../../sim-server/public/observatory/filterView.mjs';
import { inspectFangs, fangPanel } from '../../sim-server/public/observatory/fangView.mjs';
import { visibleFang } from '../../sim-server/public/observatory/fangGeometry.mjs';
import { readThornHits } from '../../sim-server/public/observatory/thornHits.mjs';

const row=(name,value)=>name+' '+value+'\n';
const read=makeShapeReader();

test('a short dry point preserves the mouth, guarding angle and kin observation in both views',async t=>{
  const w=await createBasin({rules:202,seed:1321,scale:4,habitat:'tidelands',controller:'adaptive',gpu:false});
  t.after(()=>w.dispose());
  w.step();
  const b=w.population.find(b=>b.massPoints.every(p=>p.nodeType!==0) &&
    b.massPoints.some(p=>p.nodeType===1 && isSurfaceThorn(p,202) && visibleFang(b,p,202)));
  const p=b.massPoints.find(p=>p.nodeType===1 && isSurfaceThorn(p,202) && visibleFang(b,p,202));
  const i=b.massPoints.indexOf(p);
  Object.assign(p,{fangAngle:.63,venom:1,fouling:.25,spareKin:true,fedLastTick:true});
  const child={id:9001,parentBodyId:b.id};
  assert.ok(withholdBite(b,p,{item:{bodyRef:child}},{surfaceTick:w.tick},202));
  const tip=inspectFangs(b,202).find(t=>t.cell===i+1);
  assert.ok(tip.tip>0 && Math.hypot(tip.dx,tip.dy)+tip.tip <= 1.75*p.radius+1e-8);
  const packet=packView(w,b.id).packet;
  const live=unpackDisplay(packet);
  for(const v of [live,unpackRecording(packet)]) {
    const body=v.living.get(b.id);
    for(const key of ['surfaceThorn','thorn','dryThorn','chargedThorn','mouthOnly','mouthAndFang','sparedRelative'])
      assert.equal(observeLife(v,key).count,observeLife(w,key).count,key);
    assert.ok(tipMatch(v,body,'surfaceThorn') && tipMatch(v,body,'dryThorn'));
    assert.ok(!tipMatch(v,body,'chargedThorn'));
    assert.ok(!defenseMatch(v,body,'kinFang') && defenseMatch(v,body,'sparedRelative'));
    const hit={tick:w.tick,a:b.id,b:b.id,i,j:(i+1)%b.massPoints.length,angle:0,loss:1,before:0,after:0};
    assert.ok(readThornHits([hit],v,packet.counts.points));
    const marks=[];
    showTeeth(v,{...p.pos,z:6,w:200,h:200},null,read,null,null,
      (pos,length,tip,a,alpha,glow,fouling,wear,charge)=>{
        if(Math.hypot(pos.x-p.pos.x,pos.y-p.pos.y)<.01)marks.push({length,tip,a,fouling,charge});
      });
    assert.equal(marks.length,1);
    const m=marks[0];
    assert.equal(m.charge,0);
    assert.equal(m.fouling,.25);
    assert.ok(Math.abs(m.tip-tip.tip)<.001);
    assert.ok(Math.hypot(m.length*Math.cos(m.a)-tip.dx,m.length*Math.sin(m.a)-tip.dy)<.01);
    const q=body.massPoints[i];
    assert.equal(q.nodeType,1);
    assert.equal(q.fedLastTick,true);
    assert.match(fangPanel(body,v.development.fangs,v.rules,row),/Tip reach/);
    const html=defensePanel(v,body,v.development,row).html;
    assert.match(html,/Surface thorn · Mouth/);
    assert.match(html,/Spare kin On\nSpared now Offspring #9001/);
    assert.match(filterPanel(v,body,row).html,/Thorn \d+ 25% fouled/);
  }
  const dir=await mkdtemp(join(tmpdir(),'surface-point-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=join(dir,'sample.ngv'),writer=await openReviewWriter(path);
  t.after(()=>writer.abort());
  await writer.capture(w);
  w.step();
  p.fangBias=.55;
  p.fouling=0;
  await writer.capture(w);
  await writer.finish();
  const movie=await openReview(new Blob([await readFile(path)]));
  const mixed=w.population.find(b=>b.massPoints.filter(p=>p.nodeType===0).length===1 &&
    b.massPoints.some(p=>p.nodeType===0 && !p.thorn) && b.massPoints.filter(p=>isSurfaceThorn(p,202)).length===1);
  assert.equal((await movie.parents(0,undefined,true)).find(r=>r.id===mixed.id).predators,1);
  for(const frame of [0,1,0]) {
    const view=(await movie.frame(frame)).view, body=view.living.get(b.id);
    assert.ok(!body.shape);
    const shape=read(body), q=shape.massPoints[i];
    assert.equal(isSurfaceThorn(q,202),frame===0);
    assert.equal(!!visibleFang(shape,q,202),frame===0);
    assert.equal(q.fangStrength===undefined,frame===1);
    assert.equal(q.nodeType,1);
  }
  const q=unpackDisplay(packView(w,b.id).packet,live).living.get(b.id).massPoints[i];
  assert.equal(q.fangStrength,undefined);
  assert.equal(q.fangBias,undefined);
});

test('recordings reject malformed host tips and never carry a previous point onto a feeding fang',()=>{
  const data=[0,0,[.2,.8,.4],true,0,0,0];
  const check=(r,rules=202,type=1)=>readWeaponRow(r,1,()=>type,rules);
  assert.throws(()=>check(data,201),/socket/);
  assert.throws(()=>check(data,202,0),/socket/);
  for(const bad of [[.2,.55,.4],[.2,1.1,.4],[.2,.8,1.01],[.2,.8,-1],[.2,.8],[.2,.8,NaN]])
    assert.throws(()=>check(data.with(2,bad)),/socket/);
  assert.throws(()=>check(data.with(4,.5)),/socket/);
  const p={nodeType:1};
  readWeaponPoint(p,0,check(data),1);
  assert.equal(p.fangStrength,.4);
  Object.assign(p,{nodeType:0,fangStrength:.75});
  readWeaponPoint(p,0,undefined,1);
  assert.equal(p.fangStrength,.75);
  assert.equal(p.fangBias,undefined);
  assert.equal(p.thorn,undefined);
});

test('the projected surface finder skips folded, spent and latent points',()=>{
  const p={nodeType:1,thorn:true,fangBias:.6,fangStrength:.4,pos:{x:0,y:0},radius:1};
  const a={nodeType:2,pos:{x:3,y:0}},b={nodeType:2,pos:{x:-3,y:0}};
  const body={massPoints:[p,a,b],springs:[{p1:p,p2:a}],weaponState:[0,0,[0,.6,.4],true,0,0,0]};
  const match=(rules=202)=>tipMatch({rules,buffers:[]},body,'surfaceThorn');
  assert.ok(match());
  assert.ok(!match(201));
  body.springs.push({p1:p,p2:b});
  assert.ok(!match());
  body.springs.pop();
  body.cellPower=[0,1,1];
  assert.ok(!match());
  body.cellPower=undefined;
  p.fangBias=.55;
  assert.ok(!match());
});
