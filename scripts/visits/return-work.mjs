import {startChrome} from '../webgpu-world.mjs';
import {createReadStream} from 'node:fs';
import {stat,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createGunzip} from 'node:zlib';
import assert from 'node:assert/strict';
async function observe(w,opts){
  const {returnWork}=await import('./observatory/returnWork.mjs');
  return returnWork(w,opts);
}
async function digest(stream){
  const hash=createHash('sha256');
  for await(const bytes of stream)hash.update(bytes);
  return hash.digest('hex');
}
function archive(path){
  const source=createReadStream(path),decode=createGunzip();
  source.on('error',e=>decode.destroy(e));
  return digest(source.pipe(decode));
}
const [resume,end,out,...rest]=process.argv.slice(2);
const to=Number(end?.match(/tick-(\d+)\.ngz$/)?.[1]);
if(!out||rest.length||!to)throw Error('START.ngz tick-END.ngz OUTPUT.json');
for(const src of [resume,end])await stat(src);
if(await stat(out).catch(e=>{if(e.code!=='ENOENT')throw e}))throw Error('Output already exists');
const source=await archive(resume),expected=await archive(end);
const driver=await startChrome({resume},{intervene:observe});
try{
  const r=await driver.intervene({to});
  const endpoint=await digest(driver.stream(false));
  assert.equal(endpoint,expected,'Entire uncompressed checkpoint must match');
  Object.assign(r,{source,expected,endpoint,verified:true});
  await writeFile(out,JSON.stringify(r),{flag:'wx'});
  console.log(r.seed,r.from,r.to,r.summary,r.ticksPerSecond.toFixed(2),'ticks/s',endpoint);
}finally{await driver.dispose()}
