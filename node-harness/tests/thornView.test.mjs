import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { makeShapeReader } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { visibleFang } from '../../sim-server/public/observatory/fangGeometry.mjs';
import { inspectFangs, fangPanel } from '../../sim-server/public/observatory/fangView.mjs';
import { defensePanel } from '../../sim-server/public/observatory/defenseView.mjs';
import { canvasVenom, showTeeth } from '../../sim-server/public/observatory/toothView.mjs';
import { tipKeys, tipMatch, facingTips } from '../../sim-server/public/observatory/tipView.mjs';
import { feedingProfile } from '../../sim-server/public/observatory/feedingWatch.mjs';
import { inspectDiet } from '../../sim-server/public/observatory/seedDietView.mjs';
import { isThorn } from '../../sim-server/public/full-sim/js/classes/weaponGenes.mjs';
import { injectVenom } from '../../sim-server/public/full-sim/js/classes/thornVenom.mjs';

const read = makeShapeReader();
const row=(name,value)=>name+' '+value+'\n';
async function basin(t,scale=1,rules=154) {
  const w=await createBasin({rules,seed:1321,scale,habitat:'archipelago',controller:'adaptive',gpu:false});
  t.after(()=>w.dispose());
  return w;
}

test('a dry thorn uses the real rotated axis, stays extended and never counts as a feeding cell',async t=>{
  const world=await basin(t);
  const body=world.living.get(4);
  const p=body.massPoints.find(isThorn);
  assert.ok(p);
  p.fangAngle=0;
  const straight=visibleFang(body,p,154);
  p.fangAngle=Math.PI/2;
  p.fangExtension=0;
  const thorn=visibleFang(body,p,154);
  assert.ok(thorn.tip>=.09*p.radius && thorn.tip<=.21*p.radius);
  assert.equal(thorn.length,straight.length);
  assert.ok(Math.abs(thorn.ux+straight.uy)<1e-9 && Math.abs(thorn.uy-straight.ux)<1e-9);
  assert.equal(inspectDiet(body,154).fangs,0);
  assert.doesNotMatch(feedingProfile(world,body)?.map,/Fang/);
  const scene={...world,population:[body]};
  assert.equal(observeLife(scene,'mouthOnly').count,1);
  assert.equal(observeLife(scene,'mouthAndFang').count,0);
  const view=unpackDisplay(packView(world,body.id).packet);
  assert.match(fangPanel(view.living.get(body.id),view.development.fangs,154,row),/Tip reach/);
  assert.match(defensePanel(view,view.living.get(body.id),view.development,row).html,/90° right/);
  assert.equal(tipMatch(view,view.living.get(body.id),'dryThorn'),true);
});

test('opposing active tips are a pose, distinct from two forward tips or an inward thorn',()=>{
  const point=(x,role,angle)=>({pos:{x,y:0},radius:1,nodeType:role,fangAngle:angle,fangStrength:.5});
  const a=point(0,0,0),b=point(10,0,0),x=point(-2,2,0),y=point(12,2,0);
  const body={massPoints:[a,x,b,y],springs:[{p1:a,p2:x},{p1:b,p2:y}]};
  const world={rules:154,buffers:[]};
  const pair=facingTips(world,body);
  assert.equal(pair.angle,180);
  assert.ok(Math.abs(pair.gap-5.6)<1e-8);
  b.fangAngle=Math.PI;
  assert.equal(tipMatch(world,body,'facingFangs'),false);
  assert.equal(tipMatch(world,body,'angledFang'),true);
  b.fangAngle=0;
  b.thorn=true;
  assert.equal(tipMatch(world,body,'facingFangs'),false);
  b.thorn=false;
  b.fangExtension=0;
  assert.equal(tipMatch(world,body,'facingFangs'),false);
  b.fangExtension=1;
  body.cellPower=[1,1,0,1];
  assert.equal(tipMatch(world,body,'facingFangs'),false);
});

