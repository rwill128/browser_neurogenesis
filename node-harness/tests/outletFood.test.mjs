import test from 'node:test';
import assert from 'node:assert/strict';
import { digest } from '../../scripts/replay-world.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { takeFood } from '../../sim-server/public/full-sim/js/classes/Particle.js';
import { openingFood } from '../../sim-server/public/observatory/bearingPursuit.mjs';
import { outletFood } from '../../sim-server/public/observatory/outletFood.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

function scene() {
  const mouth = { nodeType:N.EATER, pos:{x:198,y:98}, radius:1 };
  const other = { ...mouth, pos:{x:105,y:50} };
  const b = { id:5, massPoints:[other,mouth] };
  const grain = { pos:{x:2,y:1}, radius:1, vel:{x:0,y:.1}, walkKey:7, walkAge:10,
    life:.8, lifeDecay:.002, planktonEnergy:64 };
  const w = { tick:10, width:200, height:100, living:new Map([[5,b]]), state:{particles:[grain]} };
  return { w,b,mouth,other,grain };
}

test('a grain touching only the fringe ceases to be a pursuit opportunity in R205', () => {
  const { w,b,grain } = scene();
  b.surfaceGenes = { fringe:.5 };
  w.rules = 205;
  const a = outletFood(w,b);
  assert.equal(a.target.mouthRadius,1.5);
  assert.equal(a.sample().gap,2.5);
  w.tick++;
  grain.pos = { x:.25, y:98 };
  a.feeding(b);
  assert.equal(a.sample().gap,-.25);
  assert.equal(openingFood(w,b),null);
  w.rules = 204;
  assert.equal(openingFood(w,b).gap,.25);
});

test('the opening uses a 48-unit edge gap, intact stock and exact cross-world matching', () => {
  const { w,b,grain } = scene();
  grain.pos = {x:48,y:98};
  const closer = (x, fields) => ({...grain,pos:{x,y:98},...fields});
  w.state.particles.unshift(closer(0), closer(1,{foodFraction:.5}), closer(2,{life:0}));
  assert.equal(openingFood(w,b),null);
  const { target } = outletFood(w,b);
  assert.deepEqual([target.index,target.cell,target.gap],[3,2,48]);
  const copy = structuredClone(w);
  assert.deepEqual(outletFood(copy,copy.living.get(5),target).target,target);
  const mismatch = expected => assert.throws(()=>outletFood(w,b,expected),/opening food target changed/);
  for (const k of Object.keys(target)) mismatch({...target,[k]:'different'});
  mismatch(null);
  mismatch({...target,extra:true});
  const missing = {...target};
  delete missing.eye;
  mismatch(missing);
  grain.pos.x += .001;
  mismatch(target);
  const empty = outletFood(w,b,null);
  assert.equal(empty.sample(),null);
  grain.pos.x = 1;
  w.tick++;
  empty.feeding(b);
  assert.equal(empty.sample(),null);
});

test('the same mouth and grain survive compaction, shared bites and two world seams', () => {
  const { w,b,mouth,other,grain } = scene();
  const twin = structuredClone(grain);
  w.state.particles.push(twin);
  const a = outletFood(w,b);
  const start = a.sample();
  assert.deepEqual(start,{x:198,y:98,radius:1,fx:2,fy:1,foodRadius:1,cell:2,gap:3,paid:0});
  assert.throws(()=>a.sample(),/once/);
  w.tick++;
  w.state.particles.reverse();
  const neighbor = {id:10,massPoints:[structuredClone(mouth)]};
  a.feeding(neighbor);
  a.bite(neighbor,neighbor.massPoints[0],grain,takeFood(grain,64,0,48));
  other.pos = {x:2,y:1};
  a.feeding(b);
  a.bite(b,mouth,twin,8);
  a.bite(b,other,grain,takeFood(grain,64,0,12));
  const share = a.sample();
  assert.deepEqual(share,{...start,foodRadius:.5,gap:3.5,
    others:[{id:10,cell:1,paid:48},{id:5,cell:1,paid:12}]});

  w.tick++;
  b.massPoints.shift();
  mouth.pos.x = 201;
  mouth.pos.y = 101;
  a.feeding(b);
  a.bite(b,mouth,grain,takeFood(grain,64,0,100));
  assert.ok(grain.isEaten);
  mouth.pos.x = 28;
  grain.pos.y = 55;
  b.massPoints.pop();
  w.living.delete(b.id);
  assert.deepEqual(a.sample(),{x:201,y:101,radius:1,fx:2,fy:1,foodRadius:.25,cell:1,gap:-.25,paid:4});
  assert.equal(start.x,198);
  w.tick++;
  assert.equal(a.sample(),null);
});

