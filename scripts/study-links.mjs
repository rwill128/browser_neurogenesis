// node scripts/study-links.mjs --seed 1321 --ticks 0,1200,6000 --out artifacts/links
// Runs in a private Chrome process. Hooks only read the normal combat passes.
import { parseArgs } from 'node:util';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startChrome } from './webgpu-world.mjs';
import { browserScales } from '../sim-server/public/observatory/dimensions.mjs';

async function study(w, { tick, capture, family }) {
  const { matchedRows } = await import('./full-sim/js/engine/embryonicStroke.mjs');
  const { stripAperture } = await import('./full-sim/js/engine/linkTissue.mjs');
  const { armSite } = await import('./observatory/frameArms.mjs');
  // Only connections across consecutive rays, outside the inner fan.
  function spans(body, live) {
    const ps = body.blueprintPoints;
    const rows = matchedRows(ps,body.blueprintSprings);
    const hub = ps.find(p => p.frameSite === 0);
    const result = [];
    for (const [row, sites] of rows) {
      const n = sites.length;
      if (n < 2) continue;
      const angle = ({index}) => Math.atan2(ps[index].relY-hub.relY,ps[index].relX-hub.relX);
      sites.sort((a,b) => angle(a)-angle(b));
      const points = sites.map(s => live ? body.massPoints.find((p,i) => armSite(ps,p,i) === s.key) : s.index);
      let count = 0;
      for (let i=0; i<(n===2 ? 1 : n); ++i) {
        const a = points[i], b = points[(i+1)%n];
        if (a === undefined || b === undefined) continue;
        if (live ? body.springs.some(s => (s.p1===a && s.p2===b) || (s.p1===b && s.p2===a)) :
          body.blueprintSprings.some(s => (s.p1Index===a && s.p2Index===b) || (s.p1Index===b && s.p2Index===a))) count++;
      }
      result.push({ row,n,count, loci:sites.map(s => ps[s.index].policyLocus).sort() });
    }
    return result;
  }
  if (!w.linkStudy) {
    const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
    const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
    if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Worker setup failed');
    const data = w.linkStudy = { fangs:0, thorns:0, self:0, coatHits:0, cuts:0, sliced:0, breaks:0,
      afterCut:0, detached:0, spared:0, barbs:0, punctures:0, venom:0, stripGain:0,
      compared:0, openings:0, closures:0, changes:[], examples:[] };
    const grid = w.state.spatialGrid, injured = new WeakMap();
    grid.observeJointWound = (b,p,s) => injured.delete(s);
    grid.observeLinkStrike = (body,fang,prey,s,tooth,load,coat,fray) => {
      data[body===prey ? 'self' : tooth.thorn?'thorns':'fangs']++;
      if (s.coat < coat) data.coatHits++;
      if (s.fray > fray) {
        data.cuts++;
        if (s.fray === 1) data.sliced++;
        injured.set(s,{tick:w.tick, attacker:body.id, thorn:!!tooth.thorn, at:s.frayAt});
      }
    };
    grid.observeSever = (body,{spring,removed}) => {
      data.breaks++;
      const cut = injured.get(spring);
      if (!cut || w.tick-cut.tick>1) return;
      data.afterCut++;
      if (removed.size) data.detached += removed.size;
      else data.spared++;
      if (data.examples.length < 10) data.examples.push({...cut, victim:body.id, cellsLost:removed.size});
    };
    grid.observeBarb = (b,s,v,p,l,lost,dose) => {
      data.barbs++;
      if (lost>0) data.punctures++;
      if (dose>0) data.venom++;
    };
    grid.observeStripLight = (b,s,gain) => data.stripGain += gain;
  }
  const data = w.linkStudy;
  const start = performance.now(), from = w.tick;
  let pair;
  while (w.tick < tick && !pair) {
    const first = w.state.nextSoftBodyId;
    w.step();
    await w.fluid.settled();
    for (let id=first; id<w.state.nextSoftBodyId; id++) {
      const c = w.living.get(id), p = c && w.living.get(c.parentBodyId);
      if (!p || c.pollenParentId != null || p.generation+1 !== c.generation) continue;
      data.compared++;
      const before = spans(p,false);
      for (const v of spans(c,false)) {
        const u = before.find(e => e.row===v.row && e.n===v.n);
        if (!u || u.count===v.count || !u.loci.every((l,i) => l && l===v.loci[i])) continue;
        data[u.count>v.count?'openings':'closures']++;
        const event = {tick:w.tick, parent:p.id, child:c.id, arms:v.n, row:v.row, before:u.count, after:v.count};
        if (data.changes.length<32) data.changes.push(event);
        // Confirm the new perimeter is present on the living mesh and
        // the parent's original connections still match its inherited plan.
        if (family && !pair && v.count===v.n &&
            spans(p,true).some(r=>r.row===u.row && r.count===u.count) &&
            spans(c,true).some(r=>r.row===v.row && r.count===v.count)) pair = event;
      }
    }
  }
  if (family && !pair) throw Error('No new complete ring by tick '+tick);
  tick=w.tick;
  const census = { cells:0, links:0, armored:0, barbed:0, venomous:0, green:0, exposedGreen:0,
    descendants:0, large:0, spanning:0, liveSpanning:0, liveRings:0, maxGen:0 };
  // An identical set of inherited arm sites can occur in many animals.
  // Count it once per carrier. This is neither a clade nor an independent
  // mutation count, since a ring can open and reclose on the same sites.
  const groups = new Map(), candidates = [];
  for (const b of w.population) {
    if (!Number.isFinite(b.creatureEnergy) || b.isUnstable) throw Error('Unstable body '+b.id);
    census.cells += b.massPoints.length;
    census.links += b.springs.length;
    if (b.generation) census.descendants++;
    if (b.massPoints.length>=12) census.large++;
    census.maxGen = Math.max(census.maxGen,b.generation);
    let barbs=0,photo=0,coat=0;
    for (const s of b.springs) {
      if (!Number.isFinite(s.girth + s.flex + s.conductivity)) throw Error('Missing material on '+b.id);
      if (s.armor>0) coat++;
      if (s.barb>0) barbs++;
      if (s.venom*s.barb>0) census.venomous++;
      if (s.photo>0) census.green++;
      if (stripAperture(s)>0) photo++;
    }
    census.exposedGreen += photo;
    census.armored += coat;
    census.barbed += barbs;
    const live = spans(b,true);
    const crossed = live.some(r => r.count>0), ring = live.some(r => r.count===r.n);
    if (spans(b,false).some(r => r.count>0)) census.spanning++;
    if (crossed) census.liveSpanning++;
    if (ring) {
      census.liveRings++;
      for (const r of live) if (r.n===r.count && r.loci.every(Boolean)) {
        const key=JSON.stringify(r.loci);
        if (!groups.has(key)) groups.set(key,{loci:r.loci,carriers:0,example:b.id});
        const group=groups.get(key);
        group.carriers++;
      }
    }
    candidates.push({b, crossed, ring, barbs, photo, coat});
  }
  const report = {tick,from,pair,elapsedMs:performance.now()-start,births:w.births,deaths:w.deaths,
    ringSites:[...groups.values()].sort((a,b)=>b.carriers-a.carriers),
    population:w.population.length,physicsDeaths:w.state.instabilityTelemetry?.totalPhysicsRemoved,census,events:data};
  if (!capture || !candidates.length) return {report};
  const { makeRenderer } = await import('./observatory/renderer.mjs');
  const canvas = document.createElement('canvas'), pose = document.createElement('canvas');
  canvas.width=1440; canvas.height=pair?724:910; pose.width=pair?682:452; pose.height=pair?518:318;
  const ctx=canvas.getContext('2d'), renderer=makeRenderer(pose);
  const isolated=Object.create(w);
  Object.assign(isolated,{population:[],rocks:[],ripples:[],drift:{motes:[],particles:[]}});
  function label(text,x,y,size,color='#c2d6e8') {
    ctx.font='500 '+size+'px system-ui'; ctx.fillStyle=color; ctx.fillText(text,x,y);
  }
  ctx.fillStyle='#07111e'; ctx.fillRect(0,0,1440,910);
  label(pair ? 'A new ring across '+pair.arms+' arms' : 'Living connections',28,51,36,'#f5faff');
  label('Tidelands    /    '+w.scale+'×    /    Seed '+w.seed+'    /    Tick '+tick.toLocaleString('en-US'),770,50,23,'#78ead0');
  if (pair) label('The same row of cells has '+pair.before+' cross-links in the parent and '+pair.after+' in the offspring. Both poses are from the tick of birth.',30,91,21);
  else label('Selected live bodies, each fitted to its panel. Blue shows coating, green captures light and orange marks barbs.',30,91,21);
  report.examples=[];
  const used=new Set();
  for (const key of pair ? [pair.parent,pair.child] : ['ring','crossed','barbs','photo','coat','barbs']) {
    const pick=pair ? candidates.find(c=>c.b.id===key) : candidates.filter(c=>!used.has(c.b.id)).sort((a,b)=>
      Number(b[key])-Number(a[key]) || b.b.massPoints.length-a.b.massPoints.length)[0];
    if (!pick) break;
    const {b, ...traits}=pick, i=used.size;
    used.add(b.id);
    const box=b.getBoundingBox(), x=26+(pose.width+16)*(i%3), y=119+386*Math.floor(i/3);
    isolated.population[0]=b;
    renderer.draw(isolated,{x:(box.minX+box.maxX)/2,y:(box.minY+box.maxY)/2,
      w:pose.width,h:pose.height,z:Math.min((pose.width-28)/(box.width+9),(pose.height-22)/(box.height+9))},0);
    ctx.drawImage(pose,x,y);
    label((pair ? (i?'Offspring   ':'Parent   '):'')+'#'+b.id+'    ·    Gen '+b.generation+'    ·    '+b.massPoints.length+' cells    ·    '+b.springs.length+' links',x+4,y+pose.height+31,pair?23:19);
    report.examples.push({id:b.id,generation:b.generation,...traits});
  }
  return {report,png:canvas.toDataURL().split(',')[1]};
}

