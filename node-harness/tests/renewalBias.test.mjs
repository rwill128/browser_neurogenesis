import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectBias,renewalBias} from '../../scripts/renewal-bias.mjs';

const key='locus/0/0';
const sample=(tick,bodies,donors=[])=>({tick,seed:10,scale:12,rules:167,births:50,bodies,donors});
const plan=(bias=0,k=key)=>[{key:k,bias,tissue:'Jet'}];
function live(id,parent=null,bias=0,born=0,paid=0){
  return {id,parent,donor:null,frame:null,release:null,conceived:born,imported:[],born,
    plan:plan(bias),view:{n:1,region:1,base:.5,cost:paid*.2,offspring:0,
      cells:bias?[{key,age:80,life:100,paid,oldEnough:true}]:[]}};
}
function cross(frame,imported=false){
  return {...live(5,1,.2,210,1),donor:2,release:90,conceived:140,frame,imported:imported?[key]:[]};
}

test('a copied organ uses the opposite supplier from the frame, including frozen pollen',()=>{
  for(const [frame,imported,pollen] of [[1,true,true],[2,false,true],[2,true,false],[1,false,false]]){
    const a=renewalBias([sample(230,[live(1,0,-.2,5),cross(frame,imported)],[{id:2,plan:plan(.2)}])]);
    assert.equal(a.routes.pollen.retained,+pollen);
    assert.equal(a.inherited.retainedOverDifferentAlternative,+pollen);
    assert.equal(a.routes.bearer.changed,+!pollen);
    assert.equal(a.all.frozenOnly,+pollen);
    const ex=(pollen?a.examples.transmissions:a.examples.innovations)[0];
    assert.equal(ex.at,pollen?90:140);
    assert.equal(ex.source,pollen?2:1);
  }
});

test('the same bias must persist on consecutive homologous edges for a two-step transmission',()=>{
  const bodies=[live(0),live(1,0,.2,10),live(2,1,.2,20),live(3,2,.2,30)];
  const a=renewalBias([sample(100,bodies)]);
  assert.equal(a.all.inheritedAtLeastTwice,1);
  assert.equal(a.examples.transmissions.at(-1).origin,1);
  bodies[2].plan[0].bias=.1;
  assert.equal(renewalBias([sample(100,bodies)]).all.inheritedAtLeastTwice,0);
});

test('a paid innovation can pass by exact address, even if the parent later sheds it',()=>{
  const p=live(1,0,.2,10,1), q=live(1,0,.2,10,2), c=live(2,1,.2,120,1);
  q.view.cells=[];
  const a=renewalBias([sample(200,[c,q]),sample(100,[live(0),p])],{lag:100});
  assert.deepEqual([a.carrierBodies,a.innovationBodies,a.all.retained],[2,1,1]);
  assert.equal(a.innovations.passedToPaid,1);
  assert.equal(a.inherited.paidBeforeTransferAndChildPaid,1);
  assert.equal(a.examples.transmissions[0].origin,1);
  assert.equal(a.examples.innovations[0].last.tick,100);
  assert.equal(a.followUp.carriers.eligible,1);
  assert.equal(a.followUp.carriers.aliveLater,1);
  assert.equal(a.followUp.carriers.renewalCostChangeAmongSurvivors,.2);
});

test('payment seen only after pollen release does not establish payment before transfer',()=>{
  const a=renewalBias([sample(110,[live(2,0,.2,5,1)]),sample(250,[cross(2)])],{lag:140});
  assert.equal(a.inherited.bothPaid,1);
  assert.equal(a.inherited.paidBeforeTransferAndChildPaid,0);
  assert.equal(a.followUp.carriers.aliveLater,0);
  assert.equal(a.followUp.carriers.eligible,1);
});

test('new organ, missing address and unsampled parent are not scored as innovations',()=>{
  const a=renewalBias([sample(300,[live(1,0,.2,2),
    {...live(2,1,.1,3),plan:plan(.1,'locus/2/0')},
    {...live(3,1,.5,4),plan:plan(.5,'locus/0/1')}])]);
  assert.deepEqual([a.all.newSlot,a.all.unknownParent,a.all.missingSlot,a.innovationBodies],[1,1,1,0]);
});

test('cumulative payments can exceed the neutral ceiling before survival requires them',()=>{
  const body={blueprintPoints:[{policyLocus:key,nodeType:7,renewalBias:1}],
    surfaceGenes:{renewal:.5},energyCostFromRenewal:20};
  for(const [age,paid,exceeds,requires] of [[61,0,false,false],[80,2,false,false],[100,15,true,false],[120,22,true,true]]){
    const row={view:{n:1,offspring:0}};
    body.massPoints=[{policyOrigin:key,nodeType:7,renewalBias:1,ageTicks:age,maxAgeTicks:100,renewedTicks:paid}];
    inspectBias(body,row);
    const [cell]=row.view.cells;
    assert.deepEqual([cell.oldEnough,cell.wear,cell.exceedsNeutral,cell.requiresBias],[age>61,age-paid,exceeds,requires]);
    assert.equal(row.view.cost,20);
    assert.equal(cell.tissue,'Jet');
  }
});

test('replaying a seed conception detects a changed recorded bias with mutation disabled',()=>{
  const s=sample(250,[live(1,0,.2,10),cross(1)]);
  s.mutation=0;
  assert.equal(renewalBias([s],{checkSeeds:true}).all.checked,1);
  s.bodies[1].plan[0].bias=.1;
  assert.throws(()=>renewalBias([s],{checkSeeds:true}),/Bias discrepancy/);
});

test('mixed saves, mutable germlines and biased founders are rejected',()=>{
  const s=sample(50,[live(0),live(1,0,.2,30)]);
  assert.throws(()=>renewalBias([s,{...s,seed:11,tick:60}]));
  assert.throws(()=>renewalBias([s,s]));
  assert.throws(()=>renewalBias([s,sample(100,[live(1,0,.1,30)])]));
  assert.throws(()=>renewalBias([sample(10,[live(0,null,.1)])]));
});
