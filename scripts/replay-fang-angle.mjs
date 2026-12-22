#!/usr/bin/env node
// node scripts/replay-fang-angle.mjs SOURCE.ngz NEW_DIR [all|original|plus|minus|observed] [375]
// node scripts/replay-fang-angle.mjs --report DIR
//
// Case study of #5035, cell 5. Two equal offsets (the ordinary mutation
// half-width) and one homologous angle from #7836. Each arm uses a fresh
// world. The starting file is never overwritten. No treated world is saved.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createGunzip,gzipSync,gunzipSync} from 'node:zlib';
import {arms,summarize} from './fang-angle-report.mjs';
import {runAngleTrial} from './fang-angle-trial.mjs';

// Fingerprints from the archived input and an independent ordinary run.
// Early reports recorded the compressed fingerprint instead of the raw one.
// New runs may use a recompressed copy of the exact same input.
const raw = {bytes:190785108,sha256:'2966f12469b5499be2ad4631d93c9221ff24be488b63a329861f8fc767445229'};
const zipped = {bytes:90245080,sha256:'4c7ac3450605cce8a1d313300073ceb38a9e2d424783de885206a06737d3c0ad'};
const baseline = {bytes:191509242,sha256:'9d80d8d9bb262eff1da95de30fa2e27d7b59330cd5cee9bd0c73a31abb06786e'};
const usage = 'SOURCE.ngz NEW_DIR [all|original|plus|minus|observed] [ticks] or --report DIR';
const read = async path => JSON.parse(await readFile(path,'utf8'));

async function digest(stream) {
  const hash=createHash('sha256');
  let bytes=0;
  for await(const b of stream){ hash.update(b); bytes+=b.length }
  return {bytes,sha256:hash.digest('hex')};
}

export function verifyCase(arm,meta,result) {
  assert(arms.includes(arm)&&arm===meta.arm&&arm===result.arm,'wrong treatment');
  assert(meta.seed===1338&&meta.scale===12&&meta.rules===168&&meta.workers===3&&meta.backend==='WebGPU');
  assert(meta.from===18000&&meta.from===result.from&&meta.to===result.to,'wrong interval');
  assert.deepEqual(meta.input,meta.input?.bytes===zipped.bytes?zipped:raw,'wrong opening world');
  assert(meta.endpoint?.bytes>0&&/^[0-9a-f]{64}$/.test(meta.endpoint.sha256),'missing endpoint');
  if(arm==='original'&&meta.to===18375){
    assert.deepEqual(meta.endpoint,baseline,'ordinary endpoint mismatch');
    assert.equal(result.self.contacts,375);
    assert.equal(result.self.positive,205);
    assert(Math.abs(result.self.paid-474.3352131348013)<1e-8,'ordinary loss differs from the earlier survey');
  }
}

async function compare(dir) {
  const out=[];
  for(const arm of arms){
    const folder=join(dir,arm);
    const {endpoint,...meta}=await read(join(folder,'complete.json'));
    assert.deepEqual(await read(join(folder,'window.json')),meta,'changed world metadata');
    const events=JSON.parse(gunzipSync(await readFile(join(folder,'events.json.gz'))));
    const summary=summarize(events);
    verifyCase(arm,{...meta,endpoint},summary);
    assert.equal(summary.to,out[0]?.to??summary.to,'unequal horizons');
    assert.deepEqual(summary,await read(join(folder,'summary.json')),'receipt mismatch');
    out.push(summary);
  }
  return out;
}

async function replay(resume,dir,arm,ticks,input) {
  const {startChrome}=await import('./webgpu-world.mjs');
  const folder=join(dir,arm);
  await mkdir(folder);
  const save=(name,obj)=>writeFile(join(folder,name+'.json'),JSON.stringify(obj,null,2)+'\n',{flag:'wx'});
  const h=await startChrome({resume},{intervene:runAngleTrial});
  try{
    assert(h.rules===168&&h.scale===12&&h.seed===1338&&h.tick===18000&&h.controller==='adaptive');
    const meta={arm,input,rules:h.rules,seed:h.seed,scale:h.scale,from:h.tick,to:h.tick+ticks,
      workers:3,backend:h.backend,adapter:h.adapter};
    await save('window',meta);
    const data=await h.intervene({arm,ticks});
    const result=summarize(JSON.parse(data));
    await writeFile(join(folder,'events.json.gz'),gzipSync(data),{flag:'wx'});
    await save('summary',result);
    const complete={...meta,endpoint:await digest(h.stream(false))};
    verifyCase(arm,complete,result);
    await save('complete',complete);
    return result;
  }finally{
    await h.dispose();
  }
}

export async function main(args) {
  const [source,dir,requested='all',number='375']=args;
  assert(source&&dir&&args.length<=4,usage);
  if(source==='--report'){
    assert.equal(args.length,2,usage);
    return compare(dir);
  }
  const ticks=Number(number);
  assert(!source.startsWith('--')&&Number.isSafeInteger(ticks)&&ticks>0&&ticks<=3000,usage);
  assert(requested==='all'||arms.includes(requested),usage);
  const file=createReadStream(source), stream=createGunzip();
  file.on('error',e=>stream.destroy(e));
  stream.on('close',()=>file.destroy());
  const input=await digest(file.pipe(stream));
  assert.deepEqual(input,raw,'expected the archived seed 1338 tick 18,000 checkpoint');
  await mkdir(dir,{recursive:requested!=='all'});
  const out=[];
  for(const arm of requested==='all'?arms:[requested]){
    console.error('Running',arm,'from tick 18000 to',18000+ticks);
    out.push(await replay(source,dir,arm,ticks,input));
  }
  return out;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(await main(process.argv.slice(2)),null,2));
