// node scripts/grip-controls.mjs SAMPLE_DIR TICKS MEASURE_TICKS OUTPUT_DIR [--mechanical|--opposing]
// The census saves before the first collision. The earlier sample saves
// before the first attachment, which may be later.
// The selection was made on the untreated path. A control changes another
// pair only if that service was present at the selected event.
import { startChrome } from './webgpu-world.mjs';
import { gripTrial } from '../node-harness/gripTrial.mjs';
import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const [input,duration,window,path,option]=process.argv.slice(2);
const ticks=Number(duration),measure=Number(window),opposing=option==='--opposing';
if(!input || !path || option && !opposing && option!=='--mechanical' || !Number.isSafeInteger(ticks) || !Number.isSafeInteger(measure) ||
   measure<1 || ticks<measure) throw Error('Expected SAMPLE_DIR TICKS MEASURE_TICKS OUTPUT_DIR [--mechanical|--opposing]');
const sample=JSON.parse(await readFile(join(input,'sample.json'),'utf8'));
const s=sample.selected;
const start=opposing?s?.firstHit:s?.start;
if(!Number.isSafeInteger(start) || start<1 || !Number.isSafeInteger(s.tick) || s.tick<start || s.tick-start>=measure)
  throw Error('Select a pair and include its first service in the observation window');
if(opposing && !(s.ab>0 && s.ba>0 && s.firstHit<=s.start && s.start<=s.tick && s.controls?.exchange))
  throw Error('Expected a grip census with opposing transfers and a disjoint exchange comparison');
const focus=[s.actor,s.partner],resume=join(input,'before.ngz');
await mkdir(path);
let baseline;
async function run(mode,other) {
  const control=other && [other.actor,other.partner];
  const host=await startChrome({resume},{intervene:gripTrial});
  try {
    assert.equal(host.tick,start-1);
    assert.equal(host.rules,sample.rules);
    assert.equal(host.seed,sample.seed);
    assert.equal(host.scale,sample.scale);
    // Separate joint children alive at the fork from new admissions
    // when following a pair beyond the close-up observation.
    const r=await host.intervene({mode,focus,control,ticks,measure,trackExistingChildren:ticks>measure});
    assert.equal(r.from,start-1);
    assert.equal(r.to,r.from+ticks);
    const [p]=r.results;
    if(!baseline){
      const found=r.measure.links.filter(x=>x.tick===s.tick).map(x=>x.row);
      assert.deepEqual(found,s.links);
      baseline=p;
    }
    assert.equal(p.a.start,baseline.a.start);
    assert.equal(p.b.start,baseline.b.start);
    if(opposing && control)assert.ok(r.affected>0,'No comparison contact');
    if(control && !r.affected)console.warn('No intervention opportunity for comparison pair',control);
    if(!control && (mode==='closed' || mode==='grip-only'))assert.equal(p.ab+p.ba,0);
    if(!control && (mode==='unclean' || mode==='grip-only'))assert.equal(p.cleanA+p.cleanB,0);
    if(mode==='apart')assert.equal(p.attached,0);
    const name=(control?'elsewhere-':'')+mode;
    await writeFile(join(path,name+'.json'),JSON.stringify(r),{flag:'wx'});
    console.log(name,r.from,r.to,r.n,p.key,p.attached,p.ab,p.ba,r.affected??'-');
  } finally {await host.dispose()}
}
await run('normal');
if(opposing){
  await run('closed');
  await run('closed',s.controls.exchange);
  await run('apart');
}else if(option==='--mechanical'){
  // Supplementary trials. Both remove both services. Only the second
  // also prevents attachment. Disk collisions and strikes stay active.
  await run('grip-only');
  await run('apart');
} else for(const [service,mode] of [['cleaning','unclean'],['exchange','closed']]){
  await run(mode);
  if(s.controls[service])await run(mode,s.controls[service]);
  else console.log('No disjoint '+service+' comparison at tick '+s.tick);
}
