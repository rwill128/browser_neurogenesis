import assert from 'node:assert/strict';
import test from 'node:test';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { foodCourse } from '../../sim-server/public/full-sim/js/classes/foodCourse.mjs';
import { courseDetail, courseMark, coursePicker, showPursuit } from '../../sim-server/public/observatory/courseWatch.mjs';
import { visionLayer } from '../../sim-server/public/observatory/receptorView.mjs';
import { seedMeals } from '../../sim-server/public/observatory/seedFeeding.mjs';
import { SEED_RADIUS } from '../../sim-server/public/observatory/seedTravel.mjs';
import { readsGeometryOnly } from '../../sim-server/public/observatory/geometryObservers.mjs';
import { packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { digest } from '../../scripts/replay-world.mjs';

function fixture() {
  const mouth = {nodeType:N.EATER, pos:{x:598,y:12}, radius:2};
  const grain = {pos:{x:30,y:12}, vel:{x:0,y:0}, radius:1, life:1, planktonEnergy:62, walkKey:80, walkAge:23};
  const grid = Array.from({length:12*9},()=>[]);
  const b = {id:0, numEaterNodes:1, massPoints:[mouth], spatialGrid:grid};
  const w = {width:600,height:440,controller:'adaptive',rules:207,tick:0,state:{spatialGrid:grid},step(){},
    living:new Map([[b.id,b]])};
  const config = {WORLD_WIDTH:w.width,WORLD_HEIGHT:w.height,GRID_CELL_SIZE:50};
  const gene = {foodSense:true,foodApproach:1,foodCross:0,foodLead:0};
  coursePicker(w);
  function sample(q=grain) {
    grid.surfaceTick=++w.tick;
    grid[0]=[{particleRef:q}];
    foodCourse(b,gene,1/60,config);
    const picker=coursePicker(w);
    picker.consider(b);
    return picker.pick;
  }
  return {w,b,mouth,grain,grid,gene,sample};
}

test('Watch pursuit requires repeated steering and mouth movement toward the same particle',()=>{
  const {w,b,mouth,grain,grid,gene,sample}=fixture();
  assert.ok(readsGeometryOnly(grid));
  assert.equal(grid.observeFood,undefined);
  assert.equal(sample(),undefined);
  grain.pos.x=28;
  assert.equal(sample(),undefined,'drifting grain alone');
  mouth.pos.x=1;
  const pursuit=sample();
  assert.deepEqual(pursuit,{id:0,closed:5,distance:27});
  const span={},small={},button={dataset:{},querySelector:s=>s==='span'?span:small};
  showPursuit(button,{...w,pursuit});
  assert.equal(button.disabled,false);
  assert.equal(span.textContent,'#0');
  assert.equal(small.textContent,'5.0 units closer');
  gene.foodApproach=-1;
  assert.equal(sample(),undefined,'away command');
  gene.foodApproach=1;
  const twin=structuredClone(grain);
  mouth.pos.x=4;
  assert.equal(sample(twin),undefined,'new particle at the same location');
  twin.isEaten=true;
  assert.equal(courseDetail(w,b),undefined);
  assert.equal(sample(twin),undefined);
  showPursuit(button,w);
  assert.ok(button.disabled);
  assert.equal(button.dataset.body,undefined);
  showPursuit(button,{...w,rules:206});
  assert.ok(button.hidden);
});

test('the selected marker separates the last command from the moving physical target across a seam',()=>{
  const {w,b,grain,gene,sample}=fixture();
  gene.foodApproach=0;
  gene.foodCross=1;
  sample();
  const camera={x:0,y:12,z:2,w:600,h:400};
  const packed={...w,buffers:[],selectedId:0,course:courseDetail(w,b)};
  grain.pos.x=35;
  const old=courseMark(packed,camera,b);
  assert.deepEqual([old.x,old.y,old.dx,old.dy],[296,200,64,0]);
  assert.ok(old.ax===0 && old.ay>0);
  assert.equal(courseMark(w,camera,b).dx,74);
  assert.equal(courseMark({...packed,selectedId:1},camera,b),undefined);
  packed.course.ax=NaN;
  assert.equal(courseMark(packed,camera,b),undefined);
  w.tick+=30;
  assert.equal(courseMark(w,camera,b),undefined);
});

test('Watch pursuit follows one edible seed through landing, ignoring replacements and retired seeds',()=>{
  const {w,b,mouth,grid,gene}=fixture();
  w.rules=215;
  b.dispersalGenes={digestion:.3,breadth:0};
  b.surfaceGenes={fringe:1};
  const config={WORLD_WIDTH:w.width,WORLD_HEIGHT:w.height,GRID_CELL_SIZE:50,GRID_COLS:12,GRID_ROWS:9,EVOLUTION_RULES:w.rules};
  const seed={kind:'seed',x:8,y:12,vx:-.2,vy:0,coat:.3,get embryo(){ assert.fail('woke a seed'); }};
  const motes=[seed], meals=seedMeals(motes,{},config);
  function sample(q) {
    grid.surfaceTick=++w.tick;
    motes[0]=q;
    meals.reset(1/60,1,w.tick);
    meals.index(0,q,q.x,q.y);
    grid.seedCourse=meals.course;
    foodCourse(b,gene,1/60,config);
    const picker=coursePicker(w);
    picker.consider(b);
    return picker.pick;
  }
  assert.equal(sample(seed),undefined);
  seed.x=6;
  assert.equal(sample(seed),undefined,'a drifting seed alone is insufficient');
  seed.landed=true;
  seed.vx=0;
  mouth.pos.x=1;
  const pursuit=sample(seed);
  assert.deepEqual(pursuit,{id:0,closed:5,distance:5,seed:true},'inside fringe but outside actual seed bite range');
  const span={},small={},button={dataset:{},querySelector:s=>s==='span'?span:small};
  showPursuit(button,{...w,pursuit});
  assert.equal(span.textContent,'#0 → Seed');
  const camera={x:0,y:12,z:2,w:600,h:400};
  const packed={...w,buffers:[],selectedId:0,course:courseDetail(w,b)};
  assert.equal(courseMark(packed,camera,b).target,2*SEED_RADIUS);
  assert.equal(courseMark({...packed,rules:214},camera,b),undefined);
  assert.equal(courseMark({...packed,course:{...packed.course,radius:1}},camera,b),undefined);
  seed.x=5.6;
  assert.ok(Math.abs(courseMark(w,camera,b).dx-9.2)<1e-10,'a rock can still shift the landed seed');
  assert.equal(courseMark(packed,camera,b).dx,10,'the packed frame owns the earlier position');
  const twin=Object.create(seed);
  assert.equal(sample(twin),undefined,'changing identity resets the measurement');
  for (const ended of [{consumed:true},{opening:{}},{ruptureDepth:.97}]) {
    const q=Object.create(seed);
    q.x=18;
    sample(q);
    assert.ok(courseDetail(w,b));
    mouth.pos.x+=.3;
    Object.assign(q,ended);
    assert.equal(courseDetail(w,b),undefined);
    assert.equal(sample(q),undefined);
  }
});

test('the display packet carries seed coordinates and a marker, never the seed or its embryo',async t=>{
  const w=await createBasin({rules:215,controller:'adaptive',seed:1321,scale:1,gpu:false});
  t.after(()=>w.dispose());
  w.step();
  packView(w);
  const grid=w.state.spatialGrid;
  const b=w.population.find(b=>b.numEaterNodes);
  const mouth=b.massPoints.find(m=>m.nodeType===N.EATER);
  const seed={kind:'seed',x:mouth.pos.x+26,y:mouth.pos.y,embryo:()=>assert.fail('read embryo')};
  const vector={x:.75,y:0};
  const x=mouth.pos.x;
  mouth.pos.x-=2;
  grid.surfaceTick=w.tick-1;
  grid.watchCourse(b,mouth,seed,vector,true);
  mouth.pos.x=x;
  grid.surfaceTick=w.tick;
  grid.watchCourse(b,mouth,seed,vector,true);
  const packet=structuredClone(packView(w,b.id).packet);
  const view=unpackDisplay(packet);
  assert.equal(view.pursuit.seed,true);
  assert.deepEqual(view.course,{index:b.massPoints.indexOf(mouth),x:seed.x,y:seed.y,radius:SEED_RADIUS,ax:.75,ay:0,seed:true});
  assert.equal(unpackDisplay({...packet,pursuit:{...packet.pursuit,seed:1}}).pursuit,null);
  seed.consumed=true;
  unpackDisplay(packView(w,b.id).packet,view);
  assert.equal(view.pursuit,null);
  assert.equal(view.course,null);
});

test('no stale marker for a drained mouth, missed scan, or reused grain',()=>{
  const {w,b,mouth,grain,grid,sample}=fixture();
  sample();
  assert.ok(courseDetail(w,b));
  grain.walkKey++;
  assert.equal(courseDetail(w,b),undefined);
  sample();
  grain.walkAge--;
  assert.equal(courseDetail(w,b),undefined);
  sample();
  grain.pos.x=120;
  assert.equal(courseDetail(w,b),undefined);
  sample();
  grain.pos.x=24;
  assert.equal(courseDetail(w,b),undefined);
  sample();
  mouth.localPower=0;
  assert.equal(courseDetail(w,b),undefined);
  sample();
  mouth.localPower=1;
  assert.equal(courseDetail(w,b),undefined);
  sample();
  grid.observeFood={course(b,m,q,v){ v.off=true; }};
  sample();
  assert.equal(courseDetail(w,b),undefined);
});

test('following a tiny body below eye zoom draws just its own target and direction',t=>{
  const {w,b,sample}=fixture();
  sample();
  const calls=[];
  const ctx = new Proxy({}, {get:(_,key)=>(...args)=>calls.push([key,...args])});
  const canvas={getContext:()=>ctx}, draw=visionLayer(canvas);
  const view={x:0,y:12,z:.75,w:600,h:400};
  const previous=globalThis.devicePixelRatio;
  globalThis.devicePixelRatio=1;
  t.after(()=>{ if (previous===undefined) delete globalThis.devicePixelRatio; else globalThis.devicePixelRatio=previous; });
  draw(w,view,null,null,null,b);
  assert.equal(canvas.hidden,false);
  const arcs=calls.filter(a=>a[0]==='arc');
  assert.equal(arcs.length,4);
  for (const arc of arcs) assert.deepEqual(arc.slice(1,4),[24,0,7.75]);
  assert.deepEqual(calls.find(a=>a[0]==='rotate'),['rotate',0]);
  draw(w,view,null);
  assert.equal(canvas.hidden,true);
});

test('a live R207 pursuit reaches the selected frame without changing simulation state',async t=>{
  const options={rules:207,controller:'adaptive',seed:1321,scale:1,gpu:false};
  const w=await createBasin(options), plain=await createBasin(options);
  t.after(()=>{w.dispose();plain.dispose();});
  packView(w);
  let pick;
  for (let i=0;i<30 && !pick;i++) {
    w.step();plain.step();
    pick=packView(w).packet.pursuit;
  }
  assert.ok(pick);
  const view=unpackDisplay(structuredClone(packView(w,pick.id).packet));
  assert.deepEqual(view.pursuit,pick);
  assert.deepEqual(view.course,courseDetail(w,w.living.get(pick.id)));
  assert.ok(readsGeometryOnly(w.state.spatialGrid));
  assert.equal(await digest(w),await digest(plain));
  unpackDisplay(packView(w).packet,view);
  assert.equal(view.course,null);
});
