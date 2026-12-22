// node scripts/wash-sites.mjs SAVE TICKS FRESH_DIR [--save]
// node scripts/wash-sites.mjs --report RAW.json
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {replayWorld} from './grip-exposure.mjs';
import {washSites} from '../node-harness/washSites.mjs';
import {allocationReport} from '../node-harness/washAllocation.mjs';

const [resume,duration,dir,flag,...extra]=process.argv.slice(2);
if(resume==='--report' && duration && !dir){
  console.log(JSON.stringify(allocationReport(JSON.parse(await readFile(duration,'utf8'))),null,2));
}else{
  const ticks=Number(duration);
  if(!resume || !Number.isSafeInteger(ticks) || ticks<=0 || !dir || (flag && flag!=='--save') || extra.length)
    throw Error('Expected SAVE TICKS FRESH_DIR [--save] or --report RAW.json');
  await mkdir(dir);
  const raw=await replayWorld(resume,washSites,{ticks},flag?join(dir,'after.ngz'):undefined);
  await writeFile(join(dir,'raw.json'),JSON.stringify(raw),{flag:'wx'});
  const report=allocationReport(raw);
  await writeFile(join(dir,'allocation.json'),JSON.stringify(report,null,2),{flag:'wx'});
  console.log(report.summary);
}
