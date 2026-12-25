import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { aimJaw, jawSample, setJawSample } from '../../sim-server/public/full-sim/js/classes/preyJaw.mjs';
import { articulate } from '../../sim-server/public/full-sim/js/classes/jawDrive.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { FangPass } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { tissuePlan, packTissues, readTissues, writeTissues, commitTissues } from '../../sim-server/public/observatory/ownerTissues.mjs';

const close = (a,b) => assert.ok(Math.abs(a-b)<1e-9, a+' vs '+b);
const dt = 1/60;

function rules(t, version=210) {
  const stored = config.EVOLUTION_RULES;
  t.after(() => { config.EVOLUTION_RULES = stored; });
  config.EVOLUTION_RULES = version;
}
function cell(x,y) {
  return { pos:{x,y}, prevPos:{x,y}, radius:1, mass:1, invMass:1, localReserve:20, localPower:1,
    ageTicks:0, nodeType:N.PHOTOSYNTHETIC, linkCount:1, currentExertionLevel:0 };
}
function animal(id, massPoints, springs) {
  return { id, massPoints, springs, absoluteAgeTicks:0, creatureEnergy:20*massPoints.length,
    currentMaxEnergy:160, energyCostFromPredatorNodes:0, energyGainedFromPredation:0,
    surfaceGenes:{hardness:.25}, _resolveDyeEffectScale:()=>1, _sanitizePredatorRadiusGene:n=>n };
}
function jaw() {
  const root = cell(17,40);
  const fang = Object.assign(cell(20,40),{nodeType:N.PREDATOR, fangReach:1, fangSwing:0,
    fangAngle:0, fangExtension:0, predatorRadiusGene:config.PREDATOR_RADIUS_GENE_MAX/2});
  const body = animal(1,[root,fang],[{p1:root,p2:fang,stiffness:220,restLength:3}]);
  return {body,fang};
}

test('the sampled bearing respects insertion angle, reach, support, retraction and rule version',t=>{
  rules(t);
  const {body,fang} = jaw();
  fang.fangAngle = .4;
  fang.fangSwing = -.5;
  const sample = (angle, d=3, gain=1) => aimJaw(body,fang,d*Math.cos(angle),d*Math.sin(angle),gain,.4);
  close(sample(.75),1);
  close(jawSample(body,fang),.35);
  close(sample(-.1),1);
  close(jawSample(body,fang),-.5);
  close(sample(.75,3,.5),.7);
  close(jawSample(body,fang),.5*(.35-.5*(2*.7-1)));
  for (const args of [[.75,3,0],[.75,3,-1],[.75,12],[.4+Math.PI]]) {
    close(sample(...args),.4);
    assert.equal(jawSample(body,fang),undefined);
  }
  fang.thorn = true;
  close(sample(.4),.4);
  fang.thorn = false;
  body.springs[0].detached = true;
  close(sample(.4),.4);
  body.springs[0].detached = false;
  config.EVOLUTION_RULES = 209;
  close(sample(.4),.4);
  assert.equal(jawSample(body,fang),undefined);
});

// Hold the two bodies in place while the socket moves. Only the ordinary
// contact pass can pay, and the first real strike ends the trial.
function strike(gain, {rock=false,kin=false,reach=1,budget=2,command=0,interval=1}={}) {
  const {body,fang} = jaw();
  const dx = 2.75*Math.cos(.95), dy = 2.75*Math.sin(.95);
  const target = cell(20+dx,40+dy), victim = animal(2,[target],[]);
  const pass = new FangPass(), grid = {surfaceTick:0};
  const cfg = {EVOLUTION_RULES:config.EVOLUTION_RULES, WORLD_WIDTH:100, WORLD_HEIGHT:100, GRID_CELL_SIZE:10,
    PREDATOR_RADIUS_GENE_MAX:config.PREDATOR_RADIUS_GENE_MAX, ENERGY_SAPPED_PER_PREDATION_BASE:0,
    ENERGY_SAPPED_PER_PREDATION_MAX_BONUS:2};
  const reefs = rock ? {rocks:[{x:20+dx/2,y:40+dy/2,radius:.35}]} : undefined;
  if (kin) { fang.spareKin = true; victim.parentBodyId = body.id; }
  fang.fangReach = reach;
  let work = 0;
  for (let i=0;i<18 && !body.energyGainedFromPredation;i++) {
    grid.surfaceTick++;
    body.absoluteAgeTicks++;
    const sampled = i%interval === 0;
    if (sampled) fang.currentExertionLevel = aimJaw(body,fang,dx,dy,gain,command);
    const paid = articulate(body,fang,sampled,1,dt,.05,budget);
    work += paid;
    body.creatureEnergy -= paid;
    fang.localReserve -= paid;
    pass.finish([body,victim],cfg,grid,reefs);
  }
  close(body.energyGainedFromPredation,20-victim.creatureEnergy);
  close(victim.creatureEnergy,target.localReserve);
  close(body.creatureEnergy + victim.creatureEnergy + body.energyCostFromPredatorNodes + work,60);
  return {work,meal:body.energyGainedFromPredation,tick:grid.surfaceTick};
}

