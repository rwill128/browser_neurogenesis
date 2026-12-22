import assert from 'node:assert/strict';
import test from 'node:test';
import { cueSummary } from '../../scripts/wash-cue.mjs';

// Synthetic readouts only. The target initiated the grip, so payment
// by the other cell is recorded as scrubA.
function trial(){
  const pre={dyeLoad:.5},post={dyeLoad:.25};
  const grip={a:4,b:0,i:2,j:5,scrubA:0,scrubB:0,flow:0,tension:.3};
  const row={...grip,scrubA:.25};
  const event={actor:0,partner:4,removed:.25,cost:2,tick:45,pre,post,afterFlow:post,row};
  const normal={stroke:{pre,post,afterFlow:post,energy:12,reserve:8,debit:2,localDebit:2},external:[],
    frames:[{links:[row],end:{energy:10}},
      {tick:46,input:10,pre:{energy:10,s:null},commands:{energy:10,reserve:6,targetDye:.25,s:{drive:1,turn:0}},
        issued:[{grabbing:true}],impulses:[],muscles:[],links:[row],moved:[[3,4]],pose:[[3,4]],otherPose:[[1,1]]}]};
  const unclean=structuredClone(normal);
  Object.assign(unclean.stroke,{post:pre,afterFlow:pre,debit:0,localDebit:0});
  unclean.frames[0]={links:[grip],end:{energy:12}};
  const f=unclean.frames[1];
  Object.assign(f,{pre:{energy:12,s:null},input:12,links:[grip]});
  Object.assign(f.commands,{energy:12,reserve:8,targetDye:.5});
  const cue=structuredClone(unclean);
  cue.frames[1].input=10;
  return [event,normal,unclean,cue];
}

test('an unchanged trajectory is inconclusive even when the cue matches perfectly',()=>{
  const r=cueSummary(...trial());
  assert.ok(r.normalVsCue.exact.pose && r.normalVsUnclean.exact.pose);
  assert.ok(r.warnings.some(s=>s.includes('no measured pose difference')));
});

test('report a partial response without treating matching commands as matching poses',()=>{
  const args=trial(),[,normal,unclean,cue]=args;
  unclean.frames[1].commands.s.drive=0;
  unclean.frames[1].issued[0].grabbing=false;
  unclean.frames[1].pose=[[0,0]];
  cue.frames[1].pose=[[3,2]];
  const result=cueSummary(...args);
  assert.equal(result.normalVsUnclean.maxPosition.cleaner,5);
  assert.equal(result.normalVsCue.maxPosition.cleaner,2);
  assert.equal(result.normalVsCue.exact.pose,false);
  assert.equal(result.normalVsCue.exact.issued,true);
  assert.equal(result.normalVsUnclean.exact.issued,false);
  assert.equal(result.cueVsUnclean.drive,1);
  assert.deepEqual(normal.frames[1].pose,[[3,4]]);
});

test('exclude extra transfers, reciprocal washes, incomplete bills and mismatched cue arms',()=>{
  for(const mutate of [
    (n,u,c)=>n.frames[0].links[0].flow=.5,
    (n,u,c)=>n.frames[0].links[0].scrubB=.5,
    (n,u,c)=>n.stroke.localDebit=1,
    (n,u,c)=>n.external.push({flow:1}),
    (n,u,c)=>u.frames[1].input=13,
    (n,u,c)=>c.frames[1].input=12,
    (n,u,c)=>c.frames[1].commands.energy=10,
    (n,u,c)=>c.frames[1].commands.targetDye=.25,
  ]){
    const args=trial();
    mutate(...args.slice(1));
    assert.throws(()=>cueSummary(...args));
  }
});
