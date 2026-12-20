// One reusable record per observed controller. A change in shape between
// a decision and display must not move an old signal onto a new limb.
import { MEMBRANE_SENSE_RULES, MEMBRANE_SLOT } from '../full-sim/js/classes/membraneSense.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { compareTraceTurn, recentTraceTurn } from './traceTurn.mjs';
import { ORGAN_INPUTS } from '../full-sim/js/classes/organSenses.mjs';
import { TRACE_RULES, TRACE_SLOT, traceAt } from '../full-sim/js/classes/foodScent.mjs';

const histories = new WeakMap();
const width = 7;

export function watchMembranes(world) {
  if (!(world.rules >= MEMBRANE_SENSE_RULES && world.fluid?.depthField)) return;
  const samples = new WeakMap(), f = world.fluid, state = world.state;
  const trace = world.rules >= TRACE_RULES && f.foodTrace;
  histories.set(state.spatialGrid, samples);
  return (brain, input) => {
    const b = brain.softBody, points = b.massPoints, layout = brain.brainNode.neuronData.policyLayout;
    let r = samples.get(b);
    if (!r || r.layout !== layout) {
      const ids = new Map(points.map((p,i) => [p,i])), links = [];
      for (const s of b.springs) if (!s.detached && ids.has(s.p1) && ids.has(s.p2))
        links.push([ids.get(s.p1), ids.get(s.p2)]);
      samples.set(b, r = { layout, links, turn:r?.turn, trace:trace ? new Float64Array(3 * points.length) : null,
        data: new Float64Array(points.length * width), tick:0 });
    }
    const a = r.data;
    let lo = 1, hi = 0, total = 0, count = 0;
    r.tick = state.simulationStep;
    let j = input.length - points.length * ORGAN_INPUTS + MEMBRANE_SLOT;
    for (let i = 0, k = 0; i < points.length; i++, k += width, j += ORGAN_INPUTS) {
      const p = points[i], {x,y} = p.pos;
      a[k] = p.nodeType;
      a[k+1] = x;
      a[k+2] = y;
      a[k+3] = p.radius;
      if (p.nodeType === NodeType.EYE) continue;
      const tile = f.IX(Math.floor(x/f.scaleX), Math.floor(y/f.scaleY));
      // The measured neural input and the two environmental readings
      // precede this body's withdrawals, movement and any terrain drift.
      a[k+4] = input[j];
      a[k+5] = b.nutrientField[tile];
      a[k+6] = f.depthField[tile];
      if (r.trace) {
        const response = input[j + TRACE_SLOT - MEMBRANE_SLOT];
        r.trace[3*i] = response;
        r.trace[3*i+1] = traceAt(f,x,y);
        r.trace[3*i+2] = p.shell ?? 0;
        total += response;
        count++;
        lo = Math.min(lo, response);
        hi = Math.max(hi, response);
      }
    }
    if (r.trace) {
      r.span = hi-lo;
      r.density = b.surfaceGenes.chemoreception;
      if (hi > lo) return compareTraceTurn(brain,input,r,total/count);
    }
  };
}

export function forgetMembranes(grid) {
  histories.delete(grid);
}

export function lastMembraneSample(world,body) {
  const r = histories.get(world.state?.spatialGrid)?.get(body);
  if (!r || !(r.tick > 0 && r.tick <= world.tick)) return;
  const a = r.data, cells = [];
  for (let k = 0; k < a.length; k += width) {
    const eye = a[k] === NodeType.EYE;
    cells.push([a[k], a[k+1], a[k+2], a[k+3], eye ? null : a[k+4], eye ? null : a[k+5], eye ? null : a[k+6]]);
  }
  const sample = { tick:r.tick, cells, links:r.links.map(pair => pair.slice()) };
  if (r.trace) sample.trace = { density:r.density, cells:cells.map(([type],i) =>
    type === NodeType.EYE ? null : [r.trace[3*i],r.trace[3*i+1],r.trace[3*i+2]]) };
  if (recentTraceTurn(r.turn,world.tick)) sample.turn = r.turn;
  return sample;
}

// A viewer shortcut, never an input to selection or the controller. Use
// observed differences across one body at a single decision, with no
// requirement that the animal ate, turned, or even moved.
export function traceExamples(world, turns = false) {
  if (!(world.rules >= TRACE_RULES)) return;
  const samples = histories.get(world.state?.spatialGrid);
  if (!samples) return;
  const ids = [], spans = [];
  for (const b of world.population) {
    const r = samples.get(b);
    if (turns ? !recentTraceTurn(r?.turn,world.tick) : !r || r.tick !== world.tick || !(r.span >= .01)) continue;
    const score = turns ? r.turn.shift : r.span;
    let k = spans.length;
    while (k && spans[k-1] < score) k--;
    if (k >= 12) continue;
    ids.splice(k,0,b.id);
    spans.splice(k,0,score);
    if (ids.length > 12) { ids.pop(); spans.pop(); }
  }
  return ids;
}
