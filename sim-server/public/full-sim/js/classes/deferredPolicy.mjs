import { inheritedMaterial, matchesMaterial } from '../engine/materialIdentity.mjs';
import { trimDormantProofs } from './pruneDeferred.mjs';
import { temporalColumns } from './temporal.mjs';
import { productCount, productNames, productPlan, sameProduct } from './sensoryProducts.mjs';

// Intersect the actual donor program and material with this embryo. A
// crossed seed can inherit a growth program and scaffold from different animals.
export function inheritedSites(body, layout) {
  const sites = new Set(
    body.growthGenome?.growthProgram?.flatMap((op) => (op.site?.id ? [op.site.id] : [])) ?? [],
  );
  const anchors = new Set(body.blueprintPoints?.map((p) => p.policyLocus));
  if (!sites.size || !anchors.size) return null;
  return (key) => {
    if (!key.includes('dev/') || key.includes('grown/')) return false;
    key = inheritedMaterial(key, layout);
    const refs = key.match(/site-\d+-\d+/g);
    const materials = key.match(/locus\/\d+\/\d+/g);
    return (
      refs?.length > 0 &&
      refs.every((v) => sites.has(v)) &&
      materials?.length > 0 &&
      materials.every((v) => anchors.has(v))
    );
  };
}
function unique(list) {
  const m = new Map();
  for (let i = 0; i < list.length; i++) m.set(list[i], m.has(list[i]) ? -1 : i);
  return m;
}
export function paired(keys, i) {
  const a = keys[i & ~1],
    b = keys[i | 1];
  if (!a || !b) return false;
  const j = a.lastIndexOf('/') + 1,
    u = a.slice(j),
    v = b.slice(j);
  if (a.slice(0, j) !== b.slice(0, b.lastIndexOf('/') + 1)) return false;
  return u === 'mean' ? v === 'scale' : Number.isInteger(+u) && +u % 2 === 0 && +v === +u + 1;
}

// An unexpressed connection may have one dormant endpoint, or two that
// appear in either order. Retain only nonzero inherited changes. The two
// dictionaries avoid repeating long developmental names for every link.
function storeTemporal(source, child, pending, rate, matched) {
  const donor = source.temporal, recipient = child.temporal;
  if (!donor?.weights?.length || !recipient) return;
  const direct = recipient.gene.keepDirect ?? rate;
  const mixed = recipient.gene.keepMixed ?? rate;
  if (!direct && !mixed) return;
  const layout = source.policyLayout, { inputs, outputs } = layout;
  const slots = temporalColumns(layout, donor.gene);
  const products = productCount(donor.gene, slots.length);
  if (2 * donor.weights.length !== (slots.length + products) * outputs.length) return;
  const expressed = new Set(temporalColumns(layout, recipient.gene));
  const sensors = unique(inputs), motors = unique(outputs);
  const live = unique(child.policyLayout.inputs), actions = unique(child.policyLayout.outputs);
  const active = new Set(recipient.slots);
  // At a late first expression, a live endpoint may itself be grown
  // tissue. Reuse the core's verified material matches for that end of
  // the link. Only the still missing end was checked by inheritedSites.
  const selected = slots.map(i => {
    const key = inputs[i], at = live.get(key);
    return expressed.has(i) && sensors.get(key) === i &&
      (pending.inputs.has(key) || (active.has(at) && (!matched || matched.inputs[at] === i)));
  });
  const ids = new Map(), saved = { inputs: [], outputs: [], links: [] };
  function slot(key) {
    if (!ids.has(key)) ids.set(key, saved.inputs.push(key) - 1);
    return ids.get(key);
  }
  // An acquired product belongs to its complete, ordered set of receptors
  // and wiring allele. Don't pass it to a different subset in the child.
  const plan = products && donor.gene.mix === recipient.gene.mix
    ? donor.products ?? productPlan(layout, slots, donor.gene) : [];
  const groups = plan.map(([id, ...cols]) => {
    if (cols.some(j => !selected[Math.abs(j) - 1])) return null;
    const keys = cols.map(j => inputs[slots[Math.abs(j) - 1]]);
    return { id, keys, waiting: keys.some(k => pending.inputs.has(k)) };
  });
  for (let m = 0; m < outputs.length; m += 2) {
    const mean = outputs[m], scale = outputs[m + 1], at = actions.get(mean);
    const delayed = pending.outputs.has(mean) && pending.outputs.has(scale);
    if (!paired(outputs, m) || motors.get(mean) !== m || motors.get(scale) !== m + 1 ||
        (!delayed && (!(at >= 0) || at % 2 || actions.get(scale) !== at + 1))) continue;
    if (!delayed && matched && (matched.outputs[at] !== m || matched.outputs[at + 1] !== m + 1)) continue;
    let row;
    for (let j = 0; j < slots.length; j++) {
      const key = inputs[slots[j]];
      if (!selected[j] || !(delayed || pending.inputs.has(key))) continue;
      const weight = donor.weights[m / 2 * slots.length + j] * direct;
      if (!weight || !Number.isFinite(weight) || Math.abs(weight) > 3) continue;
      if (row == null) row = saved.outputs.push(mean, scale) - 2;
      saved.links.push(row, slot(key), weight);
    }
    for (let j = 0; j < groups.length; j++) {
      const group = groups[j];
      if (!group || !(delayed || group.waiting)) continue;
      const weight = donor.weights[outputs.length / 2 * slots.length + m / 2 * products + j] * mixed;
      if (!weight || !Number.isFinite(weight) || Math.abs(weight) > 3) continue;
      if (row == null) row = saved.outputs.push(mean, scale) - 2;
      // Temporary negative ordinals until the direct dictionary is complete.
      group.index ??= -(saved.groups ??= []).push([group.id, ...group.keys.map(slot)]);
      saved.links.push(row, group.index, weight);
    }
  }
  if (saved.groups) for (let i = 1; i < saved.links.length; i += 3)
    if (saved.links[i] < 0) saved.links[i] = saved.inputs.length - 1 - saved.links[i];
  if (saved.links.length) pending.temporal = saved;
}

