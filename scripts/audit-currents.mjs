// Follow actual loose food from its first available feeding step. The
// solver can move a new parcel before it joins a mouth's grid. No position
// before that first opportunity is inferred here.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { createBasin, MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/world.mjs';
import { CURRENT_DRIFT_RULES } from '../sim-server/public/full-sim/js/engine/currentAt.mjs';
import { LOAD_RULES } from '../sim-server/public/full-sim/js/engine/toothLoad.mjs';
import { RECEPTOR_RULES } from '../sim-server/public/full-sim/js/classes/receptorGenes.mjs';
import { CIRCULATION_RULES } from '../sim-server/public/full-sim/js/engine/circulation.mjs';
import { PROVISION_RULES } from '../sim-server/public/full-sim/js/classes/provisions.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';
import { depthBand, residence } from './audit-depth.mjs';

const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-7 * Math.max(1, Math.abs(x), Math.abs(y)), x + ' vs ' + y);
const fresh = () => ({
  count: 0, enteredOffshore: 0, reached100: 0, eaten: 0, expired: 0, remaining: 0,
  bites: 0, gained: 0, bitesOffshore: 0, gainedOffshore: 0, tastedOffshore: 0,
  storedAtStart: 0, dissipatedOnBite: 0, expiredStock: 0, remainingStock: 0,
  movements: 0, overOne: 0, overTwo: 0, overFive: 0, longestStep: 0,
});
const groups = () => ({ shelf: fresh(), slope: fresh(), offshore: fresh() });

export function trackCurrents(w) {
  const rows = { plankton: groups(), detritus: groups() };
  const tracked = new Map(), attached = new Set();
  const { fluid: f, width, height } = w;
  const band = pos => depthBand(w.state.depthField[f.IX(Math.floor(pos.x / f.scaleX), Math.floor(pos.y / f.scaleY))]);
  const distance2 = (pos, x, y) => {
    const dx = wrapDelta(pos.x - x, width), dy = wrapDelta(pos.y - y, height);
    return dx * dx + dy * dy;
  };
  function bite(mouth, p, gain) {
    const r = tracked.get(p);
    assert.ok(r && gain > 0);
    const row = rows[r.type][r.origin];
    row.gained += gain;
    row.bites++;
    if (band(mouth.pos) === 'offshore') {
      row.gainedOffshore += gain;
      row.bitesOffshore++;
      if (!r.tasted) row.tastedOffshore++;
      r.tasted = true;
    }
    if (r.stock !== undefined) {
      const left = p.isEaten ? 0 : p.detritusEnergy;
      assert.ok(r.stock - left >= gain - 1e-8);
      row.dissipatedOnBite += r.stock - left - gain;
      r.stock = left;
    }
  }
  function enroll() {
    for (const p of w.state.particles) {
      if (tracked.has(p) || p.isEaten || !(p.life > 0)) continue;
      const stock = p.detritusEnergy;
      const type = stock === undefined ? 'plankton' : 'detritus';
      const origin = band(p.pos);
      const row = rows[type][origin];
      row.count++;
      row.storedAtStart += stock ?? 0;
      const { x, y } = p.pos;
      tracked.set(p, { type, origin, stock, startX: x, startY: y, x, y,
        deep: origin === 'offshore', far: false, tasted: false });
    }
    for (const b of w.population) if (!attached.has(b)) {
      assert.ok(!('onParticleBite' in b), 'Use a dedicated headless world without other bite observers');
      Object.defineProperty(b, 'onParticleBite', { configurable: true, value: bite });
      attached.add(b);
    }
  }
  function observe() {
    for (const [p, r] of tracked) {
      const row = rows[r.type][r.origin];
      if (p.isEaten || p.life <= 0) {
        if (p.isEaten) row.eaten++;
        else { row.expired++; row.expiredStock += r.stock ?? 0; }
        tracked.delete(p);
        continue;
      }
      if (!r.deep && band(p.pos) === 'offshore') { r.deep = true; row.enteredOffshore++; }
      // This is the shortest displacement from enrollment, not path length.
      if (!r.far && distance2(p.pos, r.startX, r.startY) >= 10000) { r.far = true; row.reached100++; }
      const sq = distance2(p.pos, r.x, r.y);
      row.movements++;
      if (sq > 1) row.overOne++;
      if (sq > 4) row.overTwo++;
      if (sq > 25) row.overFive++;
      if (sq > row.longestStep ** 2) row.longestStep = Math.sqrt(sq);
      r.x = p.pos.x;
      r.y = p.pos.y;
    }
    for (const b of attached) if (!w.living.has(b.id)) {
      delete b.onParticleBite;
      attached.delete(b);
    }
    enroll();
  }
  function finish() {
    const result = structuredClone(rows);
    for (const { type, origin, stock } of tracked.values()) {
      const row = result[type][origin];
      row.remaining++;
      row.remainingStock += stock ?? 0;
    }
    for (const [type, cohorts] of Object.entries(result)) for (const row of Object.values(cohorts)) {
      assert.equal(row.count, row.eaten + row.expired + row.remaining);
      if (type === 'detritus') close(row.storedAtStart, row.gained + row.dissipatedOnBite + row.expiredStock + row.remainingStock);
    }
    return result;
  }
  function dispose() {
    for (const b of attached) delete b.onParticleBite;
    attached.clear();
  }
  try { enroll(); }
  catch (error) { dispose(); throw error; }
  return { observe, finish, dispose };
}

