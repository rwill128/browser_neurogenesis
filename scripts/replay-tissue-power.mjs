// Local counterfactual. Compare two fresh, matched worlds at a recorded
// withdrawal. Preserve the bite and flow of reserves in both. In one arm
// let just the struck cell continue doing work despite its low supply.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { startChrome } from './webgpu-world.mjs';

const subjects = {
  jet: { scale:4, seed:1321, id:82, cell:6, type:7, hit:130, by:113 },
  fang: { scale:8, seed:1321, id:26, cell:3, type:0, hit:444, by:236 },
  swimmer: { scale:8, seed:1322, id:409, cell:3, type:5, hit:157, by:699 },
};

async function replay(w, { id, cell, type, hit, by, bypass, film }) {
  const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
  const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
  const { localPower } = await import('./full-sim/js/classes/tissuePower.mjs');
  const { motorFlow } = await import('./full-sim/js/classes/motorFlow.mjs');
  if (!(await enableParallelFlow(w)) || !(await enableParallelDrift(w,2))) throw Error('Expected parallel workers.');
  async function step() {
    w.step();
    await w.fluid.settled();
    if (!w.fluid.solver) throw Error('Lost WebGPU');
  }
  const images = [];
  let capture;
  if (film) {
    const { makeRenderer } = await import('./observatory/renderer.mjs');
    const { wrapDelta } = await import('./full-sim/js/engine/topology.mjs');
    const surface = document.createElement('canvas'), panel = document.createElement('canvas');
    surface.width = panel.width = 768;
    surface.height = 650;
    panel.height = 736;
    const renderer = makeRenderer(surface), ctx = panel.getContext('2d');
    const view = { x:34, y:786, w:768, h:650, z:9.5 };
    capture = point => {
      renderer.draw(w,view,0);
      const jet = motorFlow(point);
      const fired = jet && (jet.x || jet.y);
      const state = !localPower(point) ? 'Jet offline' : fired ? 'Jet firing' : 'Jet at rest';
      const accent = bypass ? '#ffd392' : '#7afada';
      ctx.fillStyle = '#091122';
      ctx.fillRect(0,0,768,736);
      ctx.drawImage(surface,0,86);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(384+view.z*wrapDelta(point.pos.x-view.x,w.width),
        411+view.z*wrapDelta(point.pos.y-view.y,w.height),point.radius*view.z+8,0,2*Math.PI);
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText(bypass ? 'Control  /  Jet stays powered' : 'Live rules  /  Jet can fail',24,36);
      ctx.fillStyle = '#cbd9ec';
      ctx.font = '20px sans-serif';
      ctx.fillText('Organism #82    ·    '+state,24,66);
      ctx.fillText('Tick '+w.tick,645,52);
      ctx.fillStyle = '#293651';
      ctx.fillRect(0,82,768,4);
      ctx.fillStyle = accent;
      ctx.fillRect(0,82,768*(w.tick-hit+30)/90,4);
      images.push(panel.toDataURL('image/jpeg',.96).split(',')[1]);
    };
  }
  while (w.tick < hit-1) {
    await step();
    if (capture && w.tick >= hit-30) capture(w.living.get(id).massPoints[cell-1]);
  }
  const animal = w.living.get(id), p = animal?.massPoints[cell-1];
  if (p?.nodeType !== type) throw Error('Different anatomy at tick '+w.tick);
  let loss = 0, gain = 0, cuts = 0, fired = 0, flow = 0, outage = 0;
  w.state.spatialGrid.observeStrike = (a,b,f,t,paid) => {
    if (w.tick === hit) {
      if (a.id === by && t === p) cuts += paid;
      return;
    }
    if (b === animal) loss += paid;
    if (a === animal) gain += paid;
  };
  await step();
  capture?.(p);
  if (!(cuts>0)) throw Error('Expected a payment by cell '+cell+' at '+hit);
  const position = () => {
    const { x, y } = animal.getAveragePosition();
    return { x,y };
  };
  const opening = { cuts, energy:animal.creatureEnergy, local:p.localReserve, center:position(),
    mesh:animal.massPoints.map(q => [q.nodeType,q.pos.x,q.pos.y,q.localReserve]) };
  if (bypass) Object.defineProperty(p,'localPower',{ configurable:true, get:()=>1, set:()=>{} });
  const frames = [];
  for (let i=1; i<=60; i++) {
    await step();
    if (!w.living.has(id) || !animal.massPoints.includes(p)) break;
    capture?.(p);
    if (!localPower(p)) outage++;
    const jet = motorFlow(p);
    if (jet && (jet.x || jet.y)) {
      fired++;
      flow += Math.hypot(jet.x,jet.y);
    }
    frames.push({ tick:w.tick, ...position(), loss,gain,outage,fired,flow });
  }
  return { opening, frames, images, width:w.width, height:w.height };
}

const label = process.argv[2] ?? 'jet';
if (!Object.hasOwn(subjects,label)) throw Error('Use jet, fang or swimmer.');
const subject = subjects[label];
const film = process.argv.includes('--film');
if (film && label !== 'jet') throw Error('The fixed camera follows the jet study only.');
async function arm(bypass) {
  const host = await startChrome({ scale:subject.scale, seed:subject.seed, rules:150,
    habitat:'archipelago', controller:'adaptive' }, { intervene:replay });
  try { return await host.intervene({ ...subject,bypass,film }); }
  finally { await host.dispose(); }
}
const observed = await arm(false), control = await arm(true);
assert.deepEqual(observed.opening,control.opening);
assert.ok(observed.frames[0]?.outage && control.frames[0]?.outage === 0);
const n = Math.min(observed.frames.length,control.frames.length);
const gap = i => Math.hypot(wrapDelta(observed.frames[i].x-control.frames[i].x,observed.width),
  wrapDelta(observed.frames[i].y-control.frames[i].y,observed.height));
console.log(JSON.stringify({ subject, initialWithdrawal:observed.opening.cuts, ticks:n,
  separation:[1,5,10,20,30,60].filter(i=>i<=n).map(i=>[i,gap(i-1)]),
  observed:observed.frames[n-1], bypass:control.frames[n-1] },null,2));
if (film) {
  const folder = await mkdtemp(join(tmpdir(),'jet-'));
  try {
    for (const [name,arm] of Object.entries({ observed,control })) {
      assert.equal(arm.images.length,91);
      for (const [i,data] of arm.images.entries())
        await writeFile(join(folder,name+i+'.jpg'),Buffer.from(data,'base64'));
    }
    await mkdir('artifacts/power363',{ recursive:true });
    const encoder = spawnSync(process.env.FFMPEG_PATH || 'ffmpeg',[
      '-v','error','-y','-framerate','12','-i',join(folder,'observed%d.jpg'),
      '-framerate','12','-i',join(folder,'control%d.jpg'),'-filter_complex','hstack,format=yuv420p',
      '-c:v','libx264','-crf','16','-movflags','+faststart','artifacts/power363/jet.mp4',
    ],{ stdio:'inherit' });
    if (encoder.status !== 0) throw encoder.error ?? Error('Could not encode comparison');
  } finally { await rm(folder,{recursive:true,force:true}); }
}
