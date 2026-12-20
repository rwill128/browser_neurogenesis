// Prospective comparison of earlier and acquired parameters at one physical
// pose. All forks run sequentially in this process, one intervention per world.
import assert from 'node:assert/strict';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { readWorld } from './run-world.mjs';
import { advance, digest } from './replay-world.mjs';
import { identity, wiring, trialRun } from './replay-foraging.mjs';
import { parameters } from './replay-learning.mjs';
import { identify } from './audit-particle-encounters.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { loadFrames } from '../sim-server/public/observatory/checkpoints.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { NodeType as N, EyeTargetType } from '../sim-server/public/full-sim/js/classes/constants.js';
import { Brain } from '../sim-server/public/full-sim/js/classes/Brain.js';
import { IMAGE, POSE, MAP_HISTORY_RULES } from '../sim-server/public/full-sim/js/classes/temporal.mjs';
import config from '../sim-server/public/full-sim/js/config.js';

const brain = b => b.brain?.brainNode?.neuronData;
const live = p => !p.detached && !p.isFixed && p.invMass > 0;
const isEye = p => !p.detached && p.nodeType === N.EYE && p.eyeTargetType === EyeTargetType.PARTICLE;
const seeing = p => isEye(p) && p.seesTarget && p.eyeSeedCoat === -1;

// Lifetime receipts, not anatomy. Either a mouth or a fang can eat a seed.
// Seed intake is already included in the eating ledger.
const diets = ['no-solar','exclusive','majority','any'];
export function matchesDiet(b, diet) {
  if (diet === 'any') return true;
  const light = b.energyGainedFromPhotosynthesis;
  if (diet === 'no-solar') return light === 0;
  const seeds = b.observation?.seedIntake ?? 0;
  const loose = b.energyGainedFromEating - seeds;
  const other = light + seeds + b.energyGainedFromPredation;
  if (diet === 'exclusive') return loose > 0 && other === 0;
  if (diet === 'majority') return loose > other;
  throw new RangeError('Unknown diet ' + diet);
}

// Enroll by expressed receptor family, never by the magnitude or outcome
// of a learned response. The two bits are independent and can coexist.
function memoryBit(memory) {
  if (memory === 'image') return IMAGE;
  if (memory === 'pose') return POSE;
  throw new RangeError('Unknown memory ' + memory);
}

export function checkFilters(diet, memory, rules) {
  assert.ok(diets.includes(diet), 'Unknown diet ' + diet);
  if (memory !== undefined) {
    memoryBit(memory);
    if (rules !== undefined) assert.ok(rules >= MAP_HISTORY_RULES, 'Memory filtering requires rules 114 or later');
  }
}

export function eligible(b, { diet = 'no-solar', memory } = {}) {
  const nd = brain(b);
  return !!(nd?.weightsHH && nd.outputVectorSize && !b.isUnstable && matchesDiet(b,diet) &&
    (memory === undefined || (nd.temporal?.gene?.mask & memoryBit(memory))) &&
    b.massPoints.some(isEye) && b.massPoints.some(p => p.nodeType === N.EATER && live(p)) &&
    b.massPoints.some(p => (p.nodeType === N.JET || p.nodeType === N.SWIMMER) && live(p)));
}

// Use the first eye in physical point order that saw a loose particle.
// At enrollment this step's motor command has not yet been sampled.
export function encounter(w, b, cell) {
  const index = cell === undefined ? b.massPoints.findIndex(seeing) : cell - 1;
  if (index < 0 || !b.massPoints[index] || !seeing(b.massPoints[index])) return;
  const p = b.massPoints[index];
  const particle = identify(p, w.state.particles, w, config.EYE_DETECTION_RADIUS);
  if (!particle) return;
  const f = w.fluid;
  const depth = w.state.depthField[f.IX(Math.floor(p.pos.x/f.scaleX), Math.floor(p.pos.y/f.scaleY))];
  return { particle, first: { tick: w.tick, cell: index + 1, key: particle.walkKey,
    kind: particle.detritusEnergy === undefined ? 'plankton' : 'detritus',
    light: p.eyeIrradiance, signal: p.eyeTransmission, angle: p.nearestTargetDirection,
    distance: p.nearestTargetMagnitude * config.EYE_DETECTION_RADIUS, depth } };
}

export function earlier(w, diet = 'no-solar', memory) {
  checkFilters(diet, memory, w.rules);
  const map = new Map();
  for (const b of w.population) if (eligible(b,{diet,memory})) {
    const nd = brain(b);
    map.set(b, { nd, layout: nd.policyLayout, who: identity(w,b), updates: nd.learningUpdates,
      wiring: structuredClone(wiring(nd)), rows: parameters(nd).map(r => r.slice()) });
  }
  return map;
}

