import { ARC_RULES } from '../full-sim/js/classes/shellRing.mjs';
import { localPower } from '../full-sim/js/classes/tissuePower.mjs';
// One reusable record per observed controller. A change in shape between
// a decision and display must not move an old signal onto a new limb.
import { MEMBRANE_SENSE_RULES, MEMBRANE_SLOT } from '../full-sim/js/classes/membraneSense.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { compareTraceTurn, recentTraceTurn } from './traceTurn.mjs';
import { ORGAN_INPUTS } from '../full-sim/js/classes/organSenses.mjs';
import { POLARITY_RULES, TRACE_RULES, TRACE_SLOT, traceAt } from '../full-sim/js/classes/foodScent.mjs';
import { traceSite } from '../full-sim/js/classes/traceSites.mjs';
import { CHANGE_RULES, CHANGE_SLOT } from '../full-sim/js/classes/traceAdaptation.mjs';

const histories = new WeakMap();
const width = 7;

export function watchMembranes(world) {
  if (!(world.rules >= MEMBRANE_SENSE_RULES && world.fluid?.depthField)) return;
  const history = {}, f = world.fluid, state = world.state;
  const trace = world.rules >= TRACE_RULES && f.foodTrace;
  const polar = trace && world.rules >= POLARITY_RULES;
  const adapted = polar && world.rules >= CHANGE_RULES;
  histories.set(state.spatialGrid, history);
  return (brain, input) => {
    // A rhythm-only world can run for its entire life without a sample.
    const samples = history.samples ??= new WeakMap();
    const b = brain.softBody, points = b.massPoints, layout = brain.brainNode.neuronData.policyLayout;
    let r = samples.get(b);
    if (!r || r.layout !== layout) {
      const ids = new Map(points.map((p,i) => [p,i])), links = [];
      for (const s of b.springs) if (!s.detached && ids.has(s.p1) && ids.has(s.p2))
        links.push([ids.get(s.p1), ids.get(s.p2)]);
      samples.set(b, r = { layout, links, turn:r?.turn, trace:trace ? new Float64Array(3 * points.length) : null,
        change:adapted ? new Float64Array(2 * points.length) : null,
        sites:polar ? new Float64Array(5 * points.length) : null,
        rims:polar ? new Array(points.length) : null,
        data: new Float64Array(points.length * width), tick:0 });
    }
    const a = r.data;
    r.reduced = false;
    let lo = 1, hi = 0, total = 0, count = 0, strongest = 0;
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
        // A bite later this tick can alter the visible reserves. Preserve
        // which fraction of this sample actually reached the controller.
        const power = localPower(p);
        if (power < 1) {
          if (!r.reduced) (r.power ??= new Float64Array(points.length)).fill(1);
          r.reduced = true;
          r.power[i] = power;
        }
        const response = input[j + TRACE_SLOT - MEMBRANE_SLOT];
        r.trace[3*i] = response;
        const site = polar && traceSite(p);
        r.trace[3*i+1] = site ? site.center : traceAt(f,x,y);
        r.trace[3*i+2] = p.shell ?? 0;
        if (r.change) {
          // The live baseline may have already advanced. The sensory
          // scratch holds the one used for this exact input vector.
          const value = input[j + CHANGE_SLOT - MEMBRANE_SLOT];
          r.change[2*i] = site?.baseline;
          r.change[2*i+1] = value;
          strongest = Number.isFinite(site?.baseline) ? Math.max(strongest,Math.abs(value)) : NaN;
        }
        if (site) {
          const j = i*5;
          r.sites[j] = site.x;
          r.sites[j+1] = site.y;
          r.sites[j+2] = site.share;
          r.sites[j+3] = site.trace;
          r.sites[j+4] = site.coat;
          // A bite later in the same tick can remove or rotate the
          // material. Preserve exactly the ring the receptor sampled.
          if (p.ring) {
            const profile=p.ring.arcs ?? p.ring.thickness;
            let rim=r.rims[i];
            if (rim?.length!==1+profile.length) rim=r.rims[i]=new Float64Array(1+profile.length);
            rim[0]=p.ring.angle;
            rim.set(profile,1);
          } else r.rims[i] = undefined;
        }
        total += response;
        count++;
        lo = Math.min(lo, response);
        hi = Math.max(hi, response);
      }
    }
    if (r.trace) {
      r.span = hi-lo;
      r.density = b.surfaceGenes.chemoreception;
      if (polar) r.polarity = b.surfaceGenes.tracePolarity;
      if (r.change) {
        r.memory = b.surfaceGenes.traceMemory;
        r.strongest = strongest;
      }
      if (hi > lo) return compareTraceTurn(brain,input,r,total/count);
    }
  };
}

