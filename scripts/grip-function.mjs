// node scripts/grip-function.mjs SAMPLE_DIR TICKS MEASURE_TICKS FRESH_DIR [MODE ...]
// Inputs are sample.json and before.ngz from a saved cleaning encounter.
// Always rerun the intact trajectory before interpreting interventions.
// Optional modes select any subset of inert-once, unclean and inert-all.
// "normal" alone repeats only the baseline. No input file is overwritten.
import assert from 'node:assert/strict';
import { mkdir,readFile,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gripTrial } from '../node-harness/gripTrial.mjs';
import { startChrome } from './webgpu-world.mjs';

const [input,duration,window,output,...requested]=process.argv.slice(2);
const ticks=Number(duration),measure=Number(window);
const arms=['inert-once','unclean','inert-all'];
if(!input || !output || !Number.isSafeInteger(ticks) || !Number.isSafeInteger(measure) ||
   measure<1 || ticks<measure || requested.some(m=>m!=='normal'&&!arms.includes(m)) ||
   new Set(requested).size!==requested.length)
  throw Error('Expected SAMPLE_DIR TICKS MEASURE_TICKS FRESH_DIR [normal|inert-once|unclean|inert-all ...]');
const sample=JSON.parse(await readFile(join(input,'sample.json'),'utf8'));
const event=sample.selected,resume=join(input,'before.ngz');
if(!event?.target || !event?.cleaner || !event?.pre || !event?.row)
  throw Error('Expected a selected stroke with cell identity, opening chemistry and grip settlement.');
await mkdir(output);

async function run(mode){
  const h=await startChrome({resume},{intervene:gripTrial});
  try{
    for(const k of ['seed','scale','rules','tick'])if(sample[k]!==undefined)assert.equal(h[k],sample[k],k);
    assert.ok(h.tick<event.tick && event.tick<=h.tick+measure,'Measurement must include the selected stroke.');
    const r=await h.intervene({ticks,measure,event,mode,trackExistingChildren:true});
    assert.equal(r.to,h.tick+ticks);
    const [pair]=r.results;
    assert.equal(pair.a.id,event.actor);
    assert.equal(pair.b.id,event.partner);
    if(mode==='unclean')assert.equal(pair.cleanA+pair.cleanB,0);
    if(mode==='inert-all')assert.equal(pair.cleanB,r.measure.inert.attempted);
    console.log(mode,r.from,r.to,pair.key,'attached',pair.attached,'inert strokes',r.measure.inert.count,
      'load removed from recipient',pair.cleanB-r.measure.inert.attempted);
    return r;
  }finally{await h.dispose()}
}
const save=r=>writeFile(join(output,r.mode+'.json'),JSON.stringify(r),{flag:'wx'});
const normal=await run('normal');
assert.deepEqual(await run('normal'),normal,'The intact measurements failed to repeat');
console.log('Repeated all recorded measurements exactly');
await save(normal);
for(const mode of requested.length?requested:arms){
  if(mode==='normal')continue;
  const r=await run(mode);
  if(mode==='inert-once'){
    const a=normal.measure.selected,b=r.measure.selected;
    assert.deepEqual(b.row,a.row);
    assert.deepEqual(b.pre,a.pre);
    assert.deepEqual(b.post,a.post);
    assert.equal(b.afterFlow.localReserve,a.afterFlow.localReserve);
    assert.equal(b.afterFlow.activity,b.pre.activity);
    assert.equal(b.removed,0);
    for(const key of ['venomLoad','toxinLoad','dyeLoad','fouling'])assert.equal(b.afterFlow[key],b.pre[key]);
  }
  await save(r);
}
