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
  // Separate birth channels keep a silent mutation from shifting the
  // unrelated draws. The upper eleven ID bits are unused by 53-bit IDs.
  // 0000 is reserved for motor noise, pollen, tools and particle walks,
  // 01xx for tracts, and 1xxx for the event sequence above.
  function birthChannel(channel) {
    const block = new Uint32Array(4);
    let index = 0;
    function next() {
      if (!(index & 3)) {
        philox4x32(
          id | 0, (id / WORD) | 0 | channel,
          tick | 0, (tick / WORD) | 0,
          seed | 0, phase | (index >>> 2), block,
        );
      }
      return block[index++ & 3] / WORD;
    }
    next.reset = () => { index = 0; };
    return next;
  }
  const birth = phase === 0x40000000 || phase === 0x80000000;
  if (birth) {
    draw.trace = birthChannel(0x02000000);
    draw.seedDiet = birthChannel(0x04000000);
    draw.tracePolarity = birthChannel(0x06000000);
    draw.seedTravel = birthChannel(0x08000000);
    draw.traceMemory = birthChannel(0x0a000000);
    draw.creditTime = birthChannel(0x0c000000);
    draw.anticipation = birthChannel(0x0e000000);
    draw.motorReadouts = birthChannel(0x10000000);
    draw.fringe = birthChannel(0x12000000);
    draw.mobilization = birthChannel(0x16000000);
    draw.surface = birthChannel(0x14000000);
    draw.membrane = birthChannel(0x1c000000);
    draw.coreInputs = birthChannel(0x18000000);
    draw.sensory = birthChannel(0x1a000000);
    draw.renewal = birthChannel(0x1e000000);
    draw.coatTarget = birthChannel(0x2b000000);
    draw.touchBias = birthChannel(0x2f000000);
    draw.renewalBias = birthChannel(0x2d000000);
    draw.growthShape = birthChannel(0x20000000);
    draw.dyeAffinity = birthChannel(0x27000000);
    draw.chemistry = birthChannel(0x26000000);
    draw.receptors = birthChannel(0x2a000000);
    draw.eyes = birthChannel(0x22000000);
    draw.bearing = birthChannel(0x1f000000);
    draw.packing = birthChannel(0x24000000);
    draw.growthAnchor = birthChannel(0x28000000);
    draw.sensitivity = birthChannel(0x2c000000);
    draw.mucus = birthChannel(0x2e000000);
    draw.retraction = birthChannel(0x32000000);
    draw.toxin = birthChannel(0x36000000);
    draw.resistance = birthChannel(0x31000000);
    draw.weapon = birthChannel(0x33000000);
    draw.fangBias = birthChannel(0x29000000);
    draw.motorGains = birthChannel(0x25000000);
    draw.spareKin = birthChannel(0x23000000);
    draw.jaws = birthChannel(0x21000000);
    draw.clasp = birthChannel(0x35000000);
    draw.response = birthChannel(0x39000000);
    draw.growthTurns = birthChannel(0x30000000);
    draw.directionality = birthChannel(0x34000000);
    draw.growthStroke = birthChannel(0x38000000);
    draw.sequence = birthChannel(0x19000000);
    draw.closingReach = birthChannel(0x37000000);
    draw.growthRate = birthChannel(0x3b000000);
    draw.mount = birthChannel(0x3d000000);
    draw.growthReturn = birthChannel(0x3f000000);
    draw.recycling = birthChannel(0x3c000000);
    draw.motion = birthChannel(0x3e000000);
    draw.motion.food = birthChannel(0x1d000000);
    draw.motion.prey = birthChannel(0x1b000000);
    draw.motion.spacing = birthChannel(0x17000000);
    draw.motion.habitat = birthChannel(0x15000000);
    draw.motion.appetite = birthChannel(0x13000000);
    draw.motion.pursuit = birthChannel(0x11000000);
    draw.modulation = birthChannel(0x3a000000);
  }
  return (bodyId, step) => {
    if (offset) discardGaussianSpare(draw);
    id = bodyId;
    tick = step;
    offset = 0;
    if (birth) {
      draw.trace.reset();
      draw.seedDiet.reset();
      draw.tracePolarity.reset();
      draw.traceMemory.reset();
      draw.seedTravel.reset();
      draw.creditTime.reset();
      draw.anticipation.reset();
      draw.motorReadouts.reset();
      draw.fringe.reset();
      draw.mobilization.reset();
      draw.surface.reset();
      draw.membrane.reset();
      draw.coreInputs.reset();
      draw.sensory.reset();
      draw.renewal.reset();
      draw.coatTarget.reset();
      draw.touchBias.reset();
      draw.renewalBias.reset();
      draw.growthShape.reset();
      draw.dyeAffinity.reset();
      draw.chemistry.reset();
      draw.receptors.reset();
      draw.eyes.reset();
      draw.bearing.reset();
      draw.packing.reset();
      draw.growthAnchor.reset();
      draw.sensitivity.reset();
      draw.mucus.reset();
      draw.retraction.reset();
      draw.toxin.reset();
      draw.resistance.reset();
      draw.weapon.reset();
      draw.fangBias.reset();
      draw.motorGains.reset();
      draw.spareKin.reset();
      draw.jaws.reset();
      draw.clasp.reset();
      draw.response.reset();
      draw.growthTurns.reset();
      draw.directionality.reset();
      draw.growthStroke.reset();
      draw.sequence.reset();
      draw.closingReach.reset();
      draw.growthRate.reset();
      draw.mount.reset();
      draw.growthReturn.reset();
      draw.recycling.reset();
      draw.motion.reset();
      draw.motion.food.reset();
      draw.motion.prey.reset();
      draw.motion.spacing.reset();
      draw.motion.habitat.reset();
      draw.motion.appetite.reset();
      draw.motion.pursuit.reset();
      draw.modulation.reset();
    }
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
