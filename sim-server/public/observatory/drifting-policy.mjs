// Drifting policies can outlive their origin. Their template is detached and
// immutable. Store the exact Float64 at every nonmatching position, never a
// rounded difference. A temporal suffix already has its own compact layout.
const patches = new WeakMap();

// Existing callers may inspect or mutate .live. The first explicit request
// gives that grain a private mutable dense copy. Saves borrow an expansion
// instead, so checkpointing does not force every grain to stay expanded.
const onDemand = {
  configurable: true,
  enumerable: true,
  get() {
    const values = releaseValues(this);
    this.live = values;
    return values;
  },
  set(value) {
    Object.defineProperty(this, 'live', { value, enumerable: true, writable: true, configurable: true });
    patches.delete(this);
  },
};

export function compactRelease(policy) {
  const { template, live } = policy;
  const base = template.innate,
    n = base.length,
    words = Math.ceil(n / 64);
  let same = 0;
  for (let i = 0; i < n; i++) if (Object.is(base[i], live[i])) same++;
  if (same - words < 128) return policy; // Avoid bookkeeping to save less than 1 KiB.
  const data = new Float64Array(live.length - same + words);
  const bits = new Uint8Array(data.buffer, 0, words * 8);
  let cursor = words;
  for (let i = 0; i < n; i++) {
    if (Object.is(base[i], live[i])) continue;
    bits[i >> 3] |= 1 << (i & 7);
    data[cursor++] = live[i];
  }
  data.set(live.subarray(n), cursor);
  const held = { template };
  patches.set(held, { data, length: live.length });
  return Object.defineProperty(held, 'live', onDemand);
}

export function releaseLength(policy) {
  return patches.get(policy)?.length ?? policy.live.length;
}

export function releaseValues(policy, reusable) {
  const patch = patches.get(policy);
  if (!patch) return policy.live;
  const { data, length } = patch;
  const base = policy.template.innate,
    n = base.length;
  let cursor = Math.ceil(n / 64);
  const bits = new Uint8Array(data.buffer, 0, cursor * 8);
  // Only the sequential checkpoint writer can borrow one transient row.
  let live = reusable?.live;
  if (!live || live.length < length) {
    live = new Float64Array(length);
    if (reusable) reusable.live = live;
  } else live = live.subarray(0, length);
  for (let i = 0; i < n; i++) live[i] = bits[i >> 3] & (1 << (i & 7)) ? data[cursor++] : base[i];
  live.set(data.subarray(cursor), n);
  return live;
}
