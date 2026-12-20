// Discover a first retinal input in an ordinary world. Launch matched whole
// worlds from the tick BEFORE that input, independent of all later outcomes.
import assert from 'node:assert/strict';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { checkFilters, earlier, eligible, encounter, matchesDiet, runCohort } from './audit-acquisition.mjs';
import { readWorld } from './run-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';
import { parameters } from './replay-learning.mjs';
import { wiring } from './replay-foraging.mjs';
import { loadFrames } from '../sim-server/public/observatory/checkpoints.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';

const positive = n => Number.isSafeInteger(n) && n > 0;
function mouthPose(w,b,eye,p) {
  let gap = Infinity, mouth, offset;
  for (let i=0; i<b.massPoints.length; i++) {
    const q = b.massPoints[i];
    if (q.nodeType !== N.EATER || q.detached) continue;
    const x = wrapDelta(p.pos.x - q.pos.x,w.width), y = wrapDelta(p.pos.y - q.pos.y,w.height);
    const d = Math.hypot(x,y) - q.radius - p.radius;
    if (d < gap) {
      mouth = i + 1;
      gap = d;
      const a = Math.atan2(y,x) - eye.nearestTargetDirection;
      offset = Math.atan2(Math.sin(a),Math.cos(a));
    }
  }
  return { mouth, gap, offset };
}

export async function findOnsets(w, { history, search, ticks, gpu, diet, memory }) {
  assert.ok(w.rules >= 111 && [history,search,ticks].every(positive) &&
    Number.isSafeInteger(w.tick+history+search+ticks));
  assert.equal(!!w.fluid.solver,!!gpu,'Match solver to save');
  const candidates = earlier(w,diet,memory), old = new WeakSet(w.state.particles);
  const origin = w.tick, initial = await digest(w), grid = w.state.spatialGrid;
  const selected = [], due = new Map();
  const counts = { living:w.population.length, before:candidates.size, ambiguous:0 };
  for (const r of candidates.values()) r.seen = new WeakSet();
  assert.ok(!('observeFood' in grid));
  const hook = {
    bite(b, mouth, p) { candidates.get(b)?.seen.add(p); },
    sight(b, eye, p) {
      const r = candidates.get(b);
      if (!r || old.has(p) || r.seen.has(p)) return;
      // Every intervening sighting, including a simultaneous second eye,
      // disqualifies this object from any subsequent enrollment.
      r.seen.add(p);
      if (w.tick <= origin + history || !eligible(b,{diet,memory})) return;
      const nd = b.brain.brainNode.neuronData;
      if (nd !== r.nd || nd.policyLayout !== r.layout || nd.learningUpdates <= r.updates ||
          !isDeepStrictEqual(wiring(nd),r.wiring)) return;
      const sight = encounter(w,b,b.massPoints.indexOf(eye)+1);
      if (sight?.particle !== p) { counts.ambiguous++; return; }
      const seeds = b.observation.seedIntake ?? 0;
      const changed = parameters(nd).reduce((total,row,i) =>
        total + row.reduce((n,v,j) => n + (v !== r.rows[i][j]),0),0);
      const item = { id:b.id, first:sight.first, ...mouthPose(w,b,eye,p), exclusive:matchesDiet(b,'exclusive'),
        updates:nd.learningUpdates - r.updates, changed,
        priorIntake:{loose:b.energyGainedFromEating - seeds, seeds, light:b.energyGainedFromPhotosynthesis,
          prey:b.energyGainedFromPredation}, ancestry:b.observation.descent.ancestry.slice(),
        prior:{who:r.who,rows:r.rows,wiring:r.wiring} };
      selected.push(item);
      const last = w.tick + ticks - 1;
      if (!due.has(last)) due.set(last,[]);
      due.get(last).push(item);
      candidates.delete(b);
    },
  };
  Object.defineProperty(grid,'observeFood',{configurable:true,value:hook});
  try {
    while (w.tick < origin + history + search + ticks - 1) {
      await advance(w,gpu);
      if (w.tick === origin + history + search) delete grid.observeFood;
      for (const [b,r] of candidates)
        if (w.living.get(b.id) !== b || b.brain?.brainNode?.neuronData !== r.nd || r.nd.policyLayout !== r.layout)
          candidates.delete(b);
      if (w.tick === origin + history) counts.stable = candidates.size;
      if (due.has(w.tick)) {
        const end = await digest(w);
        for (const item of due.get(w.tick)) item.end = end;
      }
    }
  } finally { delete grid.observeFood; }
  return { origin, initial, final:await digest(w), through:w.tick, seed:w.seed, rules:w.rules,
    scale:w.scale, history, search, ticks, diet, ...(memory !== undefined && { memory }), counts, selected };
}

