// node scripts/continue-clasp-history.mjs LOG SAVE NEW_DIR END_TICK [SAVE_EVERY] [--receipt=FILE]
// node scripts/continue-clasp-history.mjs --check LOG SAVE [--receipt=FILE]
// A completed pair (save, log prefix) is immutable. The receipt is published
// last, so a failed write cannot authorize resuming from an incomplete save.
import assert from 'node:assert/strict';
import { createWriteStream } from 'node:fs';
import { appendFile, mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { startChrome } from './webgpu-world.mjs';
import { observe } from './clasp-evolution.mjs';
import { boundary, checkBoundary, checkTransfers, digest, historyWitness, readHistory, validateHistory } from '../node-harness/claspHistory.mjs';

export function parseArgs(args) {
  const receipts=args.filter(a=>a.startsWith('--receipt='));
  const check=args[0]==='--check';
  const positional=args.slice(Number(check)).filter(a=>!a.startsWith('--receipt='));
  const [log,save,dir,end,interval='3000']=positional;
  const ticks=Number(end),every=Number(interval);
  assert(log&&save?.endsWith('.ngz')&&receipts.length<=1&&
    (check ? positional.length===2 : dir&&positional.length<=5&&
      [ticks,every].every(x=>Number.isSafeInteger(x)&&x>0&&x%600===0)),
    'Expected LOG SAVE NEW_DIR END_TICK [SAVE_EVERY] with multiples of 600, or --check LOG SAVE');
  const receipt=receipts[0]?.slice(10)??save.replace(/\.ngz$/,'.history.json');
  assert(receipt,'Missing receipt path');
  return {check,log,save,dir,ticks,every,receipt};
}

async function publish(path,content) {
  const tmp=path+'.partial';
  await writeFile(tmp,content,{flag:'wx'});
  await rename(tmp,path);
}

export async function continueHistory(options,launch=startChrome) {
  const {log,save,receipt,check,dir,ticks,every}=options;
  const {raw,blocks,stamp,proof}=await readHistory(log,save,receipt);
  if(check)return stamp;
  assert(stamp.tick<ticks&&blocks.at(-1).n>0,'Expected a living population before the requested end tick');
  await mkdir(dir); // Never mix trials or replace a partially written run.
  const target=join(dir,'history.log');
  const host=await launch({resume:save},{census:boundary,intervene:observe});
  try{
    checkBoundary(blocks,await host.census());
    // Detect changes to the input save between preflight and actual load.
    const reopened=await readHistory(log,save,receipt);
    assert.deepEqual(reopened.proof,proof,'Checkpoint receipt changed during load');
    const witness=historyWitness();
    witness.add(raw);
    await publish(target,raw);
    let tick=stamp.tick;
    const prior=blocks.at(-1).debris;
    const carry=prior?.owners ? {owners:prior.owners,trackedAfter:prior.trackedAfter} : null;
    while(tick<ticks){
      const remember=(tick+600)%every===0 || tick+600===ticks;
      const packet=await host.intervene({ticks:600,mode:'normal',history:true,idA:null,idB:null,trace:true,
        carry:tick===stamp.tick?carry:null,remember});
      const {row,transfers}=JSON.parse(packet);
      assert.equal(row.tick,tick+600);
      assert.equal(row.debris.trackedAfter,carry?.trackedAfter??stamp.tick);
      blocks.push(row);
      const info=validateHistory(blocks);
      checkTransfers(row,transfers);
      tick=row.tick;
      const trace=join(dir,'transfers-'+tick+'.json.gz');
      // The aggregate ledger cannot detect e.g. a change of cell at the
      // same time and cost. Include the exact event stream in its receipt.
      const events=Buffer.from(JSON.stringify(transfers));
      row.transferDigest=await digest([events]);
      await publish(trace,gzipSync(events,{level:1}));
      const line=JSON.stringify(row)+'\n';
      await appendFile(target,line);
      witness.add(line);
      if(remember||!row.n){
        checkBoundary(blocks,await host.census());
        const path=join(dir,'tick-'+tick+'.ngz');
        await pipeline(host.stream(true),createWriteStream(path+'.partial',{flags:'wx'}));
        await rename(path+'.partial',path);
        await witness.publish(path,row);
      }
      console.log(JSON.stringify({...info,n:row.n,admitted:row.roster.length,splits:row.splits.length,
        flows:transfers.flows.length,payments:transfers.payments.length,seconds:row.elapsed}));
      if(!row.n)break;
    }
  }finally{await host.dispose()}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const stamp=await continueHistory(parseArgs(process.argv.slice(2)));
  if(stamp)console.log(JSON.stringify(stamp));
}
