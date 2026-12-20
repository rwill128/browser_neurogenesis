// Diagnostic only. Run on a disposable world in its own JS realm, never
// inside the live Observatory. No stored genes or physical tissue change.
import config from '../full-sim/js/config.js';
import { SoftBody } from '../full-sim/js/classes/SoftBody.js';
import { seedState } from './seed-state.mjs';

export const modes = ['normal', 'blocked', 'free', 'blue'];

export function traceFamily(records, ancestor) {
  const ids = new Set();
  for (const { id, p, d } of records) {
    if (id === ancestor || ids.has(p) || ids.has(d)) ids.add(id);
  }
  if (!ids.has(ancestor)) throw Error('Missing ancestor ' + ancestor);
  return ids;
}

function score() {
  return { born: 0, dual: 0, deaths: 0, ticks: 0, attempts: 0, sent: 0, green: 0,
    emitted: 0, photo: 0, meals: 0, prey: 0, cost: 0 };
}

function energy(row, b, sign) {
  row.photo += sign * b.energyGainedFromPhotosynthesis;
  row.meals += sign * b.energyGainedFromEating;
  row.prey += sign * b.energyGainedFromPredation;
  row.cost += sign * b.energyCostFromEmitterNodes;
}

// Keep birth IDs after death for pollen, previously formed seeds and
// children born on the same tick as a parent's death. Count hybrids once.
export function plumeTrial(w, { mode, ids, producers = [], tint, center, maps = false, producersOnly = false }) {
  if (!modes.includes(mode)) throw Error('Bad plume trial mode');
  const family = new Set(ids), starters = new Set(), originals = new Set(producers);
  const selected = producersOnly ? originals : family;
  const recentGreen = new Set();
  const kin = score(), others = score(), sources = score();
  const births = [], lost = [], initialBirths = w.births, initialDeaths = w.deaths;
  const emitted = new Set(), f = w.fluid;
  const owner = id => family.has(id) ? kin : others;
  // Center the diagnostic map on the same physical location for the
  // entire trial. Terrain, water and organisms are never translated.
  const dx = center ? Math.round((center.x / w.width - .5) * f.size) : 0;
  const dy = center ? Math.round((center.y / w.height - .5) * f.size) : 0;
  const fraction = x => x - Math.floor(x);
  const records = new Map();
  for (const b of w.population) {
    if (family.has(b.id)) starters.add(b.id);
    records.set(b.id, b);
    energy(owner(b.id), b, -1);
    if (originals.has(b.id)) energy(sources, b, -1);
  }
  if (!starters.size || [...originals].some(id => !starters.has(id))) throw Error('Bad opening cohort');
  let next = w.state.nextSoftBodyId;
  if ([...family].some(id => !Number.isSafeInteger(id) || id < 0 || id >= next)) throw Error('Bad family ID');

  const proto = SoftBody.prototype, apply = proto._performPhysicalUpdates, budget = proto._updateEnergyBudget;
  const add = f.addDensity, own = Object.hasOwn(f, 'addDensity');
  let current;
  proto._performPhysicalUpdates = function (...args) {
    current = this.id;
    try { return apply.apply(this, args); } finally { current = undefined; }
  };
  // Only the emitter-specific work term is free. The tissue still ages
  // and pays all ordinary cellular overhead. Restore it before the next body.
  if (mode === 'free') proto._updateEnergyBudget = function (...args) {
    if (!selected.has(this.id)) return budget.apply(this, args);
    const saved = config.EMITTER_NODE_ENERGY_COST;
    config.EMITTER_NODE_ENERGY_COST = 0;
    try { return budget.apply(this, args); } finally { config.EMITTER_NODE_ENERGY_COST = saved; }
  };
  f.addDensity = function (x, y, r, g, b, strength) {
    if (current !== undefined && strength > 0) {
      const group = owner(current);
      group.attempts++;
      group.emitted += strength;
      emitted.add(current);
      const source = originals.has(current);
      if (source) {
        sources.attempts++;
        sources.emitted += strength;
      }
      if (group === kin && g > Math.max(r,b)) recentGreen.add(current);
      if (selected.has(current)) {
        if (mode === 'blocked' || mode === 'free') return;
        if (mode === 'blue') [g, b] = [b, g];
      }
      group.sent++;
      const green = strength * Math.max(0, g - Math.max(r, b)) / 255;
      group.green += green;
      if (source) {
        sources.sent++;
        sources.green += green;
      }
    }
    return add.call(this, x, y, r, g, b, strength);
  };
  function close() {
    proto._performPhysicalUpdates = apply;
    proto._updateEnergyBudget = budget;
    if (own) f.addDensity = add;
    else delete f.addDensity;
  }

  function observe() {
    // Per-body time is counted at the start of the completed step.
    kin.ticks += starters.size + kin.born - kin.deaths;
    others.ticks += records.size - (starters.size + kin.born - kin.deaths);
    for (const id of originals) if (records.has(id)) sources.ticks++;
    if (w.deaths !== initialDeaths + kin.deaths + others.deaths) {
      for (const [id, b] of records) if (!w.living.has(id)) {
        const row = owner(id);
        lost.push([w.tick,id]);
        row.deaths++;
        energy(row, b, 1);
        if (originals.has(id)) {
          sources.deaths++;
          energy(sources, b, 1);
        }
        records.delete(id);
      }
    }
    for (; next < w.state.nextSoftBodyId; next++) {
      const b = w.living.get(next);
      if (!b) throw Error('Missing child ' + next);
      const p = b.parentBodyId, d = b.pollenParentId ?? null;
      if (family.has(p) || family.has(d)) family.add(b.id);
      const row = owner(b.id);
      row.born++;
      if (d !== null) row.dual++;
      if (originals.has(p) || originals.has(d)) sources.born++;
      records.set(b.id, b);
      births.push([w.tick, b.id, p, d, b.motionGene.tint]);
    }
    if (w.births !== initialBirths + kin.born + others.born ||
        w.deaths !== initialDeaths + kin.deaths + others.deaths || records.size !== w.population.length)
      throw Error('Missed population change');
  }

  function frame() {
    const data = { tick:w.tick, focal:0, original:0, other:0, local:0, exact:0,
      born:kin.born, seeds:0, green:0, excess:0, localGreen:0,
      kin:{ ...kin }, others:{ ...others }, sources:{ ...sources }, producersAlive:0, attempted:0 };
    const canvas = maps && new OffscreenCanvas(480, 352);
    const ctx = canvas && canvas.getContext('2d'), image = ctx && ctx.createImageData(480,352);
    const n = f.size, cells = n * n;
    // Use the central third of the width and middle half of the height.
    const inside = (x,y) => x >= 1/3 && x < 2/3 && y >= .25 && y < .75;
    let localCells = 0;
    for (let i=0; i<cells; i++) {
      const excess = Math.max(0, f.densityG[i] - Math.max(f.densityB[i], f.densityR[i]));
      data.green += Number(excess > 60);
      data.excess += excess;
      if (inside(((i%n-dx+n)%n)/n, ((Math.floor(i/n)-dy+n)%n)/n)) {
        localCells++;
        data.localGreen += Number(excess > 60);
      }
    }
    data.localGreen /= localCells;
    data.green /= cells;
    data.excess /= cells;
    if (image) {
      for (let y=0, i=0; y<352; y++) for (let x=0; x<480; x++) {
        const k = ((Math.floor((y+.5)*n/352) + dy + n)%n)*n +
          (Math.floor((x+.5)*n/480) + dx + n)%n;
        image.data[i++]=5+f.densityR[k]*.92;
        image.data[i++]=12+f.densityG[k]*.92;
        image.data[i++]=25+f.densityB[k]*.9;
        image.data[i++]=255;
      }
      ctx.putImageData(image,0,0);
    }
    for (const id of emitted) if (family.has(id)) data.attempted++;
    for (const b of w.population) {
      const kinship = family.has(b.id), pos = b.getAveragePosition();
      const x = fraction(pos.x/w.width - dx/n), y = fraction(pos.y/w.height - dy/n);
      energy(kinship ? data.kin : data.others,b,1);
      if (originals.has(b.id)) { data.producersAlive++; energy(data.sources,b,1); }
      if (kinship) {
        data.focal++;
        if (starters.has(b.id)) data.original++;
        if (b.motionGene.tint === tint) data.exact++;
      } else {
        data.other++;
        if (inside(x,y)) data.local++;
      }
      if (ctx) {
        ctx.fillStyle = kinship ? '#ffffff' : '#639fff';
        ctx.fillRect(Math.floor(x*480),Math.floor(y*352),kinship ? 2 : 1.5,kinship ? 2 : 1.5);
      }
    }
    for (const m of w.dispersal.motes) if (m.kind === 'seed') {
      const b = seedState(m);
      if (family.has(b.parentBodyId) || family.has(b.pollenParentId)) data.seeds++;
    }
    if (mode === 'free' && Math.abs(producersOnly ? data.sources.cost : data.kin.cost)>1e-6) throw Error('Emitter costs persisted');
    if (data.focal !== starters.size+kin.born-kin.deaths) throw Error('Bad descendant accounting');
    return canvas ? encodeMap(canvas, data) : data;
  }
  return { observe, frame, births, lost, recentGreen, close };
}

async function encodeMap(canvas, data) {
  const png = await canvas.convertToBlob();
  const bytes = new Uint8Array(await png.arrayBuffer());
  data.map = 'data:image/png;base64,' + bytes.toBase64();
  return data;
}
