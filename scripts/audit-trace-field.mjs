#!/usr/bin/env node
// The observer can pair a real receptor observation with the nearest grain.
// Neither the identity nor a directional estimate enters the animal's policy.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { TRACE_RULES, TRACE_SLOT, traceAt } from '../sim-server/public/full-sim/js/classes/foodScent.mjs';
import { looseStock } from '../sim-server/public/full-sim/js/classes/plankton.mjs';
import { currentAt } from '../sim-server/public/full-sim/js/engine/currentAt.mjs';
import { binRuns, wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { mouthRadius } from '../sim-server/public/observatory/encounters.mjs';
import { EYE_REACH } from '../sim-server/public/observatory/dimensions.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { readWorld } from './run-world.mjs';

const usage = `node scripts/audit-trace-field.mjs --resume WORLD.ngz --ticks N [--native-gpu] [--expect SHA]
Observe nearest stocked loose food at real motor-input times. "near" means
within 52 units of body center, outside all this body's mouth disks.
Direction is the sign of a dot product. "side" compares the true bearing
against its reflection across the local current. See docs/TRACE-FIELD.md.`;
const norm = v => Math.hypot(v.x, v.y);
const dot = (v, w) => v.x*w.x + v.y*w.y;
const cross = (v, w) => v.x*w.y - v.y*w.x;
const ratio = (a, b) => b ? a/b : null;

// Use the engine's food index. New particles emitted after grid construction
// enter next tick. Earlier animals can consume or shrink an indexed disk.
export function nearestGrain(grid, pos, width, height) {
  const size = grid.stationaryFoodCellSize, runs = [];
  assert.ok(size > 0 && grid.pointCounts);
  let best = Infinity, found;
  // A square query certifies the nearest grain if its radius also contains
  // that grain. A candidate at the corner alone is not enough.
  for (let r = EYE_REACH; ; r *= 2) {
    const n = binRuns(runs, pos.x-r, pos.y-r, pos.x+r, pos.y+r, width, height, size);
    for (let j = 0; j < n; j += 2) for (let i = runs[j]; i <= runs[j+1]; i++) {
      const bucket = grid[i];
      for (let k = grid.pointCounts[i]; k < bucket.length; k++) {
        const grain = bucket[k].particleRef;
        if (!(looseStock(grain) > 0)) continue;
        const x = wrapDelta(grain.pos.x-pos.x, width), y = wrapDelta(grain.pos.y-pos.y, height);
        const d = x*x + y*y;
        if (d < best) { best = d; found = { grain, x, y }; }
      }
    }
    if (best <= r*r || r >= Math.max(width, height)) return found;
  }
}

// A symmetric six-world-unit contrast. Both axes have the same spacing
// even on a rectangular water grid. Use the exact bilinear sampling rule.
export function contrast(field, { x, y }) {
  return { x: traceAt(field, x+3, y)-traceAt(field, x-3, y),
    y: traceAt(field, x, y+3)-traceAt(field, x, y-3) };
}

// Fit signal = intercept + slope dot position to the actual inputs. Cell
// centers are in one unwrapped local mesh. Decline near-collinear fits
// (ratio of minor to major RMS spread below 1:10).
export function receptorFit(points, input, start, stride) {
  let n = 0, x = 0, y = 0, s = 0, min = Infinity, max = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.detached || p.nodeType === N.EYE) continue;
    const value = input[start + i*stride + TRACE_SLOT];
    assert.ok(value >= 0 && value <= 1);
    n++; x += p.pos.x; y += p.pos.y; s += value;
    min = Math.min(min, value); max = Math.max(max, value);
  }
  const span = max-min;
  if (n < 3 || !(span > 1e-12)) return { span };
  x /= n; y /= n; s /= n;
  let xx = 0, xy = 0, yy = 0, xs = 0, ys = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.detached || p.nodeType === N.EYE) continue;
    const u = p.pos.x-x, v = p.pos.y-y, z = input[start + i*stride + TRACE_SLOT]-s;
    xx += u*u; xy += u*v; yy += v*v; xs += u*z; ys += v*z;
  }
  const major = (xx+yy + Math.hypot(xx-yy, 2*xy)) / 2;
  const det = xx*yy-xy*xy;
  if (!(det > 0 && det >= .01*major*major)) return { span };
  return { span, slope: { x: (yy*xs-xy*ys)/det, y: (xx*ys-xy*xs)/det } };
}

