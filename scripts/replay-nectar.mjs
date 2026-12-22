#!/usr/bin/env node
// Fork a full R174 CPU world. Choose one ordered pair and suppress
// either mouth uptake or binding on the weapon, never the other contacts.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { loadFrames } from '../sim-server/public/observatory/checkpoints.mjs';
import { NECTAR_RULES } from '../sim-server/public/full-sim/js/engine/nectar.mjs';
import { enableParallelWater } from './parallel-water.mjs';
import { digest } from './replay-world.mjs';

const {values}=parseArgs({options:{
  seed:{type:'string',default:'1351'},scale:{type:'string',default:'4'},
  habitat:{type:'string',default:'basin'},disable:{type:'string',default:'grazing'},
  actor:{type:'string',default:'332'},host:{type:'string',default:'235'},
  from:{type:'string',default:'788'},to:{type:'string',default:'1800'},
}});
const {disable,habitat}=values;
const [seed,scale,actor,host,from,to]=['seed','scale','actor','host','from','to'].map(k=>Number(values[k]));
if (![seed,scale,actor,host,from,to].every(x=>Number.isSafeInteger(x)&&x>=0) || actor===host || to<=from ||
    !['binding','grazing'].includes(disable) || !['basin','archipelago','twilight','rapids'].includes(habitat))
  throw Error('Use --seed N --scale N --habitat basin --actor ID --host ID --from N --to N --disable grazing|binding');

const scene=await createBasin({seed,scale,habitat,controller:'adaptive',gpu:false,rules:NECTAR_RULES});
const blocks=[];
let initial;
try {
  await enableParallelWater(scene);
  while(scene.tick<from) scene.step();
  if (!scene.living.has(actor)||!scene.living.has(host)) throw Error('Choose two living organisms at the fork.');
  initial=await digest(scene,blocks);
  console.log(JSON.stringify({seed,scale,habitat,actor,host,from,to,disable,initial}));
} finally {scene.dispose()}

for (const mode of ['ordinary',disable]) {
  const w=await loadFrames(ReadableStream.from(blocks),undefined,{gpu:false});
  try {
    await enableParallelWater(w);
    assert.equal(await digest(w),initial);
    const grid=w.state.spatialGrid;
    const subjects=[actor,host].map(id=>w.living.get(id));
    const focus=(a,b)=>a.id===actor && b.id===host;
    const omit=(a,p,b)=>focus(a,b);
    if (mode==='binding') grid.omitSugarBinding=omit;
    if (mode==='grazing') grid.omitGrazing=omit;
    const visits={},scrapes={},injuries={},children=[];
    const add=(row,n)=>{
      row.first??=w.tick;row.last=w.tick;
      row.count=(row.count??0)+1;row.amount=(row.amount??0)+n;
    };
    grid.observeGraze=(a,p,b,q,n)=>{if(focus(a,b))add(visits,n)};
    grid.observeSugarBinding=(a,p,b,q,n)=>{
      if(!focus(a,b))return;
      add(scrapes,n);scrapes.peak=Math.max(scrapes.peak??0,p.fouling??0);
    };
    const wound=grid.observePartnerWound;
    grid.observePartnerWound=(a,b,p,q,n,credit,thorn)=>{
      wound?.(a,b,p,q,n,credit,thorn);
      if(focus(a,b))add(injuries,n);
    };
    while (w.tick<to) {
      const births=w.births;
      w.step();
      if(w.births!==births)for(const child of w.population)if(child.observation.tick===w.tick &&
          subjects.some(b=>child.parentBodyId===b.id || child.pollenParentId===b.id))
        children.push({tick:w.tick,id:child.id,parent:child.parentBodyId,pollen:child.pollenParentId});
    }
    console.log(JSON.stringify({mode,visits,scrapes,injuries,children:children.map(c=>({...c,alive:w.living.has(c.id)})),
      subjects:subjects.map(b=>({id:b.id,alive:w.living.has(b.id),cells:b.massPoints.length,reserve:b.creatureEnergy}))}));
  } finally {w.dispose()}
}
