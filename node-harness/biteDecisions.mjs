// node node-harness/biteDecisions.mjs
// Three fresh commands in Current48. The base motor mean, log scale,
// normalized signals and geometry are observations from the ordinary run.
// Each alternative changes only the named sensory-history coefficients.
// Start at the same pre-contact reserve. This deliberately excludes any
// change in activation cost, subsequent motion or future experience.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { motorKeys, motorNoise } from '../sim-server/public/full-sim/js/engine/motorNoise.mjs';
import { sigmoid } from '../sim-server/public/full-sim/js/utils.js';

const fixture = new URL('./fixtures/bite-decisions.json', import.meta.url);
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-10, `${x} differs from ${y}`);

// Bite 5 is the only predator on this body. It can draw from each prey
// once per tick, so the nearest eligible point of each target is sufficient.
// Include the physical cost of reaching the animal's own cells.
function contact(body, frame, power) {
  const reach = body.radius * body.radiusGene * power;
  const [x, y] = frame.positions[4];
  const inside = (a, b) => (a - x) * (a - x) + (b - y) * (b - y) < reach * reach;
  const hits = [];
  let gross = 0,
    reserve = frame.reserve;
  for (const prey of frame.targets) {
    if (prey.reserve <= 0 || !inside(prey.x, prey.y)) continue;
    const transfer = Math.min(prey.reserve, (1 + 1.7 * power) * frame.dye);
    gross += transfer;
    reserve = Math.min(body.cap, reserve + transfer);
    hits.push(prey.id);
  }
  const overlaps = frame.positions.filter(([a, b], j) => j !== 4 && inside(a, b)).length;
  const damage = Math.min(overlaps, 6) * (0.003 + 0.007 * power);
  return {
    power,
    reach,
    hits,
    gross,
    credited: reserve - frame.reserve,
    afterContact: Math.max(0, reserve - damage),
  };
}

export function biteDecisions(data = JSON.parse(readFileSync(fixture))) {
  const { seed, id, birth, output, single, slots, received, juvenile } = data;
  assert.equal(data.rules, 48);
  assert.equal(output, 'locus/1896/4/0/PREDATOR/0');
  assert.equal(slots[single], 'organ/locus/1896/3/6/1/Local G');
  assert.deepEqual(received, Array(40).fill(0));
  assert.equal(juvenile.filter(Boolean).length, 24);
  const key = motorKeys([output, ''])[0];
  assert.equal(key, data.key);
  return data.selected.map((frame) => {
    const { tick, base, logSigma, signals, weights, observed } = frame;
    const noise = motorNoise(seed, id, tick - birth - 1, key);
    const sigma = Math.exp(Math.max(-3, Math.min(1, logSigma))) + 1e-6;
    const mean = (coefficients) => {
      assert.equal(coefficients.length, slots.length);
      let drive = 0;
      for (let j = 0; j < slots.length; j++) drive += coefficients[j] * signals[j];
      return base + drive;
    };
    const sample = (coefficients) => mean(coefficients) + sigma * noise;
    const evaluate = (coefficients) => contact(data, frame, sigmoid(sample(coefficients)));
    near(sigma, frame.sigma);
    near(mean(weights), frame.mean);
    near(sample(weights), frame.action);
    const actual = evaluate(weights);
    for (const field of ['power', 'reach', 'gross', 'afterContact']) near(actual[field], observed[field]);
    assert.deepEqual(actual.hits.toSorted(), observed.hits.toSorted());
    const omit = weights.slice();
    omit[single] = received[single];
    const [x, y] = frame.positions[4];
    const distances = frame.targets.map((q) => ({ id: q.id, distance: Math.hypot(q.x - x, q.y - y) }));
    return {
      tick,
      updates: frame.updates,
      distances,
      actual,
      received: evaluate(received),
      juvenile: evaluate(juvenile),
      single: evaluate(omit),
    };
  });
}

if (import.meta.main) console.log(JSON.stringify(biteDecisions(), null, 2));
