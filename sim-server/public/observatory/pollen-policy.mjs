import { donorState } from './donor-state.mjs';
import { captureDormant, dormantSize, sameDormant, validControllerOrigin } from '../full-sim/js/classes/dormantCore.mjs';
import { sameRetention } from '../full-sim/js/classes/retention.mjs';
import { validProofs } from '../full-sim/js/engine/materialIdentity.mjs';
import { temporalSize, checkedTemporalGene } from '../full-sim/js/classes/temporal.mjs';
import { localWidth } from '../full-sim/js/classes/localMemory.mjs';

// A pollen grain can outlive its parent. Capture trainable parameters
// at release, never references to the body, its rewards, actions or memory.
// Grains emitted from the same neural topology share the immutable innate
// copy and the channel names. Only learned values are different per release.
const templates = new WeakMap();
const maxRows = 512;
const maxValues = 1_000_000;

// Temporal baselines are zero. The shared template needs only its allele.
// No reward traces, sensory activations or gradients travel in a grain.
const widths = new WeakMap();
function sameGene(a, b) {
  return a === b || (a && b && a.mask === b.mask && a.rate === b.rate && a.halfLife === b.halfLife &&
    a.mix === b.mix && a.creditDecay === b.creditDecay && a.anticipation === b.anticipation && sameRetention(a, b));
}

function linkCount(layout) {
  if (layout.temporal === undefined) return 0;
  const gene = checkedTemporalGene(layout.temporal);
  if (Object.keys(layout.temporal).length !== Object.keys(gene).length || layout.outputs.length % 2)
    throw new Error('Invalid temporal pollen template.');
  return temporalSize(layout, gene);
}

// Each learned value is stored exactly. Use sorted (index, value) pairs
// only when they occupy fewer doubles than the dense, row-major suffix.
// Preserve -0 where present, including on emission after a restart.
function encodedLength(weights) {
  let active = 0;
  for (const value of weights) {
    if (!Number.isFinite(value) || Math.abs(value) > 3) throw new Error('Invalid temporal pollen weight.');
    if (!Object.is(value, 0)) active++;
  }
  return Math.min(active * 2, weights.length);
}

export function temporalCapacity(template) {
  if (template.temporal === undefined) return 0;
  if (!widths.has(template)) policySize(template);
  return widths.get(template);
}

// Check without expanding sparse data during a restore. Materialize only
// the one grain that is being consumed, never a world of dense matrices.
export function temporalSuffix(template, live, expand = false) {
  return readTemporalSuffix(live, template.innate.length, temporalCapacity(template), expand);
}

// After validating a template, the recording converter only needs its two
// dimensions to check each grain. It can release the entire parameter table.
export function readTemporalSuffix(live, start, count, expand = false) {
  const size = live.length - start;
  if (size < 0 || size > count || (size !== count && size % 2))
    throw new Error('Inconsistent temporal pollen dimensions.');
  if (size === count) {
    const tail = live.subarray(start);
    if (encodedLength(tail) !== count) throw new Error('Noncanonical dense temporal pollen.');
    return expand ? tail : undefined;
  }
  const weights = expand ? new Float64Array(count) : undefined;
  let last = -1;
  for (let i = start; i < live.length; i += 2) {
    const index = live[i], value = live[i + 1];
    if (!Number.isInteger(index) || Object.is(index, -0) || index <= last || index >= count ||
        !Number.isFinite(value) || Object.is(value, 0) || Math.abs(value) > 3)
      throw new Error('Invalid sparse temporal pollen.');
    if (weights) weights[index] = value;
    last = index;
  }
  return weights;
}