export async function onsetTrials(options, report) {
  const { source, ticks, gpu, repeats, screen, only, film, diet, memory } = options;
  assert.ok(positive(repeats) && repeats <= 2**32);
  assert.ok(!screen || (!film && only === undefined), 'Screening does not run individual trials');
  const settings = {gpu,maxScale:MAX_HEADLESS_SCALE};
  let w = await readWorld(source,undefined,settings), study;
  try { study = await findOnsets(w,options); }
  finally { w.dispose(); }
  const { selected, ...meta } = study;
  await report({ ...meta, cohort:selected.map(({prior,...r}) => r) });
  if (screen) return;
  if (only !== undefined) assert.ok(selected.some(item=>item.id===only),'Animal outside onset cohort');
  // Retain one pre-sighting snapshot, independent of cohort size. Return to
  // it after all interventions. The final digest verifies the full schedule.
  w = await readWorld(source,undefined,settings);
  try {
    assert.equal(await digest(w),study.initial,'Source changed');
    for (const { end, ...item } of selected) {
      if (only !== undefined && item.id !== only) continue;
      const start = item.first.tick-1;
      while (w.tick < start) await advance(w,gpu);
      assert.equal(w.tick,start);
      const blocks = [], initial = await digest(w,blocks);
      w.dispose();
      w = null;
      const header = { seed:meta.seed, rules:meta.rules, scale:meta.scale, diet, ...(memory !== undefined && { memory }), ticks, start,
        origin:study.origin, history:start-study.origin, repeats, initial, end, screen:false };
      const rows = [];
      await runCohort(blocks,[item],header,{gpu,film},row=>rows.push(row));
      await report(rows,item.id);
      w = await loadFrames(ReadableStream.from(blocks),undefined,settings);
    }
    while (w.tick < study.through) await advance(w,gpu);
    assert.equal(await digest(w),study.final,'Unobserved world diverged from the discovery pass');
  } finally { w?.dispose(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const options = Object.fromEntries(['resume','history','search','ticks','repeats','only','diet','memory','out'].map(k=>[k,{type:'string'}]));
  for (const name of ['native-gpu','film','help','screen']) options[name]={type:'boolean'};
  const {values:v, tokens} = parseArgs({options, tokens:true});
  if (v.help || !v.resume || (!v.screen && !v.out)) {
    console.error('node scripts/audit-onset.mjs --resume START.ngz [--native-gpu --history 240 --search 240 --diet majority|exclusive|no-solar|any --memory image|pose --ticks 180] (--screen | --out NEW_DIRECTORY [--repeats 3 --only ID --film])');
    if (!v.help) process.exitCode=1;
  } else {
    if (tokens.filter(t => t.name === 'memory').length > 1) throw new Error('Choose one --memory filter');
    if (v.screen && [v.out,v.film,v.only,v.repeats].some(x=>x!==undefined))
      throw new Error('--screen cannot be combined with --out, --film, --only or --repeats');
    if (v.only !== undefined && (!/^\d+$/.test(v.only) || !Number.isSafeInteger(Number(v.only))))
      throw new Error('--only requires a nonnegative integer animal ID');
    checkFilters(v.diet ?? 'majority', v.memory);
    if (!v.screen) await mkdir(v.out);
    await onsetTrials({ source:v.resume, history:Number(v.history??240), search:Number(v.search??240),
      ticks:Number(v.ticks??180), diet:v.diet??'majority', memory:v.memory, repeats:Number(v.repeats??3),
      only:v.only===undefined?undefined:Number(v.only), gpu:v['native-gpu']?await nativeFlowProvider():false,
      film:v.film,screen:v.screen },async (data,id)=>{
      if (id === undefined) console.log(JSON.stringify(data));
      if (!v.screen) {
        const contents = id === undefined ? JSON.stringify(data) : data.map(r=>JSON.stringify(r)).join('\n');
        await writeFile(join(v.out,id===undefined?'screen.json':id+'.jsonl'),contents+'\n',{flag:'wx'});
        if (id !== undefined) console.error('Complete',id);
      }
    });
    if (!v.screen) console.error('Verified discovery and unobserved continuation');
  }
}
