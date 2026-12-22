// node scripts/response-inheritance.mjs OUT.json SAVE_DIR RUN.log [SAVE_DIR RUN.log ...]
import { lstat,readdir,readFile,writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkpoint } from './response/checkpoint.mjs';
import { analyse } from './response/transmission.mjs';

export function indexLog(text,ticks){
  const rows=new Map();
  let previous;
  for(const line of text.trim().split(/\r?\n/)){
    const r=JSON.parse(line);
    assert(r.rules===162&&r.mode==='normal'&&Array.isArray(r.live)&&
      Number.isSafeInteger(r.tick)&&r.tick>(previous?.tick??0)&&Number.isSafeInteger(r.seed)&&
      Number.isSafeInteger(r.scale)&&r.scale>0&&[r.births,r.deaths,r.n].every(n=>Number.isSafeInteger(n)&&n>=0)&&
      (!previous||r.seed===previous.seed&&r.scale===previous.scale&&r.births>=previous.births&&r.deaths>=previous.deaths),
      'Expected increasing normal R162 samples from one world');
    if(ticks.includes(r.tick))rows.set(r.tick,r);
    previous=r;
  }
  assert(ticks.length&&rows.size===ticks.length&&previous.tick===ticks.at(-1),'Missing checkpoint or log sample');
  return rows;
}

export async function study(dir,log) {
  const ticks=(await readdir(dir)).flatMap(name=>{
    const m=/^tick-([1-9]\d*)\.ngz$/.exec(name);
    return m?[Number(m[1])]:[];
  }).sort((a,b)=>a-b);
  const rows=indexLog(await readFile(log,'utf8'),ticks),samples=[];
  for(const [tick,row] of rows)samples.push(await checkpoint(join(dir,'tick-'+tick+'.ngz'),row));
  const {seed,scale,births}=rows.get(ticks.at(-1));
  return {rules:162,scale,births,...analyse(seed,samples)};
}

export async function main([out,...args]){
  if(!out||!args.length||args.length%2)throw Error('Expected OUT.json SAVE_DIR RUN.log [SAVE_DIR RUN.log ...]');
  // Fail quickly for a reused destination. The exclusive writer below
  // also prevents a second process from winning a race during the census.
  const existing=await lstat(out).catch(e=>{if(e.code!=='ENOENT')throw e});
  if(existing)throw Error('Output already exists: '+out);
  const runs=[];
  for(let i=0;i<args.length;i+=2){
    const run=await study(args[i],args[i+1]);
    assert(!runs.some(r=>r.seed===run.seed),'Repeated seed');
    runs.push(run);
  }
  const limits='Checkpoint survivors and continuous grip ledgers only. Work can occur without the response constraining it. Families share history and opportunities. No fitness inference.';
  await writeFile(out,JSON.stringify({limits,runs},null,2)+'\n',{flag:'wx'});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main(process.argv.slice(2));
