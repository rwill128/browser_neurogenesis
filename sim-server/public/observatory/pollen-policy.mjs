import { localWidth } from '../full-sim/js/classes/localMemory.mjs';

// A pollen grain can outlive its parent. Capture trainable parameters
// at release, never references to the body, its rewards, actions or memory.
// Grains emitted from the same neural topology share the immutable innate
// copy and the channel names. Only learned values are different per release.
const templates = new WeakMap();
const maxRows = 512;

function pack(nd, template, rows, field) {
  const size = template.innate?.length ?? policySize(template);
  const values = new Float64Array(size);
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
  let template = templates.get(nd.innatePolicy);
  if (!template) {
    template = {
      inputs: nd.policyLayout.inputs.slice(),
      outputs: nd.policyLayout.outputs.slice(),
      hidden: nd.hiddenLayerSize,
    };
    if (rows?.length) template.origins = rows.map(row => row?.origin);
    template.innate = pack(nd.innatePolicy, template, rows, 'innate');
    templates.set(nd.innatePolicy, template);
  }
  return { template, live: pack(nd, template, rows, 'theta') };
}

// Expand views only when a grain makes contact. The child's ordinary
// inheritance path copies matching channels and attenuates learned changes.
export function unpackPolicy(snapshot) {
  if (!snapshot) return null;
  const { inputs, outputs, hidden, innate, origins } = snapshot.template;
  if (origins !== undefined && (policySize(snapshot.template) !== innate.length || snapshot.live.length !== innate.length))
    throw new Error('Inconsistent local policy dimensions.');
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
  return policy;
}

export function policySize(layout) {
  const valid = a => Array.isArray(a) && a.length <= 16384 && a.every(x => typeof x === 'string');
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
      !valid(layout.inputs) || !valid(layout.outputs) || sizeOf(layout) > 1000000)
    throw new Error('Invalid pollen policy layout.');
  return sizeOf(layout);
}

// A restored parent can emit another grain with a newly allocated but
// identical template. Use value equality within that donor so continuing
// across a save cannot change template IDs or the next file's bytes.
function sameTemplate(a, b) {
  const same = (x, y) => x === y || (x && y && x.length === y.length && x.every((value, i) => Object.is(value, y[i])));
  return a.hidden === b.hidden && same(a.inputs, b.inputs) && same(a.outputs, b.outputs) &&
    same(a.origins, b.origins) && same(a.innate, b.innate);
}

export function policyTable(motes) {
  const rows = [], ids = new Map(), donors = new Map();
  for (const m of motes) {
    const source = m.policy?.template;
    if (!source || ids.has(source)) continue;
    const id = m.donor.record.id;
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
