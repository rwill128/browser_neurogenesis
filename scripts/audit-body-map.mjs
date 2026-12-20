// Compare one sensor group at a time on pre-decision neural state. Only
// commands reach this audit. A difference says nothing about motor success.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { readWorld } from './run-world.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { BODY_MAP_RULES } from '../sim-server/public/full-sim/js/classes/bodyMap.mjs';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { compareThrust } from '../sim-server/public/observatory/foodBearing.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';

function omit(nd, input, group) {
  const altered=input.slice(), stop=nd.motionStart;
  for (let i=stop-nd.bodyMapWidth; i<stop; i++)
    if (nd.policyLayout.inputs[i].startsWith(group)) altered[i]=0;
  return altered;
}

export async function auditBodyMap(w,ticks) {
  assert.ok(w.rules >= BODY_MAP_RULES && Number.isSafeInteger(ticks) && ticks > 0);
  const grid=w.state.spatialGrid;
  assert.ok(!('observeFood' in grid));
  const result={seed:w.seed, scale:w.scale, rules:w.rules, start:w.tick, ticks, initial:await digest(w)};
  const bin=()=>({decisions:0, changed:0, substantial:0, sum:0, peak:null});
  const pose=bin(), image=bin();
  function decision(brain,input) {
    const b=brain.softBody, nd=brain.brainNode.neuronData;
    if (!nd.bodyMapWidth || !b.massPoints.some(p=>p.nodeType===N.JET || p.nodeType===N.SWIMMER)) return;
    const compare=(prefix,record)=>compareThrust(brain,omit(nd,input,prefix),event=>{
      record.decisions++;
      record.sum+=event.shift;
      if (event.shift>1e-9) record.changed++;
      if (event.shift>=.05) record.substantial++;
      if (!record.peak || event.shift>record.peak.shift) {
        const { reversed:without, reversedAngle:withoutAngle, ...observed } = event;
        record.peak={id:b.id,tick:w.tick,...observed,without,withoutAngle};
      }
    });
    const a=compare('pose/',pose);
    const c=b.massPoints.some(p=>p.nodeType===N.EYE && p.seesTarget) && compare('image/',image);
    return ()=>{ a(); if (c) c(); };
  }
  Object.defineProperty(grid,'observeFood',{configurable:true,value:{sight(){},bite(){},decision}});
  try {
    const gpu=!!w.fluid.solver;
    for(let i=0;i<ticks;i++) await advance(w,gpu);
    return { ...result, pose, image, end:await digest(w) };
  } finally { delete grid.observeFood; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const {values:v}=parseArgs({options:{resume:{type:'string'}, ticks:{type:'string'}, 'native-gpu':{type:'boolean'}, help:{type:'boolean'}}});
  if (v.help || !v.resume) {
    console.error('node scripts/audit-body-map.mjs --resume WORLD.ngz [--ticks 240 --native-gpu]');
    if(!v.help) process.exitCode=1;
  } else {
    const gpu=v['native-gpu']?await nativeFlowProvider():false;
    const w=await readWorld(v.resume,undefined,{gpu,maxScale:MAX_HEADLESS_SCALE});
    try {
      assert.equal(!!w.fluid.solver,!!gpu,'Match solver to save');
      console.log(JSON.stringify(await auditBodyMap(w,Number(v.ticks??240))));
    } finally { w.dispose(); }
  }
}
