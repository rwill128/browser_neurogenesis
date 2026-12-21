// From a running-world save and a particular visible stroke, prepare the
// exact state one tick before payment for scripts/grip-function.mjs.
// Cell numbers are one-based as in the viewer, at the tick of the wash.
import { mkdir,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { replayWorld } from './grip-exposure.mjs';
import { gripExposure } from '../node-harness/gripExposure.mjs';
import { gripSample } from '../node-harness/gripSample.mjs';

const [file,delay,left,source,right,target,dir,...extra]=process.argv.slice(2);
const [ticks,actor,i,partner,j]=[delay,left,source,right,target].map(Number);
if(!file || !dir || extra.length || ![ticks,actor,i,partner,j].every(k=>Number.isSafeInteger(k) && k>=0) ||
   !ticks || !i || !j || actor===partner)
  throw Error('Expected SAVE TICKS_UNTIL_WASH CLEANER_ID CELL RECIPIENT_ID CELL FRESH_DIR');
await mkdir(dir);
const before=join(dir,'before.ngz');
const {tick}=await replayWorld(file,gripSample,{ticks:ticks-1,replay:true,subjects:[actor,partner]},before);
const inspect={checkExisting:true,tick:tick+1,actor,partner,cleaner:{slot:i-1},target:{slot:j-1}};
const {seed,rules,scale,replay:selected}=await replayWorld(before,gripExposure,{ticks:1,inspect});
if(!selected)throw Error('No measured wash between these cells on tick '+inspect.tick);
if(!selected.cleaner.locus || !selected.target.locus)throw Error('Missing cell identity');
const sample={seed,rules,scale,tick,selected,selection:'named wash'};
await writeFile(join(dir,'sample.json'),JSON.stringify(sample),{flag:'wx'});
console.log('Tick',selected.tick,'#'+actor,'cell',i,'washed #'+partner,'cell',j,'for',selected.cost);
