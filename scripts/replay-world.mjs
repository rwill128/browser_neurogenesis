// Whole-world controls shared by the offline behavior experiments.
import { createHash } from 'node:crypto';
import { checkpointBlocks } from '../sim-server/public/observatory/checkpoints.mjs';

// Compare the actual simulation, including water, hidden state and neighbors.
// Optionally keep a private copy of the same blocks to start a short replay.
export async function digest(w, blocks) {
  const h = createHash('sha256');
  for await (const block of checkpointBlocks(w)) {
    h.update(block);
    if (blocks) blocks.push(block.slice());
  }
  return h.digest('hex');
}

// A native run must finish the readback before another sensory sample.
// Keep the requested solver throughout, even if the runtime loses the GPU.
export async function advance(w, gpu) {
  w.step();
  if (gpu) {
    await w.fluid.settled();
    if (!w.fluid.solver) throw w.fluid.failure ?? new Error('Lost WebGPU device');
  }
}