export function forgetMembranes(grid) {
  histories.delete(grid);
}

export function lastMembraneSample(world,body) {
  const r = histories.get(world.state?.spatialGrid)?.samples?.get(body);
  if (!r || !(r.tick > 0 && r.tick <= world.tick)) return;
  const a = r.data, cells = [];
  for (let k = 0; k < a.length; k += width) {
    const eye = a[k] === NodeType.EYE;
    cells.push([a[k], a[k+1], a[k+2], a[k+3], eye ? null : a[k+4], eye ? null : a[k+5], eye ? null : a[k+6]]);
  }
  const sample = { tick:r.tick, cells, links:r.links.map(pair => pair.slice()) };
  if (r.trace) sample.trace = { density:r.density, cells:cells.map(([type],i) =>
    type === NodeType.EYE ? null : [r.trace[3*i],r.trace[3*i+1],r.trace[3*i+2]]) };
  if (r.reduced) sample.trace.power = Array.from(r.power);
  if (r.change && Number.isFinite(r.strongest)) sample.trace.change = { memory:r.memory,
    cells:cells.map(([type],i) => type === NodeType.EYE ? null : [r.change[2*i],r.change[2*i+1]]) };
  if (r.sites) {
    sample.trace.polarity = r.polarity;
    sample.trace.sites = cells.map(([type],i) => {
      if (type === NodeType.EYE) return null;
      const a = [r.sites[5*i],r.sites[5*i+1],r.sites[5*i+2],r.sites[5*i+3],r.sites[5*i+4]];
      const rim=r.rims[i];
      if (rim) a.push(world.rules>=ARC_RULES ? [rim[0],Array.from(rim.subarray(1))] : Array.from(rim));
      return a;
    });
  }
  if (recentTraceTurn(r.turn,world.tick)) sample.turn = r.turn;
  return sample;
}

// A viewer shortcut, never an input to selection or the controller. Use
// observed differences across one body at a single decision, with no
// requirement that the animal ate, turned, or even moved.
export function traceExamples(world, turns = false) {
  return traceSelections(world)?.[turns ? 'turns' : 'examples'];
}

export function traceChangeExamples(world) {
  return traceSelections(world)?.changes;
}

function rank(ids, scores, id, score) {
  let k = scores.length;
  // Equal scores keep population order, including at the cutoff.
  while (k && scores[k-1] < score) k--;
  if (k >= 12) return;
  ids.splice(k,0,id);
  scores.splice(k,0,score);
  if (ids.length > 12) { ids.pop(); scores.pop(); }
}

// Rank all three shortcuts with one sample lookup per living organism.
// Turns can persist after the tick of the latest membrane measurement.
export function traceSelections(world) {
  if (!(world.rules >= TRACE_RULES)) return;
  const history = histories.get(world.state?.spatialGrid);
  if (!history) return;
  const { samples } = history;
  const examples = [], turns = [], changes = world.rules >= CHANGE_RULES ? [] : undefined;
  if (!samples) return { examples, turns, changes };
  const spans = [], shifts = [], peaks = [];
  for (const b of world.population) {
    const r = samples.get(b);
    if (!r) continue;
    if (recentTraceTurn(r.turn,world.tick)) rank(turns, shifts, b.id, r.turn.shift);
    if (r.tick !== world.tick) continue;
    if (r.span >= .01) rank(examples, spans, b.id, r.span);
    if (changes && r.strongest >= .01) rank(changes, peaks, b.id, r.strongest);
  }
  return { examples, turns, changes };
}
