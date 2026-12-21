// node scripts/grip-pedigree.mjs SAVE TICKS [RAW.json] > report.json
// node scripts/grip-pedigree.mjs --report RAW.json > report.json
// This is an observation window, not evidence of benefit. An admission
// can follow a dormant seed conceived before the observed parent behavior.
// Short-lived families and children near the end have less observation time.
import { readFile, writeFile } from 'node:fs/promises';
import { startChrome } from './webgpu-world.mjs';
import { observeGrips, gripPedigree } from '../node-harness/gripPedigree.mjs';
import { CLASP_FIELDS as fields } from '../sim-server/public/full-sim/js/classes/claspGenes.mjs';

async function collect(resume,ticks,path){
  if(!resume || !Number.isSafeInteger(ticks) || ticks<=0)throw Error('Expected SAVE TICKS');
  const host=await startChrome({resume},{intervene:observeGrips});
  try{
    const raw=await host.intervene({ticks,fields,parallel:true});
    if(path)await writeFile(path,JSON.stringify(raw),{flag:'wx'});
    return raw;
  }finally{await host.dispose()}
}
const [resume,duration,path]=process.argv.slice(2);
const raw=resume==='--report'?JSON.parse(await readFile(duration,'utf8')):await collect(resume,Number(duration),path);
console.log(JSON.stringify(gripPedigree(raw)));
