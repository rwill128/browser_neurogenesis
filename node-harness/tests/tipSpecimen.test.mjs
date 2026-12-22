import {createBasin,DT} from '../../sim-server/public/observatory/world.mjs';
import {mulberry32} from '../../sim-server/public/full-sim/js/engine/random.mjs';
import {withRandomSource} from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import {encodeBody,decodeBody} from '../../sim-server/public/observatory/specimens.mjs';
import {finishReserveSample} from '../../sim-server/public/observatory/energyTrail.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

test('the paid connection reloads after its root expires and rejects false spring records',async()=>{
  const w=await createBasin({seed:1321,scale:2,rules:161,controller:'adaptive',gpu:false});
  try{
    const b=w.living.get(174),g=b.growthGenome;
    g.growthStages=[];
    g.growthChancePerTick=1;
    g.nodesPerGrowthWeights=[{count:1,weight:1}];
    Object.assign(g.growthPlan,{symmetryMode:'none',appendageBias:1,bend:1.4,
      branchDepthCap:3,extension:.78,taper:.85});
    for(const op of g.growthProgram)if(op.site)op.site.closingReach=9;
    b.creatureEnergy=b.currentMaxEnergy;
    withRandomSource(mulberry32(14),()=>b._attemptGrowthStep(DT,w.fluid));
    const bud=b.maturation.active;
    assert.equal(bud.rods.length,1);
    bud.elapsed=bud.seconds-.5*DT;
    bud.rods[0].s.p1.maxAgeTicks=2;
    const {point}=bud, root=bud.rods[0].s.p1;
    const decode=()=>decodeBody(encodeBody(b),w.state,161);
    w.step();
    const s=b.springs.find(edge=>edge.closingSite);
    assert.equal(s.p2,point);
    assert.equal(decode().springs.at(-1).closingSite,s.closingSite);
    for(const [k,v] of Object.entries({isRigid:true,stiffness:0,dampingFactor:0,restLength:'8',
        muscleTension:1,closingSite:'site-999-0',p1:root,p2:root})){
      const base={...s};
      s[k]=v;
      assert.throws(decode,k);
      if(k in base)s[k]=base[k];else delete s[k];
    }
    w.step();
    assert.ok(!b.massPoints.includes(root));
    const saved=decode(), edge=saved.springs.find(e=>e.closingSite);
    assert.ok(edge && saved.massPoints.includes(edge.p2));
    assert.equal(edge.p2.policyOrigin,point.policyOrigin);
    assert.deepEqual(encodeBody(saved),encodeBody(b));
  }finally{w.dispose()}
});

test('a late purchase edits only a retained reserve observation from that same tick',()=>{
  const path={age:23,stride:24,energy:Array(20).fill(8)};
  const b={creatureEnergy:4,observation:{path}};
  finishReserveSample(b);
  assert.ok(path.energy.every(n=>n===8));
  path.age=24;
  finishReserveSample(b);
  assert.ok(path.energy.every((n,i)=>n===(i===10?4:8)));
});