export async function auditCurrents(w, ticks) {
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0);
  const gpu = !!w.fluid.solver;
  const history = residence(w), trace = trackCurrents(w);
  try {
    for (let i = 1; i <= ticks; i++) {
      await advance(w, gpu);
      trace.observe();
      history.observe();
    }
    const rows = trace.finish(), activity = history.finish();
    const gains = Object.values(rows).flatMap(Object.values).reduce((n, r) => n + r.gained, 0);
    close(gains, Object.values(activity).reduce((n, r) => n + r.eating - r.fromSeeds, 0));
    return { seed: w.seed, scale: w.scale, rules: w.rules, tick: w.tick,
      residents: w.population.length, births: w.births, rows, activity, digest: await digest(w) };
  } finally { trace.dispose(); }
}

async function main() {
  const { values: v } = parseArgs({ options: {
    seed: { type: 'string' }, scale: { type: 'string' }, rules: { type: 'string' },
    ticks: { type: 'string' }, 'native-gpu': { type: 'boolean' }, expect: { type: 'string' }, help: { type: 'boolean' },
  } });
  if (v.help) {
    console.log('node scripts/audit-currents.mjs [--rules 108 --seed 1321 --scale 8 --ticks 9600] [--native-gpu] [--expect SHA256]');
    console.log('Use --rules 107 for the earlier drift model. Rows follow the first observed food location. Offshore bites use the mouth location.');
    return;
  }
  const seed = Number(v.seed ?? 1321), scale = Number(v.scale ?? 8);
  const rules = Number(v.rules ?? CURRENT_DRIFT_RULES), ticks = Number(v.ticks ?? 9600);
  if (![PROVISION_RULES, CURRENT_DRIFT_RULES, LOAD_RULES, CIRCULATION_RULES, RECEPTOR_RULES].includes(rules)) throw new Error('Expected rules 107, 108, 109, 110 or 111.');
  if (!Number.isSafeInteger(ticks) || ticks <= 0 || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw new Error('Expected a uint32 seed and positive integer ticks.');
  const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
  const w = await createBasin({ habitat: 'archipelago', seed, scale, rules, gpu, maxScale: MAX_HEADLESS_SCALE });
  try {
    assert.equal(!!w.fluid.solver, !!gpu);
    const result = await auditCurrents(w, ticks);
    if (v.expect) assert.equal(result.digest, v.expect);
    console.log(JSON.stringify(result, null, 2));
  } finally { w.dispose(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