// Decode as ordinary arrays. Reject duplicate or broken edges, non-finite
// coefficients, and references outside the controller's actual/pending plan.
export function validPendingTemporal(nd) {
  const p = nd?.pendingGrowth;
  if (p?.temporal === undefined) return true;
  const t = p.temporal;
  const names = a => Array.isArray(a) && a.length <= 16384 && a.every(k => typeof k === 'string' && k.length);
  const labels = a => names(a) && new Set(a).size === a.length;
  if (!nd.temporal?.gene || !(p.inputs instanceof Map) || !(p.outputs instanceof Map) ||
      p.inputs.size > 16384 || p.outputs.size > 16384 ||
      !names(nd.policyLayout?.inputs) || !names(nd.policyLayout.outputs) ||
      !labels(t?.inputs) || !labels(t.outputs) || t.outputs.length % 2 ||
      Object.keys(t).length !== 3 + Number(t.groups !== undefined) ||
      !Array.isArray(t.links) || !t.links.length || t.links.length > 1_000_000 || t.links.length % 3) return false;
  const all = [...nd.policyLayout.inputs, ...p.inputs.keys()];
  if (!all.every(k => typeof k === 'string')) return false;
  const selected = new Set(Array.from(temporalColumns({ inputs: all }, nd.temporal.gene), i => all[i]));
  const inputs = unique(nd.policyLayout.inputs), outputs = unique(nd.policyLayout.outputs);
  // A saved endpoint is either live, eligible but dormant, or unusable.
  // Classify once per distinct label, even if a long name has many links.
  const active = 1, waiting = 2;
  const sensors = t.inputs.map(k => {
    if (!selected.has(k)) return 0;
    // A waiting receptor must belong to a future build. A nested dev/
    // in a support's ancestry does not make that support a future cell.
    if (p.inputs.has(k)) return !inputs.has(k) && /^(?:organ|image|pose|slip)\/dev\//.test(k) ? waiting : 0;
    return inputs.get(k) >= 0 ? active : 0;
  });
  if (t.groups !== undefined) {
    if (nd.temporal.gene.mix === undefined || !Array.isArray(t.groups) || !t.groups.length || t.groups.length > 8)
      return false;
    const seen = [];
    for (const group of t.groups) {
      if (!Array.isArray(group) || ![3, 6, 7].includes(group.length)) return false;
      const [id, ...cols] = group;
      if (!cols.every(j => Number.isInteger(j) && j >= 0 && j < t.inputs.length) ||
          new Set(cols).size !== cols.length ||
          seen.some(other => other.length !== group.length ||
            (id === -1 ? sameProduct(other, group) : other[0] === id))) return false;
      // Ranking a subset consisting of exactly its sources must give back
      // the same ordered row. Validate independently of later growth.
      const plan = productPlan(t, cols, nd.temporal.gene);
      const row = plan.find(r => r[0] === id);
      if (!row || !row.slice(1).every((j, i) => Math.abs(j) === i + 1)) return false;
      seen.push(group);
      sensors.push(cols.some(j => !sensors[j]) ? 0 : cols.some(j => sensors[j] === waiting) ? waiting : active);
    }
  }
  const motors = new Uint8Array(t.outputs.length);
  for (let i = 0; i < motors.length; i += 2) {
    const a = t.outputs[i], b = t.outputs[i + 1], j = outputs.get(a);
    if (!paired(t.outputs, i)) return false;
    if (p.outputs.has(a) || p.outputs.has(b)) {
      if (p.outputs.has(a) && p.outputs.has(b) && !outputs.has(a) && !outputs.has(b) && a.includes('dev/'))
        motors[i] = waiting;
    } else if (j >= 0 && j % 2 === 0 && outputs.get(b) === j + 1) motors[i] = active;
  }
  // Rows are emitted in donor order. The surviving subset stays ordered.
  const lastRow = new Uint16Array(sensors.length);
  let prior = -1;
  for (let i = 0; i < t.links.length; i += 3) {
    const row = t.links[i], col = t.links[i + 1], w = t.links[i + 2];
    if (!Number.isInteger(row) || row < prior || !motors[row] ||
        !Number.isInteger(col) || !sensors[col] || lastRow[col] === row + 1 ||
        (motors[row] !== waiting && sensors[col] !== waiting) ||
        !Number.isFinite(w) || !w || Math.abs(w) > 3) return false;
    prior = row;
    lastRow[col] = row + 1;
  }
  return true;
}

