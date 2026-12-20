// node scripts/audit-placement-roles.mjs [--summarize-only] DIR > docs/data/placement-roles.csv
// Native WebGPU. The optional --seed and --rules filters select individual replays.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { SoftBody } from '../sim-server/public/full-sim/js/classes/SoftBody.js';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  'summarize-only': { type: 'boolean' }, seed: { type: 'string' }, rules: { type: 'string' },
} });
assert.equal(positionals.length, 1, 'Supply a directory for the per-world observations.');
const [dir] = positionals;

// Ordinary proposals only. An attempt-zero veto can precede the tissue
// draw. Read that quantile only on a patterned proposal, where it consumes
// no random number. Keep the actual distribution after stage and site bias.
function instrument() {
  const sites = new WeakMap(), propose = SoftBody.prototype._proposeGrowth;
  SoftBody.prototype._proposeGrowth = function (profile, d, plan, op) {
    if (!d) return propose.apply(this, arguments);
    const { id, seed, fidelity } = op.site;
    const pattern = this.growthProgramState.siteRetries.has(id);
    const weights = profile.newNodeTypeWeights.map(({ nodeType, weight }) => [nodeType, weight]);
    const { at, mark, roll } = d;
    let a, n, r0, r;
    d.at = (slot, attempt, count) => {
      a = attempt;
      n = count;
      at(slot, a, n);
      if (!a) r0 = pattern ? roll(5) : null;
    };
    d.roll = k => k === 5 ? (r = roll(k)) : roll(k);
    d.mark = (p, left, right, i, kind, flip = false) => {
      mark(p, left, right, i, kind, flip);
      const role0 = pattern ? this._sampleWeightedEntry(profile.newNodeTypeWeights, null, r0).nodeType : null;
      sites.set(p, { site: id, seed, fidelity, period: op.patternPeriod ?? 0,
        pattern, use: d.use, i, a, n, r0, r, role0, kind, flip, weights });
    };
    return propose.apply(this, arguments);
  };
  return sites;
}

async function replay(options, sites) {
  const w = await createBasin({ ...options, habitat: 'archipelago' });
  try {
    const cells = [];
    Object.defineProperty(w.state.spatialGrid, 'observeBud', { value(b, { point: p }) {
      cells.push({ id: b.id, tick: w.tick, born: b.observation.tick, age: b.absoluteAgeTicks,
        parent: b.parentBodyId, donor: b.pollenParentId, policy: b.policyParentId,
        role: p.nodeType, origin: p.policyOrigin, proof: p.materialProof, ...sites.get(p) });
    } });
    while (w.tick < options.ticks) await advance(w, true);
    return { cells, result: { living: w.living.size, births: w.births, hash: await digest(w) } };
  } finally {
    w.dispose();
  }
}

function summarize(cells, rules) {
  // Count emerged primary cells once per paid use. Neither mirrored copies
  // nor stroke sectors are independent draws. Include all origins of birth.
  const primary = cells.filter(c => c.site && !c.flip);
  const key = (c, id) => [id, c.site, c.use, c.i].join('/');
  const seen = new Map(primary.map(c => [key(c, c.id), c]));
  assert.equal(seen.size, primary.length, 'Repeated primary placement');
  for (const c of primary) {
    const weights = c.weights.map(([nodeType, weight]) => ({ nodeType, weight }));
    const role = q => SoftBody.prototype._sampleWeightedEntry(weights, null, q).nodeType;
    assert.equal(role(c.r), c.role);
    if (!c.pattern) continue;
    assert.equal(role(c.r0), c.role0);
    if (rules === 147 || c.period || !c.a) assert.equal(c.r, c.r0);
  }
  const heritable = primary.filter(c => c.pattern && !c.period);
  const retried = heritable.filter(c => c.a > 0);

  // The program and frame of a seed can have different sources. For direct
  // births, match the parent's earlier expression even if it was later shed.
  // Test the physical supports separately from the slot and tissue role.
  const pairs = [];
  for (const b of primary) {
    if (b.parent == null || b.donor != null) continue;
    const a = seen.get(key(b, b.parent));
    if (a && a.tick < b.born) pairs.push([a, b]);
  }
  const matches = group => group.filter(([a, b]) => a.role === b.role).length;
  const addresses = pairs.filter(([a, b]) => a.origin?.startsWith('dev/') && a.origin === b.origin &&
    (!a.origin.includes('/~') || (a.proof && a.proof === b.proof)));
  const motors = pairs.filter(([, b]) => b.role === N.JET || b.role === N.SWIMMER);
  const neurons = pairs.filter(([, b]) => b.role === N.NEURON);
  const patterned = pairs.filter(([a, b]) => a.pattern && b.pattern);
  const equalDraws = pairs.filter(([a, b]) => a.r === b.r);
  return {
    primary: primary.length, heritableNonperiodic: heritable.length,
    retried: retried.length, changed: retried.filter(c => c.role !== c.role0).length,
    pairs: pairs.length, sameRole: matches(pairs), sameAddress: addresses.length, both: matches(addresses),
    motorPairs: motors.length, motorSameRole: matches(motors),
    neuronPairs: neurons.length, neuronSameRole: matches(neurons),
    patternedPairs: patterned.length, patternedSameRole: matches(patterned),
    attemptZeroSameRole: patterned.filter(([a, b]) => a.role0 === b.role0).length,
    equalDraws: equalDraws.length, equalDrawSameRole: matches(equalDraws),
  };
}

const reference = await readFile(new URL('../docs/data/controller-worlds.csv', import.meta.url), 'utf8');
const runs = reference.trim().split('\n').slice(1).map(line => line.split(','))
  .filter(([seed, , rules]) => rules === '146' && (!values.seed || values.seed === seed));
const versions = [146, 147].filter(r => !values.rules || +values.rules === r);
assert.ok(runs.length && versions.length, 'Unknown seed or rules');
const reuse = values['summarize-only'];
const gpu = !reuse && await nativeFlowProvider(), sites = !reuse && instrument();
if (!reuse) await mkdir(dir, { recursive: true });
let header = true;
for (const rules of versions) for (const row of runs) {
  const [seed, scale, , ticks, living, births] = row.map(Number);
  const path = join(dir, seed + '-' + rules);
  const referenceResult = { living, births, hash: row.at(-1) };
  let cells, result;
  if (reuse) {
    cells = JSON.parse(await readFile(path + '.json', 'utf8'));
    // The original R146 collector asserted the digest before writing cells
    // and left the world totals only in controller-worlds.csv.
    const text = await readFile(path + '-result.txt', 'utf8').catch(error => {
      if (rules !== 146 || error.code !== 'ENOENT') throw error;
    });
    result = text === undefined ? referenceResult : JSON.parse(text);
  } else {
    ({ cells, result } = await replay({ seed, scale, rules, ticks, gpu }, sites));
  }
  if (rules === 146) assert.deepEqual(result, referenceResult);
  const summary = { seed, scale, rules, ticks, living: result.living, births: result.births,
    ...summarize(cells, rules), hash: result.hash };
  if (!reuse) {
    await writeFile(path + '.json', JSON.stringify(cells));
    await writeFile(path + '-result.txt', JSON.stringify(result));
  }
  if (header) console.log(Object.keys(summary).join(','));
  header = false;
  console.log(Object.values(summary).join(','));
}