function pack(nd, template, rows, field) {
  const size = template.innate?.length ?? policySize(template);
  const links = field === 'theta' ? nd.temporal?.weights : null;
  if (field === 'theta' && (links?.length ?? 0) !== temporalCapacity(template))
    throw new Error('Inconsistent temporal pollen dimensions.');
  const suffix = links ? encodedLength(links) : 0;
  const values = new Float64Array(size + suffix);
  let offset = 0;
  function put(row) {
    values.set(row, offset);
    offset += row.length;
  }
  for (const row of nd.weightsIH) put(row);
  put(nd.biasesH);
  for (const row of nd.weightsHH) put(row);
  for (const row of nd.weightsHO) put(row);
  put(nd.biasesO);
  // Preserve the original five-array prefix. Only the weights of local
  // tissue follow it, in the order specified by the template's origins.
  if (rows?.length) {
    const width = localWidth(template.hidden);
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i], weights = row?.[field];
      if (row?.origin !== template.origins?.[i] || weights?.length !== width)
        throw new Error('Inconsistent local policy row.');
      for (let j = 0; j < width; j++) {
        if (!Number.isFinite(weights[j])) throw new Error('Invalid local policy weight.');
        values[offset++] = weights[j];
      }
    }
  }
  if (offset !== size) throw new Error('Inconsistent neural dimensions.');
  if (suffix === links?.length) put(links);
  else if (suffix) {
    for (let j = 0; j < links.length; j++) {
      if (Object.is(links[j], 0)) continue;
      values[offset++] = j;
      values[offset++] = links[j];
    }
  }
  return values;
}

function sizeOf({ inputs, outputs, hidden, origins }) {
  return hidden * (inputs.length + 1 + hidden + outputs.length) + outputs.length +
    (origins?.length ?? 0) * localWidth(hidden);
}

export function snapshotPolicy(nd) {
  if (!nd?.weightsHH || !nd.innatePolicy || !nd.policyLayout) return null;
  const rows = nd.localMemory?.rows;
  if (nd.localMemory != null && (!Array.isArray(rows) || rows.length > maxRows))
    throw new Error('Invalid local policy rows.');
  // Waiting channels can arrive or be pruned without replacing the core.
  // A released grain must keep the exact dormant alleles it took away.
  const dormant = captureDormant(nd);
  let template = templates.get(nd.innatePolicy);
  if (!template || template.controllerOrigin !== nd.controllerOrigin ||
      !sameDormant(template.dormant, dormant) || !sameGene(template.temporal, nd.temporal?.gene)) {
    template = {
      inputs: nd.policyLayout.inputs.slice(),
      outputs: nd.policyLayout.outputs.slice(),
      hidden: nd.hiddenLayerSize,
    };
    if (nd.policyLayout.proofs) template.proofs = nd.policyLayout.proofs.slice();
    if (rows?.length) template.origins = rows.map(row => row?.origin);
    if (nd.temporal) template.temporal = checkedTemporalGene(nd.temporal.gene);
    if (nd.controllerOrigin !== undefined) template.controllerOrigin = nd.controllerOrigin;
    if (dormant !== undefined) template.dormant = dormant;
    template.innate = pack(nd.innatePolicy, template, rows, 'innate');
    templates.set(nd.innatePolicy, template);
  }
  return { template, live: pack(nd, template, rows, 'theta') };
}

// Expand views only when a grain makes contact. The child's ordinary
// inheritance path copies matching channels and attenuates learned changes.
export function unpackPolicy(snapshot) {
  if (!snapshot) return null;
  const { inputs, outputs, hidden, innate, origins, controllerOrigin, dormant } = snapshot.template;
  const gene = snapshot.template.temporal;
  if ((origins !== undefined || gene !== undefined || controllerOrigin !== undefined || dormant !== undefined) &&
      (policySize(snapshot.template) !== innate.length || (gene === undefined && snapshot.live.length !== innate.length)))
    throw new Error('Inconsistent pollen policy dimensions.');
  function arrays(values) {
    let cursor = 0;
    const take = n => {
      const start = cursor;
      cursor += n;
      return values.subarray(start, cursor);
    };
    return {
      weightsIH: Array.from({ length: hidden }, () => take(inputs.length)),
      biasesH: take(hidden),
      weightsHH: Array.from({ length: hidden }, () => take(hidden)),
      weightsHO: Array.from({ length: outputs.length }, () => take(hidden)),
      biasesO: take(outputs.length),
    };
  }
  const policy = {
    policyLayout: { inputs, outputs },
    innatePolicy: arrays(innate),
    ...arrays(snapshot.live),
  };
  if (snapshot.template.proofs) policy.policyLayout.proofs = snapshot.template.proofs.slice();
  if (controllerOrigin !== undefined) policy.controllerOrigin = controllerOrigin;
  if (dormant !== undefined) {
    if (!dormant.values) throw new Error('Missing dormant pollen weights.');
    policy.dormantExport = dormant;
  }
  if (origins?.length) {
    const width = localWidth(hidden);
    let cursor = innate.length - origins.length * width;
    policy.localMemory = {
      rows: origins.map(origin => {
        const start = cursor;
        cursor += width;
        return { origin, theta: snapshot.live.subarray(start, cursor), innate: innate.subarray(start, cursor) };
      }),
    };
  }
  if (gene !== undefined) policy.temporal = {
    gene: checkedTemporalGene(gene), weights: temporalSuffix(snapshot.template, snapshot.live, true),
  };
  return policy;
}

