import {startChrome} from '../webgpu-world.mjs';
import {createReadStream} from 'node:fs';
import {readFile,writeFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createGunzip} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {modes} from '../../sim-server/public/observatory/visitReplay.mjs';

async function inBrowser(w,opts){
  const {replayVisits}=await import('./observatory/visitReplay.mjs');
  return replayVisits(w,opts);
}
async function digest(stream){
  const h=createHash('sha256');
  for await(const block of stream)h.update(block);
  return h.digest('hex');
}
function archive(path){
  const source=createReadStream(path),decode=createGunzip();
  source.on('error',e=>decode.destroy(e));
  return digest(source.pipe(decode));
}
export function roster(rows){
  return createHash('sha256').update(JSON.stringify(rows.map(r=>[
    r.opening,r.early.start,r.early.rate,r.last.start,r.last.rate
  ]))).digest('hex');
}
export function validate(ref,r){
  if(ref.mode!=='ordinary'||ref.verified!==true||!ref.expected||ref.expected!==ref.endpoint)
    throw Error('Ordinary endpoint was not verified');
  if(['source','roster','seed','scale','rules','from','to','cap'].some(k=>ref[k]!==r[k])||
      !r.source||r.roster!==roster(r.rows)||ref.roster!==roster(ref.rows))throw Error('Unmatched arm');
}
async function main([input,length,mode,output,baseline,maximum='512',subject,at,...more]){
  const ticks=Number(length),cap=Number(maximum);
  const focus=subject===undefined?undefined:{id:Number(subject),tick:Number(at)};
  if(!input||!output||!baseline||more.length||!modes.includes(mode)||!Number.isSafeInteger(ticks)||ticks<1||
    (focus&&(mode!=='once'||!Number.isSafeInteger(focus.id)||!Number.isSafeInteger(focus.tick)))||
    !Number.isSafeInteger(cap)||cap<2||cap>512)
    throw Error('SAVE.ngz TICKS ordinary|budget|once|burst|spaced|return OUTPUT.json END.ngz|ORDINARY.json [CAP [ID TICK]]');
  if(await stat(output).catch(e=>{if(e.code!=='ENOENT')throw e}))throw Error('Output already exists');
  const source=await archive(input),ordinary=mode==='ordinary';
  const ref=ordinary?null:JSON.parse(await readFile(baseline,'utf8'));
  if(ref){
    validate(ref,ref);
    if(source!==ref.source||ticks!==ref.to-ref.from||ref.cap!==cap)throw Error('Wrong start or settings');
  }
  const expected=ordinary?await archive(baseline):null;
  const driver=await startChrome({resume:input},{intervene:inBrowser});
  try {
    const r=await driver.intervene({mode,ticks,cap,focus});
    r.source=source;r.roster=roster(r.rows);
    if(ordinary||focus)r.endpoint=await digest(driver.stream(false));
    if(ordinary){r.expected=expected;r.verified=r.expected===r.endpoint}
    validate(ref??r,r);
    await writeFile(output,JSON.stringify(r),{flag:'wx'});
    console.log(r.mode,r.seed,r.from,r.to,r.ticksPerSecond.toFixed(2),'ticks/s',r.summary,r.roster);
  }finally{await driver.dispose()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main(process.argv.slice(2));
