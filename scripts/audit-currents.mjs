// Follow actual loose food from its first available feeding step. The
// solver can move a new parcel before it joins a mouth's grid. No position
// before that first opportunity is inferred here.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { createBasin, MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/world.mjs';
import { CURRENT_RULES } from '../sim-server/public/observatory/dimensions.mjs';
import { CURRENT_DRIFT_RULES } from '../sim-server/public/full-sim/js/engine/currentAt.mjs';
import { PROVISION_RULES } from '../sim-server/public/full-sim/js/classes/provisions.mjs';
import { PLANKTON_RULES, looseStock } from '../sim-server/public/full-sim/js/classes/plankton.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { readWorld } from './run-world.mjs';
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
      const left = looseStock(p);
      assert.ok(r.stock - left >= gain - 1e-8);
      row.dissipatedOnBite += r.stock - left - gain;
      r.stock = left;
    }
  }
  function enroll() {
    for (const p of w.state.particles) {
      if (tracked.has(p) || p.isEaten || !(p.life > 0)) continue;
      const stock = looseStock(p);
      const type = p.detritusEnergy === undefined ? 'plankton' : 'detritus';
      if (w.rules >= PLANKTON_RULES) assert.ok(Number.isFinite(stock) && stock > 0, 'Missing loose food stock');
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
    for (const [p, { type, origin }] of tracked) {
      const row = result[type][origin];
      row.remaining++;
      row.remainingStock += looseStock(p) ?? 0;
    }
    for (const [type, cohorts] of Object.entries(result)) for (const row of Object.values(cohorts)) {
      assert.equal(row.count, row.eaten + row.expired + row.remaining);
      if (type === 'detritus' || w.rules >= PLANKTON_RULES)
        close(row.storedAtStart, row.gained + row.dissipatedOnBite + row.expiredStock + row.remainingStock);
    }
    return result;
  }
  function dispose() {
    for (const b of attached) delete b.onParticleBite;
    attached.clear();
  }
  try {
    enroll();
    // On resumption these are surviving shares, with unknown earlier paths.
    // storedAtStart includes this opening inventory and later enrollments.
    if (w.tick > 0) for (const row of Object.values(rows).flatMap(Object.values)) {
      row.atResume = { count: row.count, stock: row.storedAtStart };
    }
  }
  catch (error) { dispose(); throw error; }
  return { observe, finish, dispose };
}

export async function auditCurrents(w, ticks) {
  assert.ok(w.habitat === 'archipelago' && w.rules >= PROVISION_RULES && w.rules <= CURRENT_RULES,
    `Requires an R107–${CURRENT_RULES} Archipelago`);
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
    resume: { type: 'string' }, 'expect-source': { type: 'string' },
    seed: { type: 'string' }, scale: { type: 'string' }, rules: { type: 'string' },
    ticks: { type: 'string' }, 'native-gpu': { type: 'boolean' }, expect: { type: 'string' }, help: { type: 'boolean' },
  } });
  if (v.help) {
    console.log('node scripts/audit-currents.mjs [--resume WORLD.ngz [--expect-source SHA256] | --rules 108 --seed 1321 --scale 8] [--ticks 9600] [--native-gpu] [--expect SHA256]');
    console.log(`Rules 107–${CURRENT_RULES} supported. Use --rules 107 for the earlier drift model. Rows follow the first observed food location. Offshore bites use the mouth location.`);
    console.log('Ticks are additional steps. Stock covers detritus and, from R117, plankton. storedAtStart includes atResume and all later arrivals.');
    return;
  }
  if (v.resume != null && (!v.resume || v.seed != null || v.scale != null || v.rules != null))
    throw new Error('Provide only --resume WORLD.ngz for a saved seed, size and rules.');
  if (v['expect-source'] != null && !v.resume) throw new Error('--expect-source requires --resume.');
  const seed = Number(v.seed ?? 1321), scale = Number(v.scale ?? 8);
  const rules = Number(v.rules ?? CURRENT_DRIFT_RULES), ticks = Number(v.ticks ?? 9600);
  if (!Number.isInteger(rules) || rules < PROVISION_RULES || rules > CURRENT_RULES)
    throw new Error(`Expected an integer rules version from 107 through ${CURRENT_RULES}.`);
  if (!Number.isSafeInteger(ticks) || ticks <= 0 || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw new Error('Expected a uint32 seed and positive integer ticks.');
  const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
  const options = { gpu, maxScale: MAX_HEADLESS_SCALE };
  const w = v.resume ? await readWorld(v.resume, undefined, options) :
    await createBasin({ habitat: 'archipelago', seed, scale, rules, ...options });
  try {
    assert.equal(!!w.fluid.solver, !!gpu, 'Match the solver to the save');
    const source = v.resume ? { tick: w.tick, births: w.births, digest: await digest(w) } : undefined;
    if (v['expect-source'] != null) assert.equal(source.digest, v['expect-source'], 'Source digest mismatch');
    const result = await auditCurrents(w, ticks);
    if (v.expect) assert.equal(result.digest, v.expect);
    console.log(JSON.stringify({ ...result, source }, null, 2));
  } finally { w.dispose(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
