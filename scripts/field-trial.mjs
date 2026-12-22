// node scripts/field-trial.mjs SAVE ACTOR CELL PARTNER PRELUDE TICKS FRESH_DIR [--poses]
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { replayWorld } from './grip-exposure.mjs';
import { fieldTrial } from '../node-harness/fieldTrial.mjs';

const args=process.argv.slice(2),poses=args.at(-1)==='--poses';
if(poses)args.pop();
const [save,source,slot,other,delay,duration,directory,...extra]=args;
const [actor,cell,partner,prelude,ticks]=[source,slot,other,delay,duration].map(Number);
if(!save || !directory || extra.length || ![actor,cell,partner,prelude,ticks].every(n=>Number.isSafeInteger(n) && n>=0) ||
    actor===partner || !cell || !ticks)
  throw Error('Expected SAVE ACTOR ONE_BASED_CELL PARTNER PRELUDE_TICKS TICKS FRESH_DIR');
await mkdir(directory);
let baseline;
for(const mode of ['normal','once','pair','elsewhere']){
  const trial=await replayWorld(save,fieldTrial,{actor,partner,cell,prelude,ticks,mode,poses});
  const first=trial.rows[0];
  if(mode==='normal'){
    assert.ok(first.force && trial.extra,'Need both a measured force and a disjoint force at the first tick');
    baseline=trial;
  }else{
    assert.deepEqual(trial.initial,baseline.initial);
    assert.deepEqual(trial.extra,baseline.extra);
    assert.deepEqual(first.proposed,baseline.rows[0].force);
    for(const k of ['tick','target','targetType','command','local','power','costToDate','fieldBill'])
      assert.equal(first[k],baseline.rows[0][k],k);
    if(mode==='elsewhere')assert.deepEqual(first.force,baseline.rows[0].force);
    else assert.ok(first.omitted && !first.force);
    if(mode!=='pair')assert.equal(trial.withheld,1);
  }
  await writeFile(join(directory,mode+'.json'),JSON.stringify(trial),{flag:'wx'});
  console.log(mode,trial.withheld,'withheld,',trial.rows.filter(r=>r.links.length).length,'ticks attached,',
    trial.rows.filter(r=>r.force).length,'measured forces from cell',cell,'on #'+partner);
}
