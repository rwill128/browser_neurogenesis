import test from 'node:test';
import assert from 'node:assert/strict';
import { transportDye } from '../../sim-server/public/observatory/dyeTransport.mjs';
import { FlowInputs } from '../../sim-server/public/observatory/flow.mjs';
import { setAffinity, affinityUpkeep } from '../../sim-server/public/full-sim/js/classes/dyeAffinity.mjs';
import { dyeFlowAges } from '../../sim-server/public/full-sim/js/classes/dyeFlow.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { sampleChemistry, dyeActivity } from '../../sim-server/public/full-sim/js/classes/dyeChemistry.mjs';

const dt=1/60, rate=-Math.expm1(-9*dt);
const near=(a,b,tol=1e-5)=>assert.ok(Math.abs(a-b)<tol, a+' differs from '+b);
function field(n=8) {
  const planes=Array.from({length:3},()=>new Float32Array(n*n));
  return {size:n,scaleX:1,scaleY:1,planes,densityR:planes[0],densityG:planes[1],densityB:planes[2],
    IX:(x,y)=>((y+n)%n)*n+(x+n)%n,
    paint(x,y,...rgb) { planes.forEach((p,k)=>p[this.IX(x,y)]=rgb[k]); },
    at(x,y) {return planes.map(p=>p[this.IX(x,y)]);},
    total() {return planes.map(p=>p.reduce((s,v)=>s+v,0));} };
}
const point=(x,y,band,strength)=>({pos:{x:x+.5,y:y+.5},dyeAffinity:setAffinity(0,band,strength)});
const animal=p=>({massPoints:[p],currentMaxEnergy:10,creatureEnergy:8});

test('a cyan pull across a seam leaves gray and excess green, a red push sends red out independently',()=>{
  const f=field(), p=point(0,0,3,1);
  p.dyeAffinity=setAffinity(p.dyeAffinity,0,-1);
  f.paint(7,0,10,110,60);
  f.paint(0,0,30,0,0);
  const seen=[], marked=[];
  f.markCarrierCell=(x,y)=>marked.push(f.IX(x,y));
  transportDye(f,[animal(p)],dt,40,{observeDyeTransport:(b,p,k,m)=>seen[k]=m});
  near(f.at(0,0)[1],50*rate);
  near(f.at(0,0)[2],50*rate);
  near(f.at(7,0)[1]-f.at(7,0)[2],50);
  near(seen[3],50*rate);
  near(seen[0],30*(1-Math.exp(-36*dt)));
  assert.equal(new Set(marked).size,5);
  assert.equal(dyeFlowAges(p,40),1+(1<<15));
  f.total().forEach((v,i)=>near(v,[40,110,60][i]));
  assert.equal(affinityUpkeep(p.dyeAffinity),.24);
  assert.equal(affinityUpkeep(0),0);
});

test('equal opposing potentials cancel before withdrawals and never report a transfer',()=>{
  const f=field(), a=point(1,1,2,1), b=point(1,1,2,-1);
  f.paint(1,1,0,60,0);
  f.paint(2,1,0,35,0);
  const before=structuredClone(f.planes);
  transportDye(f,[animal(a),animal(b)],dt,1);
  assert.deepEqual(f.planes,before);
  assert.equal(dyeFlowAges(a,1)|dyeFlowAges(b,1),0);
  // Two adjacent attractors apply equal pressure to the shared face.
  b.dyeAffinity=a.dyeAffinity;
  b.pos.x++;
  transportDye(f,[animal(a),animal(b)],dt,2);
  assert.deepEqual(f.planes,before);
});

test('opening reserves, venom and hardening constrain transport even when the cached motor state is stale',()=>{
  function pull(changes) {
    const f=field(), p=Object.assign(point(1,1,4,1),{localPower:0,isGrabbing:true,canBeGrabber:true},changes);
    f.paint(1,0,0,0,100);
    transportDye(f,[animal(p)],dt,1);
    assert.equal(p.isGrabbing,true);
    return f.at(1,1)[2];
  }
  near(pull({}),100*rate);
  near(pull({reactionArmor:1,venomLoad:.5}),10*rate);
  near(pull({localReserve:0,localPower:1}),0);
  near(pull({detached:true}),0);
  near(pull({venomLoad:1}),0);
});

test('crowded mixed sources share channel capacity in either order and never spend an incoming deposit',()=>{
  function trial(reverse) {
    const f=field();
    f.paint(4,4,0,254,200);
    f.paint(5,4,0,100,100);
    f.paint(3,4,100,100,0);
    const points=Array.from({length:36},(_,i)=>point(4,4,i%3===0?3:1,1));
    points.push(point(4,3,1,1));
    transportDye(f,(reverse?points.reverse():points).map(animal),dt,1);
    const [r,g,b]=f.at(4,4);
    near(g,255);
    near(r+b-200,1);
    assert.ok(r>0 && b>200);
    near(f.at(4,3)[0],0);
    f.total().forEach((v,k)=>near(v,[100,454,300][k],3e-5));
    return f.planes;
  }
  assert.deepEqual(trial(false),trial(true));
});

