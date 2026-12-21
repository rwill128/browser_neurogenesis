import assert from 'node:assert/strict';
import test from 'node:test';
import { compare } from '../../scripts/test-jet-supply.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { loadFrames, checkpointFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { depositShell } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { NODE_EVALUATED } from '../../sim-server/public/full-sim/js/classes/gripLatch.mjs';
import { localPower, inspectPower, prepareTissuePower } from '../../sim-server/public/full-sim/js/classes/tissuePower.mjs';
import { openLocal, spendLocal, creditLocal, settleLocal, availableLocal } from '../../sim-server/public/full-sim/js/engine/localEnergy.mjs';
import { circulate } from '../../sim-server/public/full-sim/js/engine/circulation.mjs';

function chain(...levels) {
  const massPoints = levels.map((localReserve,i)=>({ localReserve, radius:2, pos:{x:4*i,y:0} }));
  return { massPoints, currentMaxEnergy:100*levels.length, creatureEnergy:levels.reduce((s,v)=>s+(v??0),0),
    springs:massPoints.slice(1).map((p2,i)=>({p1:massPoints[i],p2})) };
}
const stock = b => b.massPoints.map(p=>p.localReserve);
const close = (a,b) => assert.ok(Math.abs(a-b)<1e-8, a+' vs '+b);

test('a distant meal cannot suppress a motor without removing any of its energy',()=>{
  const b=chain(7,8,12), [p,,q]=b.massPoints;
  prepareTissuePower(b,151);
  const start=localPower(p);
  assert.ok(start>0 && start<1);
  b.creatureEnergy+=80;
  creditLocal(b,q,80);
  settleLocal(b);
  assert.deepEqual(stock(b),[7,8,92]);
  assert.equal(inspectPower(b,151)[0],start);
  assert.equal(inspectPower(b,150)[0],0);
  prepareTissuePower(b,151);
  assert.equal(localPower(p),start);
  assert.deepEqual(inspectPower(chain(2,16,30),151).map(x=>Math.round(100*x)),[0,50,100]);
  assert.equal(inspectPower(chain(7),151),undefined);
});

test('overflow fills adjacent space before a second hop and branches share free space',()=>{
  const a=chain(110,50,25,25);
  settleLocal(a);
  assert.deepEqual(stock(a),[100,60,25,25]);
  for (const reverse of [true,false]) {
    const b=chain(70,120,90,50);
    if(reverse) b.springs.reverse();
    settleLocal(b);
    assert.deepEqual(stock(b),[85,100,95,50]);
    b.massPoints[1].localReserve+=30;
    b.creatureEnergy+=30;
    settleLocal(b);
    assert.deepEqual(stock(b),[100,100,100,60]);
  }
});

test('a new tip first receives energy through its joint, common expenses preserve relative balances',()=>{
  const b=chain(40,20,undefined), p=b.massPoints[2];
  assert.equal(availableLocal(b,p),0);
  assert.equal(spendLocal(b,p,5),0);
  b.creatureEnergy-=30;
  settleLocal(b);
  assert.deepEqual(stock(b),[20,10,0]);
  circulate(b,{},true);
  assert.deepEqual(stock(b),[19.375,10,.625]);
  assert.equal(spendLocal(b,p,1),.625);
  assert.equal(p.localReserve,0);
});

test('shell deposition charges the cell that repaired its own surface',()=>{
  const b=chain(30,30);
  b.surfaceGenes={ hardness:.5,coat:1,bias:1 };
  b.energyCostFromBaseNodes=0;
  for (const p of b.massPoints) { p.linkCount=1; p.shell=.1; }
  b.massPoints[1].shellHit=29;
  depositShell(b,DT,30,true);
  assert.ok(b.energyCostFromBaseNodes>0);
  close(b.massPoints[0].localReserve,30-b.energyCostFromBaseNodes);
  assert.equal(b.massPoints[1].localReserve,30);
  close(stock(b).reduce((a,v)=>a+v),b.creatureEnergy);
});

test('fresh and held work changes only the effector balance by the exact price of work',async t=>{
  const w=await createBasin({seed:1321,scale:4,habitat:'archipelago',controller:'adaptive',rules:151,gpu:false});
  t.after(()=>w.dispose());
  for(const [type,bill] of [[N.JET,'Jet'],[N.SWIMMER,'Swimmer'],[N.EMITTER,'Emitter'],[N.ATTRACTOR,'Attractor'],[N.REPULSOR,'Repulsor']]){
    const original=w.population.find(b=>b.massPoints.some(p=>p.nodeType===type));
    const bytes=encodeBody(original);
    for(const fresh of [true,false]){
      function sample(effort){
        const b=decodeBody(bytes,w.state,w.rules), p=b.massPoints.find(p=>p.nodeType===type);
        openLocal(b);
        p.currentExertionLevel=effort;
        p.__actuationEvaluatedThisTick=fresh?NODE_EVALUATED:0;
        b._updateEnergyBudget(DT,w.fluid,b.nutrientField,b.lightField);
        return { levels:stock(b), cost:b['energyCostFrom'+bill+'Nodes'], index:b.massPoints.indexOf(p) };
      }
      const rest=sample(0), working=sample(.7);
      assert.ok(working.cost>rest.cost,bill);
      working.levels.forEach((v,i)=>close(rest.levels[i]-v,i===working.index?working.cost-rest.cost:0));
    }
  }
});

test('moving the light reverses the stronger jet with identical pose, commands and income',async()=>{
  for(const rules of [150,151]){
    const [a,b,,rest]=await compare(rules);
    const l=a.samples.at(-1), r=b.samples.at(-1);
    close(l.light,r.light);
    assert.ok(l.light>0 && a.worst<1e-8 && b.worst<1e-8);
    if(rules===150){
      assert.deepEqual(l,r);
      assert.deepEqual(l.power,[1,1]);
    } else {
      assert.ok(l.power[0]===1 && l.power[1]<.7 && r.power[0]<.7 && r.power[1]===1);
      assert.ok(l.output[0]>1.3*l.output[1] && r.output[1]>1.3*r.output[0]);
      assert.ok(rest.samples.at(-1).power[1]>l.power[1],'resting the distant jet preserves more of its power');
    }
  }
});

test('an actual active world reloads with the same circulation, work and reserve total',async t=>{
  const a=await createBasin({seed:1324,scale:4,habitat:'archipelago',controller:'adaptive',gpu:false});
  t.after(()=>a.dispose());
  assert.ok(a.rules>=151);
  for(let i=0;i<85;i++) a.step();
  assert.ok(a.population.some(b=>inspectPower(b,a.rules)));
  const b=await loadFrames(checkpointFrames(a));
  t.after(()=>b.dispose());
  for(let i=0;i<25;i++){
    a.step(); b.step();
    for(const actor of b.population) {
      if (!actor.absoluteAgeTicks) continue;
      const values=stock(actor);
      assert.ok(values.every(v=>v>=0 && Number.isFinite(v)));
      close(values.reduce((s,v)=>s+v,0),actor.creatureEnergy);
    }
  }
  assert.equal(await digest(a),await digest(b));
});
