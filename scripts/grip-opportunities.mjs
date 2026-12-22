// node scripts/grip-opportunities.mjs R167.ngz TICKS FRESH_DIR [--chunk 250]
// node scripts/grip-opportunities.mjs --report FRESH_DIR
// node scripts/grip-opportunities.mjs --verify FRESH_DIR ARCHIVE_DIR
// Verification compares the original compressed input and an independently
// saved, decompressed endpoint. Neither offline mode launches a browser.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { createGunzip, gzipSync } from 'node:zlib';
import { observeOpportunities } from './observe-opportunities.mjs';
import { opportunityAnalysis } from './opportunity-analysis.mjs';

const usage='Expected R167.ngz TICKS FRESH_DIR [--chunk 250], --report DIRECTORY or --verify DIRECTORY ARCHIVE_DIR';
function inflate(source) {
  const unzip=createGunzip();
  source.on('error',error=>unzip.destroy(error));
  unzip.on('close',()=>source.destroy());
  return source.pipe(unzip);
}
async function digest(stream) {
  const hash=createHash('sha256');
  let bytes=0;
  for await(const b of stream){ hash.update(b); bytes+=b.length }
  return {bytes,sha256:hash.digest('hex')};
}
function addCounts(totals,counts) {
  for(const [k,v] of Object.entries(counts)){
    assert(Number.isSafeInteger(v)&&v>=0,'Invalid event count');
    totals[k]=(totals[k]??0)+v;
  }
}
async function study([resume,n,dir,...options]) {
  const ticks=Number(n),chunk=options.length===0?250:Number(options[1]);
  if(!resume||!dir||!Number.isSafeInteger(ticks)||ticks<1||!Number.isSafeInteger(chunk)||chunk<1||
    options.length&&(options.length!==2||options[0]!=='--chunk'))throw Error(usage);
  const {startChrome}=await import('./webgpu-world.mjs');
  const {sha256:inputSha256}=await digest(createReadStream(resume));
  await mkdir(dir);
  const save=(name,row)=>writeFile(join(dir,name+'.json'),JSON.stringify(row,null,2)+'\n',{flag:'wx'});
  const h=await startChrome({resume},{intervene:observeOpportunities});
  try{
    if(h.rules!==167||!Number.isSafeInteger(h.tick+ticks))throw Error(usage);
    const meta={seed:h.seed,scale:h.scale,rules:h.rules,from:h.tick,to:h.tick+ticks,chunk,
      habitat:h.habitat,workers:3,backend:h.backend,inputSha256};
    await save('window',meta);
    const totals={};
    for(let k=0;k<ticks;k+=chunk){
      const count=Math.min(chunk,ticks-k);
      const text=await h.intervene({ticks:count,begin:!k,end:k+count===ticks});
      const {from,to,population,counts,events}=JSON.parse(text);
      assert(from===meta.from+k&&to===from+count,'Wrong survey window');
      const packed=gzipSync(text+'\n',{level:1});
      await appendFile(join(dir,'blocks.jsonl.gz'),packed,{flag:k?'a':'wx'});
      addCounts(totals,counts);
      console.log(JSON.stringify({from,to,population,...counts,rows:events.length,bytes:packed.length}));
    }
    const complete={...meta,totals,...await digest(h.stream(false))};
    await save('complete',complete);
    return complete;
  }finally{ await h.dispose() }
}

async function load(dir) {
  const read=async name=>JSON.parse(await readFile(join(dir,name+'.json'),'utf8'));
  const {totals,bytes,sha256,...meta}=await read('complete');
  assert.deepEqual(meta,await read('window'),'Survey metadata inconsistency');
  assert.equal(meta.rules,167);
  assert(Number.isSafeInteger(meta.from)&&Number.isSafeInteger(meta.to)&&meta.from>=0&&meta.to>meta.from);
  return {...meta,totals,bytes,sha256};
}
async function verify(dir,folder) {
  const {from,to,inputSha256,sha256,bytes}=await load(dir);
  const source=tick=>createReadStream(join(folder,'tick-'+tick+'.ngz'));
  assert.equal((await digest(source(from))).sha256,inputSha256,'Wrong opening save');
  assert.deepEqual(await digest(inflate(source(to))),{bytes,sha256},'Endpoint differs');
  return {from,to,inputSha256,bytes,sha256};
}

// Each independent gzip member contains one complete block covering (from,to].
// Only the initial block can have resume rows at its left boundary.
export async function readOpportunities(source,complete) {
  const {from,to,seed,rules,scale,totals,chunk}=complete;
  assert.equal(rules,167);
  const analysis=opportunityAnalysis(),observed={};
  const stream=inflate(source);
  let cursor=from;
  try{
    for await(const line of createInterface({input:stream,crlfDelay:Infinity})){
      const block=JSON.parse(line);
      assert.equal(block.from,cursor);
      assert.equal(block.to,Math.min(to,cursor+chunk));
      assert(block.to>cursor&&block.to<=to,'Block out of range');
      assert.equal(Array.isArray(block.living),block.to===to,'Missing or premature final census');
      analysis.block(block);
      addCounts(observed,block.counts);
      cursor=block.to;
    }
  }finally{ stream.destroy() }
  assert.equal(cursor,to,'Incomplete observations');
  assert.deepEqual(observed,totals);
  return {seed,scale,from,to,totals,...analysis.finish()};
}

async function main(args) {
  const [option,dir,folder]=args;
  if(option==='--report'&&args.length===2){
    const complete=await load(dir);
    return readOpportunities(createReadStream(join(dir,'blocks.jsonl.gz')),complete);
  }
  if(option==='--verify'&&args.length===3)return verify(dir,folder);
  if(option?.startsWith('--'))throw Error(usage);
  return study(args);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(await main(process.argv.slice(2)),null,2));
