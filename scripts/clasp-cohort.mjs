// node scripts/clasp-cohort.mjs SAVE TICKS > matched.jsonl
// Take every distinct pair whose active links have passed any energy at
// the starting tick. Rewind the whole world once per pair. Change only
// its exchange, including subsequent contacts between the same two IDs.
import assert from 'node:assert/strict';
import { startChrome } from './webgpu-world.mjs';

import { gripTrial } from '../node-harness/gripTrial.mjs';

// Optional A B MODE follows a named pair even before its first grip.
// MODE is normal, closed, unclean or apart. Run each from the same save.
const [resume,duration,x,y,mode]=process.argv.slice(2);
const focus=x===undefined?null:[Number(x),Number(y)];
if(focus && (!focus.every(v=>Number.isSafeInteger(v) && v>=0) || focus[0]===focus[1] ||
    !['normal','closed','unclean','apart'].includes(mode)))throw Error('Expected SAVE TICKS A B MODE');
const ticks=Number(duration);
if(!resume || !Number.isSafeInteger(ticks) || ticks<=0)throw Error('Expected SAVE TICKS');
async function trial(closed) {
  const host=await startChrome({resume},{intervene:gripTrial});
  try {
    if(host.rules!==155 && host.rules!==156)throw Error('Choose an R155 or R156 world');
    return await host.intervene({ticks,closed,focus,mode});
  } finally {await host.dispose()}
}
const natural=await trial(null);
console.log(JSON.stringify(natural));
if (!focus) for(const pair of natural.results) {
  const control=await trial(pair.key);
  const [row]=control.results;
  assert.equal(row.ab+row.ba,0);
  for(const k of ['a','b']) {
    assert.equal(pair[k].id,row[k].id);
    assert.equal(pair[k].start,row[k].start);
  }
  console.log(JSON.stringify(control));
}
