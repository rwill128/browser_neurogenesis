import {createBasin,DT} from '../../sim-server/public/observatory/world.mjs';
import {mulberry32} from '../../sim-server/public/full-sim/js/engine/random.mjs';
import {withRandomSource} from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import {encodeBody,decodeBody} from '../../sim-server/public/observatory/specimens.mjs';
import {finishReserveSample} from '../../sim-server/public/observatory/energyTrail.mjs';
import {restoreMeals} from '../../sim-server/public/observatory/restoreMeals.mjs';
import {validMeals} from '../../sim-server/public/observatory/firstMeals.mjs';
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

test('a spring payment settles the same second in each history, including after thinning',()=>{
  const totals=Array(60).fill(0);
  const path={age:60,stride:24,energy:Array(30).fill(8)};
  const b={creatureEnergy:4,observation:{path,firstMeals:{own:{totals:totals.slice(0,6)}}}};
  finishReserveSample(b);
  assert.deepEqual(b.observation.firstMeals.own.totals,[0,0,0,0,4,0]);
  assert.ok(path.energy.every(n=>n===8));
  b.observation.firstMeals.own.totals=totals;
  path.age=600;
  finishReserveSample(b);
  assert.equal(path.energy[20],4);
  path.age=660;
  b.creatureEnergy=3;
  finishReserveSample(b);
  assert.ok(totals.every((n,i)=>n===(i===58?4:0)));
});

test('the archived #1950 debit can be recovered only with matching paid material',async t=>{
  const w=await createBasin({seed:11,scale:1,rules:165,gpu:false});
  t.after(()=>w.dispose());
  // Seed 1338, age 360. Only the path captured the late charge.
  const before=1301.0784869602512,after=1296.3495694720586;
  const own={born:3219,mouths:0,depth:0,reserve:936,bits:Array(72).fill(0),totals:Array(36).fill(0)};
  const path={stride:12,energy:Array(310).fill(0)};
  path.energy[0]=936;
  path.energy[300]=after;
  own.totals[34]=before;
  const firstMeals={own,current:0}, edge={closingSite:'site-1263-0',restLength:4.983598305947503,p2:{ageTicks:61}};
  const b={absoluteAgeTicks:360,observation:{path,firstMeals},springs:[edge],totalGrowthEnergySpent:131.80034120968855};
  const restore=(rules=165)=>restoreMeals(b,rules,3579,w.fluid.config);
  assert.equal(restore(166),false);
  for(const [obj,k,v] of [[edge,'closingSite',undefined],[edge,'restLength',5],[b,'totalGrowthEnergySpent',4],
      [own.totals,34,before+1e-9],[own.totals,33,1],[path.energy,300,before+1]]) {
    const old=obj[k];
    obj[k]=v;
    assert.equal(restore(),false,k);
    assert.equal(own.totals[34],obj===own.totals&&k===34?v:before);
    obj[k]=old;
  }
  assert.equal(restore(),true);
  assert.equal(own.totals[34],after);
  assert.equal(validMeals(firstMeals,165,3579,360,null,null,false,path),true);
});
