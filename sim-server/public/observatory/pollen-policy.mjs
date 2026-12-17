// A pollen grain can outlive its parent. Capture the five trainable arrays
// at release, never references to the body, its rewards, actions or memory.
// Grains emitted from the same neural topology share the immutable innate
// copy and the channel names. Only learned values are different per release.
const templates = new WeakMap();

function pack(nd, size) {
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
  if (offset !== size) throw new Error('Inconsistent neural dimensions.');
  return values;
}

function sizeOf({ inputs, outputs, hidden }) {
  return hidden * (inputs.length + 1 + hidden + outputs.length) + outputs.length;
}

export function snapshotPolicy(nd) {
  if (!nd?.weightsHH || !nd.innatePolicy || !nd.policyLayout) return null;
  let template = templates.get(nd.innatePolicy);
  if (!template) {
    template = {
      inputs: nd.policyLayout.inputs.slice(),
      outputs: nd.policyLayout.outputs.slice(),
      hidden: nd.hiddenLayerSize,
    };
    template.innate = pack(nd.innatePolicy, sizeOf(template));
    templates.set(nd.innatePolicy, template);
  }
  return { template, live: pack(nd, template.innate.length) };
}

// Expand views only when a grain makes contact. The child's ordinary
// inheritance path copies matching channels and attenuates learned changes.
export function unpackPolicy(snapshot) {
  if (!snapshot) return null;
  const { inputs, outputs, hidden, innate } = snapshot.template;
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
  return {
    policyLayout: { inputs, outputs },
    innatePolicy: arrays(innate),
    ...arrays(snapshot.live),
  };
}

export function policySize(layout) {
  const valid = a => Array.isArray(a) && a.length <= 16384 && a.every(x => typeof x === 'string');
  if (!Number.isSafeInteger(layout?.hidden) || layout.hidden < 1 || layout.hidden > 128 ||
      !valid(layout.inputs) || !valid(layout.outputs) || sizeOf(layout) > 1000000)
    throw new Error('Invalid pollen policy layout.');
  return sizeOf(layout);
}

// A restored parent can emit another grain with a newly allocated but
// identical template. Use value equality within that donor so continuing
// across a save cannot change template IDs or the next file's bytes.
function sameTemplate(a, b) {
  const same = (x, y) => x.length === y.length && x.every((value, i) => Object.is(value, y[i]));
  return a.hidden === b.hidden && same(a.inputs, b.inputs) && same(a.outputs, b.outputs) &&
    same(a.innate, b.innate);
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