test('a queued GPU dye blend is read before transport and velocity survives writer growth',()=>{
  const f=field(64), q=new FlowInputs(64*64);
  f.solver={inputs:q};
  const i=f.IX(23,40), target=f.IX(23,41);
  for (let n=0;n<2047;++n) q.push(n,1,2);
  q.push(i,3,-2);
  q.dye(i,140,0,140,.5);
  q.dye(i,30,30,30,.2);
  const original=q.data;
  transportDye(f,[animal(point(23,41,5,1))],dt,1);
  assert.notEqual(q.data,original);
  const a=q.slots[i]-1, b=q.slots[target]-1;
  assert.deepEqual([...q.data.slice(a+1,a+4)],[3,-2,0]);
  assert.deepEqual([...q.data.slice(b+1,b+4)],[0,0,0]);
  near(q.data[b+4],56*rate);
  near(q.data[b+6],56*rate);
  near(q.data[a+4]+q.data[b+4],62);
  near(q.data[a+5],6);
  assert.deepEqual(f.total(),[0,0,0]);
});

test('repelling cyan protects a fang and increases exposure of a neighboring unprotected fang',()=>{
  function exposure(strength) {
    const f=field(), p=point(3,3,3,strength), q=point(4,3,3,0);
    p.nodeType=q.nodeType=N.PREDATOR;
    const bodies=[animal(p),animal(q)];
    for (const b of bodies) b.chemistry={Cyan:0};
    f.paint(3,3,0,80,80);
    for (let t=1;t<=30;t++) {
      transportDye(f,bodies,dt,t);
      for (const b of bodies) sampleChemistry(b,f,dt);
    }
    near(f.total()[2],80,3e-5);
    return [dyeActivity(p),dyeActivity(q)];
  }
  const [neutral,other]=exposure(0), [protectedFang,neighbor]=exposure(-1);
  assert.ok(protectedFang>neutral && neighbor<other);
});

test('a powered band charges the local reserve and the organism exactly once even in clear water',async()=>{
  const {createBasin,DT}=await import('../../sim-server/public/observatory/world.mjs');
  async function trial(strength) {
    const w=await createBasin({gpu:false,scale:1,habitat:'archipelago',controller:'adaptive',seed:1321,rules:184});
    try {
      const b=w.population[0],p=b.massPoints[1];
      p.dyeAffinity=setAffinity(0,4,strength);
      w.step();
      return {cost:b.energyCostFromBaseNodes,energy:b.creatureEnergy,reserve:p.localReserve};
    } finally {w.dispose();}
  }
  const neutral=await trial(0);
  for (const strength of [-1,1]) {
    const active=await trial(strength);
    near(active.cost-neutral.cost,.12*DT,1e-10);
    near(neutral.energy-active.energy,.12*DT,1e-10);
    assert.ok(neutral.reserve>active.reserve);
  }
});

test('multi-band transport stays bounded and conservative as moving nodes cross water cells',()=>{
  const f=field(16);
  for(let i=0;i<256;i++) f.paint(i%16,Math.floor(i/16),(i*37)%256,(i*153)%256,(i*45)%256);
  const before=f.total();
  const bodies=Array.from({length:44},(_,i)=>{
    const p=point((i*5)%16,(i*3)%16,0,0);
    for(let k=0;k<6;k++) p.dyeAffinity=setAffinity(p.dyeAffinity,k,Math.cos(5*i+k));
    return animal(p);
  });
  for(let t=0;t<100;t++) {
    for(const b of bodies) {
      const pos=b.massPoints[0].pos;
      pos.x=(pos.x+.33)%16;
      pos.y=(pos.y+.15)%16;
    }
    transportDye(f,bodies,dt,t);
    for (const plane of f.planes) assert.ok(plane.every(v=>v>=0 && v<=255));
  }
  f.total().forEach((v,k)=>near(v,before[k],.003));
});

test('reusing a dye field after a crowded tick preserves new deposits and transfer order',()=>{
  const n=36;
  function prepare(f, size, band) {
    for (const plane of f.planes) plane.fill(0);
    const q=(f.solver ??= {inputs:new FlowInputs(n*n)}).inputs;
    q.reset();
    const bodies=[];
    for (let i=0;i<size;i++) {
      const x=i%n, y=Math.floor(i/n);
      const p=point(x+.25,y+.25,band,i%2 ? -.75 : 1);
      p.dyeAffinity=setAffinity(p.dyeAffinity,5,-.3);
      bodies.push(animal(p));
      if (i%3) f.paint(x,y,60,0,40);
      else q.dye(i,0,170,255,.5);
    }
    const seen=[];
    transportDye(f,bodies,dt,9,{observeDyeTransport:(_,p,k,m)=>seen.push(p.pos.x,p.pos.y,k,m)});
    return {seen,slots:q.slots,data:q.data.slice(0,q.count*8)};
  }
  // Cross two storage expansions. Reset to a tiny patch, then refill it
  // with different affinities. The tick number deliberately repeats.
  const f=field(n);
  const busy=prepare(f,n*n,0);
  assert.ok(busy.data.length/8>1024);
  for (const [size,k] of [[3,3],[n*n,4],[2,0]]) {
    const reused=prepare(f,size,k);
    assert.ok(reused.seen.length>0);
    assert.deepEqual(reused,prepare(field(n),size,k));
  }
});
