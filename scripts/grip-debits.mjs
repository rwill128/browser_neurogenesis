// Replay a continuous series of paid strokes, holding each debit fixed
// while the coating stays on. Later contacts are always unconstrained.
import assert from 'node:assert/strict';
import { mkdir,readFile,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gripTrial } from '../node-harness/gripTrial.mjs';
import { startChrome } from './webgpu-world.mjs';

const [input,duration,count,output,follow]=process.argv.slice(2);
const ticks=Number(duration),n=Number(count);
if(!input || !output || !Number.isSafeInteger(ticks) || !Number.isSafeInteger(n) || n<1 ||
    (follow!==undefined && follow!=='--follow-both'))
  throw Error('Expected SAMPLE_DIR TICKS STROKES FRESH_DIR [--follow-both]');
const sample=JSON.parse(await readFile(join(input,'sample.json'),'utf8'));
const event=sample.selected,resume=join(input,'before.ngz');
await mkdir(output);
async function run(mode,debits){
  const h=await startChrome({resume},{intervene:gripTrial});
  try{
    for(const k of ['seed','scale','rules','tick'])if(sample[k]!==undefined)assert.equal(h[k],sample[k],k);
    const measure=event.tick-h.tick+n-1;
    assert.ok(measure>=n && ticks>=measure);
    const duration=debits || follow ? ticks : measure;
    const r=await h.intervene({ticks:duration,measure,event,mode,debits,trackExistingChildren:true});
    assert.equal(r.to-r.from,duration);
    const prices=r.measure.prices;
    assert.equal(prices.length,n);
    prices.forEach((d,i)=>assert.equal(d.tick,event.tick+i));
    if(debits)assert.deepEqual(prices,debits);
    else{
      const {doses,cleaner,target}=r.measure;
      const direct=doses.filter(x=>x.cleaner===cleaner.index && x.target===target.index);
      assert.equal(direct.length,n);
      direct.forEach((x,i)=>assert.ok(x.tick===prices[i].tick && Math.abs(x.cost-prices[i].cost)<1e-10));
    }
    console.log(mode,r.from,r.to,n,'payments',prices.reduce((s,d)=>s+d.cost,0),
      'total forward cleaning',r.results[0].cleanB,'grip ticks',r.results[0].attached);
    await writeFile(join(output,mode+'.json'),JSON.stringify(r),{flag:'wx'});
    return prices;
  }finally{await h.dispose()}
}
await run('debit-only',await run('normal'));
