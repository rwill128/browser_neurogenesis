import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareTissuePower } from '../../sim-server/public/full-sim/js/classes/tissuePower.mjs';
import { applyBends, bindBends, shedBends } from '../../sim-server/public/full-sim/js/engine/bending.mjs';
import { activateFlexion, muscleTorque } from '../../sim-server/public/full-sim/js/engine/flexion.mjs';
import { applyLinkDrag } from '../../sim-server/public/full-sim/js/engine/linkDrag.mjs';

const dt = 1/60;
const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-9, a + ' differs from ' + b);
const vector = (p,q) => { near(p.x,q.x); near(p.y,q.y); };
function rotated(x,y,angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return {x:c*x-s*y, y:s*x+c*y};
}

function spine(n = 7) {
  const blueprintPoints = Array.from({length:n}, (_,i) => ({
    relX:5*i, relY:i%3, segmentSite:8*(i+1), bending:.8,
    flexGene:{strength:.8, pace:.3+.05*i, coupling:.7, offset:.7, feedback:.85},
  }));
  const massPoints = blueprintPoints.map((p,i) => {
    const pos = {x:p.relX+17, y:p.relY-4};
    return {pos, prevPos:{...pos}, invMass:1/(1+.2*i), localReserve:50, force:{x:0,y:0}};
  });
  const springs = massPoints.slice(1).map((p2,i) => ({p1:massPoints[i],p2}));
  const blueprintSprings = springs.map((s,i) => ({p1Index:i,p2Index:i+1}));
  const body = {blueprintPoints, blueprintSprings, massPoints, springs, creatureEnergy:n*50, currentMaxEnergy:n*100};
  bindBends(body, 0, () => assert.fail('no mutation'));
  assert.equal(body.bends.length, n-2);
  for (const {flexor:f} of body.bends) f.phase = .3*f.section;
  return body;
}

test('active hinges bend the spine without applying net force or torque at any heading', () => {
  function load(angle) {
    const b = spine();
    b.massPoints[2].pos.y += .4; // exercise strain feedback in a moving hinge
    for (const p of b.massPoints) for (const key of ['pos','prevPos']) {
      const q = rotated(p[key].x,p[key].y,angle);
      p[key] = {x:q.x+45, y:q.y+13};
    }
    const passive = structuredClone(b);
    assert.ok(activateFlexion(b, dt) > 0);
    applyBends(b, dt);
    applyBends(passive, dt);
    let x=0, y=0, torque=0;
    const active = b.massPoints.map(({pos,force},i) => {
      const f = passive.massPoints[i].force;
      const u=force.x-f.x, v=force.y-f.y;
      x+=u;
      y+=v;
      torque+=pos.x*v-pos.y*u;
      return {x:u,y:v};
    });
    near(x,0);
    near(y,0);
    near(torque,0);
    assert.ok(active.some(f => Math.hypot(f.x,f.y) > .01));
    return active;
  }
  const angle=1.27, x=load(0), y=load(angle);
  x.forEach((f,i) => vector(y[i],rotated(f.x,f.y,angle)));
});

test('a depleted pivot cannot use its neighbors’ reserves and recovers when resupplied', () => {
  const b=spine(3), j=b.bends[0];
  j.c.localReserve=0;
  b.creatureEnergy=100;
  prepareTissuePower(b,187);
  const phase=j.flexor.phase;
  assert.equal(activateFlexion(b,dt),0);
  assert.equal(j.flexor.phase,phase);
  assert.equal(j.flexor.effort,0);
  j.c.localReserve=40;
  b.creatureEnergy+=40;
  prepareTissuePower(b,187);
  const bill=activateFlexion(b,dt)*dt;
  assert.ok(bill > 0 && j.flexor.effort > 0);
  near(bill,40-j.c.localReserve);
  near(bill,b.energyCostFromMuscleTension);
  // The last withdrawal can occur after opening power has been computed.
  j.c.localReserve=0;
  assert.equal(activateFlexion(b,dt),0);
  assert.equal(j.flexor.effort,0);
  assert.equal(j.a.localReserve,50);
  assert.equal(j.b.localReserve,50);
});

