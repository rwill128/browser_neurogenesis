// Replay the same mature Archipelago in two private Chrome sessions.
// Compare transient eye readings and the exact particles reported to the
// controller in addition to the final state of the entire simulation.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

async function observe(w, {ids, ticks, subject, cue}) {
  const {enableParallelFlow} = await import('./observatory/parallelFlow.mjs');
  const {enableParallelDrift} = await import('./observatory/parallelDrift.mjs');
  const {NodeType} = await import('./full-sim/js/classes/constants.js');
  const {inspectEyeResponses} = await import('./full-sim/js/classes/eyeResponses.mjs');
  if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Need parallel water');
  const grid = w.state.spatialGrid;
  if (w.rules !== 168 || w.seed !== 1339 || w.scale !== 12 || w.tick !== 18000 ||
      w.controller !== 'adaptive' || 'observeFood' in grid) throw Error('Wrong fork or active observer');
  const members = ids.map(id => w.living.get(id));
  const scans = [], events = [], rows = new Map(), changes = [], commands = [];
  const seen = new Map();
  const particles = new WeakMap();
  let next = 0;
  const pending = new Map();
  function record(event,b,p,item,amount) {
    const row = rows.get(b);
    if (!row) return;
    // Identity belongs to the live object. A walk key alone can repeat.
    if (!particles.has(item)) particles.set(item,++next);
    const id = particles.get(item);
    events.push([w.tick,b.id,event,b.massPoints.indexOf(p)+1,id,item.walkKey,item.walkAge,
      item.pos.x,item.pos.y,item.radius,amount]);
    if (event === 'sight') {
      row.sightings++;
      seen.get(b).add(id);
      // The sight hook runs only for the winning loose particle. Keep
      // dye, seed and other-body signals and the physical eye unchanged.
      if (b.id===subject) {
        if (!b.motionGene || !p.seesTarget || pending.has(p)) throw Error('Unexpected eye sample');
        pending.set(p,p.nearestTargetDirection);
        changes.push([w.tick,b.massPoints.indexOf(p)+1,id,p.nearestTargetDirection]);
        if (cue==='mute') p.seesTarget=false;
        if (cue==='reverse') p.nearestTargetDirection+=Math.PI;
      }
    } else if (event === 'contact') {
      row.contacts++;
    } else {
      row.meals++;
      row.intake += amount;
      if (seen.get(b).has(id)) row.seenIntake += amount;
    }
  }
  function restore() {
    for (const [p,direction] of pending) {
      p.seesTarget=true;
      p.nearestTargetDirection=direction;
    }
    pending.clear();
  }
  function genetic(b) {
    const row = rows.get(b);
    if (!row) return;
    if (b.id===subject) restore();
    const motors=[];
    for (const [i,p] of b.massPoints.entries()) {
      const output=p.nodeType===NodeType.SWIMMER ? p.swimmerActuation :
        p.nodeType===NodeType.JET ? p.jetData : null;
      if (output) motors.push([i+1,output.angle??output.currentAngle,output.magnitude??output.currentMagnitude]);
    }
    const center=b.getAveragePosition();
    commands.push([w.tick,b.id,center.x,center.y,b.creatureEnergy,motors]);
  }
  for (const [index,b] of members.entries()) {
    if (!b || Object.hasOwn(b,'_updateEyeNodes')) throw Error('Missing or instrumented subject');
    if (!b.motionGene || index && b.parentBodyId!==ids[index-1]) throw Error('Unexpected family');
    const row = {id:b.id, eyes:inspectEyeResponses(b), neurons:b.massPoints.filter(p=>p.nodeType===NodeType.NEURON).length,
      opening:b.creatureEnergy, children:b.observation.offspring, samples:0, visible:0, sightings:0, contacts:0,
      meals:0, intake:0, seenIntake:0};
    rows.set(b,row);
    seen.set(b,new Set());
    const update = b._updateEyeNodes;
    Object.defineProperty(b, '_updateEyeNodes', {configurable:true,value:function(...args) {
      const result = update.apply(this,args);
      this.massPoints.forEach((p,i) => {
        if (p.nodeType !== NodeType.EYE) return;
        row.samples++;
        if (p.seesTarget) row.visible++;
        scans.push([w.tick,b.id,i+1,p.eyeTargetType,!!args[3],p.seesTarget,p.nearestTargetMagnitude,
          p.nearestTargetDirection,p.eyeTransmission,p.eyeIrradiance,p.eyeDyeIndex,p.eyeSeedCoat,
          p.pigmentReady,p.eyeAxisX,p.eyeAxisY,p.eyeScanX,p.eyeScanY]);
      });
      return result;
    }});
  }
  Object.defineProperty(grid,'observeFood',{configurable:true,value:{
    genetic,
    sight:(b,p,item)=>record('sight',b,p,item,0),
    contact:(b,p,item)=>record('contact',b,p,item,0),
    bite:(b,p,item,amount)=>record('meal',b,p,item,amount),
  }});
  try {
    for (let n=0;n<ticks;n++) {
      w.step();
      await w.fluid.settled();
      if (pending.size || !w.fluid.solver?.worker || w.state.drift?.stats?.workers!==2)
        throw Error('Incomplete commands or lost parallel water');
    }
    for(const [body,row] of rows){
      row.alive=w.living.get(body.id)===body;
      row.closing=row.alive?body.creatureEnergy:null;
      row.children=body.observation.offspring-row.children;
    }
    return {end:w.tick, scans, events, commands, changes, members:[...rows.values()]};
  } finally {
    restore();
    delete grid.observeFood;
    for (const b of members) delete b._updateEyeNodes;
  }
}