const {values} = parseArgs({options:{
  ...Object.fromEntries(['seed','ticks','scale','out'].map(k=>[k,{type:'string'}])),
  save:{type:'boolean'}, 'no-plate':{type:'boolean'}, 'first-ring':{type:'boolean'},
}});
const family=values['first-ring'];
const ticks=(values.ticks??'0,1200,6000').split(',').map(Number);
const seed=Number(values.seed??1321), scale=Number(values.scale??4);
if (family && ticks.length!==1) throw Error('Specify one end tick with --first-ring');
if (!values.out || !browserScales('tidelands').includes(scale) || !Number.isSafeInteger(seed) ||
  ticks.some((t,i)=>!Number.isSafeInteger(t) || t<0 || (i && t<=ticks[i-1]))) throw Error('Specify --out and increasing --ticks');
await mkdir(values.out,{recursive:true});
const options={seed,scale,rules:183,controller:'adaptive',habitat:'tidelands'};
const world=await startChrome(options,{intervene:study});
const samples=[];
try {
  for (const tick of ticks) {
    const {report,png}=await world.intervene({tick,family,capture:!values['no-plate']});
    if (values.save) {
      const name = join(values.out,'Tidelands-'+seed+'-'+report.tick+'.ngz');
      await pipeline(world.stream(true),createWriteStream(name+'.partial',{flags:'wx'}));
      await rename(name+'.partial',name);
    }
    samples.push(report);
    if (png) await writeFile(join(values.out,'links-'+report.tick+'.png'),Buffer.from(png,'base64'));
    await writeFile(join(values.out,'metrics.json'),JSON.stringify({...options,samples},null,2)+'\n');
    console.log(report.tick,report.population,report.events.cuts,report.events.afterCut,report.events.barbs);
  }
} finally { await world.dispose(); }