// Reflecting the target across the current only reverses its transverse
// component. A positive product favors the actual side, zero is a tie.
export function alignment(cue, target, flow) {
  if (!cue || norm(cue) <= 1e-12 || !norm(target)) return;
  const cosine = dot(cue, target)/(norm(cue)*norm(target));
  return { cosine, side: norm(flow) > 1e-12 ? Math.sign(cross(flow,cue)*cross(flow,target)) : 0 };
}

function vectorStats() {
  return { n: 0, toward: 0, away: 0, sumCos: 0, trueSide: 0, mirroredSide: 0 };
}
function accumulate(g, info) {
  if (!info) return;
  g.n++; g.sumCos += info.cosine;
  if (info.cosine > 0) g.toward++;
  if (info.cosine < 0) g.away++;
  if (info.side > 0) g.trueSide++;
  if (info.side < 0) g.mirroredSide++;
}

export function traceFieldObserver(w, ticks) {
  const groups = {}, bodies = new Map(), last = new WeakMap();
  const atSwitch = { formerPresent: 0, compared: 0, closerToNewBearing: 0, closerToFormerBearing: 0 };
  const { fluid, width, height, state } = w;
  // View the actual nutrient plane through the very same sampler.
  const nutrient = { size: fluid.size, scaleX: fluid.scaleX, scaleY: fluid.scaleY,
    IX: (x,y) => fluid.IX(x,y), foodTrace: state.nutrientField };
  const counts = { decisions: 0, equipped: 0, full: 0, emptyWorld: 0, coincident: 0 };
  const startTick = w.tick;
  function observe(b, input, start, stride) {
    counts.decisions++;
    const points = b.massPoints;
    if (!points.some(p => !p.detached && p.nodeType === N.EATER) ||
        !points.some(p => !p.detached && !p.isFixed && p.invMass > 0 &&
          (p.nodeType === N.SWIMMER || p.nodeType === N.JET))) return;
    counts.equipped++;
    if (!(b.currentMaxEnergy > b.creatureEnergy)) { counts.full++; return; }
    const pos = b.getAveragePosition();
    const food = nearestGrain(state.spatialGrid, pos, width, height);
    if (!food) { counts.emptyWorld++; return; }
    const distance = norm(food), grain = food.grain;
    if (!distance) { counts.coincident++; return; }
    const touching = points.some(p => !p.detached && p.nodeType === N.EATER &&
      Math.hypot(wrapDelta(p.pos.x-grain.pos.x,width),wrapDelta(p.pos.y-grain.pos.y,height))
        <= mouthRadius(w, b, p) + grain.radius);
    const water = {};
    currentAt(fluid, pos, 0, water);
    const speed = norm(water)*100;
    const trace = contrast(fluid, pos), background = contrast(nutrient, pos);
    const { span, slope } = receptorFit(points, input, start, stride);
    const directions = { trace: alignment(trace, food, water), receptors: alignment(slope, food, water),
      nutrients: alignment(background, food, water), flow: alignment(water, food, water),
      traceVsFlow: alignment(trace, water, water) };
    function add(key) {
      const g = groups[key] ??= { n: 0, speedSum: 0, contrastSum: 0, highSpan: 0,
        trace: vectorStats(), receptors: vectorStats(), nutrients: vectorStats(),
        flow: vectorStats(), traceVsFlow: vectorStats() };
      g.n++; g.speedSum += speed; g.contrastSum += norm(trace);
      if (span >= .01) g.highSpan++;
      for (const k of Object.keys(directions)) accumulate(g[k], directions[k]);
    }
    add('all');
    if (touching) return add('touching');
    if (distance > EYE_REACH) return add('far');
    add('near');
    add(distance < 10 ? 'under10' : distance < 25 ? '10to25' : '25to52');
    add(speed < 10 ? 'slow' : 'fast');
    const dissolved = traceAt(nutrient, pos.x, pos.y);
    assert.ok(Number.isFinite(dissolved));
    add(dissolved < 1 ? 'belowOne' : 'atLeastOne');
    if (dissolved < .58) add('belowBirthThreshold');
    add(w.tick <= startTick + ticks/2 ? 'early' : 'late');
    add(grain.detritusEnergy === undefined ? 'plankton' : 'detritus');
    if (b.energyGainedFromEating > (b.observation?.seedIntake ?? 0)) add('priorLooseIntake');
    if (span >= .01) add('highSpan');
    if (directions.receptors && directions.trace && directions.nutrients) add('allThree');
    // Keep an equally weighted animal check and a separate first-sample
    // check to avoid counting a long visit as hundreds of arrivals.
    let row = bodies.get(b.id);
    if (!row) {
      add('firstPerBody');
      bodies.set(b.id, row = { id:b.id, n:0, trace:vectorStats(), receptors:vectorStats() });
    }
    row.n++;
    accumulate(row.trace, directions.trace);
    accumulate(row.receptors, directions.receptors);
    const prior = last.get(b);
    if (prior?.tick === w.tick-1 && prior.grain === grain) add('continuing');
    else {
      add('firstOfRun');
      if (prior?.tick !== w.tick-1) add('afterGap');
      else {
        add('switched');
        // The previously nearest grain may have been eaten or expired.
        // Where both remain, compare their actual bearings at this tick.
        const old = prior.grain;
        if (looseStock(old) > 0 && state.particles.includes(old)) {
          atSwitch.formerPresent++;
          const axis = { x: wrapDelta(old.pos.x-pos.x, width), y: wrapDelta(old.pos.y-pos.y, height) };
          const former = alignment(trace, axis, water);
          if (former && directions.trace) {
            atSwitch.compared++;
            if (directions.trace.cosine > former.cosine) atSwitch.closerToNewBearing++;
            if (directions.trace.cosine < former.cosine) atSwitch.closerToFormerBearing++;
          }
        }
      }
    }
    last.set(b,{grain,tick:w.tick});
  }
  function summary() {
    const animalMeans = {};
    for (const key of ['trace', 'receptors']) {
      const rows = [...bodies.values()].map(b => b[key]).filter(r => r.toward + r.away);
      const rates = rows.map(r => r.toward / (r.toward+r.away));
      animalMeans[key] = { bodies: rows.length, meanToward: ratio(rates.reduce((x,y) => x+y,0), rows.length),
        majorityToward: rates.filter(x => x > .5).length };
    }
    return { counts, groups, atSwitch, animalMeans, animals: [...bodies.values()] };
  }
  return { observe, summary };
}

