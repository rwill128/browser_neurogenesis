import assert from 'node:assert/strict';
import test from 'node:test';
import { fringeSignal } from '../../sim-server/public/full-sim/js/classes/mouthFringe.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { auditMouthMotion, fringeSource, matchedMotion } from '../../scripts/audit-mouth-motion.mjs';
import { digest } from '../../scripts/replay-world.mjs';

test('read the actual wrapped fringe, separating the nearest deflection from ambiguous overlaps',()=>{
  const mouth={pos:{x:.25,y:.5},radius:1};
  const particle=x=>({pos:{x,y:.5},radius:.5,life:1});
  const a=particle(20), b=particle(2.6);
  const grid=[[{particleRef:particle(.3)},{particleRef:b}],[],[{particleRef:a}]];
  grid.pointCounts=[1,0,0];
  const config={WORLD_WIDTH:22,WORLD_HEIGHT:20,GRID_CELL_SIZE:10};
  const read=()=>{
    const r=fringeSource(mouth,1,grid,{width:22,height:20},10);
    assert.equal(r.signal,fringeSignal(mouth,1,grid,config));
    return r;
  };
  assert.equal(read().count,2);
  assert.equal(read().particle,a);
  assert.equal(read().signal,.25);
  a.pos.x=21;
  b.pos.x=1;
  assert.equal(read().signal,1);
  assert.equal(read().ties,2);
  assert.equal(read().particle,null);
  a.isEaten=true;
  assert.equal(read().particle,b);
  b.life=0;
  assert.equal(read().count,0);
});

test('match within world, room and level, using common counts and excluding censored or ambiguous readings',()=>{
  const base={seed:3,signal:.35,room:55,key:0,mouth:12,whole:true,candidates:1,positive:1,
    trend:'rise',complete:true,same:true,paid:0,amount:30};
  const miss={...base,trend:'fall',paid:null,amount:0};
  const rows=[base,{...base,paid:2,amount:0},miss,{...miss,room:25},{...miss,seed:5},
    {...miss,signal:.41},{...miss,key:undefined},{...miss,complete:false},{...miss,whole:false},
    {...miss,mouth:20},{...miss,candidates:2},{...miss,positive:2},{...miss,same:false}];
  const r=matchedMotion(rows,{clean:true,byMouth:true});
  assert.equal(r.weight,1);
  assert.equal(r.rise.n,2);
  assert.equal(r.fall.n,1);
  assert.equal(r.rise.paid,.5);
  assert.equal(r.rise.later,1);
  assert.equal(r.fall.later,0);
  assert.equal(r.rise.energy,15);
  assert.equal(matchedMotion([base]).rise.later,null);
});

test('real R135 choices track one payment through several readings without changing physics or leaking observers',async t=>{
  const open=async()=>{
    const w=await createBasin({rules:135,seed:6,scale:1,habitat:'archipelago',gpu:false});
    t.after(()=>w.dispose());
    return w;
  };
  const control=await open(), w=await open();
  for(let i=0;i<60;i++) control.step();
  const expected=await digest(control);
  const r=await auditMouthMotion(w,{ticks:60,horizon:12,details:true,expect:expected});
  assert.equal(r.hash,expected);
  assert.ok(!('observeFood' in w.state.spatialGrid));
  const rows=r.rows.filter(x=>x.id===3&&x.cell===9);
  assert.equal(rows[0].previous,0);
  assert.equal(rows[0].same,false);
  const a=rows.find(x=>x.tick===28);
  assert.ok(a.firstPair && a.same && a.closing>0);
  assert.equal(a.trend,'rise');
  assert.equal(a.paid,2);
  assert.equal(a.amount,0);
  assert.equal(a.fate,'paid');
  assert.equal(a.resolved,30);
  assert.equal(rows.filter(x=>x.firstPair).length,1);
  assert.equal(rows.find(x=>x.tick===30).paid,0);
  assert.equal(rows[0].key,a.key);
  const short=await open();
  const cut=await auditMouthMotion(short,{ticks:29,horizon:12,details:true});
  const censored=cut.rows.find(x=>x.tick===28&&x.id===3);
  assert.equal(censored.complete,false);
  assert.equal(censored.fate,'open');
  assert.equal(cut.first.weight,0);
});
