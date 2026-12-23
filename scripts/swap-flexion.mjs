// Swap timing while keeping anatomy, other genes and cell positions
// intact. Require homologous hinges belonging to direct relatives.
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createBasin} from '../sim-server/public/observatory/world.mjs';
import {decodeBody} from '../sim-server/public/observatory/specimens.mjs';
import {FluidField} from '../sim-server/public/full-sim/js/classes/FluidField.js';
import {assay} from './flexion-assay.mjs';

const [dir,first,second]=process.argv.slice(2);
const {opts}=JSON.parse(await readFile(join(dir,'census.json'),'utf8'));
const w=await createBasin({...opts,gpu:false});
try {
  const copies=[];
  for (const id of [first,second]){
    const bytes=new Uint8Array(await readFile(join(dir,id+'.body')));
    copies.push(()=>decodeBody(bytes,w.state,w.rules));
  }
  const a=copies[0](),b=copies[1]();
  if (b.parentBodyId!==a.id || b.pollenParentId!=null) throw Error('Expected parent and direct child');
  const hinges=b=>b.bends.filter(j=>j.flexor);
  const lookup=(b,j)=>hinges(b).find(q=>q.c.policyOrigin===j.c.policyOrigin &&
    q.flexor.section===j.flexor.section)?.flexor.gene;
  const edits=[];
  if (hinges(a).length!==hinges(b).length) throw Error('Different hinge count');
  for(const j of hinges(b)){
    const source=lookup(a,j);
    if(!source)throw Error('Missing homology');
    for(const [k,v] of Object.entries(j.flexor.gene)) if(source[k]!==v)
      edits.push({section:j.flexor.section,key:k,from:source[k],to:v});
  }
  console.log(JSON.stringify({edits}));
  const {diffusion,viscosity,dt,scaleX,scaleY}=w.fluid;
  for(const index of [0,1]){
    const donor=copies[1-index]();
    for(const edit of ['native','swap',...edits]){
      const test=copies[index]();
      for(const j of hinges(test)){
        const gene=lookup(donor,j);
        if(edit==='swap') Object.assign(j.flexor.gene,gene);
        else if(edit.section===j.flexor.section)j.flexor.gene[edit.key]=gene[edit.key];
      }
      const field=new FluidField(64,diffusion,viscosity,dt,scaleX,scaleY);
      const r=assay(test,{field});
      console.log(JSON.stringify({id:test.id,edit,forward:r.forward,energy:r.muscles,clamps:r.clamps}));
    }
  }
}finally{w.dispose()}
