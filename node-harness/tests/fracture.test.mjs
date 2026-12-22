import test from 'node:test';
import assert from 'node:assert/strict';
import { FRACTURE_RULES, woundJoint, advanceWounds, tearRatio } from '../../sim-server/public/full-sim/js/engine/fracture.mjs';
import { circulate } from '../../sim-server/public/full-sim/js/engine/circulation.mjs';
import { Spring } from '../../sim-server/public/full-sim/js/classes/Spring.js';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { loadFrames, checkpointFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { enableParallelWater } from '../../scripts/parallel-water.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const point = (x,localReserve=40) => ({pos:{x,y:0},prevPos:{x,y:0},radius:1,localReserve,
  applyForce(f) {this.fx=f.x;}});
const spring = (a,b) => new Spring(a,b,160,.25,2);
const hit = {nx:1,ny:0,width:1,cutWork:.01};

test('only the struck attachment frays after a puncture, and compression never opens a tear',()=>{
  const p=point(0), a=point(-2), b=point(2);
  const front=spring(p,a), back=spring(p,b);
  const body={springs:[back,front],creatureEnergy:120};
  woundJoint(body,p,{...hit,cutWork:0},{});
  assert.equal(front.fray,undefined);
  woundJoint(body,p,hit,{});
  assert.ok(front.fray>.7 && front.fray<.75);
  assert.equal(back.fray,undefined);
  a.pos.x=-1.9;
  assert.equal(tearRatio(front),0);
  assert.equal(advanceWounds(body,DT),undefined);
  a.pos.x=-2.1;
  b.pos.x=3;
  assert.equal(advanceWounds(body,DT),front);
  assert.equal(tearRatio(back),0);
});

test('partial repair spends only local supply and inherited renewal changes its rate',()=>{
  function repair(renewal,reserve) {
    const a=point(0,reserve), b=point(2,0), s=spring(a,b);
    const body={springs:[s],creatureEnergy:100,surfaceGenes:{renewal}};
    s.fray=.5;
    advanceWounds(body,DT);
    assert.equal(b.localReserve,0);
    assert.ok(Math.abs(body.creatureEnergy-100+reserve-a.localReserve)<1e-12);
    assert.ok(Math.abs((.5-s.fray)*3.2-(reserve-a.localReserve))<1e-12);
    return s.fray;
  }
  assert.equal(repair(1,0),.5);
  assert.ok(repair(1,30)<repair(0,30));
});

test('a narrowing link conducts less energy and carries less tension, with equal opposite reactions',()=>{
  const p=point(0), q=point(2,0), s=spring(p,q);
  const body={massPoints:[p,q],springs:[{...s,detached:true},s],currentMaxEnergy:100,creatureEnergy:40};
  s.fray=.8;
  circulate(body,{},true);
  assert.ok(Math.abs(q.localReserve-1)<1e-12);
  assert.equal(p.localReserve+q.localReserve,40);
  q.pos.x=q.prevPos.x=2.1;
  s.applyForce();
  assert.ok(p.fx>0 && p.fx<8);
  assert.equal(p.fx,-q.fx);
  q.pos.x=q.prevPos.x=1.9;
  s.applyForce();
  assert.ok(Math.abs(p.fx+16)<1e-12);
});

test('the same wild puncture, separation and first replacement survive a mid-fight save and worker handoff',async t=>{
  const options={scale:4,seed:1338,habitat:'archipelago',controller:'adaptive',gpu:false,rules:FRACTURE_RULES};
  const w=await createBasin(options);
  t.after(()=>w.dispose());
  const b=w.living.get(49);
  const initial=b.massPoints.slice();
  for(let i=0;i<30;i++) w.step();
  const edge=b.springs.find(s=>s.fray>.8);
  assert.ok(edge && tearRatio(edge)>1);
  const saved=edge.fray;
  edge.fray=1.1;
  assert.throws(()=>decodeBody(encodeBody(b),w.state,options.rules),/specimen/);
  edge.fray=saved;
  assert.throws(()=>decodeBody(encodeBody(b),w.state,options.rules-1),/specimen/);
  const copy=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>copy.dispose());
  await enableParallelWater(copy);
  w.step();copy.step();
  assert.deepEqual(initial.filter(p=>!b.massPoints.includes(p)).map(p=>p.policyOrigin),['locus/49/2','locus/49/3']);
  assert.equal(b.regeneration.jobs.length,2);
  assert.equal(await digest(copy),await digest(w));
  for(let i=31;i<68;i++){w.step();copy.step();}
  assert.equal(b.massPoints.at(-1).policyOrigin,'locus/49/2');
  assert.equal(b.regeneration.jobs.length,1);
  assert.equal(await digest(copy),await digest(w));
});
