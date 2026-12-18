// Compare two readings of each physical pose. Only the registered axis
// reaches the controller. The historical calculation is an observer.
import { nativeFlowProvider } from './native-flow.mjs';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { Brain } from '../sim-server/public/full-sim/js/classes/Brain.js';
import { bodyHeading } from '../sim-server/public/full-sim/js/classes/organSenses.mjs';

const worlds = {
  archipelago: { scale: 8, seed: 7319, end: 2750 },
  basin: { scale: 4, seed: 1321, end: 3000 },
};
const habitat = process.argv[2];
if (process.argv.length !== 3 || !Object.hasOwn(worlds, habitat))
  throw new Error('Usage: node scripts/audit-body-heading.mjs archipelago | basin');
const { scale, seed, end } = worlds[habitat];
const w = await createBasin({ rules: 92, scale, seed, habitat, gpu: await nativeFlowProvider() });
const gather = Brain.prototype._gatherBrainInputs;
const history = new WeakMap();
const counts = () => ({ over30: 0, over90: 0, largest: 0, organism: null, tick: null });
const legacy = counts(),
  material = counts();
let pairs = 0,
  loss = 0;
function tally(row, delta, id) {
  const angle = Math.abs(delta);
  const degrees = ((angle > Math.PI ? 2 * Math.PI - angle : angle) * 180) / Math.PI;
  if (!Number.isFinite(degrees)) throw new Error('Missing bearing');
  if (degrees > 30) row.over30++;
  if (degrees > 90) row.over90++;
  if (degrees > row.largest) Object.assign(row, { largest: degrees, organism: id, tick: w.tick });
}
Brain.prototype._gatherBrainInputs = function (...args) {
  const input = gather.apply(this, args);
  const body = this.softBody,
    points = body.massPoints;
  const earlier = bodyHeading({ massPoints: points }, body.getAveragePosition());
  const prior = history.get(this);
  if (prior?.tick === w.tick - 1) {
    pairs++;
    if (points.length < prior.n) loss++;
    tally(legacy, earlier - prior.earlier, body.id);
    tally(material, this.heading - prior.current, body.id);
  }
  history.set(this, { tick: w.tick, n: points.length, earlier, current: this.heading });
  return input;
};
try {
  while (w.tick < end) {
    if (!w.fluid.solver) throw w.fluid.failure ?? new Error('Native WebGPU required.');
    w.step();
    await w.fluid.settled();
  }
  console.log({
    habitat,
    scale,
    seed,
    tick: w.tick,
    living: w.population.length,
    pairs,
    loss,
    legacy,
    material,
  });
} finally {
  Brain.prototype._gatherBrainInputs = gather;
  w.dispose();
}
