// Restore each trial independently. This tests the mechanical opportunity
// of an inherited body, without assigning a swimming reward to the world.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { decodeBody } from '../sim-server/public/observatory/specimens.mjs';
import { assay } from './flexion-assay.mjs';

const dir=process.argv[2];
if (!dir) throw Error('Supply the directory from study-flexion.mjs');
const {opts,founders,children}=JSON.parse(await readFile(join(dir,'census.json'),'utf8'));
const w=await createBasin({...opts,gpu:false});
const report=[];
try {
  for(const row of [...founders,...children]) {
    const bytes=new Uint8Array(await readFile(join(dir,row.id+'.body')));
    const specimen=()=>decodeBody(bytes,w.state,w.rules);
    const b=specimen();
    if(!b.bends?.some(j=>j.flexor?.gene.strength>0)||b.massPoints.some(p=>p.isFixed || p.detached)) continue;
    const results={};
    for(const mode of ['live','off','sync','reverse','uncoupled','isotropic']) {
      const copy=specimen();
      const result=assay(copy,{control:mode});
      results[mode]=result;
    }
    report.push({...row,results});
  }
  await writeFile(join(dir,'assays.json'),JSON.stringify(report,null,2)+'\n');
  for (const key of ['founders','children']) {
    const group=report.filter(r=>key==='founders'?r.gen===0:r.gen>0);
    console.log(key,group.length);
    for(const r of group.sort((a,b)=>b.results.live.lengths-a.results.live.lengths).slice(0,6)){
      console.log('#'+r.id,r.gen,r.cells,r.motors,Object.values(r.results).map(a=>+a.forward.toFixed(3)),r.results.live.lengths.toFixed(3));
    }
  }
}finally{w.dispose()}