test('no stale pose, substituted tissue or reused grain after loss before the scan', () => {
  for (const lose of [
    ({grain})=>{ grain.life = 0; },
    ({grain})=>{ grain.isEaten = true; },
    ({grain})=>{ grain.walkAge = 0; },
    ({grain})=>{ grain.walkKey++; },
    ({w,grain})=>{ w.state.particles[0] = structuredClone(grain); },
    ({mouth})=>{ mouth.detached = true; },
    ({b,mouth})=>{ b.massPoints[1] = structuredClone(mouth); },
    ({w,b})=>{ w.living.set(b.id,structuredClone(b)); },
  ]) {
    const s = scene(), {w,b,grain} = s;
    const a = outletFood(w,b);
    assert.ok(a.sample());
    w.tick++;
    assert.equal(a.sample(),null);
    w.tick++;
    lose(s);
    a.feeding(b);
    assert.equal(a.sample(),null);
    w.tick++;
    Object.assign(grain,scene().grain);
    a.feeding(b);
    assert.equal(a.sample(),null);
  }
});

test('a real last payment retains its feeding pose and observation preserves the full world', async () => {
  async function run(observe) {
    const w = await createBasin({seed:4,habitat:'archipelago',scale:1,rules:138,gpu:false});
    try {
      const b = w.living.get(5), a = observe && outletFood(w,b);
      if (a) w.state.spatialGrid.observeFood = {sight(){},feeding:a.feeding,bite:a.bite};
      const frames = [];
      for (let i=0; i<=13; i++) {
        if (i) w.step();
        if (a) frames.push(a.sample());
      }
      return { hash:await digest(w), frames, income:b.energyGainedFromEating };
    } finally { w.dispose(); }
  }
  const control = await run(false);
  const {hash,frames} = await run(true);
  assert.equal(hash,control.hash);
  assert.ok(frames.slice(0,12).every(r=>r.cell===9 && r.gap>0 && r.paid===0));
  assert.ok(frames[12].gap<0 && frames[12].paid>65);
  assert.equal(frames[12].paid,control.income);
  assert.equal(frames[13],null);
});

test('a single-motor comparison follows the same opening mouth even if its target disappears', async t=>{
  const { pairedTrial }=await import('../../sim-server/public/observatory/pairedTrial.mjs');
  const { saveStream }=await import('../../sim-server/public/observatory/checkpoints.mjs');
  const w=await createBasin({seed:4,habitat:'archipelago',scale:1,rules:138,gpu:false});
  t.after(()=>w.dispose());
  const b=w.living.get(5);
  const motor=b.massPoints.findIndex(p=>p.nodeType===N.JET || p.nodeType===N.SWIMMER)+1;
  assert.ok(motor);
  const blob=await new Response(saveStream(w)).blob();
  const r=await pairedTrial(blob,{id:5,mode:'motor',ticks:120,start:w.tick,outlet:motor},null,false);
  const [a,c]=r.arms;
  assert.equal(a.foodTarget.cell,9);
  assert.deepEqual(a.foodTarget,c.foodTarget);
  assert.deepEqual(a.frames[0].reach,c.frames[0].reach);
  assert.equal(a.frames[12].reach.paid,a.frames[12].loose);
  assert.ok(a.frames[12].reach.gap<0 && a.frames[12].reach.paid>65);
  assert.equal(a.frames[13].reach,null);
  assert.equal(a.frames.at(-1).reach,null);
  assert.equal(w.tick,0);
});
