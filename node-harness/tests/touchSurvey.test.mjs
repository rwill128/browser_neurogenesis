import assert from 'node:assert/strict';
import test from 'node:test';
import {inspectTouch,pairs,touchSurvey} from '../../scripts/touch-survey.mjs';

test('an intact pair needs matching live roles, two loci and strict opposite signs',()=>{
  const plan=[7,7,5,7].map((nodeType,i)=>({nodeType,policyLocus:'locus/0/'+i,touchBias:[.3,0,-.2,-.1][i]}));
  const massPoints=plan.map(p=>({...p,policyOrigin:p.policyLocus}));
  massPoints[3].detached=true;
  massPoints.push({...massPoints[3],detached:false,policyOrigin:'dev/1'});
  const row={view:{}};
  inspectTouch({motionGene:{touch:.5},blueprintPoints:plan,massPoints},row);
  const cells=row.view.cells;
  assert.equal(cells.length,4);
  assert.deepEqual(pairs(cells).map(q=>q.opposite),[false]);
  assert.equal(pairs(cells,true).filter(q=>q.opposite).length,1);
  massPoints[0].touchBias=0;
  assert.throws(()=>inspectTouch({motionGene:{touch:.5},blueprintPoints:plan,massPoints},row));
});

test('copied pollen loci retain the observed change and count an unsampled child as reproduction',async()=>{
  const keys=['locus/0/0','locus/0/1'];
  const roster=[{born:0},{born:0},{born:1000,parent:0},{born:1500,parent:0},
    {born:3900,parent:3,donor:2,release:3200,fertilized:3400},{born:4500,parent:4}]
    .map((r,id)=>({id,...r}));
  const world={rules:168,scale:12,seed:1338,mutation:80};
  const blocks=Array.from({length:10},(_,i)=>{
    const tick=(i+1)*600,n=roster.filter(x=>x.born<=tick).length;
    return {...world,tick,mode:'normal',roster:roster.filter(x=>x.born<=tick&&(i===0||x.born>tick-600)),
      births:n-2,n:Math.min(3,n),deaths:Math.max(0,n-3),pairs:[],washes:[],events:{siteTicks:0,cleanTicks:0}};
  });
  function body(id){
    const b=roster[id],row={...b,frame:3,conceived:b.fertilized,view:{}};
    const plan=keys.map((policyLocus,j)=>({policyLocus,nodeType:7,touchBias:!j&&(id===2||id===4) ? .7 : 0}));
    inspectTouch({motionGene:{touch:.4},blueprintPoints:plan,alleleSource:id===4?{loci:keys}:undefined,
      massPoints:plan.map(p=>({...p,policyOrigin:p.policyLocus}))},row);
    return row;
  }
  const samples=[[0,2,3],[2,3,4]].map((ids,i)=>({...world,tick:(i+1)*3000,
    births:i?4:2,bodies:ids.map(body),donors:[]}));
  const d=await touchSurvey(samples,blocks);
  assert.deepEqual([d.observedAdmissions,d.missed,d.firstLive.intact.opposite],[3,1,2]);
  assert.equal(d.changes.sites,1);
  assert.equal(d.changes.passedToReproducer,1);
  assert.equal(d.firstTransmission.routes.pollen,1);
  assert.equal(d.oppositeFromSamePair.seenBeforeTransfer,1);
  assert.deepEqual(d.firstTransmission.afterBirth,{lag:3000,eligible:0,reproduced:0});
  assert.equal(d.clamped,2);
  assert.deepEqual(d.followUp.opposite,{firstSeen:2,everReproduced:2,eligible:1,aliveLater:1,withNewChild:1});
  blocks.push(...[6600,7200].map(tick=>({...blocks.at(-1),tick,roster:[]})));
  samples.push({...samples[1],tick:7200});
  const next=await touchSurvey(samples,blocks);
  assert.deepEqual(next.firstTransmission.afterBirth,{lag:3000,eligible:1,reproduced:1});
  assert.equal(next.firstTransmission.sites,1);
  samples[1].bodies[2].imported=[];
  await assert.rejects(touchSurvey(samples,blocks),/Unexpected seed bias/);
});