test('positive angular work spends only available local energy and braking earns no energy', () => {
  const b=spine(3), j=b.bends[0];
  activateFlexion(b,dt);
  const gain=200, velocity=6;
  const before=b.creatureEnergy;
  const torque=muscleTorque(b,j,gain,velocity,dt);
  const paid=before-b.creatureEnergy;
  assert.ok(torque > 0 && paid > 0);
  near(paid,b.energyCostFromMuscleWork);
  j.c.localReserve=paid/4;
  near(muscleTorque(b,j,gain,velocity,dt),torque/4);
  near(j.c.localReserve,0);
  near(muscleTorque(b,j,gain,velocity,dt),0);
  const stock=b.creatureEnergy;
  muscleTorque(b,j,gain,-velocity,dt);
  assert.equal(b.creatureEnergy,stock);
  assert.equal(j.c.localReserve,0);
});

test('phase propagation uses the opening state regardless of traversal order and cannot jump a broken link', () => {
  const forward=spine(), reverse=structuredClone(forward);
  reverse.bends.reverse();
  const joint = (b,n) => b.bends.find(j=>j.flexor.section === n).flexor;
  for (let step=0; step<10; step++) {
    near(activateFlexion(forward,dt),activateFlexion(reverse,dt));
    for (let i=2; i<=6; i++) assert.deepEqual(joint(forward,i),joint(reverse,i));
  }
  const changed=structuredClone(forward);
  joint(changed,6).phase += .5;
  const control=structuredClone(forward);
  activateFlexion(control,dt);
  activateFlexion(changed,dt);
  assert.notEqual(joint(changed,5).phase,joint(control,5).phase);
  assert.equal(joint(changed,4).phase,joint(control,4).phase);
  // Populate both caches before cutting the joint between sections 3 and 4.
  for (const b of [forward,reverse]) {
    const [cut]=b.springs.splice(2,1);
    shedBends(b,new Set(),cut);
    assert.deepEqual(b.bends.map(j=>j.flexor.section).sort(),[2,5,6]);
  }
  joint(reverse,5).phase += .8;
  for (let i=0;i<8;i++) {
    activateFlexion(forward,dt);
    activateFlexion(reverse,dt);
    assert.equal(joint(forward,2).phase,joint(reverse,2).phase);
  }
  assert.notEqual(joint(forward,6).phase,joint(reverse,6).phase);
});

test('inhibiting one pivot interrupts communication until its tissue becomes active again', () => {
  const a=spine();
  activateFlexion(a,dt);
  const b=structuredClone(a);
  const hinge=(body,i)=>body.bends[i].flexor;
  const paused=hinge(a,2).phase;
  a.bends[2].c.dyeLoad=b.bends[2].c.dyeLoad=1;
  hinge(b,3).phase+=.8;
  for (let i=0;i<4;i++) {
    activateFlexion(a,dt);
    activateFlexion(b,dt);
    assert.equal(hinge(a,2).phase,paused);
    assert.equal(hinge(a,2).effort,0);
    assert.equal(hinge(a,1).phase,hinge(b,1).phase);
  }
  a.bends[2].c.dyeLoad=b.bends[2].c.dyeLoad=0;
  for (let i=0;i<2;i++) {
    activateFlexion(a,dt);
    activateFlexion(b,dt);
  }
  assert.notEqual(hinge(a,1).phase,hinge(b,1).phase);
});

// Specify velocities in world units. The field stores velocities in grid
// units, with intentionally different horizontal and vertical scales.
function rod({angle=0, vx=0, vy=0, flowX=0, flowY=0, land=0, coupling=1, girth=1, cap=100} = {}) {
  const settings={sx:2,sy:4,dt,epsilon:1e-8,cap};
  const wake=[];
  const field={
    IX:(x,y)=>{ assert.equal(x,5); assert.equal(y,3); return 0; },
    Vx:[flowX/settings.sx], Vy:[flowY/settings.sy], land:[land],
    addVelocity:(x,y,u,v)=>wake.push({x:u*settings.sx,y:v*settings.sy}),
  };
  const cells=[-3,3].map((length,i)=>{
    const delta=rotated(length,0,angle);
    const pos={x:11+delta.x,y:14+delta.y};
    return {pos, prevPos:{x:pos.x-dt*vx,y:pos.y-dt*vy}, mass:1+i, linkCount:1, radius:1, force:{x:0,y:0}};
  });
  applyLinkDrag({springs:[{p1:cells[0],p2:cells[1],girth}]},field,settings,coupling);
  vector(cells[0].force,cells[1].force);
  return {impulse:{x:cells[0].force.x*dt,y:cells[0].force.y*dt},wake};
}

