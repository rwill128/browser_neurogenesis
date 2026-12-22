import {startChrome} from './webgpu-world.mjs';
import {stat,writeFile} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createGunzip} from 'node:zlib';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

export async function inBrowser(w,options){
  const {replaySite}=await import('./observatory/siteReplay.mjs');
  return replaySite(w,options);
}
async function digest(stream){
  const h=createHash('sha256');
  for await(const block of stream)h.update(block);
  return h.digest('hex');
}
const archived=path=>digest(createReadStream(path).pipe(createGunzip()));
export function roster(rows){
  return createHash('sha256').update(JSON.stringify(rows.map(r=>[
    r.id,r.born,r.site,r.index,r.kind,r.uses,r.limit,r.remaining,r.base,r.initial,r.charge
  ]))).digest('hex');
}
async function main([resume,length,mode,out,expected,...extra]){
  const ticks=Number(length);
  if(!resume||!out||extra.length||!Number.isSafeInteger(ticks)||ticks<1||
    !['ordinary','half','double'].includes(mode)||(expected&&mode!=='ordinary'))
    throw Error('SAVE.ngz TICKS ordinary|half|double OUTPUT.json [EXPECTED_END.ngz]');
  for(const path of [resume,expected].filter(Boolean))await stat(path);
  if(await stat(out).catch(e=>{if(e.code!=='ENOENT')throw e}))throw Error('Output already exists');
  const source=await archived(resume);
  const h=await startChrome({resume},{intervene:inBrowser});
  try{
    const r=await h.intervene({ticks,mode});
    r.source=source;r.resume=resume;r.roster=roster(r.rows);
    if(mode==='ordinary'){
      r.endpoint=await digest(h.stream(false));
      if(expected){r.expected=await archived(expected);r.verified=r.endpoint===r.expected}
    }
    await writeFile(out,JSON.stringify(r),{flag:'wx'});
    console.log(mode,r.seed,r.from,r.to,r.summary,r.ticksPerSecond.toFixed(2),'ticks/s',r.roster,r.verified);
    if(r.verified===false)throw Error('Failed unmodified reference endpoint check');
  }finally{await h.dispose()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main(process.argv.slice(2));
