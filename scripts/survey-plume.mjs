#!/usr/bin/env node
// Reconstruct the 8× Archipelago behind the green plume observation.
// Keep an uninterrupted genealogy and sample real emission attempts,
// including those of organisms that die between output frames.
import { startChrome } from './webgpu-world.mjs';
import { createWriteStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';

async function survey(w, to) {
  if (!w.monitor) {
    const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
    const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
    const { SoftBody } = await import('./full-sim/js/classes/SoftBody.js');
    if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Missing workers');
    const m = w.monitor = { next:0, active:null, pedigree:[], rows:new Map(), matches:[] };
    const apply = SoftBody.prototype._performPhysicalUpdates, deposit = w.fluid.addDensity;
    SoftBody.prototype._performPhysicalUpdates = function (...args) {
      m.active = this;
      try { return apply.apply(this,args); } finally { m.active = null; }
    };
    w.fluid.addDensity = function (x,y,r,g,b,strength) {
      if (m.active && strength > 0) {
        const { id } = m.active;
        let z = m.rows.get(id);
        if (!z) m.rows.set(id,z={ id, calls:0, green:0, strength:0, x:0, y:0 });
        z.calls++;
        z.strength += strength;
        z.green += Math.max(0,g-Math.max(r,b))*strength/255;
        z.x += x*strength;
        z.y += y*strength;
      }
      return deposit.call(this,x,y,r,g,b,strength);
    };
  }
  const m = w.monitor;
  function register() {
    for (; m.next < w.state.nextSoftBodyId; m.next++) {
      const b = w.living.get(m.next);
      if (!b) throw Error('Missing newborn ' + m.next);
      const { x,y } = b.getAveragePosition();
      m.pedigree.push({ id:b.id, t:w.tick, p:b.parentBodyId ?? null, d:b.pollenParentId ?? null,
        tint:b.motionGene.tint, gen:b.generation, x, y, hue:b.dyePreferredHue,
        sign:b.dyeResponseSign, tol:b.dyeHueTolerance, gain:b.dyeResponseGain });
    }
  }
  register();
  while (w.tick < to) {
    w.step();
    await w.fluid.settled();
    if (!w.fluid.solver) throw Error('Lost WebGPU');
    register();
    // Two independent readouts from the running simulator, 04:37 and 04:57.
    if ((w.tick>=16620 && w.tick<16680 && w.births===4094 && w.deaths===3555) ||
        (w.tick>=17820 && w.tick<17880 && w.births===4549 && w.deaths===4058)) m.matches.push(w.tick);
  }
  const rows = [...m.rows.values()];
  m.rows.clear();
  const f = w.fluid;
  let green = 0, mass = 0, center = null;
  for (let i=0; i<f.size*f.size; i++) {
    const r=f.densityR[i], g=f.densityG[i], b=f.densityB[i];
    mass += Math.max(0,g-Math.max(r,b));
    if (g-Math.max(r,b)>60) green++;
    if (i===f.IX(Math.floor(f.size/2),Math.floor(f.size/2))) center=[r,g,b];
  }
  return { tick:w.tick, n:w.population.length, births:w.births, deaths:w.deaths, gen:w.maxGeneration,
    green:green/(f.size*f.size), mass, center, size:f.size, matches:m.matches.splice(0),
    pedigree:m.pedigree.splice(0), rows, alive:w.population.map(b=>b.id) };
}

const dir = process.argv[2];
if (!dir) throw Error('Use node scripts/survey-plume.mjs OUTPUT_DIRECTORY');
await mkdir(dir,{ recursive:true });
const w = await startChrome({ seed:1321, scale:8, habitat:'archipelago', controller:'adaptive' },{ intervene:survey });
try {
  for (const to of [...Array.from({length:27},(_,i)=>600*(i+1)),16620,16680,16800,17400,17880,18000]) {
    const data = await w.intervene(to);
    console.log(data.tick, data.n, data.births, data.deaths, data.green.toFixed(4), data.matches);
    await writeFile(join(dir,'stock'+to+'.json'), JSON.stringify(data), { flag:'wx' });
    if ([7200,12000,16620].includes(to))
      await pipeline(Readable.from(w.stream(true)), createWriteStream(join(dir,'start'+to+'.ngz'),{ flags:'wx' }));
  }
} finally { await w.dispose(); }