function pendingProducts(nd, p, delivered, cols) {
  const { inputs, groups } = p.temporal;
  const { products, slots } = nd.temporal;
  const current = productNames(products ?? [], slots, nd.policyLayout);
  return groups.map(([id, ...indices]) => {
    const names = indices.map(j => inputs[j]);
    let waiting = false;
    for (const name of names) {
      if (cols.get(name) >= 0) {
        if (!matchesMaterial(nd, name)) return null;
      } else if (!cols.has(name) && p.inputs.has(name)) waiting = true;
      else return null;
    }
    if (waiting) return { waiting };
    const key = [id, ...names];
    const index = current.findIndex(row => sameProduct(row, key));
    return index < 0 ? null : { index, fresh: names.some(k => delivered.has(k)) };
  });
}

function applyTemporal(nd, p, delivered) {
  const circuit = nd.temporal, { inputs, outputs, links } = p.temporal;
  if (!circuit) {
    delete p.temporal;
    return 0;
  }
  const now = nd.policyLayout;
  const cols = unique(Array.from(circuit.slots, i => now.inputs[i])), motors = unique(now.outputs);
  const groups = p.temporal.groups && pendingProducts(nd, p, delivered, cols);
  let left = 0, changes = 0;
  for (let i = 0; i < links.length; i += 3) {
    const row = links[i], col = links[i + 1], value = links[i + 2];
    const input = inputs[col], a = outputs[row], b = outputs[row + 1];
    const group = col >= inputs.length ? groups?.[col - inputs.length] : undefined;
    if (!input && !group) continue;
    const j = group ? group.index : cols.get(input), m = motors.get(a);
    const sensor = j >= 0, motor = m >= 0 && m % 2 === 0 && motors.get(b) === m + 1;
    if ((!group && sensor && !matchesMaterial(nd, input)) || (motor && !matchesMaterial(nd, a))) continue;
    if (sensor && motor) {
      // A late expression can only fill a newly created connection.
      const at = group ? now.outputs.length / 2 * circuit.slots.length + m / 2 * circuit.products.length + j
        : m / 2 * circuit.slots.length + j;
      const fresh = group ? group.fresh : delivered.has(input);
      if ((fresh || (delivered.has(a) && delivered.has(b))) && circuit.weights[at] === 0) {
        circuit.weights[at] = value;
        // Its first expression can be many ticks after birth. Preserve the
        // received value only on this new channel, never reset other rows.
        if (circuit.received !== undefined && value)
          (circuit.received ??= new Float64Array(circuit.weights.length))[at] = value;
        changes++;
      }
    } else if ((sensor || group?.waiting || (!cols.has(input) && p.inputs.has(input))) &&
               (motor || (!motors.has(a) && !motors.has(b) && p.outputs.has(a) && p.outputs.has(b)))) {
      // Drop a lost or ambiguous counterpart instead of allowing its index
      // to be reused by an unrelated body part later.
      links[left++] = row;
      links[left++] = col;
      links[left++] = value;
    }
  }
  links.length = left;
  if (!left) delete p.temporal;
  return changes;
}

