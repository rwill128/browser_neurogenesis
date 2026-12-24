#!/usr/bin/env node
// Put a swimmer's actual world-space commands from a second run into a
// third, otherwise unmodified animal. A prefix counts physics ticks from
// opening. Never issue a new command on a held tick. The final substituted
// command persists until the swimmer's next scheduled draw.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { ORGAN_INPUTS } from '../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { CHANGE_RULES } from '../sim-server/public/full-sim/js/classes/traceAdaptation.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { mouthRadius } from '../sim-server/public/observatory/encounters.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { issued } from './replay-bearing.mjs';
import { restrictTrace } from './replay-trace-cohort.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';

const usage = `node scripts/replay-thrust-sequence.mjs --resume WORLD.ngz --id ID --cell N --particle N
  [--ticks 57] [--prefixes 1,2,3,4,8,16,32,44] [--native-gpu] [--expect END_DIGEST]
Select one-based swimmer and particle indices in the opening world. The
source branch loses signed trace change only on the first tick. Prefix
runs copy physical commands only, leaving sampled neural feedback intact.
Closest gaps are measured after steps. Payments use actual feeding events.`;

function select(w, { id, cell, particle }) {
  const b = w.living.get(id), p = b?.massPoints[cell-1], grain = w.state.particles[particle-1];
  assert.ok(b?.brain?.brainNode?.neuronData?.weightsHH, 'Missing recurrent animal');
  assert.ok(p?.nodeType === N.SWIMMER && !p.detached && !p.isFixed && p.invMass>0, 'Expected a mobile swimmer');
  assert.ok(grain?.life > 0 && !grain.isEaten && Number.isSafeInteger(grain.walkKey), 'Missing opening particle');
  return { b,p,grain };
}

function physical(p) {
  return { effort:p.currentExertionLevel, angle:p.swimmerActuation.angle, magnitude:p.swimmerActuation.magnitude };
}

async function observe(w, study, shared, mode, prefix = 0) {
  const { b,p,grain } = select(w,study), grid = w.state.spatialGrid;
  const arm = { commands:[], substituted:0, closest:null, caught:null, amount:0, loose:0, death:null };
  const cost = b.energyCostFromSwimmerNodes;
  const initialBrain = b.brain, node = initialBrain.brainNode, original = node.neuronData;
  const layout = original.policyLayout, resets = b.rlBufferResetsDueToTopology ?? 0;
  arm.controller = { origin:node.policyOrigin, rewardStrategy:b.rewardStrategy,
    creditDecay:b.temporalGene?.creditDecay, resets, replaced:null, remapped:null, reset:null };
  function decision(brain, input) {
    if (brain.softBody !== b) return;
    const k = w.tick - study.start;
    const nd = brain.brainNode.neuronData;
    // The preceding action has settled before the current forward pass.
    // Record continuity by identity as well as the topology-reset counter.
    if (brain!==initialBrain || brain.brainNode!==node || nd!==original) arm.controller.replaced ??= w.tick;
    if (nd.policyLayout!==layout) arm.controller.remapped ??= w.tick;
    if ((b.rlBufferResetsDueToTopology ?? 0)!==resets) arm.controller.reset ??= w.tick;
    const learning = { updates:nd.learningUpdates, temporalUpdates:nd.temporalUpdates,
      lastReward:nd.lastReward, buffered:nd.experienceBuffer.length };
    if (k === 1) {
      if (mode === 'ordinary') shared.input = input.slice();
      else assert.deepEqual(input, shared.input, 'Opening inputs changed');
      if (mode === 'levelOnly') {
        const start = input.length - b.massPoints.length * ORGAN_INPUTS;
        arm.change = restrictTrace(b,input,start,ORGAN_INPUTS,'levelOnly');
      }
    }
    return () => {
      const { noise, motors } = issued(brain,w.seed);
      const cell = b.massPoints.indexOf(p) + 1;
      const motor = motors.find(m => m.cell === cell && !m.jet);
      if (k === 1) assert.ok(motor,'Select a fresh opening command');
      if (mode === 'ordinary') shared.noise.set(k,noise);
      else if (k <= Math.max(1,prefix)) assert.deepEqual(noise,shared.noise.get(k),'Different exploration schedule');
      const source = study.arms.levelOnly?.commands[k-1];
      if (k <= prefix) {
        assert.ok(cell && !p.detached && p.nodeType === N.SWIMMER && source?.tick === w.tick,
          'Missing swimmer decision in the requested prefix');
        assert.equal(!!motor,source.fresh,'Different swimmer schedule');
      }
      if (!cell || p.detached || p.nodeType !== N.SWIMMER) return;
      const port = nd.policyLayout.outputs.indexOf(p.policyOrigin + '/' + N.SWIMMER + '/SWIMMER/0');
      assert.ok(port >= 0,'Missing swimmer channel');
      const feedback = [nd.commandFeedback[port/2],nd.commandFeedback[port/2+1]];
      const sample = physical(p);
      if (k <= prefix && motor) {
        // No alteration to sampled actions, commandFeedback, eligibility,
        // memory, or the other organs. Their future choices remain live.
        p.currentExertionLevel = source.physical.effort;
        p.swimmerActuation.angle = source.physical.angle;
        p.swimmerActuation.magnitude = source.physical.magnitude;
        arm.substituted++;
      }
      const applied = physical(p);
      if (k <= prefix) assert.deepEqual(applied,source.physical,'Different held command');
      if (k === 1 && prefix) {
        const a = study.arms.ordinary.commands[0];
        assert.deepEqual(sample,a.sample);
        assert.deepEqual(feedback,a.feedback);
      }
      arm.commands.push({tick:w.tick,fresh:!!motor,sample,feedback,physical:applied,learning});
    };
  }
  const hook = { decision, sight(){}, contact(){}, bite(who,m,q,amount) {
    if (who!==b) return;
    arm.loose+=amount;
    if (q!==grain) return;
    arm.caught ??= w.tick;
    arm.amount+=amount;
  }};
  assert.ok(!('observeFood' in grid));
  Object.defineProperty(grid,'observeFood',{configurable:true,value:hook});
  try {
    while (w.tick < study.until) {
      await advance(w,!!w.fluid.solver);
      const k=w.tick-study.start;
      if (k<=Math.max(1,prefix)) assert.equal(arm.commands.length,k,'Lost decision in the requested prefix');
      if (w.living.get(b.id)!==b) arm.death ??= w.tick;
      if (arm.death || arm.caught || grain.life<=0 || grain.isEaten) continue;
      for (const m of b.massPoints) if (!m.detached && m.nodeType===N.EATER) {
        const gap = Math.hypot(wrapDelta(m.pos.x-grain.pos.x,w.width),wrapDelta(m.pos.y-grain.pos.y,w.height))-mouthRadius(w,b,m)-grain.radius;
        if (!arm.closest || gap<arm.closest.gap) arm.closest={tick:w.tick,cell:b.massPoints.indexOf(m)+1,gap};
      }
    }
  } finally { delete grid.observeFood; }
  arm.swimmerCost=b.energyCostFromSwimmerNodes-cost;
  arm.reserve=arm.death ? null : b.creatureEnergy;
  arm.end=await digest(w);
  return arm;
}

