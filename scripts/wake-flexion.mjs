// Replay one recorded anatomy in initially still, circulating water. No
// jets, swimmers, other bodies, rocks, held points or powered axial springs.
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createBasin} from '../sim-server/public/observatory/world.mjs';
import {decodeBody} from '../sim-server/public/observatory/specimens.mjs';
import {FluidField} from '../sim-server/public/full-sim/js/classes/FluidField.js';
import {assay} from './flexion-assay.mjs';
const [dir,id]=process.argv.slice(2);
const {opts}=JSON.parse(await readFile(join(dir,'census.json'),'utf8'));
const bytes=new Uint8Array(await readFile(join(dir,id+'.body')));
const w=await createBasin({...opts,gpu:false});
try {
  const {diffusion,viscosity,dt,scaleX,scaleY}=w.fluid;
  for (const control of ['live','off','sync','reverse','uncoupled']) {
    const b=decodeBody(bytes,w.state,w.rules);
    const field=new FluidField(64,diffusion,viscosity,dt,scaleX,scaleY);
    const result=assay(b,{control,field});
    console.log(JSON.stringify(result));
  }
}finally{w.dispose()}
