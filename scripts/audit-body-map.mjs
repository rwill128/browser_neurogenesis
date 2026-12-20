// Compare one sensor group at a time on pre-decision neural state. Only
// commands reach this audit. A difference says nothing about motor success.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { readWorld } from './run-world.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { BODY_MAP_RULES } from '../sim-server/public/full-sim/js/classes/bodyMap.mjs';
import { RETINAL_RULES } from '../sim-server/public/full-sim/js/classes/retinalMotion.mjs';
import { IMAGE, POSE, SIGHT, MAP_HISTORY_RULES } from '../sim-server/public/full-sim/js/classes/temporal.mjs';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { compareThrust } from '../sim-server/public/observatory/foodBearing.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';

function omit(nd, input, group) {
  const altered=input.slice(), stop=nd.motionStart;
  for (let i=stop-nd.bodyMapWidth-(nd.retinalWidth ?? 0); i<stop; i++)
    if (nd.policyLayout.inputs[i].startsWith(group)) altered[i]=0;
  return altered;
}

// Keep the animal's current memory, inputs and mixed weights. Substitute
// earlier direct coefficients in a detached pass only. A remap invalidates
// this comparison, even if a later array happens to have the same width.
function referenceLinks(w) {
  const saved = new WeakMap();
  for (const b of w.population) {
    const nd = b.brain?.brainNode?.neuronData, s = nd?.temporal;
    if (!(s?.gene.mask & (IMAGE | POSE | (nd?.retinalWidth ? SIGHT : 0))) || !s.weights.length) continue;
    const n = s.slots.length * (nd.policyLayout.outputs.length / 2);
    saved.set(nd, { layout:nd.policyLayout, circuit:s, direct:s.weights.slice(0,n) });
  }
  return (brain, prefix) => {
    const nd = brain.brainNode.neuronData, s = nd.temporal, ref = saved.get(nd);
    if (!ref || ref.layout !== nd.policyLayout || ref.circuit !== s) return;
    let weights;
    for (const [j, input] of s.slots.entries()) {
      if (!ref.layout.inputs[input].startsWith(prefix)) continue;
      weights ??= s.weights.slice();
      for (let k=j; k<ref.direct.length; k+=s.slots.length) weights[k]=ref.direct[k];
    }
    if (!weights) return;
    // The comparison callback must still see the real newly sampled actions.
    const copy = Object.create(nd);
    copy.temporal = { ...s, products:s.products, weights };
    const observer = Object.create(brain);
    observer.brainNode = { neuronData:copy };
    return observer;
  };
}

export async function auditBodyMap(w,ticks,{ earlierLinks=false, watch }={}) {
  assert.ok(w.rules >= BODY_MAP_RULES && Number.isSafeInteger(ticks) && ticks > 0);
  if (earlierLinks) assert.ok(w.rules >= MAP_HISTORY_RULES, 'Need position history in this save');
  if (watch !== undefined) assert.ok(Number.isSafeInteger(watch) && w.living.has(watch), 'Select a living animal in this save');
  const restore=earlierLinks && referenceLinks(w);
  const grid=w.state.spatialGrid;
  assert.ok(!('observeFood' in grid));
  const result={seed:w.seed, scale:w.scale, rules:w.rules, start:w.tick, ticks, initial:await digest(w)};
  if (earlierLinks) result.mode='earlier-direct-links';
  if (watch !== undefined) Object.assign(result,{watch,events:[]});
  const bin=()=>({decisions:0, changed:0, substantial:0, sum:0, peak:null});
  const pose=bin(), image=bin(), slip=bin();
  if (w.rules >= RETINAL_RULES) result.slip=slip;
  function decision(brain,input) {
    const b=brain.softBody, nd=brain.brainNode.neuronData;
    if (!nd.bodyMapWidth || !b.massPoints.some(p=>p.nodeType===N.JET || p.nodeType===N.SWIMMER)) return;
    const compare=(prefix,record)=>{
      const observer=restore ? restore(brain,prefix) : brain;
      if (!observer) return;
      return compareThrust(observer,restore ? input : omit(nd,input,prefix),event=>{
        record.decisions++;
        record.sum+=event.shift;
        if (event.shift>1e-9) record.changed++;
        if (event.shift>=.05) record.substantial++;
        const peak=!record.peak || event.shift>record.peak.shift;
        if (!peak && watch!==b.id) return;
        const { reversed:without, reversedAngle:withoutAngle, ...observed } = event;
        const sample={id:b.id,tick:w.tick,...observed,without,withoutAngle};
        if (peak) record.peak=sample;
        if (watch===b.id) result.events.push({family:prefix.slice(0,-1),...sample});
      });
    };
    const a=compare('pose/',pose);
    const c=b.massPoints.some(p=>p.nodeType===N.EYE && p.seesTarget) && compare('image/',image);
    // Exclude neutral samples. A nonzero change can include a switch
    // between rays, motion of the eye, or a turn of the body.
    const stop = nd.motionStart - nd.bodyMapWidth;
    let d;
    for (let i=stop-(nd.retinalWidth ?? 0); i<stop; i++) if (input[i] !== 0) {
      d=compare('slip/',slip);
      break;
    }
    return ()=>{ if (a) a(); if (c) c(); if (d) d(); };
  }
  Object.defineProperty(grid,'observeFood',{configurable:true,value:{sight(){},bite(){},decision}});
  try {
    const gpu=!!w.fluid.solver;
    for(let i=0;i<ticks;i++) await advance(w,gpu);
    return { ...result, pose, image, end:await digest(w) };
  } finally { delete grid.observeFood; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const {values:v}=parseArgs({options:{resume:{type:'string'}, 'earlier-links':{type:'boolean'}, watch:{type:'string'}, ticks:{type:'string'}, 'native-gpu':{type:'boolean'}, help:{type:'boolean'}}});
  if (v.help || !v.resume) {
    console.error('node scripts/audit-body-map.mjs --resume WORLD.ngz [--ticks 240 --native-gpu --earlier-links --watch ID]');
    if(!v.help) process.exitCode=1;
  } else {
    const gpu=v['native-gpu']?await nativeFlowProvider():false;
    const w=await readWorld(v.resume,undefined,{gpu,maxScale:MAX_HEADLESS_SCALE});
    try {
      assert.equal(!!w.fluid.solver,!!gpu,'Match solver to save');
      console.log(JSON.stringify(await auditBodyMap(w,Number(v.ticks??240),{
        earlierLinks:v['earlier-links'], watch:v.watch===undefined?undefined:Number(v.watch),
      })));
    } finally { w.dispose(); }
  }
}