export async function replayThrustSequence({source,id,cell,particle,ticks=57,prefixes,gpu=false,expect}) {
  assert.ok(Number.isSafeInteger(id) && id >= 0 && [cell,particle,ticks].every(x=>Number.isSafeInteger(x)&&x>0),
    'Expected a nonnegative ID, positive indices and ticks');
  prefixes ??= [1,2,3,4,8,16,32,44].filter(n=>n<=ticks);
  assert.ok(prefixes.length && new Set(prefixes).size===prefixes.length &&
    prefixes.every(n=>Number.isSafeInteger(n)&&n>0&&n<=ticks),'Invalid prefix');
  const study={id,cell,particle,ticks,prefixes,arms:{}}, shared={noise:new Map()};
  for (const mode of ['reference','ordinary','levelOnly',...prefixes]) {
    const w=await readWorld(source,undefined,{gpu,maxScale:MAX_HEADLESS_SCALE});
    try {
      assert.ok(w.rules>=CHANGE_RULES && !!w.fluid.solver===!!gpu,'Match the R134+ solver');
      const initial=await digest(w);
      if (mode==='reference') {
        const {grain,p}=select(w,study);
        Object.assign(study,{seed:w.seed,rules:w.rules,start:w.tick,until:w.tick+ticks,initial,
          origin:p.policyOrigin,walkKey:grain.walkKey});
        assert.ok(Number.isSafeInteger(study.until));
        while (w.tick<study.until) await advance(w,gpu);
        study.reference=await digest(w);
        if (expect!==undefined) assert.equal(study.reference,expect,'Unexpected reference digest');
      } else {
        assert.equal(initial,study.initial,'Different opening world');
        const prefix=typeof mode==='number' ? mode : 0;
        const arm=await observe(w,study,shared,mode,prefix);
        if (mode==='ordinary') assert.equal(arm.end,study.reference,'Observed replay diverged');
        study.arms[prefix ? 'prefix'+prefix : mode]=arm;
      }
    } finally { w.dispose(); }
  }
  return study;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {values:v}=parseArgs({options:{
    ...Object.fromEntries(['resume','id','cell','particle','ticks','prefixes','expect'].map(k=>[k,{type:'string'}])),
    'native-gpu':{type:'boolean'},help:{type:'boolean',short:'h'},
  }});
  if (v.help) console.log(usage);
  else {
    if (!v.resume || !v.id || !v.cell || !v.particle) throw new Error(usage);
    console.log(JSON.stringify(await replayThrustSequence({source:v.resume,id:Number(v.id),cell:Number(v.cell),
      particle:Number(v.particle),ticks:Number(v.ticks??57),prefixes:v.prefixes?.split(',').map(Number),
      gpu:v['native-gpu'] ? await nativeFlowProvider() : false,expect:v.expect})));
  }
}