export async function auditTraceField(w, {ticks, expect}) {
  assert.ok(w.rules >= TRACE_RULES && w.fluid.foodTrace, 'Requires a food-trace world');
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0 && Number.isSafeInteger(w.tick+ticks), 'Invalid horizon');
  const start = w.tick, gpu = !!w.fluid.solver, grid = w.state.spatialGrid;
  assert.ok(!('observeTraceInputs' in grid), 'Use a dedicated world');
  const observer = traceFieldObserver(w, ticks);
  Object.defineProperty(grid, 'observeTraceInputs', { value: observer.observe, configurable: true });
  try {
    for (let i=0; i<ticks; i++) await advance(w, gpu);
  } finally { delete grid.observeTraceInputs; }
  const end = await digest(w);
  if (expect !== undefined) assert.equal(end, expect, 'Unexpected final digest');
  return { seed:w.seed, habitat:w.habitat, rules:w.rules, scale:w.scale, start, end:w.tick,
    backend:gpu ? 'native-gpu' : 'cpu', digest:end, ...observer.summary() };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values:v } = parseArgs({ options: {
    resume:{type:'string'}, ticks:{type:'string'}, expect:{type:'string'},
    'native-gpu':{type:'boolean'}, help:{type:'boolean',short:'h'},
  } });
  if (v.help) console.log(usage);
  else {
    if (!v.resume || !v.ticks) throw new Error(usage);
    const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
    const w = await readWorld(v.resume, undefined, { gpu });
    try {
      assert.equal(!!w.fluid.solver, !!gpu, 'Match the saved solver');
      console.log(JSON.stringify(await auditTraceField(w, { ticks:Number(v.ticks), expect:v.expect })));
    } finally { w.dispose(); }
  }
}