test('a submerged rod damps transverse motion with a return impulse, and glides edge-on', () => {
  const {impulse,wake}=rod({vx:4,vy:3});
  near(impulse.x,0);
  assert.ok(impulse.y<0 && impulse.y>-3);
  assert.equal(wake.length,1);
  vector(wake[0],{x:0,y:-2*impulse.y});
  near(rod({vy:3,land:.5}).impulse.y,impulse.y/2);
  near(rod({flowY:-3}).impulse.y,impulse.y);
  assert.ok(Math.abs(rod({vy:3,girth:0}).impulse.y)<Math.abs(impulse.y));
  for (const input of [{vx:5}, {vy:5,land:1}, {vy:5,coupling:0}, {vy:5,flowY:5}, {}]) {
    const r=rod(input);
    vector(r.impulse,{x:0,y:0});
    assert.equal(r.wake.length,0);
  }
});

test('rotating the link and its water-relative velocity rotates its impulse and wake', () => {
  const initial=rod({vx:1,vy:4,flowX:3,flowY:.5});
  for (const angle of [Math.PI/2, Math.PI, -.77]) {
    const v=rotated(1,4,angle), u=rotated(3,.5,angle);
    const r=rod({angle,vx:v.x,vy:v.y,flowX:u.x,flowY:u.y});
    vector(r.impulse,rotated(initial.impulse.x,initial.impulse.y,angle));
    vector(r.wake[0],rotated(initial.wake[0].x,initial.wake[0].y,angle));
  }
});

test('still water cannot add kinetic energy through any of the links at a heavily braced hub', () => {
  const positions=[[0,0],[4,1],[1,4],[-2,4],[-4,1],[-5,-4],[1,-3],[4,-2]];
  const cells=positions.map(([x,y],i)=>{
    const pos={x:x+11,y:y+14};
    return {pos,prevPos:{x:pos.x-dt*(y+3),y:pos.y-dt*(x-1)}, force:{x:0,y:0},
      mass:i ? .5+i/3 : .3, radius:1, linkCount:i ? 1 : positions.length-1};
  });
  const springs=cells.slice(1).map(p2=>({p1:cells[0],p2,girth:1}));
  const kinetic=()=>cells.reduce((sum,p)=>{
    const vx=(p.pos.x-p.prevPos.x)/dt+p.force.x*dt/p.mass;
    const vy=(p.pos.y-p.prevPos.y)/dt+p.force.y*dt/p.mass;
    return sum+.5*p.mass*(vx*vx+vy*vy);
  },0);
  const before=kinetic();
  applyLinkDrag({springs},{IX:()=>0,Vx:[0],Vy:[0]},{dt,sx:1,sy:1,cap:1,epsilon:1e-8},1);
  assert.ok(kinetic()<before);
});

test('a spine without jets or swimmers can vary the pace of its hinges across a slope', () => {
  function bent(response) {
    const b=spine();
    b.getAveragePosition=()=>({x:32,y:-3});
    b.absoluteAgeTicks=0;
    b.motionGene={depthMemory:.5,trendDrive:.5,gradientDrive:response};
    activateFlexion(b,dt,{depthField:[0,.1,.3,.5,.7,.9,1]},{index:i=>i});
    assert.equal(b.depthSense.trend,0);
    assert.ok(b.energyCostFromMuscleTension>0);
    return b.bends.map(j=>j.flexor.phase);
  }
  const neutral=bent(.5), positive=bent(1), negative=bent(0);
  assert.ok(positive[0]<neutral[0] && neutral[0]<negative[0]);
  assert.ok(positive[4]>neutral[4] && neutral[4]>negative[4]);
});
