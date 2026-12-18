import { philox4x32 } from '../full-sim/js/engine/counterRandom.mjs';

const WORD = 4294967296;

// A donor has at most one release opportunity per physical tick. Use the
// high bits above the 53-bit step to separate the two blocks from one
// another and from motor exploration. The seed can legitimately be zero.
// The synchronous caller finishes a release before considering the next
// organism. Reuse four words per world, never a cursor between donors.
export function pollenDraws(seed) {
  const words = new Uint32Array(4);
  let id, tick, i;
  function fill(block) {
    philox4x32(id | 0, (id / WORD) | 0, tick | 0, (tick / WORD) | 0 | block, seed | 0, 0x504f4c4c, words);
  }
  function next() {
    if (i === 4) fill(0xc0000000);
    if (i >= 8) throw new RangeError('Too many draws in one pollen release.');
    return words[i++ & 3] / WORD;
  }
  return (donor, step) => {
    id = donor;
    tick = step;
    i = 0;
    fill(0x80000000);
    return next;
  };
}
