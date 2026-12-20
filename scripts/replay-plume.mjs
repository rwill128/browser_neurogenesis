#!/usr/bin/env node
// A single arm per isolated browser process. All arms reload one checkpoint.
import { parseArgs } from 'node:util';
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { startChrome } from './webgpu-world.mjs';
import { modes, traceFamily } from '../sim-server/public/observatory/plumeTrial.mjs';

async function run(w, options) {
  const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
  const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
  const { plumeTrial } = await import('./observatory/plumeTrial.mjs');
  const { checkpointFrames } = await import('./observatory/checkpoints.mjs');
  async function digest() {
    const data = await new Response(checkpointFrames(w)).arrayBuffer();
    return new Uint8Array(await crypto.subtle.digest('SHA-256',data)).toHex();
  }
  if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Missing workers');
  if (w.tick !== options.start) throw Error('Wrong start');
  // Select only actual recent producers, entirely before the fork.
  // Their children remain free to emit. Track both routes of descent.
  if (options.producersAfter) {
    const sample = plumeTrial(w,{...options,mode:'normal',maps:false});
    try {
      for (let i=0; i<options.producersAfter; i++) {
        w.step();
        await w.fluid.settled();
        if (!w.fluid.solver) throw Error('Lost GPU');
        sample.observe();
      }
    } finally { sample.close(); }
    options.producers = [...sample.recentGreen].filter(id=>w.living.has(id));
    options.ids = options.producers;
    options.producersOnly = true;
  }
  const opening = { tick:w.tick, n:w.population.length, births:w.births, deaths:w.deaths, gen:w.maxGeneration };
  const responses = options.producers.map(id=>{
    const b=w.living.get(id), s=b.lastDyeEcologyState;
    return [id,s?.response,b.motionGene.tint,b.getAveragePosition().x,b.getAveragePosition().y];
  });
  const begin = await digest();
  const start = w.tick, end = start + options.ticks, frames = [];

  const trial = plumeTrial(w,options);
  try {
    for (;;) {
      if ((w.tick-start)%options.step === 0 || w.tick === end) frames.push(await trial.frame());
      if (w.tick === end) break;
      w.step();
      await w.fluid.settled();
      if (!w.fluid.solver) throw Error('Lost GPU');
      trial.observe();
    }
  } finally { trial.close(); }
  return { begin, opening, producers:options.producers, responses, last: await digest(), frames, births:trial.births, lost:trial.lost };
}

const { values:v } = parseArgs({ options: {
  dir:{type:'string'}, out:{type:'string'}, mode:{type:'string'},
  start:{type:'string'}, ancestor:{type:'string'}, ticks:{type:'string'}, step:{type:'string',default:'300'},
  maps:{type:'boolean'}, focus:{type:'boolean'}, 'producers-after':{type:'string',default:'0'},
} });
const [start,ticks,step,ancestor,producersAfter] = [v.start,v.ticks,v.step,v.ancestor,v['producers-after']].map(Number);
if (!v.dir || !v.out || !modes.includes(v.mode) || ![start,ticks,step,ancestor,producersAfter].every(Number.isSafeInteger) ||
    Math.min(start,ticks,step)<1 || ancestor<0 || producersAfter<0)
  throw Error('Use --dir DIR --out FILE --start T --ancestor ID --mode normal|blocked|free|blue --ticks N [--step 300] [--maps] [--focus] [--producers-after T]');
const files = (await readdir(v.dir)).filter(s=>/^stock\d+\.json$/.test(s))
  .map(s=>Number(s.slice(5,-5))).filter(n=>n<=start).sort((a,b)=>a-b);
const ledger = [];
let prior;
for (const n of files) {
  prior = JSON.parse(await readFile(join(v.dir,'stock'+n+'.json'),'utf8'));
  if (prior.tick !== n) throw Error('Wrong pedigree block');
  for (const b of prior.pedigree) {
    if (b.id !== ledger.length || b.t>start) throw Error('Incomplete pedigree');
    ledger.push(b);
  }
}
if (prior?.tick !== start || ledger.length !== prior.n+prior.deaths) throw Error('Missing opening record');
const family = traceFamily(ledger,ancestor);
const live = new Set(prior.alive);
const producers = prior.rows.filter(row=>row.green>0 && family.has(row.id) && live.has(row.id)).map(row=>row.id);
const w=await startChrome({resume:join(v.dir,'start'+start+'.ngz')},{intervene:run});
try {
  const settings={start,ticks,step,ancestor,producersAfter,mode:v.mode,producers,tint:ledger[ancestor].tint};
  if (v.focus) settings.center = { x:ledger[ancestor].x, y:ledger[ancestor].y };
  const result=await w.intervene({...settings,ids:[...family],maps:v.maps});
  const meta={seed:w.seed,controller:w.controller,scale:w.scale,habitat:w.habitat,rules:w.rules,adapter:w.adapter};
  await writeFile(v.out,JSON.stringify({...meta,...settings,...result})+'\n');
  console.log(v.out,result.begin,result.last);
  for (const a of result.frames) console.log(a.tick,a.focal,a.born,a.other,a.local,a.exact,a.producersAlive,a.sources.born,
    a.kin.sent,Math.round(a.kin.cost),a.green.toFixed(3),a.localGreen.toFixed(3));
}finally{await w.dispose()}