// No admission based on a later catch, motion or survival. Begin the
// unmodified continuation from the same bytes that all branches will use.
export async function enroll(w, { history, ticks, gpu, diet = 'no-solar', memory, screen = false }) {
  assert.ok(w.rules >= 111 && Number.isSafeInteger(history) && history > 0 &&
    Number.isSafeInteger(ticks) && ticks > 0 && Number.isSafeInteger(w.tick + history + ticks));
  assert.equal(!!w.fluid.solver, !!gpu, 'Match solver to save');
  const candidates = earlier(w,diet,memory);
  const counts = { living:w.population.length, diet:w.population.filter(b => matchesDiet(b,diet)).length,
    before:candidates.size, stable:0, ready:0, ambiguous:0 };
  for (let i = 0; i < history; i++) {
    await advance(w, gpu);
    for (const [b,r] of candidates) {
      if (w.living.get(b.id) !== b || brain(b) !== r.nd || r.nd.policyLayout !== r.layout) candidates.delete(b);
    }
  }
  counts.stable = candidates.size;
  const blocks = [], selected = [];
  const initial = await digest(w, screen ? undefined : blocks), start = w.tick;
  for (const [b,r] of candidates) {
    if (!eligible(b,{diet,memory}) || r.nd.learningUpdates <= r.updates || !isDeepStrictEqual(r.wiring,wiring(r.nd)))
      candidates.delete(b);
  }
  counts.ready = candidates.size;
  const gather = Brain.prototype._gatherBrainInputs;
  try {
    Brain.prototype._gatherBrainInputs = function (...args) {
      const b = this.softBody, r = candidates.get(b);
      if (r && eligible(b,{diet,memory}) && brain(b) === r.nd && b.massPoints.some(seeing)) {
        const sight = encounter(w, b);
        if (!sight) counts.ambiguous++;
        else {
          const { who, rows, wiring: plan } = r;
          const updates = r.nd.learningUpdates - r.updates;
          const changed = parameters(r.nd).reduce((n,row,i) =>
            n + row.reduce((m,v,j) => m + (v !== rows[i][j]), 0), 0);
          const seeds = b.observation?.seedIntake ?? 0;
          const priorIntake = { loose:b.energyGainedFromEating - seeds, seeds,
            prey:b.energyGainedFromPredation, light:b.energyGainedFromPhotosynthesis };
          selected.push({ id:b.id, first:sight.first, updates, changed, priorIntake,
            ancestry:b.observation.descent.ancestry.slice(), prior:{ who, rows, wiring:plan } });
        }
      }
      return gather.apply(this, args);
    };
    await advance(w, gpu);
  } finally { Brain.prototype._gatherBrainInputs = gather; }
  for (let i = 1; i < ticks; i++) await advance(w, gpu);
  const end = await digest(w);
  selected.sort((a,b) => a.id-b.id);
  return { seed: w.seed, rules: w.rules, scale: w.scale, history, start, ticks, diet,
    ...(memory !== undefined && { memory }), screen, initial, end, counts, selected, blocks };
}

const point = p => [p.pos.x, p.pos.y, p.radius];
export function trackEncounter(first, film) {
  let target;
  const record = { gained: 0, bites: 0, caught: null, rewired: null,
    thrustDraws:0, positiveThrust:0, ...(film && { frames: [] }) };
  let layout, meal = 0, loose = 0;
  return {
    record,
    get particle() { return target; },
    // Count sampled effort only, never a held command or a direction draw.
    // A positive command can still fall below the actual stroke threshold.
    command(port, value) {
      if (port.endsWith('/JET/0') || port.endsWith('/SWIMMER/0')) {
        record.thrustDraws++;
        if (value > 0) record.positiveThrust++;
      }
    },
    input(w,b) {
      if (!target) {
        const seen = encounter(w,b,first.cell);
        assert.deepEqual(seen?.first, first, 'The first input must match before any intervention');
        target = seen.particle;
        layout = brain(b).policyLayout;
      }
    },
    bite(w, mouth, particle, amount) {
      // This callback receives plankton and detritus only. A different
      // particle can pay even before the focal animal bites this target.
      loose += amount;
      if (target !== particle) return;
      record.gained += amount;
      record.bites++;
      record.caught ??= w.tick;
      meal += amount;
    },
    frame(w,b) {
      assert.ok(target, 'Missing first input');
      const alive = w.living.get(b.id) === b;
      if (alive && brain(b)?.policyLayout !== layout) record.rewired ??= w.tick;
      if (film) record.frames.push({ tick:w.tick, meal, loose,
        reserve: alive ? b.creatureEnergy : null, capacity: alive ? b.currentMaxEnergy : null,
        food: (target.life > 0 && !target.isEaten) || meal ? point(target) : null,
        cells: alive ? b.massPoints.map(p => [p.nodeType,...point(p)]) : [],
        links: alive ? b.springs.map(s => [b.massPoints.indexOf(s.p1),b.massPoints.indexOf(s.p2)]) : [] });
      meal = 0;
    },
  };
}

