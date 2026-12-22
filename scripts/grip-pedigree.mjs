// node scripts/grip-pedigree.mjs SAVE TICKS [RAW.json] > report.json
// node scripts/grip-pedigree.mjs --report RAW.json > report.json
// This is an observation window, not evidence of benefit. An admission
// can follow a dormant seed conceived before the observed parent behavior.
// Short-lived families and children near the end have less observation time.
// R155–162. From 162, compare both signed cell responses as well. Top-level sightings still require simultaneous energy receipts.
// New captures also include cleaning.sightings for every paid site pair.
// Use cleaner and target to index sites, firstSlots for one-based cell numbers.
// withoutReceipt counts paid strokes with no simultaneous incoming energy
// from that partner at any site. Reciprocal washes count both directions.
// Older raw files lack these observations and omit the cleaning section.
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
const [resume,duration,path,...extra]=process.argv.slice(2);
if(!resume || !duration || extra.length || (resume==='--report' && path!==undefined))
  throw Error('Expected SAVE TICKS [RAW.json] or --report RAW.json');
const raw=resume==='--report'?JSON.parse(await readFile(duration,'utf8')):await collect(resume,Number(duration),path);
console.log(JSON.stringify(gripPedigree(raw)));
