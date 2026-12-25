import assert from 'node:assert/strict';
import test from 'node:test';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { stageRoots } from '../../sim-server/public/full-sim/js/engine/stageGrowth.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';

async function scaffold(t) {
  const w = await createBasin({seed:1321,scale:4,habitat:'tidelands',controller:'adaptive',rules:213,gpu:false});
  t.after(()=>w.dispose());
  w.step(); // Include the first actual metabolic exchange in mid-life saves.
  const b = w.population[0], site = b.growthGenome.growthProgram[0].site;
  // Suppress the old probability-driven branch even past its normal cooldown.
  site.stroke.enabled = true;
  site.stroke.onset = 5000;
  site.fidelity = 0;
  site.sequence = {
    offset:0, copies:0, spread:0, plastic:false,
    stages:[
      {age:80,from:-1,role:N.EYE,angle:.16,length:8,scale:.9,rigidLink:false},
      {age:480,from:0,role:N.EATER,angle:-.27,length:7,scale:1,rigidLink:true},
    ],
  };
  const bytes=encodeBody(b);
  const copy=()=>{
    const body=decodeBody(bytes,w.state,w.rules,w.bodyScale);
    body.spatialGrid=null;
    return body;
  };
  return {copy,w,site};
}
function tick(body, age, field=null, energy=body.currentMaxEnergy) {
  body.absoluteAgeTicks=age;
  body.creatureEnergy=energy;
  return body._attemptGrowthStep(DT,field);
}
const uses=(body,site)=>body.growthProgramState.siteUses?.get(site.id)??0;
const built=b=>b.massPoints.slice(b.blueprintPoints.length);

test('a hungry or obstructed stage waits at its inherited supports without charge or random substitution',async t=>{
  const {copy,site}=await scaffold(t);
  const b=copy(), initial=b.massPoints.length, rods=b.springs.length, startingEnergy=b.currentMaxEnergy;
  assert.equal(tick(b,79),false);
  assert.equal(tick(b,80,null,0),false);
  assert.equal(uses(b,site),0);
  assert.equal(b.growthProgramState.ip,0);
  const rock={reefs:{visible:()=>[{...b.massPoints[0].pos,radius:1000}]}};
  assert.equal(tick(b,88,rock),false);
  assert.equal(b.massPoints.length,initial);
  assert.equal(b.springs.length,rods);
  assert.equal(b.totalGrowthEnergySpent,0);
  assert.equal(uses(b,site),0);
  assert.ok(tick(b,96));
  assert.equal(uses(b,site),1);
  assert.equal(b.massPoints.length,initial+1);
  assert.equal(b.maturation.pending.length,3);
  assert.ok(b.totalGrowthEnergySpent>0);
  assert.equal(b.creatureEnergy,startingEnergy-b.totalGrowthEnergySpent);
  const control=copy();
  assert.ok(tick(control,80));
  assert.equal(b.totalGrowthEnergySpent,control.totalGrowthEnergySpent);
  assert.equal(b.massPoints.at(-1).policyOrigin,control.massPoints.at(-1).policyOrigin);
  assert.equal(b.massPoints.at(-1).nodeType,N.EYE);
});

test('all arms repeat the same two organs and keep their own lineage of supports through a mid-bud restore',async t=>{
  const {copy,w,site}=await scaffold(t);
  const b=copy();
  for (let i=1;i<=150;i++) tick(b,i);
  assert.ok(b.maturation?.active);
  const restored=decodeBody(encodeBody(b),w.state,w.rules,w.bodyScale);
  restored.spatialGrid=null;
  const trace=(body,seed)=>withRandomSource(mulberry32(seed),()=>{
    const rows=[];
    for(let i=151;i<=1500;i++){
      if(!tick(body,i))continue;
      const s=body.springs.at(-1), p=body.massPoints.at(-1);
      rows.push([i,p.policyOrigin,p.nodeType,s.p1.policyOrigin,s.isRigid]);
    }
    return rows;
  });
  assert.deepEqual(trace(b,555),trace(restored,123));
  assert.equal(uses(restored,site),2);
  assert.equal(restored.growthProgramState.halted,true);
  assert.deepEqual(built(restored).map(p=>p.nodeType),[N.EYE,N.EYE,N.EYE,N.EYE,N.EATER,N.EATER,N.EATER,N.EATER]);
  for(const [slot,p] of built(restored).slice(4).entries()){
    const support=restored.springs.find(s=>s.p2===p);
    assert.equal(support.p1,built(restored)[slot]);
    assert.equal(support.isRigid,true);
    assert.equal(support.restLength,7);
  }
});

test('stage attachments stay on the same material after rotation, reordering and a missing arm',async t=>{
  const {copy,site}=await scaffold(t);
  const b=copy(), roots=stageRoots(b,site.sequence);
  assert.equal(roots.length,4);
  const lost=roots[0].p.policyLocus;
  b.massPoints=b.massPoints.filter(p=>p.policyOrigin!==lost).reverse();
  b.springs=b.springs.filter(s=>s.p1.policyOrigin!==lost&&s.p2.policyOrigin!==lost);
  for(const p of b.massPoints){
    for(const r of [p.pos,p.prevPos]) [r.x,r.y]=[r.y,-r.x];
  }
  assert.ok(tick(b,80));
  const first=b.springs.at(-1);
  assert.equal(first.p1.policyOrigin,roots[1].p.policyLocus);
  assert.equal(b.maturation.pending.length,2);
  assert.match(first.p2.policyOrigin,/^dev\/site-0-0\/0\/1\//);
});
