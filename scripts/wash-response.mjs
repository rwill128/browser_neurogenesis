// node scripts/wash-response.mjs SAMPLE_DIR TICKS FRESH_DIR [--through TICK] [--match-realized] [--refine N]
// Start at a verified surface contact saved by grip-exposure. The fitting
// window may end before injury. Report the true cost in both free replays.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {parseArgs} from 'node:util';
import {gripTrial} from '../node-harness/gripTrial.mjs';
import {refineWashCost,washFit} from '../node-harness/washCost.mjs';
import {replayWorld} from './grip-exposure.mjs';

const {positionals,values}=parseArgs({allowPositionals:true,options:{
  through:{type:'string'},refine:{type:'string'},'match-realized':{type:'boolean',default:false}
}});
const [input,duration,dir]=positionals,ticks=Number(duration);
const budget=Number(values.refine??0);
if(!Number.isSafeInteger(budget) || budget<0 || budget>12 || (budget && !values['match-realized']))
  throw Error('For --refine choose 0–12 and --match-realized');
if(!dir || positionals.length!==3 || !Number.isSafeInteger(ticks) || ticks<1)
  throw Error('Expected SAMPLE_DIR TICKS FRESH_DIR [--through TICK] [--match-realized] [--refine N]');
const sample=JSON.parse(await readFile(join(input,'sample.json'),'utf8'));
// Named captures have a tick. A prospective census saves the last
// state before the selected first attachment and verifies it on reload.
const event=sample.selected,from=sample.tick??(event?.start-1);
const through=Number(values.through??from+ticks);
if(!event?.row || !event.pre || !Number.isSafeInteger(from) || !Number.isSafeInteger(through) ||
   !(from<event.tick && event.tick<=through && through<=from+ticks))
  throw Error('The payment window must include the selected wash');
const resume=join(input,'before.ngz');
await mkdir(dir);
const save=(name,r)=>writeFile(join(dir,name+'.json'),JSON.stringify(r),{flag:'wx'});
async function run(response){
  const r=await replayWorld(resume,gripTrial,{ticks,measure:ticks,event,mode:'normal',response,trackExistingChildren:true});
  for(const k of ['rules','scale','seed'])assert.equal(r[k],sample[k],k);
  assert.equal(r.from,from);
  assert.equal(r.to,from+ticks);
  const first=r.measure.response.contacts[0];
  assert.equal(first.other,event.partner);
  assert.equal(first.locus,event.target.locus);
  assert.equal(first.tick,event.tick);
  return r;
}
const baseline=await run('baseline');
assert.deepEqual(await run('baseline'),baseline,'Failed to repeat intact observations');
await save('baseline',baseline);
const summary={through,actor:event.actor,partner:event.partner,from,to:from+ticks};
for(const gate of ['bare','coated']){
  const r=await run(gate);
  await save(gate,r);
  const fit=washFit(baseline,r,through,values['match-realized']);
  const {fixed,actual,record,trials}=await refineWashCost(fit,budget,run);
  await save(gate+'-fixed',record);
  summary[gate]={...fit,initialFixed:fit.fixed,fixed,actual,costDifference:actual-fit.observed,trials};
  console.log(gate,summary[gate]);
}
await save('fit',summary);