export async function acquisition({ source, history, ticks, gpu = false, repeats = 1, only, film = false,
  diet = 'no-solar', memory, screen = false }, report) {
  checkFilters(diet, memory);
  assert.ok(Number.isSafeInteger(repeats) && repeats > 0 && repeats <= 2**32);
  assert.ok(!screen || (!film && only === undefined && repeats === 1), 'Screening does not run individual trials');
  const settings = { gpu, maxScale: MAX_HEADLESS_SCALE };
  const w = await readWorld(source, undefined, settings);
  let study;
  try { study = await enroll(w, { history, ticks:screen ? 1 : ticks, gpu, diet, memory, screen }); }
  finally { w.dispose(); }
  const { blocks, selected, ...header } = study;
  return runCohort(blocks, selected, { ...header, repeats:screen ? 0 : repeats }, { gpu, only, film }, report);
}

export async function runCohort(blocks, selected, header, { gpu, only, film }, report) {
  const { screen, repeats, ticks } = header;
  const settings = { gpu, maxScale: MAX_HEADLESS_SCALE };
  report({ ...header, cohort: selected.map(({prior, ...item}) => item) });
  if (screen) return;
  if (only !== undefined) assert.ok(selected.some(b => b.id === only), 'Animal is outside the cohort');
  const open = () => loadFrames(ReadableStream.from(blocks), undefined, settings);
  for (const { id, first, prior } of selected) {
    if (only !== undefined && id !== only) continue;
    async function run(policy, vision, key, noRecoil = false) {
      const witness = trackEncounter(first, film);
      const row = await trialRun(open, { id, ticks, gpu, witness }, { policy, vision, key, noRecoil }, prior, header);
      if (policy === 'online') assert.equal(row.endHash, header.end, 'Recording changed the original world');
      report({ ...row, target: witness.record });
    }
    await run('online','accurate',header.seed);
    for (let i=0; i<repeats; i++) {
      const key = (header.seed + Math.imul(i,0x9e3779b9)) >>> 0;
      for (const policy of ['acquired','earlier']) {
        for (const vision of ['accurate','scramble','blank']) await run(policy,vision,key);
      }
      await run('acquired','accurate',key,true);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const options = Object.fromEntries(['resume','history','ticks','repeats','only','diet','memory'].map(k=>[k,{type:'string'}]));
  for (const name of ['native-gpu','film','help','screen']) options[name]={type:'boolean'};
  const {values:v, tokens} = parseArgs({options, tokens:true});
  if (v.help || !v.resume) {
    console.error('node scripts/audit-acquisition.mjs --resume EARLIER.ngz [--history 240 --diet no-solar|exclusive|majority|any --memory image|pose --native-gpu] [--screen | --ticks 180 --repeats 1 --only ID --film]');
    if (!v.help) process.exitCode=1;
  } else {
    if (tokens.filter(t => t.name === 'memory').length > 1) throw new Error('Choose one --memory filter');
    checkFilters(v.diet ?? 'no-solar', v.memory);
    if (v.screen && v.ticks !== undefined) throw new Error('Screening stops at the first input tick. Omit --ticks.');
    if (v.screen && [v.film,v.only,v.repeats].some(x=>x!==undefined))
      throw new Error('--screen cannot be combined with --film, --only or --repeats');
    if (v.only !== undefined && (!/^\d+$/.test(v.only) || !Number.isSafeInteger(Number(v.only))))
      throw new Error('--only requires a nonnegative integer animal ID');
    await acquisition({source:v.resume,history:Number(v.history??240),ticks:Number(v.ticks??180),diet:v.diet,memory:v.memory,screen:v.screen,
      repeats:Number(v.repeats??1),only:v.only===undefined?undefined:Number(v.only),
      gpu:v['native-gpu']?await nativeFlowProvider():false,film:v.film},row=>console.log(JSON.stringify(row)));
  }
}
