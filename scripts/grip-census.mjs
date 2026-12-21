// node scripts/grip-census.mjs SAVE TICKS FRESH_DIR [ORIGINAL_END_SAVE]
// node scripts/grip-census.mjs --verify EXISTING_DIR ORIGINAL_END_SAVE
import assert from 'node:assert/strict';
import {createReadStream} from 'node:fs';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createGunzip} from 'node:zlib';
import {createHash} from 'node:crypto';
import {pipeline} from 'node:stream/promises';
import {replayWorld} from './grip-exposure.mjs';
import {gripCensus,censusReport} from '../node-harness/gripCensus.mjs';
import {gripSample} from '../node-harness/gripSample.mjs';

const args=process.argv.slice(2),verify=args[0]==='--verify';
const [source,span]=args,ticks=Number(span);
const [dir,reference]=args.slice(verify?1:2);
if(verify && (!dir || !reference || args.length!==3))
  throw Error('Expected --verify EXISTING_DIR ORIGINAL_END_SAVE');
if(!verify && (!source || !dir || !Number.isSafeInteger(ticks) || ticks<1 || args.length>4))
  throw Error('Expected SAVE TICKS FRESH_DIR [ORIGINAL_END_SAVE]');
const save=(name,obj)=>writeFile(join(dir,name+'.json'),JSON.stringify(obj),{flag:'wx'});
const endpoint=join(dir,'end.ngz'),before=join(dir,'before.ngz');

async function digest(path){
  const hash=createHash('sha256');
  await pipeline(createReadStream(path),createGunzip(),hash);
  return hash.digest('hex');
}
const replay=(path,steps,opts={},archive)=>replayWorld(path,gripSample,{ticks:steps,replay:true,...opts},archive);
async function audit(){
  await mkdir(dir);
  const raw=await replayWorld(source,gripCensus,{ticks},endpoint);
  await save('raw',raw);
  const report=censusReport(raw),s=report.selected;
  await save('sample',report);
  console.log(report.seed,report.bins.new.all,s && [s.actor,s.partner,s.firstHit,s.start,s.tick],report.matches);
  if(!s)return raw.endpoint;
  const subjects=[s.actor,s.partner];
  const comparators=Object.values(s.controls).flatMap(x=>x?[x.actor,x.partner]:[]);
  const checkpoint=await replay(source,s.firstHit-1-raw.from,{subjects,comparators},before);
  assert.equal(checkpoint.tick,s.firstHit-1);
  assert.ok(checkpoint.subjects.every(b=>b.present && b.born<s.firstHit));
  const frame=await replay(before,s.tick-checkpoint.tick);
  const links=frame.links.filter(l=>subjects.includes(l.a)&&subjects.includes(l.b));
  assert.deepEqual(links,s.links);
  for(const control of Object.values(s.controls)){
    if(!control)continue;
    const {actor,partner}=control;
    const observed={actor,partner,ab:0,ba:0,cleanA:0,cleanB:0};
    for(const l of frame.links){
      if(Math.min(l.a,l.b)!==actor || Math.max(l.a,l.b)!==partner)continue;
      const direct=l.a===actor,flow=direct?l.flow:-l.flow;
      if(flow>0)observed.ab+=flow;
      if(flow<0)observed.ba-=flow;
      observed.cleanA+=direct?l.scrubB:l.scrubA;
      observed.cleanB+=direct?l.scrubA:l.scrubB;
    }
    assert.deepEqual(observed,control);
  }
  await save('verified',{checkpoint,frame});
  console.log('Verified selection from before contact',checkpoint.tick);
  return raw.endpoint;
}
const census=verify?JSON.parse(await readFile(join(dir,'raw.json'),'utf8')).endpoint:await audit();
if(reference){
  const original=await replay(reference,0);
  assert.deepEqual(original,census,'Original endpoint census or active links changed');
  const result={tick:original.tick,original:await digest(reference),audit:await digest(endpoint)};
  await save('endpoint',result);
  assert.equal(result.original,result.audit,'Archive bytes differ despite matching census and all active links');
  console.log('Matched the complete decompressed endpoint archive',original.tick);
}
