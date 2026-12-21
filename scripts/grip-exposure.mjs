// node scripts/grip-exposure.mjs SAVE TICKS FRESH_DIR [--restoration N]
import assert from 'node:assert/strict';
import { createWriteStream } from 'node:fs';
import { mkdir,writeFile,rename } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { startChrome } from './webgpu-world.mjs';
import { gripSample } from '../node-harness/gripSample.mjs';
import { gripExposure,exposureReport,exposureControls } from '../node-harness/gripExposure.mjs';

export async function replayWorld(resume,intervene,options,save){
  const host=await startChrome({resume},{intervene});
  try{
    const result=await host.intervene(options);
    if(save){
      await pipeline(host.stream(true),createWriteStream(save+'.partial',{flags:'wx'}));
      await rename(save+'.partial',save);
    }
    return result;
  }finally{await host.dispose()}
}

async function main([resume,duration,dir,...options]){
  const ticks=Number(duration);
  const index=Number(options[1]);
  if(!resume || !dir || !Number.isSafeInteger(ticks) || ticks<1 ||
      (options.length && (options.length!==2 || options[0]!=='--restoration' || !Number.isSafeInteger(index) || index<1)))
    throw Error('Expected SAVE TICKS FRESH_DIR [--restoration N]');
  await mkdir(dir);
  const write=(name,r)=>writeFile(join(dir,name+'.json'),JSON.stringify(r),{flag:'wx'});
  const raw=await replayWorld(resume,gripExposure,{ticks});
  await write('raw',raw);
  let report=exposureReport(raw);
  console.log(raw.seed,raw.from,raw.to,report.bins,raw.restorations.length,'restorations including repeat visits');
  if(options.length){
    const selected=raw.restorations[index-1];
    if(!selected?.start)throw Error('Select a restoration whose episode began after the checkpoint.');
    // A follow-up must never overwrite the first-encounter result or use
    // its eligibility rules, even when the two happen to pick the same pair.
    await write('first-encounters',report);
    report={seed:raw.seed,rules:raw.rules,scale:raw.scale,restoration:index,selected};
  }
  const s=report.selected;
  if(s){
    const choice=report.restoration ? {restoration:index,episode:s.episode} : {primaryFound:report.primaryFound};
    console.log({...choice,actor:s.actor,partner:s.partner,tick:s.tick,gain:s.gain});
    const save=join(dir,'before.ngz');
    const subjects=[s.actor,s.partner];
    const checkpoint=await replayWorld(resume,gripSample,{ticks:s.start-raw.from-1,replay:true,subjects},save);
    assert.equal(checkpoint.tick,s.start-1);
    if(report.focal)assert.ok(checkpoint.subjects.every(x=>x.born<report.focal.firstHit));
    else {
      report.tick=checkpoint.tick;
      report.subjects=checkpoint.subjects;
    }
    const observed=await replayWorld(save,gripExposure,{ticks:s.tick-checkpoint.tick,inspect:s});
    // Replay starts at a later tick. Serial numbers count cells observed
    // within each run. Slot, genetic locus, kind and chemistry must agree.
    const strip=x=>{
      const r=structuredClone(x);
      delete r.cleaner.serial;
      delete r.target.serial;
      return r;
    };
    const replay=report.restoration ? observed.restorations.find(e=>e.actor===s.actor && e.partner===s.partner &&
      e.tick===s.tick && e.cleaner.slot===s.cleaner.slot && e.target.slot===s.target.slot) : observed.replay;
    assert.ok(replay,'Missing selected scrub after resume');
    // A replay from just before attachment has no earlier episodes.
    const expected=report.restoration ? {...s,heldAtLoad:false,episode:1} : s;
    assert.deepEqual(strip(replay),strip(expected));
    await write('verified',{checkpoint,selected:replay});
    report.selected={...s,...exposureControls(s,observed.replayLinks)};
    console.log('Verified the selected scrub from',save);
  }
  await write('sample',report);
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)await main(process.argv.slice(2));