export function storeGrowthPolicy(source, nd, eligible, rate, matched = null) {
  const width = Math.min(source.biasesH.length, nd.biasesH.length);
  const pending = { width, inputs: new Map(), outputs: new Map() };
  for (const name of ['inputs', 'outputs']) {
    const before = new Set(nd.policyLayout[name]);
    const cols = unique(source.policyLayout[name]);
    for (const [k, j] of cols) {
      if (j < 0 || before.has(k) || !eligible(k)) continue;
      if (name === 'outputs') {
        const other = source.policyLayout.outputs[j ^ 1];
        if (
          !paired(source.policyLayout.outputs, j) ||
          cols.get(other) !== (j ^ 1) ||
          !eligible(other) ||
          before.has(other)
        )
          continue;
      }
      const values = [];
      function pair(live, base) {
        values.push(base, base + rate * (live - base));
      }
      if (name === 'inputs')
        for (let h = 0; h < width; h++) pair(source.weightsIH[h][j], source.innatePolicy.weightsIH[h][j]);
      else {
        for (let h = 0; h < width; h++) pair(source.weightsHO[j][h], source.innatePolicy.weightsHO[j][h]);
        pair(source.biasesO[j], source.innatePolicy.biasesO[j]);
      }
      if (values.every(Number.isFinite)) pending[name].set(k, values);
    }
  }
  if (pending.inputs.size || pending.outputs.size) storeTemporal(source, nd, pending, rate, matched);
  nd.pendingGrowth = pending;
  return pending;
}
export function applyGrowthPolicy(nd, old) {
  const count = applyRows(nd, old, nd.pendingGrowth, false);
  if (nd.dormantCore) applyRows(nd, old, nd.dormantCore, true);
  return count;
}

function applyRows(nd, old, pending, dormant) {
  if (!pending) return 0;
  if (!Number.isInteger(pending.width) || pending.width < 1 || pending.width > nd.biasesH.length ||
      (dormant && (pending.width !== nd.biasesH.length || pending.origin !== nd.controllerOrigin))) {
    if (dormant) delete nd.dormantCore;
    else delete nd.pendingGrowth;
    return 0;
  }
  const material = dormant ? { policyLayout: nd.policyLayout, pendingProofs: pending.proofs } : nd;
  const delivered = !dormant && pending.temporal ? new Set() : null;
  let n = 0,
    changed = 0,
    motorChanges = 0;
  for (const name of ['inputs', 'outputs']) {
    const before = new Set(old[name]),
      now = unique(nd.policyLayout[name]);
    const todo = [];
    const size = (dormant ? 1 : 2) * (pending.width + Number(name === 'outputs'));
    const valid = (values) =>
      Array.isArray(values) && values.length === size && values.every(Number.isFinite);
    for (const [k, values] of pending[name]) {
      const j = now.get(k);
      if (j == null || j < 0 || before.has(k) || !valid(values) || !matchesMaterial(material, k)) continue;
      if (name === 'outputs') {
        const other = nd.policyLayout.outputs[j ^ 1];
        if (
          !paired(nd.policyLayout.outputs, j) ||
          now.get(other) !== (j ^ 1) ||
          !valid(pending.outputs.get(other)) ||
          before.has(other)
        )
          continue;
      }
      todo.push([k, j, values]);
    }
    for (const [k, j, values] of todo) {
      let cursor = 0;
      function apply(dst, base, index) {
        base[index] = values[cursor++];
        dst[index] = dormant ? base[index] : values[cursor++];
        if (dst[index] !== base[index]) {
          changed++;
          if (name === 'outputs') motorChanges++;
        }
        n++;
      }
      if (name === 'inputs')
        for (let h = 0; h < pending.width; h++) apply(nd.weightsIH[h], nd.innatePolicy.weightsIH[h], j);
      else {
        for (let h = 0; h < pending.width; h++) apply(nd.weightsHO[j], nd.innatePolicy.weightsHO[j], h);
        apply(nd.biasesO, nd.innatePolicy.biasesO, j);
      }
      pending[name].delete(k);
      delivered?.add(k);
    }
  }
  if (dormant) {
    if (!pending.inputs.size && !pending.outputs.size) delete nd.dormantCore;
    else if (n) trimDormantProofs(pending);
    if (n) nd.dormantTransfers = (nd.dormantTransfers ?? 0) + n;
    return n;
  }
  if (delivered) {
    const extra = applyTemporal(nd, pending, delivered);
    n += extra;
    changed += extra;
    if (extra) nd.deferredTemporalChanges = (nd.deferredTemporalChanges ?? 0) + extra;
  }
  if (!pending.inputs.size && !pending.outputs.size) delete nd.pendingGrowth;
  if (n) {
    // Lifetime counters on this controller. An exact innate match alone is
    // no evidence that a learned change reached the developing organ.
    nd.deferredTransfers = (nd.deferredTransfers ?? 0) + n;
    nd.deferredChanges = (nd.deferredChanges ?? 0) + changed;
    nd.deferredMotorChanges = (nd.deferredMotorChanges ?? 0) + motorChanges;
  }
  return n;
}