test('real 4× anatomy, tip direction and chemical states agree in both views',async t=>{
  const world=await basin(t,4);
  world.step();
  const packet=packView(world).packet;
  for(const view of [unpackRecording(packet),unpackDisplay(packet)]) {
    for(const key of [...tipKeys,'mouthOnly','fangOnly','mouthAndFang'])
      assert.equal(observeLife(view,key).count,observeLife(world,key).count,key);
    assert.ok(observeLife(view,'chargedThorn').count);
    assert.ok(observeLife(view,'facingFangs').count);
    for(const b of world.population) {
      const shape=read(view.living.get(b.id));
      for(const f of inspectFangs(b,154)??[]) {
        const p=shape.massPoints[f.cell-1];
        const projection=visibleFang(shape,p,154);
        assert.equal(!!projection,!!f.tip);
        if (!projection) continue;
        assert.ok(Math.hypot(projection.ux*projection.length-f.dx,projection.uy*projection.length-f.dy)<.005);
        assert.ok(Math.abs(projection.tip-f.tip)<.0001);
      }
    }
  }
});

test('venom is independent of victim anatomy, survives backward seeks, and clears on proxy reuse',async t=>{
  const w=await basin(t);
  const body=w.living.get(4), tip=body.massPoints.find(isThorn), target=w.living.get(0), p=target.massPoints[0];
  assert.notEqual(p.nodeType,0);
  Object.assign(p,{fangAngle:2,thorn:true,venom:1});
  Object.assign(tip,{venom:.8,venomStock:.7});
  injectVenom(body,tip,target,p,.25);
  assert.ok(p.venomLoad>0 && tip.venomStock<.7);
  const dose=p.venomLoad;
  const {packet,transfer}=packView(w,target.id);
  const first=packet.weaponRows[0];
  assert.deepEqual(first,[target.id,0,0,false,0,0,dose]);
  for(const weaponRows of [[],[first,first],[first.with(3,true)],[first.with(6,1.01)],
    [first.with(1,999)],[first.with(2,Math.PI+.1)],[first.with(5,.1)]])
    assert.throws(()=>unpackRecording({...packet,weaponRows}),/thorn/);
  function check(view,affected,lazy=false) {
    const b=view.living.get(target.id);
    assert.equal(tipMatch(view,b,'venomLoad'),affected);
    assert.equal(tipMatch(view,b,'thorn'),false);
    if (lazy) assert.ok(!b.shape);
    const shape=read(b);
    assert.equal(shape.massPoints[0].venomLoad,affected?dose:undefined);
    assert.equal(isThorn(shape.massPoints[0]),false);
    if (affected) assert.match(defensePanel(view,b,view.development,row).html,/Cell 1 · venom load/);
  }
  check(unpackRecording(packet),true,true);
  const v=unpackDisplay(structuredClone(packet,{transfer}));
  check(v,true);
  const directory=await mkdtemp(join(tmpdir(),'thorn-view-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const file=join(directory,'sample.ngv'), writer=await openReviewWriter(file);
  t.after(()=>writer.abort());
  await writer.capture(w);
  w.step();p.venomLoad=0;
  check(unpackDisplay(packView(w,target.id).packet,v),false);
  await writer.capture(w);
  await writer.finish();
  const movie=await openReview(new Blob([await readFile(file)]));
  const rows=await movie.parents(0,undefined,true);
  assert.equal(rows.find(r=>r.id===body.id).predators,0);
  for(const i of [0,1,0]) check((await movie.frame(i)).view,i===0,true);
});

test('the glyph distinguishes a dose on a cell from venom in a thorn, and earlier worlds have neither',async t=>{
  const w=await basin(t);
  const b=w.living.get(4),p=b.massPoints.find(isThorn);
  p.venom=.5;
  const charges=[];
  const show=()=>showTeeth(w,{x:p.pos.x,y:p.pos.y,z:6,w:20,h:20},null,read,null,null,
    (pos,length,tip,angle,opacity,glow,fouling,wear,charge)=>{if(pos===p.pos)charges.push(charge)});
  show();p.venomStock=.5;show();
  assert.deepEqual(charges,[0,1]);
  let spots=0;
  canvasVenom({save(){},restore(){},beginPath(){},arc(){spots++},fill(){},globalAlpha:1},
    {venomLoad:.5,pos:{x:0,y:0},radius:2},9);
  assert.equal(spots,6);
  const old=await basin(t,1,153);
  old.step();
  assert.equal(packView(old).packet.weaponRows,undefined);
  for(const key of tipKeys) assert.equal(observeLife(old,key).count,0);
});
