// node scripts/wash-family.mjs BEFORE.ngz END.ngz PARENT CHILD TICKS FRESH_DIR [FILM.json]
// node scripts/wash-family.mjs --report EXISTING_DIR [FILM.json]
// Prefix either command with --pair for two IDs in increasing order.
// --wash-only after --pair compares only normal and unclean.
// Restore the tick before first attachment. Only the ordinary run is saved
// to a stream for comparison. No intervention ever writes a resumable file.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createGunzip } from 'node:zlib';
import assert from 'node:assert/strict';
import { startChrome } from './webgpu-world.mjs';
import { gripTrial } from '../node-harness/gripTrial.mjs';
import { familyArms, familyReport, pairReport, checkFamilyFilm } from '../node-harness/familyWash.mjs';

const args=process.argv.slice(2);
const pair=args[0]==='--pair';
if(pair)args.shift();
const summarize=pair?pairReport:familyReport;
const arms=pair&&args[0]==='--wash-only'?['normal','unclean']:familyArms;
if(arms!==familyArms)args.shift();
async function digest(stream) {
  const h=createHash('sha256');
  for await(const chunk of stream)h.update(chunk);
  return h.digest('hex');
}
const read=async path=>JSON.parse(await readFile(path,'utf8'));

async function report(dir,film) {
  const trials=[];
  for(const mode of arms){
    const r=await read(join(dir,mode+'.json'));
    assert.equal(r.mode,mode);
    trials.push(r);
  }
  const result=summarize(trials);
  if(film) {
    const recording=await read(film);
    const trial=trials.find(t=>t.mode===(recording.gripControl??'normal'));
    assert(trial,'Unknown grip control');
    result.recording={mode:trial.mode,...checkFamilyFilm(trial,recording)};
  }
  console.log(JSON.stringify(result,null,2));
}

if(args[0]==='--report'){
  await report(args[1],args[2]);
}else{
  const [resume,reference,parent,child,duration,dir,film]=args;
  const focus=[Number(parent),Number(child)],ticks=Number(duration);
  if(!resume||!reference||!dir||!focus.every(n=>Number.isSafeInteger(n)&&n>=0)||
      focus[0]>=focus[1]||!Number.isSafeInteger(ticks)||ticks<1||args.length>7)
    throw Error('Expected BEFORE.ngz END.ngz PARENT CHILD TICKS FRESH_DIR [FILM.json]');
  await mkdir(dir);
  const expected=await digest(createReadStream(reference).pipe(createGunzip()));
  for(const mode of arms){
    const host=await startChrome({resume},{intervene:gripTrial});
    try{
      const r=await host.intervene({focus,mode,ticks,measure:ticks});
      assert.equal(r.to,r.from+ticks);
      if(mode==='normal'){
        const hash=await digest(host.stream(false));
        assert.equal(hash,expected,'Ordinary continuation differs from independent archive');
        summarize([r]);
        if(film)checkFamilyFilm(r,await read(film));
        console.error('Verified complete endpoint',hash);
      }
      await writeFile(join(dir,mode+'.json'),JSON.stringify(r),{flag:'wx'});
      console.error(mode,r.from,r.to,r.results[0].attached);
    }finally{await host.dispose()}
  }
  await report(dir,film);
}
