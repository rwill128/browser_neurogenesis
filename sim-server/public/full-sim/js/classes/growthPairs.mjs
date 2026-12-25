import { FOOT_RULES } from '../engine/land.mjs';
import { NodeType } from './constants.js';

// Both growth and functional mutation draw from this pool. Do not let
// additions to the role enum alter the probabilities or old random stream.
const FEET = 1, NO_EYES = 2, NO_NEURONS = 4, NO_DYES = 8, NO_FIELDS = 16;
const pools = Array.from({length:32}, (_, flags) => {
  const types = [];
  for (let i = 0; i <= NodeType.REPULSOR; i++) {
    if (i === NodeType.EYE && (flags & NO_EYES)) continue;
    if (i === NodeType.NEURON && (flags & NO_NEURONS)) continue;
    if (i === NodeType.EMITTER && (flags & NO_DYES)) continue;
    if ((i === NodeType.ATTRACTOR || i === NodeType.REPULSOR) && (flags & NO_FIELDS)) continue;
    types.push(i);
  }
  if (flags & FEET) types.push(NodeType.FOOT);
  return Object.freeze(types);
});
export function growthNodeTypes(config) {
  let flags = config.DRY_LAND && config.EVOLUTION_RULES >= FOOT_RULES ? FEET : 0;
  if (config.SPAWN_EYES === false) flags |= NO_EYES;
  if (config.SPAWN_NEURONS === false) flags |= NO_NEURONS;
  if (config.DYES_ENABLED === false) flags |= NO_DYES;
  if (config.FIELD_ORGANS_ENABLED === false) flags |= NO_FIELDS;
  return pools[flags];
}

// Keep one number per unordered pair. Infer the schema from the profile
// itself, since detached seeds or saved bodies can outlive their world.
const field = 'anchorEdgeNodePairWeights';
const data = new WeakMap();
const orders = pools.map(pool => {
  const pairs = [];
  for (const a of pool) for (const b of pool) if (a <= b) pairs.push({ nodeTypeA: a, nodeTypeB: b });
  return pairs;
});

// Removing different organs can leave the same length and final role.
// The first group of pairs lists every available role as its second endpoint.
function pairOrder(entries) {
  for (let i = 0; i < orders.length; i++) {
    if (orders[i].length !== entries.length) continue;
    const pool = pools[i];
    let k = 0;
    while (k < pool.length && entries[k]?.nodeTypeB === pool[k]) k++;
    if (k === pool.length) return orders[i];
  }
}

function expand({ order, values }) {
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
    const record = data.get(this);
    if (!record) return Object.getPrototypeOf(this)?.[field];
    if (record.exposed) return record.rows;
    const rows = expand(record);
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
  const record = data.get(profile);
  if (record && !record.exposed && Object.getOwnPropertyDescriptor(profile, field)?.get === firstAccess.get)
    return record;
}

// Only the weights are private to each profile. The codec can walk the
// canonical order directly without allocating temporary rows.
export function writePackedPairs(profile, write, depth) {
  const record = packed(profile);
  if (!record) return false;
  write(record.order, record.values, depth);
  return true;
}

// An ordinary read exposes one persistent mutable list. Internal copies
// leave the original profile compact and respect public edits.
export function growthPairs(profile) {
  const record = packed(profile);
  return record ? expand(record) : profile[field];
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
  if (!Array.isArray(entries) || shared?.has(entries)) return profile;
  const order = pairOrder(entries);
  if (!order) return profile;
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
  data.set(out, {order, values});
  return out;
}

export function compactGrowth(genome, shared) {
  if (!genome?.__growthGenomeSanitized) return genome;
  if (Array.isArray(genome.growthStages))
    for (const s of genome.growthStages) if (s?.profile) s.profile = pack(s.profile, shared);
  return pack(genome, shared);
}
