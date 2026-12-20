// Test every opening motor on the requested animal(s), one at a time.
// node scripts/replay-outlets.mjs --native-gpu --out DIR SAVE.ngz ID [ID...]
import assert from 'node:assert/strict';
import { openAsBlob } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { readWorld } from './run-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { pairedTrial, spans } from '../sim-server/public/observatory/pairedTrial.mjs';
import { trialPage } from '../sim-server/public/observatory/trialExport.mjs';
import { outletMotion } from '../sim-server/public/observatory/outletMotion.mjs';
import { outletPicker } from '../sim-server/public/observatory/outletPicker.mjs';
import { icon } from '../sim-server/public/observatory/icons.mjs';

const {values,positionals}=parseArgs({allowPositionals:true,options:{
  'native-gpu':{type:'boolean'},out:{type:'string'},ticks:{type:'string',default:'120'},
}});
const [file,...animals]=positionals, ticks=Number(values.ticks);
assert.ok(values.out && file && animals.length && spans.includes(ticks),
  'Expected --out DIR [--native-gpu] [--ticks 120|300|600] SAVE.ngz ID [ID...]');
const gpu=values['native-gpu'] ? await nativeFlowProvider() : false;
const style=await readFile(new URL('../sim-server/public/observatory/trial.css',import.meta.url),'utf8');
const blob=await openAsBlob(file), plans=[];
const w=await readWorld(file,undefined,{gpu});
const {seed,scale,tick:start,rules,habitat}=w;
try {
  for (const id of new Set(animals.map(Number))) {
    const b=w.living.get(id);
    assert.ok(b,'Animal '+id+' missing at tick '+start);
    const motors=b.massPoints.flatMap((p,i)=>p.nodeType===N.JET || p.nodeType===N.SWIMMER ?
      [{outlet:i+1,treatment:outletPicker(b,i+1).treatment}] : []);
    assert.ok(motors.length,'No motor on #'+id);
    plans.push({id,motors});
  }
} finally { w.dispose(); }
await mkdir(values.out,{recursive:true});
for (const {id,motors} of plans) {
  let baseline;
  for (const {outlet,treatment} of motors) {
    const result=await pairedTrial(blob,{id,start,ticks,mode:'motor',outlet},null,gpu);
    assert.equal(result.seed,seed);
    const [ordinary,blocked]=result.arms;
    const control=ordinary.frames.map(({outlet,...observed})=>observed);
    if (baseline) assert.deepEqual(control,baseline);
    else baseline=control;
    assert.equal(blocked.frames.at(-1).outlet.pushes,0);
    const motion=outletMotion(result);
    const name=[habitat,seed,scale,rules,start,id,outlet,ticks].join('-');
    const html=trialPage(result,{N,icons:{play:icon('play'),pause:icon('pause')},treatment,motion},style);
    await writeFile(join(values.out,name+'.html'),html);
    const end=motion.path.at(-1);
    console.log(JSON.stringify({seed,scale,rules,start,id,outlet,ticks,
      ordinaryPushes:ordinary.frames.at(-1).outlet.pushes,blockedRequests:blocked.changed,
      loose:result.arms.map(a=>a.frames.at(-1).loose),grip:result.arms.map(a=>a.frames.at(-1).gripped),
      death:result.arms.map(a=>a.death),tracked:motion.tracked.length,last:start+motion.last,
      gap:end?.gap??null,turn:end?.angle??null,fit:end?.fit??null}));
  }
}
