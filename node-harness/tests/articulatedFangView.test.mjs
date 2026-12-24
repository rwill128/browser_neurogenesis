import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { applyViewDetail, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { makeShapeReader } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { recordWeapon, readWeaponRow, readWeaponPoint } from '../../sim-server/public/observatory/weaponState.mjs';
import { defensePanel } from '../../sim-server/public/observatory/defenseView.mjs';
import { visibleFang } from '../../sim-server/public/observatory/fangGeometry.mjs';
import { inspectFangs, fangPanel } from '../../sim-server/public/observatory/fangView.mjs';
import { fangInset, socketPose } from '../../sim-server/public/observatory/fangInset.mjs';
import { tipMatch } from '../../sim-server/public/observatory/tipView.mjs';
import { showTeeth } from '../../sim-server/public/observatory/toothView.mjs';
import { validShellContact } from '../../sim-server/public/observatory/biteFlow.mjs';

const row = (name,value) => name+' '+value+'\n';
const read = makeShapeReader();

test('live and embedded tips use the same changing angle and reach, including beyond the viewport',()=>{
  const p={nodeType:0,radius:12,pos:{x:0,y:0},fangReach:2,fangBend:.6,fangAngle:0,fangStrength:.4};
  const q={nodeType:1,radius:1,pos:{x:-15,y:0}};
  const body={id:1,massPoints:[p,q],springs:[{p1:p,p2:q}],
    getBoundingBox:()=>({minX:-16,maxX:12,minY:-12,maxY:12,width:28,height:24})};
  const world={rules:200,population:[body],buffers:[]};
  const view={x:41,y:27,z:4,w:32,h:32};
  const paint=()=>{
    let observed;
    showTeeth(world,view,null,read,null,null,(pos,length,tip,angle)=>{observed={length,tip,angle}});
    assert.ok(Math.abs(observed.length+observed.tip-4.4*p.radius)<1e-9);
    assert.ok(Math.abs(observed.angle-.6)<1e-9);
  };
  paint();
  world.embeddedTeeth=new Map([[1,[{id:2,strength:.4}]]]);
  paint();
  assert.ok(tipMatch(world,body,'angledFang'));
  assert.equal(tipMatch({...world,rules:199},body,'angledFang'),false);
  const old=visibleFang(body,p,199);
  assert.equal(old.uy,0);
  assert.equal(old.length+old.tip,2.2*p.radius);
});

test('sparse socket values are bounded and absent on a thorn or a reused point',()=>{
  const p={nodeType:0,fangReach:1.6,fangBend:-1.2}, proxy={};
  const data=recordWeapon(null,0,0,p,200);
  const unpack=(r,rules=200)=>readWeaponRow(r,1,()=>0,rules);
  readWeaponPoint(proxy,0,unpack(data),1);
  assert.equal(proxy.fangReach,1.6);
  assert.equal(proxy.fangBend,-1.2);
  assert.throws(()=>unpack(data,199),/socket/);
  for(const bad of [[0,2.01,0],[0,.69,0],[0,1,1.21],[0,1,NaN],[0,1]])
    assert.throws(()=>unpack(data.with(2,bad)),/socket/);
  assert.throws(()=>unpack(data.with(3,true)),/socket/);
  const thorn=recordWeapon(null,0,0,{...p,thorn:true},200);
  readWeaponPoint(proxy,0,unpack(thorn),1);
  assert.equal(proxy.fangReach,undefined);
  assert.equal(proxy.fangBend,undefined);
  assert.equal(recordWeapon(null,0,0,p,199),null);
});

test('the inset keeps the supporting cells still as the tip swings across them',()=>{
  const fang={nodeType:0,pos:{x:0,y:0},radius:1,fangReach:2};
  const joint={nodeType:1,pos:{x:3,y:2},radius:.5};
  const body={massPoints:[fang,joint]};
  function diagram(angle) {
    fang.fangBend=angle;
    const t={cell:1,dx:4*Math.cos(angle),dy:4*Math.sin(angle),tip:.4};
    const pose=socketPose(body,t,[joint],200);
    assert.ok(Math.abs(pose.cells[0].x-3)<1e-10 && Math.abs(pose.cells[0].y-2)<1e-10);
    return pose;
  }
  const away=diagram(-.6),toward=diagram(.6);
  assert.equal(away.status,'gap');
  assert.equal(toward.status,'overlap');
  assert.match(fangInset(toward),/resting direction points right/);
  assert.equal(socketPose(body,{cell:1,dx:4,dy:0,tip:.4},[joint],199),undefined);
});

test('historical contact accepts a strike beyond 2.2 radii only for articulated fangs',()=>{
  const pose={fang:1,target:1,x:5.2,y:0,first:3.8,signed:0};
  const contact={tick:1,order:0,before:1,after:.8,stationary:.8,hardness:0,tipRatio:.4,
    normal:1,lateral:0,slide:0,paid:0,pose};
  const valid=rules=>validShellContact({contact,last:1,gain:0,blocked:1},0,rules,1);
  assert.equal(valid(199),false);
  assert.equal(valid(200),true);
  pose.first+=.3;
  pose.x+=.3;
  assert.equal(valid(200),false);
});

test('the selected inspector and unselected recording keep socket traits and motion through a backward seek',async t=>{
  const w=await createBasin({rules:200,seed:1321,scale:1,habitat:'tidelands',controller:'adaptive',gpu:false});
  t.after(()=>w.dispose());
  const body=w.population.find(b=>inspectFangs(b,200)?.some(f=>f.tip && !b.massPoints[f.cell-1].thorn));
  const pose=()=>inspectFangs(body,200).find(f=>f.tip && !body.massPoints[f.cell-1].thorn);
  const index=pose().cell-1, point=body.massPoints[index];
  Object.assign(point,{fangAngle:0,fangReach:1.75,fangBend:.5,fangSwing:-.3,touchTurn:.9,fangExtension:1});
  const states=[pose()];
  const dir=await mkdtemp(join(tmpdir(),'articulated-fangs-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'turn.ngv'), writer=await openReviewWriter(file);
  t.after(()=>writer.abort());
  const check=(view,indexInFilm)=>{
    const b=view.living.get(body.id), shape=read(b), p=shape.massPoints[index];
    const t=visibleFang(shape,p,200), f=states[indexInFilm];
    assert.ok(Math.hypot(t.ux*t.length-f.dx,t.uy*t.length-f.dy)<.01);
    assert.match(fangPanel(b,view.development.fangs,200,row),/beyond rim/);
    const html=defensePanel(view,b,view.development,row).html;
    assert.match(html,/Inherited reach 1.75×/);
    assert.match(html,/Motor turn 17° left\nTouch turn 52° right/);
    assert.match(html,indexInFilm ? /Rest → now 0° → 29° left/ : /Rest → now 0° → 29° right/);
    assert.match(html,/dashed line marks its resting angle/);
  };
  const {packet,transfer}=packView(w,body.id);
  const live=unpackDisplay(structuredClone(packet,{transfer}));
  check(live,0);
  await writer.capture(w);
  w.step();
  Object.assign(point,{fangBend:-.5,fangExtension:1});
  states.push(pose());
  check(unpackDisplay(packView(w,body.id).packet,live),1);
  await writer.capture(w);
  await writer.finish();
  const movie=await openReview(new Blob([await readFile(file)]));
  await movie.parents(0,undefined,true);
  for (const frame of [1,0]) {
    const {view,detail}=await movie.frame(frame);
    assert.equal(read(view.living.get(body.id)).massPoints[index].fangBend,frame ? -.5 : .5);
    applyViewDetail(view,await detail(body.id));
    check(view,frame);
  }
});