// Exact shared innate prefix, including local rows. The live-only temporal
// suffix is bounded by the same total policy allocation ceiling.
export function policySize(layout) {
  const valid = a => Array.isArray(a) && a.length <= 16384 && a.every(x => typeof x === 'string');
  if (!validProofs(layout?.proofs)) throw new Error('Invalid pollen material identity.');
  const origins = layout?.origins;
  if (origins !== undefined) {
    if (!Array.isArray(origins) || origins.length > maxRows) throw new Error('Invalid pollen policy origins.');
    const seen = new Set();
    for (const origin of origins) {
      if (typeof origin !== 'string' || !origin.length || origin.length > 256 || seen.has(origin))
        throw new Error('Invalid pollen policy origin.');
      seen.add(origin);
    }
  }
  if (!Number.isSafeInteger(layout?.hidden) || layout.hidden < 1 || layout.hidden > 128 ||
      !valid(layout.inputs) || !valid(layout.outputs))
    throw new Error('Invalid pollen policy layout.');
  const { controllerOrigin, dormant } = layout;
  if (controllerOrigin !== undefined && !validControllerOrigin(controllerOrigin))
    throw new Error('Invalid pollen controller origin.');
  if (dormant !== undefined) {
    if (!controllerOrigin || dormant?.origin !== controllerOrigin || dormant.width !== layout.hidden)
      throw new Error('Inconsistent dormant pollen controller.');
    dormantSize(dormant);
    for (const key of ['inputs', 'outputs']) {
      const active = new Set(layout[key]);
      if (dormant[key].some(name => active.has(name))) throw new Error('Active channel in dormant pollen.');
    }
  }
  const prefix = sizeOf(layout), suffix = linkCount(layout);
  if (prefix + suffix > maxValues) throw new Error('Invalid pollen policy layout.');
  if (layout.temporal !== undefined) widths.set(layout, suffix);
  return prefix;
}

// A restored parent can emit another grain with a newly allocated but
// identical template. Use value equality within that donor so continuing
// across a save cannot change template IDs or the next file's bytes.
function sameTemplate(a, b) {
  const same = (x, y) => x === y || (x && y && x.length === y.length && x.every((value, i) => Object.is(value, y[i])));
  return a.hidden === b.hidden && a.controllerOrigin === b.controllerOrigin && sameDormant(a.dormant, b.dormant) &&
    same(a.inputs, b.inputs) && same(a.outputs, b.outputs) &&
    same(a.proofs, b.proofs) && same(a.origins, b.origins) && sameGene(a.temporal, b.temporal) && same(a.innate, b.innate);
}

export function policyTable(motes) {
  const rows = [], ids = new Map(), donors = new Map();
  for (const m of motes) {
    const source = m.policy?.template;
    if (!source || ids.has(source)) continue;
    const id = donorState(m.donor).record.id;
    let group = donors.get(id);
    if (!group) donors.set(id, group = []);
    let slot = group.find(i => sameTemplate(rows[i], source));
    if (slot === undefined) {
      slot = rows.push(source) - 1;
      group.push(slot);
    }
    ids.set(source, slot);
  }
  return { rows, ids };
}
