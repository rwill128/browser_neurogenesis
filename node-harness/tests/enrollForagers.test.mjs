import test from 'node:test';
import assert from 'node:assert/strict';
import { admissions,eligible,seeds } from '../../scripts/enroll-foragers.mjs';
import { readAdmissions } from '../../scripts/replay-forager-cohort.mjs';
import { olderCohort } from '../../scripts/compare-food-bearings.mjs';
import { IMAGE, SIGHT } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { NodeType as N, EyeTargetType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { inspectView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { trialPage } from '../../sim-server/public/observatory/trialExport.mjs';

function newborn(id,depth) {
  return {id,absoluteAgeTicks:0,brain:{brainNode:{neuronData:{weightsHH:[],outputVectorSize:4}}},
    observation:{firstMeals:{own:{depth}}},massPoints:[
      {nodeType:N.EATER},{nodeType:N.EYE,eyeTargetType:EyeTargetType.PARTICLE},{nodeType:N.JET,invMass:.1},
    ]};
}

test('sample mature animals in ID order per visual history group before any meals are counted',()=>{
  const population=Array.from({length:11},(_,id)=>{
    const b=newborn(id,.5);
    b.absoluteAgeTicks=id===0?599:600;
    const mask=id%2 ? (id===1?IMAGE:SIGHT) : 0;
    b.brain.brainNode.neuronData.temporal={gene:{mask}};
    return b;
  });
  population[2].massPoints[0].detached=true;
  population[3].massPoints[1].detached=true;
  population[4].massPoints[2].isFixed=true;
  population.reverse();
  assert.deepEqual(olderCohort({population}),[6,8,10,1,5,7]);
  assert.equal(population[0].id,10);
});

test('admit by birth and anatomy, breaking simultaneous ties by ID and leaving deep places open',()=>{
  const one=newborn(1,.91), two=newborn(2,.5), three=newborn(3,.81), four=newborn(4,.82);
  const input=[three,two,four,one];
  assert.deepEqual(admissions(input,0),[one,two,four]);
  assert.deepEqual(input,[three,two,four,one]);
  assert.deepEqual(admissions([three],2),[]);
  assert.deepEqual(admissions([four],2),[four]);
  assert.deepEqual(admissions(input,3),[]);
  one.massPoints[2].isFixed=true;
  two.massPoints[1].eyeTargetType=EyeTargetType.FOREIGN_BODY_POINT;
  three.absoluteAgeTicks++;
  four.brain=null;
  assert.ok(input.every(b=>!eligible(b)));
});

test('the cohort reader rejects missing worlds, missing endpoints, duplicate enrollment and mismatched references',()=>{
  const row={seed:seeds[0],id:4,born:1201,initial:'first',file:seeds[0]+'-4.ngz'};
  const ref={...row,end:'last'};
  const end=seeds.map((seed,i)=>({seed,count:Number(i===0)}));
  const manifest=(...rows)=>rows.map(r=>JSON.stringify(r)).join('\n');
  assert.deepEqual(readAdmissions(manifest({enrolled:row},{reference:ref},...end)),[ref]);
  for (const rows of [[{enrolled:row},...end],[{enrolled:row},{reference:ref},end[0]],
    [{enrolled:row},{enrolled:row},{reference:ref},...end],
    [{enrolled:row},{reference:{...ref,born:1234}},...end]])
    assert.throws(()=>readAdmissions(manifest(...rows)));
});

test('an unscanned eye is testable from the first tick and trial data is inert in a standalone replay',async t=>{
  const w=await createBasin({rules:138,habitat:'archipelago',seed:15,scale:1,gpu:false});
  t.after(()=>w.dispose());
  const d=inspectView(w,9).development;
  assert.equal(d.vision,undefined);
  assert.deepEqual(d.trialOptions,['learning','motor','vision','bearing','mouth']);
  const html=trialPage({seed:15,id:9,start:0,mode:'vision'}, {icons:{play:'</script><script>alert(1)</script>'}},'');
  assert.equal(html.match(/<script[ >]/g).length,2);
  assert.doesNotMatch(html,/<script>alert/);
});