test('aiming allows a paid off-axis strike while reach, rocks, kin and local energy still constrain feeding',t=>{
  rules(t);
  const hit = strike(1);
  assert.ok(hit.work>0 && hit.meal>0 && hit.tick>1,JSON.stringify(hit));
  close(strike(0,{command:1}).meal,0);
  for (const control of [{rock:true},{kin:true},{reach:.7},{budget:0}]) close(strike(1,control).meal,0);
});

test('a worker receives the same motor once per sampled turn, including a resident tick and local retry',t=>{
  rules(t);
  const {body,fang} = jaw(), worker = jaw();
  const plan = tissuePlan(body), draft = tissuePlan(worker.body);
  const data = new Float64Array(plan.size);
  for (let age=0;age<3;age++) {
    body.absoluteAgeTicks = age;
    const gain = age===2 ? 0 : 1;
    assert.equal(jawSample(body,fang),undefined);
    fang.currentExertionLevel = aimJaw(body,fang,2,1,gain,0);
    assert.equal(packTissues(body,data,0,age>0,plan),data.length);
    assert.equal(readTissues(worker.body,data,0,draft),data.length);
    assert.equal(jawSample(body,fang),jawSample(worker.body,worker.fang));
    const expected = articulate(body,fang,true,1,dt,.05,1);
    close(articulate(worker.body,worker.fang,true,1,dt,.05,1),expected);
    close(worker.fang.fangBend,fang.fangBend);
    close(worker.fang.fangExtension,fang.fangExtension);
    assert.equal(writeTissues(worker.body,data,0,draft),data.length);
    assert.equal(commitTissues(body,data,0,plan),data.length);
  }
});


test('a slow socket can complete the same paid turn as a fast one between decisions',t=>{
  rules(t,212);
  const fast=strike(1);
  assert.ok(fast.meal>0);
  assert.equal(fast.tick,5);
  for (const interval of [2,3,5,6]) {
    config.EVOLUTION_RULES=211;
    const lost=strike(1,{interval});
    assert.equal(lost.meal,0);
    config.EVOLUTION_RULES=212;
    const hit=strike(1,{interval});
    assert.deepEqual(hit,fast);
    assert.ok(hit.work<lost.work);
    for (const control of [{rock:true},{kin:true},{reach:.7},{budget:0}])
      assert.equal(strike(1,{interval,...control}).meal,0);
    assert.equal(strike(0,{interval,command:1}).meal,0);
  }
});

test('resident sockets retain independent angles and release a stale command individually',t=>{
  rules(t,212);
  function pair(){
    const {body,fang}=jaw(), second=jaw().fang;
    body.massPoints.push(second);
    body.springs.push({...body.springs[0],p2:second});
    return {body,fang,second,plan:tissuePlan(body)};
  }
  const a=pair(), b=pair(), data=new Float64Array(a.plan.size);
  setJawSample(a.body,a.fang,.8);
  setJawSample(a.body,a.second,-.7);
  for (let age=0; age<4;age++){
    a.body.absoluteAgeTicks=age;
    if (age===2) setJawSample(a.body,a.second);
    if (age===3) setJawSample(a.body,a.fang,0);
    assert.equal(packTissues(a.body,data,0,age>0,a.plan),data.length);
    assert.equal(readTissues(b.body,data,0,b.plan),data.length);
    for (const {body,fang,second} of [a,b]){
      assert.equal(jawSample(body,fang),age===3?0:.8);
      assert.equal(jawSample(body,second),age>=2?undefined:-.7);
    }
    for (const key of ['fang','second']){
      const cost=articulate(a.body,a[key],!age,1,dt,.05,1);
      close(articulate(b.body,b[key],!age,1,dt,.05,1),cost);
      close(a[key].fangBend,b[key].fangBend);
    }
    writeTissues(b.body,data,0,b.plan);
    commitTissues(a.body,data,0,a.plan);
  }
});

test('only living fangs in new saves can carry an outstanding turn',async t=>{
  for (const version of [212,211]){
    const w=await createBasin({rules:version,seed:1321,controller:'adaptive',gpu:false});
    t.after(()=>w.dispose());
    const i=w.population.findIndex(b=>b.massPoints.some(p=>p.nodeType===N.PREDATOR&&!p.thorn));
    assert.ok(i>=0);
    const b=w.population[i], j=b.massPoints.findIndex(p=>p.nodeType===N.PREDATOR&&!p.thorn);
    const fang=b.massPoints[j];
    fang.jawCommand=.63;
    const restore=()=>loadFrames(checkpointFrames(w),undefined,{gpu:false});
    if (version===212){
      const loaded=await restore();
      t.after(()=>loaded.dispose());
      const copy=loaded.population[i];
      close(copy.massPoints[j].jawCommand,.63);
      assert.equal(copy.blueprintPoints[j].jawCommand,undefined);
      fang.jawCommand=1.3;
      await assert.rejects(restore(),/Invalid/);
      fang.jawCommand=undefined;
      b.massPoints.find(p=>p.nodeType!==N.PREDATOR).jawCommand=.3;
    }
    await assert.rejects(restore(),/Invalid/);
  }
});
