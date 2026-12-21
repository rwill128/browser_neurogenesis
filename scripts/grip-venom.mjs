// node scripts/grip-venom.mjs SAVE TICKS EXPOSURE_RAW FRESH_DIR [TICK/CLEANER/PARTNER ...]
// Replay long enough to cover the complete venom-cleaning encounters in
// EXPOSURE_RAW. Each optional sample saves the state at TICK for grip-function.
import assert from 'node:assert/strict';
import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gripExposure } from '../node-harness/gripExposure.mjs';
import { gripSample } from '../node-harness/gripSample.mjs';
import { replayWorld } from './grip-exposure.mjs';

export function verifyVenom(raw,replay){
  for(const key of ['seed','rules','scale','from'])assert.equal(replay[key],raw[key],key);
  assert.ok(replay.to<=raw.to,'Venom replay exceeds original window');
  const affected=raw.pairs.filter(c=>c.first?.venomRemoved || c.later?.venomRemoved);
  const pairs=new Map(replay.pairs.map(c=>[c.a+'/'+c.b,c]));
  let scrubs=0;
  for(const pair of affected){
    const observed=pairs.get(pair.a+'/'+pair.b);
    assert.equal(observed?.heldAtLoad,pair.heldAtLoad);
    for(const phase of ['first','later']){
      const expected=pair[phase];
      if(!expected?.venomRemoved)continue;
      assert.deepEqual(observed[phase],expected,'Incomplete or changed venom encounter');
      scrubs+=expected.venomRemoved;
    }
  }
  const {doses,injections}=replay.venom;
  assert.equal(doses.length,scrubs);
  const ids=new Set(affected.flatMap(c=>[c.a,c.b]));
  return {seed:raw.seed,rules:raw.rules,scale:raw.scale,from:raw.from,to:replay.to,affected,
    subjects:replay.subjects.filter(s=>ids.has(s.id)),doses,injections};
}

// Sum bound venom by physical target, even if its slot or cleaner changes.
// The first dose already includes injections on the first cleaning tick.
// The share measures material removed, never time saved or fitness gained.
export function summarizeVenom({doses,injections}){
  const groups=new Map();
  for(const d of doses){
    const id=d.target.serial;
    if(!groups.has(id))groups.set(id,{cells:[],hits:[]});
    groups.get(id).cells.push(d);
  }
  for(const hit of injections)groups.get(hit.victim.serial)?.hits.push(hit);
  const sum=(rows,f)=>rows.reduce((s,x)=>s+f(x),0);
  return [...groups.values()].map(({cells,hits})=>{
    const start=cells[0],end=cells.at(-1);
    const during=hits.filter(i=>i.tick>start.tick && i.tick<=end.tick);
    const withdrawal=start.pre.venomLoad+sum(during,i=>i.added)-end.post.venomLoad;
    const venomRemoved=sum(cells,d=>d.pre.venomLoad-d.post.venomLoad);
    const peak=cells.reduce((p,d)=>p.refreshed.gain>=d.refreshed.gain?p:d);
    const cleaners=new Map(cells.map(d=>[d.cleaner.serial,d.cleaner]));
    return {
      cleaners:[...cleaners.values()],target:start.target,targetSlots:[...new Set(cells.map(d=>d.target.slot))],
      from:start.tick,to:end.tick,scrubs:cells.length,opening:start.pre.venomLoad,closing:end.post.venomLoad,
      spending:sum(cells,d=>d.cost),venomRemoved,withdrawal,share:withdrawal>0?venomRemoved/withdrawal:null,
      immediate:cells.filter(d=>d.gain>0).length,
      // These projections include all bound residues, including any dye.
      mixed:cells.filter(d=>d.pre.dyeLoad || d.pre.toxinLoad || d.pre.fouling).length,
      projectedMean:sum(cells,d=>d.refreshed.gain)/cells.length,peak:peak.tick,max:peak.refreshed,
      observedNext:cells.filter(d=>d.nextEnd && !d.nextEnd.missing).length,
      matchingNextPower:cells.filter(d=>d.nextEnd?.localPower===d.refreshed.after.power).length,
    };
  });
}

async function main([resume,duration,source,dir,...samples]){
  const ticks=Number(duration);
  if(!resume || !source || !dir || !Number.isSafeInteger(ticks) || ticks<1)
    throw Error('Expected SAVE TICKS EXPOSURE_RAW FRESH_DIR [TICK/CLEANER/PARTNER ...]');
  const raw=JSON.parse(await readFile(source,'utf8'));
  if(raw.from+ticks>raw.to)throw Error('Venom replay exceeds original window');
  await mkdir(dir);
  const replay=await replayWorld(resume,gripExposure,{ticks,traceVenom:true});
  const report=verifyVenom(raw,replay);
  report.summary=summarizeVenom(report);
  await writeFile(join(dir,'doses.json'),JSON.stringify(report),{flag:'wx'});
  console.log(report.doses.length,'scrubs',report.injections.length,'venom releases',report.summary);
  for(const spec of samples){
    const [tick,actor,partner]=spec.split('/').map(Number);
    const selected=report.doses.find(d=>d.actor===actor && d.partner===partner);
    if(!/^\d+\/\d+\/\d+$/.test(spec) || !selected || tick<raw.from || tick>=selected.tick)
      throw Error('Expected a save tick before the first observed venom scrub for '+spec);
    const path=join(dir,'v'+actor);
    await mkdir(path);
    const options={ticks:tick-raw.from,replay:true,subjects:[actor,partner]};
    const before=await replayWorld(resume,gripSample,options,join(path,'before.ngz'));
    assert.equal(before.tick,tick);
    const sample={seed:raw.seed,rules:raw.rules,scale:raw.scale,tick,subjects:before.subjects,selected};
    await writeFile(join(path,'sample.json'),JSON.stringify(sample),{flag:'wx'});
  }
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)await main(process.argv.slice(2));
