// node scripts/grip-sample.mjs SAVE TICKS OUTPUT_DIR
import assert from 'node:assert/strict';
import { mkdir,writeFile,rename } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { join } from 'node:path';
import { startChrome } from './webgpu-world.mjs';
import { gripSample } from '../node-harness/gripSample.mjs';

const [resume,duration,dir]=process.argv.slice(2),ticks=Number(duration);
if(!resume || !Number.isSafeInteger(ticks) || ticks<1 || !dir)throw Error('Expected SAVE TICKS OUTPUT_DIR');
await mkdir(dir);
const before=join(dir,'before.ngz');
async function run(path,options,save=false){
  const host=await startChrome({resume:path},{intervene:gripSample});
  try {
    const result=await host.intervene(options);
    if(save) {
      await pipeline(host.stream(true),createWriteStream(before+'.partial',{flags:'wx'}));
      await rename(before+'.partial',before);
    }
    return result;
  } finally {await host.dispose()}
}
const result=await run(resume,{ticks});
const {selected,primaryFound,opportunities}=result;
await writeFile(join(dir,'sample.json'),JSON.stringify(result),{flag:'wx'});
console.log({primaryFound,opportunities});
if(selected){
  const {actor,partner,firstHit,start,tick,frame}=selected;
  console.log({actor,partner,firstHit,start,tick});
  // Earlier bare collisions remain untreated. The saved comparison
  // begins one tick before the first possible transfer or cleaning.
  const comparators=Object.values(selected.controls).flatMap(p=>p?[p.actor,p.partner]:[]);
  const checkpoint=await run(resume,{ticks:start-result.from-1,replay:true,subjects:[actor,partner],comparators},true);
  assert.equal(checkpoint.tick,start-1);
  assert.ok(checkpoint.subjects.slice(0,2).every(x=>x.born<firstHit));
  const verified=await run(before,{ticks:tick-checkpoint.tick,replay:true});
  assert.deepEqual(verified,frame);
  await writeFile(join(dir,'verified.json'),JSON.stringify({firstHit,start,checkpoint,verified}),{flag:'wx'});
  console.log('Verified all active grips and census after resume at',before);
}