const [save,base,candidate='.',duration='375',out] = process.argv.slice(2);
const ticks=Number(duration), ids=[4132,4602,4870,5138];
if (!base || !Number.isSafeInteger(ticks) || ticks<1)
  throw Error('Usage: node scripts/compare-eye-family.mjs WORLD.ngz BASE [CANDIDATE] [TICKS] [INTERVENTION_DIR]');
async function replay(root,subject,cue) {
  const {startChrome} = await import(pathToFileURL(resolve(root,'scripts/webgpu-world.mjs')));
  const host = await startChrome({resume:resolve(save)},{intervene:observe});
  try {
    const data = await host.intervene({ids,ticks,subject,cue});
    assert.equal(data.end,18000+ticks);
    const hash = createHash('sha256');
    for await (const block of host.stream(false)) hash.update(block);
    return {...data, sha256:hash.digest('hex')};
  } finally {
    await host.dispose();
  }
}

const first = await replay(base), second = await replay(candidate);
for (const key of ['events','scans','commands']) {
  assert.equal(second[key].length,first[key].length,key);
  first[key].forEach((v,i)=>assert.deepEqual(second[key][i],v,key+' '+i));
}
assert.deepEqual(second.members,first.members);
assert.equal(second.sha256,first.sha256);
assert(first.members.every(x=>x.samples>0));
console.log(JSON.stringify(first));
if (out) {
  await mkdir(out,{recursive:true});
  const write=(name,data)=>writeFile(resolve(out,name+'.json'),JSON.stringify(data),{flag:'wx'});
  await write('natural',second);
  for (const subject of ids) for (const cue of ['mute','reverse']) {
    const data=await replay(candidate,subject,cue);
    const open=first.events.find(e=>e[1]===subject && e[2]==='sight');
    assert(open && data.changes.length>0);
    assert.deepEqual(data.changes[0].slice(0,3),[open[0],open[3],open[4]]);
    assert.deepEqual(data.events.slice(0,first.events.indexOf(open)+1),first.events.slice(0,first.events.indexOf(open)+1));
    const row=data.members.find(r=>r.id===subject);
    assert.deepEqual(row.eyes,first.members.find(r=>r.id===subject).eyes);
    await write(subject+'-'+cue,{subject,cue,...data});
    console.error(subject,cue,data.changes.length,row.intake,row.closing,row.children);
  }
}
