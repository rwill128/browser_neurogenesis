import { createPerlinNoise } from '../full-sim/js/engine/environmentFields.js';
import { mulberry32 } from '../full-sim/js/engine/random.mjs';
import { philox4x32 } from '../full-sim/js/engine/counterRandom.mjs';

export const FOOD_LIGHT_RULES = 103;
// Allow a local peak above the historical rate without changing particle
// size, lifetime or yield. Most proposals fall outside a productive patch.
export const PROPOSALS = 2;

function smooth(x) {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

// Two independent, continuous fields. Physical wavelengths stay the same as
// the ocean grows. Neither field knows about shelf IDs, diets or residents.
function patches(seed, width, height, length) {
  const { periodic } = createPerlinNoise(mulberry32(seed));
  const broad = periodic(width, height, 1 / length, 7.73, 19.56);
  const local = periodic(width, height, 1 / (length * 0.37), 13.25, 3.38);
  return (x, y) => broad(x, y) + 0.33 * local(x, y);
}

// Suspended material dims part of a bank without lowering the bed or
// increasing metabolic costs. Cache one byte per cell, rebuilt on restore.
// The clear-water reference plane and moving ridge targets stay unchanged.
export function transmissionField(seed, fluid) {
  const { size: n, scaleX, scaleY } = fluid;
  const clarity = patches(seed ^ 0xd1a6c9a5, n * scaleX, n * scaleY, 780);
  const field = new Uint8Array(n * n);
  for (let j = 0, i = 0; j < n; j++) {
    const y = (j + 0.5) * scaleY;
    for (let k = 0; k < n; k++) {
      const w = clarity((k + 0.5) * scaleX, y);
      field[i++] = Math.round(5 + 250 * smooth(0.9 + 3.4 * w));
    }
  }
  return field;
}

// An external supply of drifting food enters in patches. Remain sparse
// offshore. Rising and falling ridges change nutrient and depth support,
// independently of the local transmission of sunlight.
export function planktonFlux(seed, fluid, depth, nutrients) {
  const { size: n, scaleX, scaleY } = fluid;
  const source = patches(seed ^ 0xa7349f0b, n * scaleX, n * scaleY, 660);
  return (x, y) => {
    const i = fluid.IX(Math.floor(x / scaleX), Math.floor(y / scaleY));
    const shelf = smooth((0.82 - depth[i]) / 0.35) * smooth((nutrients[i] - 0.22) / 0.98);
    if (!shelf) return 0;
    return shelf * (0.012 + 0.988 * smooth(0.48 + 3.8 * source(x, y)));
  };
}

// Give every proposal a position, acceptance draw and four constructor
// draws. A rejection in one bay cannot relocate the next particle elsewhere.
// Slots restart at each full tick, so there is no partial cursor to save.
export function particleDraws(seed) {
  const words = new Uint32Array(8);
  const tail = words.subarray(4);
  let tick = 0, slot = 0, k = 0;
  function draw() {
    if (k === words.length) throw new RangeError('Ambient particle draw budget exhausted');
    return words[k++] / 4294967296;
  }
  function next() {
    const high = Math.floor(tick / 4294967296);
    philox4x32(tick, high, slot, 0, seed, 0x504c4e4b, words);
    philox4x32(tick, high, slot++, 1, seed, 0x504c4e4b, tail);
    k = 0;
    return draw;
  }
  return { next, start(t) { tick = t; slot = 0; } };
}

// Initial animals, rocks and reserves historically followed the particle
// draws on the world stream. Keep those exact starts across the transition.
export function advanceInitialStock(rng, width, height, count, legacySource) {
  for (let i = 0; i < count; i++) {
    if (legacySource(rng() * width, rng() * height, rng)) {
      for (let k = 0; k < 4; k++) rng();
    }
  }
}
