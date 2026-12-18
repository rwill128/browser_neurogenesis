// An ordinary profile has every unordered pair of the ten cell types.
// Keep just the 55 numbers in that order until a caller needs to edit
// them. Each profile owns its weights, including after a birth or load.
const field = 'anchorEdgeNodePairWeights';
const data = new WeakMap();
const order = [];
for (let a = 0; a < 10; a++) for (let b = a; b < 10; b++) order.push({ nodeTypeA: a, nodeTypeB: b });

function expand(values) {
  const out = new Array(order.length);
  for (let i = 0; i < order.length; i++) {
    const { nodeTypeA, nodeTypeB } = order[i];
    out[i] = { nodeTypeA, nodeTypeB, weight: values[i] };
  }
  return out;
}

const firstAccess = {
  configurable: true,
  enumerable: true,
  get() {
    const values = data.get(this);
    if (!values) return Object.getPrototypeOf(this)?.[field];
    if (values.exposed) return values.rows;
    const rows = expand(values);
    // A shallow freeze still permits reading and editing the nested list.
    if (Object.getOwnPropertyDescriptor(this, field).configurable) firstAccess.set.call(this, rows);
    else data.set(this, { exposed: true, rows });
    return rows;
  },
  set(value) {
    if (Object.getOwnPropertyDescriptor(this, field)?.configurable === false && !Object.isFrozen(this)) {
      data.set(this, { exposed: true, rows: value });
      return;
    }
    Object.defineProperty(this, field, { configurable: true, enumerable: true, writable: true, value });
    data.delete(this);
  },
};

function packed(profile) {
  const values = data.get(profile);
  if (values && !values.exposed && Object.getOwnPropertyDescriptor(profile, field)?.get === firstAccess.get)
    return values;
}

// Only the weights are private to each profile. The codec can walk the
// canonical order directly without allocating a list and 55 temporary rows.
export function writePackedPairs(profile, write, depth) {
  const values = packed(profile);
  if (!values) return false;
  write(order, values, depth);
  return true;
}

// An ordinary read exposes one persistent mutable list. Internal copies
// leave the original profile compact and respect public edits.
export function growthPairs(profile) {
  const values = packed(profile);
  return values ? expand(values) : profile[field];
}

export function copyProfile(profile) {
  if (!data.has(profile)) return { ...profile };
  const keys = Reflect.ownKeys(profile).filter((k) => Object.prototype.propertyIsEnumerable.call(profile, k));
  return Object.fromEntries(keys.map((k) => [k, k === field ? growthPairs(profile) : profile[k]]));
}

function pack(profile, shared) {
  if (
    !profile ||
    Object.getPrototypeOf(profile) !== Object.prototype ||
    data.has(profile) ||
    shared?.has(profile)
  )
    return profile;
  const entries = profile[field];
  if (!Array.isArray(entries) || entries.length !== order.length || shared?.has(entries)) return profile;
  const values = new Array(order.length);
  for (let k = 0; k < order.length; k++) {
    const { nodeTypeA: a, nodeTypeB: b } = order[k];
    const e = entries[k];
    if (
      !e ||
      !Object.is(e.nodeTypeA, a) ||
      !Object.is(e.nodeTypeB, b) ||
      !Number.isFinite(e.weight) ||
      shared?.has(e)
    )
      return profile;
    // New bodies just created these records in _sanitizeGrowthGenome.
    // Archives can also contain extensions, aliases and custom schemas.
    if (shared) {
      const keys = Object.keys(e);
      if (
        Object.getPrototypeOf(e) !== Object.prototype ||
        e.__growthGenomeSanitized ||
        keys.length !== 3 ||
        keys[0] !== 'nodeTypeA' ||
        keys[1] !== 'nodeTypeB' ||
        keys[2] !== 'weight'
      )
        return profile;
    }
    values[k] = e.weight;
  }
  // Defining the accessor in its original slot keeps profiles fast in V8.
  // Never replace an object targeted by a saved reference.
  const out = {};
  for (const k of Object.keys(profile)) {
    if (k === field) Object.defineProperty(out, field, firstAccess);
    else out[k] = profile[k];
  }
  const flag = Object.getOwnPropertyDescriptor(profile, '__growthGenomeSanitized');
  if (flag) Object.defineProperty(out, '__growthGenomeSanitized', flag);
  data.set(out, values);
  return out;
}

export function compactGrowth(genome, shared) {
  if (!genome?.__growthGenomeSanitized) return genome;
  if (Array.isArray(genome.growthStages))
    for (const s of genome.growthStages) if (s?.profile) s.profile = pack(s.profile, shared);
  return pack(genome, shared);
}
