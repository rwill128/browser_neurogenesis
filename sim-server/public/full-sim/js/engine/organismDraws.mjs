import { philox4x32 } from './counterRandom.mjs';
import { discardGaussianSpare } from './rngState.mjs';

const WORD = 2 ** 32;

// One reusable source per synchronous phase of a basin. Resetting an address
// also discards a pending Box-Muller half from the preceding event. Do not
// retain the returned draw function across two addresses of the same phase.
function sequence(seed, phase) {
  const words = new Uint32Array(4);
  let id,
    tick,
    offset = 0;
  function draw() {
    if (!(offset & 3)) {
      // ID and tick each use 53 bits. Reserve the top bit of the ID for
      // this family (distinct from motor, particle, brush and pollen draws).
      // The other 21 free bits hold a block number. Higher bits continue
      // in the key under the two phase bits. No per-event buffer or cap.
      const block = offset >>> 2;
      philox4x32(
        id | 0,
        (id / WORD) | 0 | 0x80000000 | ((block & 1023) << 21),
        tick | 0,
        (tick / WORD) | 0 | ((block >>> 10) << 21),
        seed | 0,
        phase | Math.floor(offset / 2 ** 23),
        words,
      );
    }
    return words[offset++ & 3] / WORD;
  }
  return (bodyId, step) => {
    if (offset) discardGaussianSpare(draw);
    id = bodyId;
    tick = step;
    offset = 0;
    return draw;
  };
}

export function organismDraws(seed) {
  return {
    update: sequence(seed, 0),
    reproduce: sequence(seed, 0x40000000),
    fertilize: sequence(seed, 0x80000000),
    recycle: sequence(seed, 0xc0000000),
  };
}
