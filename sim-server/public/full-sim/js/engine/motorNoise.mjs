import { philox4x32 } from './counterRandom.mjs';

const WORD = 4294967296;
const cache = new WeakMap();
// A controller layout is replaced on admission and at every remodel.
// Hash the stable physical port name, not the current index or UI label.
// Resolve even deliberately repeated names to separate motor streams.
export function motorKeys(outputs) {
  let keys = cache.get(outputs);
  if (keys) return keys;
  keys = new Uint32Array(outputs.length / 2);
  const used = new Set();
  for (let row = 0; row < keys.length; row++) {
    const name = outputs[2 * row];
    let tag = 2166136261;
    for (let i = 0; i < name.length; i++) tag = Math.imul(tag ^ name.charCodeAt(i), 16777619);
    keys[row] = tag;
    used.add(keys[row]);
  }
  if (used.size < keys.length) {
    // Collision resolution must give the same channel priority even if
    // an unrelated removal or remodel changes the order of the rows.
    const order = Array.from(keys.keys()).sort((a, b) => {
      const x = outputs[2 * a],
        y = outputs[2 * b];
      return x < y ? -1 : x > y ? 1 : a - b;
    });
    used.clear();
    for (const row of order) {
      while (used.has(keys[row])) keys[row] = (keys[row] + 0x9e3779b9) >>> 0;
      used.add(keys[row]);
    }
  }
  cache.set(outputs, keys);
  return keys;
}

const words = new Uint32Array(4);
export function motorNoise(seed, id, age, key) {
  // Use both limbs of safe integer IDs and age. The world generator
  // accepts a 32-bit seed, including when a larger integer was supplied.
  philox4x32(id | 0, (id / WORD) | 0, age | 0, (age / WORD) | 0, seed | 0, key | 0, words);
  const u = (words[0] + 0.5) / WORD,
    v = (words[1] + 0.5) / WORD;
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
