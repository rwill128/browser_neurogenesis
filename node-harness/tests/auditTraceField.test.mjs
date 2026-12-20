import assert from 'node:assert/strict';
import test from 'node:test';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { TRACE_SLOT } from '../../sim-server/public/full-sim/js/classes/foodScent.mjs';
import { alignment, auditTraceField, contrast, nearestGrain, receptorFit, traceFieldObserver }
  from '../../scripts/audit-trace-field.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const grain = (x, y) => ({ pos:{ x, y }, radius:1, life:1, planktonEnergy:10 });
function indexed(food, width, height, size) {
  const cols = Math.ceil(width / size);
  const grid = Array.from({ length:cols*Math.ceil(height/size) }, () => [{ type:'body' }]);
  grid.pointCounts = new Uint32Array(grid.length).fill(1);
  grid.stationaryFoodCellSize = size;
  for (const particleRef of food) {
    const { x, y } = particleRef.pos;
    grid[Math.floor(x/size) + cols*Math.floor(y/size)].push({ particleRef });
  }
  return grid;
}

test('nearest stocked disk respects seams, earlier depletion, split buckets and incomplete square searches', () => {
  const a = grain(308, 224), b = { pos:{ x:10, y:10 }, life:1, detritusEnergy:2 };
  const c = grain(0,0);
  c.foodFraction = 0;
  const grid = indexed([a,b,c],310,225,24);
  const find = () => nearestGrain(grid,{x:1,y:1},310,225);
  assert.deepEqual(find(),{grain:a,x:-3,y:-2});
  a.isEaten = true;
  assert.equal(find().grain,b);
  b.life = 0;
  assert.equal(find(),undefined);
  // The first 52-unit square sees (50,50) but not (54,0).
  const far = grain(150,150), closer = grain(154,100);
  const more = indexed([far, closer],400,400,11);
  assert.equal(nearestGrain(more,{x:100,y:100},400,400).grain,closer);
});

test('reflection keeps range and along-current alignment but separates the two banks of a current', () => {
  const flow = {x:1,y:0}, cue = {x:4,y:3};
  assert.deepEqual(alignment(cue,cue,flow),{cosine:1,side:1});
  const mirror = alignment(cue,{x:4,y:-3},flow);
  assert.equal(mirror.cosine,7/25);
  assert.equal(mirror.side,-1);
  assert.equal(alignment(flow,cue,flow).side,0);
  assert.equal(alignment({x:0,y:0},cue,flow),undefined);
});

test('fit uses only live non-eye readings, needs two dimensions and respects actual stride', () => {
  const p = [[-1,0],[0,1],[1,0],[20,20],[-1,1]].map(([x,y]) => ({pos:{x,y},nodeType:N.EATER}));
  p[3].nodeType = N.EYE;
  p[4].detached = true;
  const input = [];
  for (let i=0;i<3;i++) input[7+16*i+TRACE_SLOT] = .5 + .25*p[i].pos.x - .125*p[i].pos.y;
  const {slope,span} = receptorFit(p,input,7,16);
  assert.ok(Math.abs(slope.x-.25) < 1e-12 && Math.abs(slope.y+.125) < 1e-12);
  assert.equal(span,.5);
  p[1].pos.y = .01;
  assert.equal(receptorFit(p,input,7,16).slope,undefined);
});

test('a switch compares the previous grain only while present, splits gaps and measures background at the actual center', () => {
  const length = 12, size = length*length;
  const fluid = { foodTrace:new Float32Array(size), scaleX:10, scaleY:10, size:length, referenceSize:length,
    Vx:new Float32Array(size), Vy:new Float32Array(size), periodic:true,
    IX:(x,y) => (x+length)%length + length*((y+length)%length) };
  fluid.foodTrace[fluid.IX(6,5)] = 1;
  assert.ok(contrast(fluid,{x:55,y:55}).x > 0);
  const b = {id:3, massPoints:[
    {nodeType:N.EATER, pos:{x:55,y:55}, radius:1},
    {nodeType:N.JET, invMass:1, pos:{x:55,y:57}}],
    getAveragePosition:()=>({x:55,y:56}), creatureEnergy:1, currentMaxEnergy:2};
  const a=grain(65,56), other=grain(43,56), particles=[a,other];
  const w = {fluid, tick:0, width:120, height:120, state:{particles,nutrientField:new Float32Array(size)}};
  const { observe,summary } = traceFieldObserver(w,5);
  function sample() {
    w.tick++;
    w.state.spatialGrid = indexed(particles,120,120,24);
    observe(b,new Float32Array(32),0,16);
  }
  sample();
  other.pos.x=50;
  sample();
  other.isEaten=true;
  sample();
  b.creatureEnergy=2;
  sample();
  b.creatureEnergy=1;
  w.state.nutrientField.fill(1);
  sample();
  const { atSwitch, counts, groups } = summary();
  assert.equal(groups.near.n,4);
  assert.equal(groups.switched.n,2);
  assert.equal(groups.afterGap.n,2);
  assert.equal(groups.belowBirthThreshold.n,3);
  assert.equal(groups.atLeastOne.n,1);
  assert.equal(counts.full,1);
  assert.equal(atSwitch.compared,1);
  assert.equal(atSwitch.closerToFormerBearing,1);
});

test('instrumenting real CPU decisions leaves the complete checkpoint identical', async () => {
  const make = () => createBasin({seed:4093, rules:133, scale:1, habitat:'basin',gpu:false});
  const a = await make(), b = await make();
  try {
    const ticks=12;
    for (let i=0;i<ticks;i++) a.step();
    const expect=await digest(a);
    const r = await auditTraceField(b,{ticks,expect});
    assert.equal(r.digest,expect);
    assert.ok(r.groups.near.n > 0 && r.groups.near.trace.n > 0);
    assert.equal(r.counts.equipped,r.groups.all.n+r.counts.full+r.counts.emptyWorld+r.counts.coincident);
    assert.equal(r.groups.near.n,r.groups.firstOfRun.n+(r.groups.continuing?.n ?? 0));
    assert.deepEqual(JSON.parse(JSON.stringify(r)),r);
    await assert.rejects(auditTraceField(b,{ticks:1,expect:'wrong'}),/Unexpected final digest/);
    assert.ok(!('observeTraceInputs' in b.state.spatialGrid));
  } finally { a.dispose(); b.dispose(); }
});
