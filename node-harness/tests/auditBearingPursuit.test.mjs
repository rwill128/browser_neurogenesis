import test from 'node:test';
import assert from 'node:assert/strict';
import { digest } from '../../scripts/replay-world.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { createBearingPursuit, openingFood, OPENING_GAP, PURSUIT_TICKS } from '../../sim-server/public/observatory/bearingPursuit.mjs';
import { loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { runArm } from '../../sim-server/public/observatory/pairedTrial.mjs';
import { reversedInput } from '../../sim-server/public/observatory/foodBearing.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

function scene(target) {
  const cell = (x, y, nodeType = N.EATER) => ({ pos:{x,y}, nodeType, radius:1 });
  const m = cell(98,58), n = cell(65,25), eye = cell(0,0,N.EYE);
  eye.eyeTransmission = .5;
  const b = {id:5, massPoints:[m,eye,n]};
  const p = {pos:{x:2,y:1}, vel:{x:.1,y:.2}, radius:1, walkAge:2, walkKey:19,
    life:1, lifeDecay:.001, planktonEnergy:70};
  const w = {tick:10, width:100, height:60, living:new Map([[b.id,b]]), state:{particles:[]}};
  const a = createBearingPursuit(w,b,{target});
  a.sample(w,b);
  // Emitted after the fork. Even the complete walk key need not be unique.
  w.state.particles.push(structuredClone(p),p);
  w.tick++;
  return {w,b,m,n,eye,p,a};
}

test('first new target must clear all mouths, including across both seams', () => {
  const {w,b,m,n,eye,p,a} = scene();
  const [paid] = w.state.particles;
  const touched = structuredClone(p), overlap = structuredClone(p);
  w.state.particles.push(touched,overlap);
  a.bite(b,m,paid,3);
  a.contact(b,m,touched);
  n.pos = {x:2,y:2};
  assert.equal(a.sight(b,eye,overlap),false);
  n.pos = {x:30,y:30};
  for (const q of [paid,touched,overlap]) assert.equal(a.sight(b,eye,q),false);
  assert.equal(a.sight({...b},eye,p),false);
  assert.equal(a.summary(),null);
  assert.equal(a.sight(b,eye,p),true);
  assert.equal(a.sight(b,eye,p),false);
  assert.equal(a.particle,p);
  assert.deepEqual(a.current,{gap:3,cell:1});
  assert.equal(a.target.index,1);
  // A replacement in the same array slot with the very same attributes
  // must never get credit. The original particle stays under observation.
  w.state.particles.reverse();
  a.bite(b,m,w.state.particles[1],12);
  m.detached = true;
  n.pos = {x:99,y:1};
  a.sample(w,b);
  assert.deepEqual(a.current,{gap:1,cell:3});
  const r = a.summary();
  assert.deepEqual([r.eye,r.closest,r.closestCell,r.closure,r.amount,r.reason],[2,1,3,2,0,'censored']);
});

test('match the exact first sight before the arms diverge, never a later lookalike', () => {
  const s = scene();
  s.a.sight(s.b,s.eye,s.p);
  const target = JSON.parse(JSON.stringify(s.a.target));
  const same = scene(target);
  assert.ok(same.a.sight(same.b,same.eye,same.p));
  for (const field of ['tick','key','age','index','x','vy','life','stock','mouthRadius','signal']) {
    const {b,eye,p,a} = scene({...target,[field]:target[field]+.001});
    assert.throws(()=>a.sight(b,eye,p), /sighting changed/);
  }
  assert.throws(()=>scene(target).a.sample(), /Missing the matched/);
  same.w.tick++;
  assert.throws(()=>same.a.sample(), /each completed/);
});

test('measure at first touch before withdrawal, count later shares only from that disk', () => {
  const {w,b,m,eye,p,a} = scene();
  a.sight(b,eye,p);
  a.sample();
  w.tick++;
  p.radius = .75;
  a.bite({id:6},m,p,9);
  m.pos = {x:.5,y:1};
  a.contact(b,m,p); // At capacity. Actual overlap is .25 at this moment.
  m.pos = {x:2,y:1};
  a.sample();
  assert.equal(a.summary().caught,null);
  assert.equal(a.summary().closest,-.25);
  w.tick++;
  p.radius = .25;
  a.bite(b,m,p,4);
  a.bite(b,m,{...p},7);
  a.sample();
  assert.equal(a.particle,p);
  w.tick++;
  p.isEaten = true;
  a.bite(b,m,p,3);
  w.living.delete(b.id);
  a.sample();
  const r = a.summary();
  assert.deepEqual([r.contact,r.caught,r.closestTick,r.closest,r.bites,r.amount,r.reason],
    [12,13,12,-.25,2,7,'ate']);
  assert.equal(a.current,null);
  assert.equal(a.particle,null);
});

test('bite alone reconstructs pre-payment gap even after two successive partial withdrawals', () => {
  const {b,m,eye,p,a} = scene();
  a.sight(b,eye,p);
  p.radius = .8;
  a.bite({id:2},m,p,5);
  m.pos = {x:.5,y:1};
  p.radius = .15;
  a.bite(b,m,p,4);
  a.sample();
  assert.ok(Math.abs(a.summary().closest + .3) < 1e-12);
  assert.equal(a.summary().caught,11);
  assert.equal(a.summary().amount,4);
});

test('first-step disappearance, competing intake and death leave the unmeasured distance null', () => {
  for (const event of ['expiry','reuse','taken','death']) {
    const {w,b,m,eye,p,a} = scene();
    a.sight(b,eye,p);
    if (event === 'expiry') p.life = 0;
    if (event === 'reuse') p.walkAge = 0;
    if (event === 'taken') {
      p.isEaten = true;
      a.bite({id:0},m,p,6);
    }
    if (event === 'death') w.living.set(b.id,{...b});
    a.sample();
    const r = a.summary();
    assert.equal(r.reason,['expiry','reuse'].includes(event) ? 'gone' : event);
    assert.equal(r.consumedBy,event === 'taken' ? 0 : null);
    assert.deepEqual([r.amount,r.caught,r.closest,r.closure,r.steps],[0,null,null,null,1]);
    assert.equal(a.current,null);
  }
});

test('the window covers exactly sixty feeding passes including the sight tick', () => {
  const {w,b,m,eye,p,a} = scene();
  a.sight(b,eye,p);
  m.pos = {x:96,y:1};
  for (let i=0; i<60; i++,w.tick++) a.sample();
  const r = a.summary();
  assert.deepEqual([r.reason,r.sight,r.end,r.steps,r.closest,r.closure],['elapsed',11,70,60,4,-1]);
  assert.equal(a.current.gap,4);
  assert.equal(a.particle,null);
  a.bite(b,m,p,4);
  a.sample();
  assert.deepEqual(a.summary(),r);
  assert.equal(a.current,null);
});

test('split selection uses the closest intact edge across both seams, with slot order breaking ties', () => {
  const {w,b,p} = scene();
  const disk = (x,y,fields) => ({...p,pos:{x,y},...fields});
  // Both mouths must clear the candidate. A closer center alone does not
  // beat a smaller edge gap. Intact detritus is eligible too.
  const scrap = disk(2,1,{radius:2.5,detritusEnergy:19});
  delete scrap.planktonEnergy;
  w.state.particles = [
    disk(65,25), disk(0,58), // overlap on mouth 3 and tangency on mouth 1
    disk(1,58,{foodFraction:.9}), disk(1,58,{isEaten:true}), disk(1,58,{life:0}),
    disk(1,58,{planktonEnergy:0}), disk(2,58,{radius:.75}), scrap,
    disk(69.5,25,{radius:2}), // same 1.5 gap to mouth 3
  ];
  const entry=openingFood(w,b);
  assert.deepEqual([entry.index,entry.cell,entry.gap,entry.stock,entry.detritus],[7,1,1.5,19,true]);
  assert.equal(entry.eye,null);
  assert.ok(!('signal' in entry));
  const a=createBearingPursuit(w,b,{atSplit:true,target:structuredClone(entry)});
  assert.equal(a.particle,scrap);
  assert.deepEqual(a.current,{cell:1,gap:1.5});
  a.sample();
  assert.deepEqual([a.summary().sight,a.summary().closestTick,a.summary().steps],[null,w.tick,1]);
  b.massPoints[0].detached=true;
  assert.equal(openingFood(w,b).cell,3);
});

test('split arms match the opening state exactly and an empty split cannot enroll a later sighting', () => {
  const {w,b,m,n,eye,p} = scene();
  p.pos={x:OPENING_GAP,y:58}; // through the seam plus both radii
  w.state.particles=[p];
  const target=openingFood(w,b);
  assert.equal(target.gap,OPENING_GAP);
  const begin=expected=>createBearingPursuit(w,b,{atSplit:true,target:expected});
  assert.deepEqual(begin(JSON.parse(JSON.stringify(target))).target,target);
  for (const key of ['tick','index','key','age','x','vy','stock','mouthX','gap'])
    assert.throws(()=>begin({...target,[key]:target[key]+.01}),/opening particle changed/);
  assert.throws(()=>begin(null),/opening particle changed/);
  p.pos.x+=.01;
  assert.equal(openingFood(w,b),null);
  assert.throws(()=>begin(target),/opening particle changed/);
  const empty=begin(null);
  empty.sample();
  p.pos.x=2;
  w.tick++;
  assert.ok(openingFood(w,b));
  assert.equal(empty.sight(b,eye,p),false);
  empty.bite(b,m,p,4);
  empty.sample();
  assert.equal(empty.particle,null);
  assert.equal(empty.summary(),null);
  m.detached=n.detached=true;
  assert.equal(openingFood(w,b),null);
});

test('split tracking keeps the same disk for 120 steps, independent of sightings and compaction', () => {
  const {w,b,m,eye,p} = scene();
  const a=createBearingPursuit(w,b,{atSplit:true}), start=w.tick;
  const [chosen]=w.state.particles;
  assert.equal(a.particle,chosen);
  a.sample();
  w.state.particles.reverse(); // same key and geometry, now occupying the original slot
  for (let step=1;step<=120;step++) {
    w.tick++;
    if (step===1) {
      assert.equal(a.sight(b,eye,p),false);
      a.bite(b,m,p,8);
      assert.equal(a.summary().contact,null);
    }
    if (step===75) {
      assert.equal(a.sight(b,eye,chosen),false);
      assert.equal(a.particle,chosen);
      assert.equal(a.summary().reason,'censored');
      assert.equal(a.summary().amount,0);
    }
    if (step===120) {
      m.pos={x:1,y:1};
      chosen.isEaten=true;
      a.bite(b,m,chosen,6);
    }
    a.sample();
  }
  const r=a.summary();
  assert.deepEqual([r.steps,r.end,r.sight,r.eye,r.reason],[121,start+120,null,null,'ate']);
  assert.deepEqual([r.contact,r.caught,r.closest,r.amount,r.bites,r.consumedBy],[w.tick,w.tick,-1,6,1,b.id]);
  assert.equal(a.particle,null);
});

test('a competitor can take the split target even after a partial share and a change of nearest mouth', () => {
  const {w,b,m,n} = scene();
  const a=createBearingPursuit(w,b,{atSplit:true}), p=a.particle;
  a.sample();
  w.tick++;
  p.radius=.5;
  p.foodFraction=.25;
  a.bite({id:8},m,p,12);
  n.pos={x:4,y:1};
  a.sample();
  assert.deepEqual(a.current,{cell:3,gap:.5});
  w.tick++;
  p.isEaten=true;
  a.bite({id:0},m,p,4);
  a.sample();
  const r=a.summary();
  assert.deepEqual([r.reason,r.consumedBy,r.contact,r.caught,r.amount,r.bites],['taken',0,null,null,0,0]);
  assert.deepEqual([r.closest,r.closestCell,r.closure,r.steps],[.5,3,2.5,3]);
  assert.equal(a.current,null);
  w.tick++;
  a.bite(b,n,w.state.particles[1],6);
  a.sample();
  assert.deepEqual(a.summary(),r);
});

test('identical CPU restores see the same grain, then changing its bearing can change the physical gap', async t => {
  const control = await createBasin({seed:4,habitat:'archipelago',scale:1,rules:138,gpu:false});
  t.after(()=>control.dispose());
  const file = await new Response(saveStream(control)).blob();
  for (let i=0; i<PURSUIT_TICKS; i++) control.step();
  const reference = await digest(control);
  async function trial(mode, match) {
    const w = await loadStream(file.stream(),undefined,{gpu:false});
    try {
      const arm = await runArm(w,5,PURSUIT_TICKS,mode,undefined,true,{bearing:match});
      if (mode === 'ordinary') assert.equal(await digest(w),reference);
      return arm;
    } finally { w.dispose(); }
  }
  const ordinary = await trial('ordinary',{});
  const turned = await trial('bearing',{target:ordinary.pursuit.target});
  assert.deepEqual(ordinary.pursuit.target,turned.pursuit.target);
  assert.equal(turned.first,1);
  for (const {pursuit:r,frames,views} of [ordinary,turned]) {
    assert.deepEqual([r.sight,r.eye,r.closestCell,r.caught,r.bites,r.consumedBy],[1,7,9,12,1,5]);
    assert.ok(r.amount > 65 && r.gap > 1 && r.closest < 0);
    assert.equal(frames.filter(f=>f.focus?.rays.length).length,views);
    assert.equal(frames[12].paid[2],r.amount);
    assert.equal(r.closure,r.gap);
    assert.equal(frames[12].focus.transfers[0].amount,r.amount);
    assert.equal(frames[12].focus.transfers[0].cell,9);
    assert.equal(frames[11].focus.transfers,undefined);
    assert.equal(frames[12].focus.target,null);
    assert.equal(frames[13].focus,undefined);
  }
  assert.ok(Math.abs(ordinary.pursuit.closest-turned.pursuit.closest) > .02);
});

test('seeing the particle again cannot paint sight lines into intervening blank frames', async t => {
  const w = await createBasin({seed:15,habitat:'archipelago',scale:1,rules:138,gpu:false});
  t.after(()=>w.dispose());
  const {views,frames,pursuit} = await runArm(w,9,PURSUIT_TICKS,'ordinary',undefined,true,{bearing:{}});
  const scans = frames.filter(f=>f.focus?.rays.length);
  assert.equal(pursuit.reason,'elapsed');
  assert.equal(scans.length,views);
  assert.ok(frames.indexOf(scans.at(-1)) > views);
});

test('only the three eyes on the chosen grain change, including retinal motion from the preceding tick', async t => {
  const w = await createBasin({seed:78,habitat:'archipelago',scale:1,rules:138,gpu:false});
  t.after(()=>w.dispose());
  w.step();
  const file = await new Response(saveStream(w)).blob();
  const b = w.living.get(3), seen = new Map();
  let expected, original, physical;
  // Independent calculation from the unmodified gathered input, before
  // the forward pass replaces memory or the solver moves the eyes.
  w.state.spatialGrid.observeFood = {
    sight(body,eye,p) {
      if (body === b) seen.set(eye,p);
    },
    decision(brain,input) {
      if (brain.softBody !== b) return;
      const target = seen.values().next().value;
      const eyes = [...seen.keys()].filter(p=>seen.get(p)===target);
      assert.deepEqual([eyes.length,seen.size],[3,4]);
      physical = [...seen.keys()].map(p=>[b.massPoints.indexOf(p),p.nearestTargetDirection]);
      original = input.slice();
      expected = reversedInput(brain,input,eyes);
    },
    bite() {},
  };
  w.step();
  delete w.state.spatialGrid.observeFood;
  const copy = await loadStream(file.stream(),undefined,{gpu:false});
  t.after(()=>copy.dispose());
  const a = await runArm(copy,3,1,'bearing');
  const body = copy.living.get(3), nd = body.brain.brainNode.neuronData;
  assert.equal(a.changed,1);
  assert.equal(a.frames[1].focus.rays.length,12);
  assert.ok(expected && nd.retinalWidth && nd.bodyMapWidth);
  for (const prefix of ['angle/','organ/','image/','slip/']) {
    assert.ok(nd.policyLayout.inputs.some((key,i)=>key.startsWith(prefix) && expected[i]!==original[i]),prefix);
  }
  assert.deepEqual(nd.pendingState,expected);
  for (const [i,angle] of physical) assert.equal(body.massPoints[i].nearestTargetDirection,angle);
});

test('without an eligible sighting both continuations have the same complete world state', async t => {
  const w = await createBasin({seed:4,habitat:'archipelago',scale:1,rules:138,gpu:false});
  t.after(()=>w.dispose());
  const id = w.population.find(b=>!b.numEaterNodes).id;
  const file = await new Response(saveStream(w)).blob();
  const normal = await runArm(w,id,5,'ordinary',undefined,false,{bearing:{}});
  assert.equal(normal.pursuit,null);
  const copy = await loadStream(file.stream(),undefined,{gpu:false});
  t.after(()=>copy.dispose());
  const other = await runArm(copy,id,5,'bearing',undefined,false,{bearing:{target:null}});
  assert.equal(other.changed,0);
  assert.deepEqual(other.frames,normal.frames);
  assert.equal(await digest(copy),await digest(w));
});
