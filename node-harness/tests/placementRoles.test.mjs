import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../sim-server/public/full-sim/js/config.js';
import { expression } from '../../sim-server/public/full-sim/js/engine/developmentLoci.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';

const roles = [5, 6, 7, 11]; // tissue, eye target, grip, neural width
const free = [2, 3, 4, 8, 9, 10]; // anchor, distance, side, edge, mirror, continuation
const site = { id: 'site-42-0', seed: 3131, fidelity: 1 };

function trace(rules, { attempts = 12, period = 0, fidelity = 1, paid = [true], skip = 0 } = {}) {
  const rng = mulberry32(71);
  const massPoints = [0, 1, 2].map(i => ({ nodeType: 3, policyOrigin: 'locus/42/' + i }));
  const body = { massPoints, growthProgramState: {} };
  const prior = config.EVOLUTION_RULES;
  try {
    config.EVOLUTION_RULES = rules;
    return withRandomSource(rng, () => paid.map(commit => {
      const e = expression(body, { ...site, fidelity }, period);
      const plan = [e.roll(0), e.roll(1)];
      const slots = [0, 1].map(slot => Array.from({ length: attempts }, (_, attempt) => {
        e.at(slot, attempt, attempts);
        const anchor = e.choose(massPoints)?.policyOrigin;
        // The anchor can be vetoed before the organ is sampled. Otherwise
        // interleave tissue and construction in the same order as SoftBody.
        const lanes = attempt < skip ? [2, 3] : [2, 3, 4, 5, 7, 6, 11, 8, 9, 10];
        const rolls = [];
        const state = lanes.map(lane => {
          rolls[lane] = e.roll(lane);
          return rng.getState();
        });
        return { anchor, state, placement: free.map(i => rolls[i]), role: roles.map(i => rolls[i]) };
      }));
      if (commit) e.commit();
      return { plan, slots, use: e.use };
    }));
  } finally {
    if (prior === undefined) delete config.EVOLUTION_RULES;
    else config.EVOLUTION_RULES = prior;
  }
}

test('a heritable slot keeps its original role through placement retries without moving any other draw', () => {
  const [old] = trace(146);
  // Pin both the original choice and the independent second proposal in old saves.
  assert.deepEqual(old.slots[0][0].role, [
    0.7086292837047949, 0.04220027581322938, 0.9613273780560121, 0.12397424678783864,
  ]);
  assert.deepEqual(old.slots[0][1].role, [
    0.026117859059013426, 0.6570879799546674, 0.15258960577193648, 0.29093555884901434,
  ]);
  for (const rules of [25, 85, 145]) assert.deepEqual(trace(rules)[0], old);
  assert.notDeepEqual(old.slots[0][0].role, old.slots[1][0].role);

  for (const attempts of [5, 12]) {
    const [prior] = trace(146, { attempts }), [now] = trace(147, { attempts });
    assert.deepEqual(now.plan, prior.plan);
    for (const [slot, rows] of now.slots.entries()) {
      for (const [i, row] of rows.entries()) {
        const earlier = prior.slots[slot][i];
        assert.deepEqual(row, { ...earlier, role: prior.slots[slot][0].role });
        if (i >= Math.ceil(attempts / 2)) {
          assert.equal(row.anchor, undefined);
          assert.equal(new Set(row.state).size, 10);
        }
      }
      for (const lane of free.keys()) assert.equal(new Set(rows.map(r => r.placement[lane])).size, attempts);
    }
  }
});

test('an early veto before tissue selection still yields the original role on a late random anchor', () => {
  const [original] = trace(146);
  const [prior] = trace(146, { skip: 8 }), [now] = trace(147, { skip: 8 });
  for (const [slot, rows] of now.slots.entries()) {
    for (const [i, row] of rows.entries()) {
      const earlier = prior.slots[slot][i];
      assert.deepEqual(row, i < 8 ? earlier : { ...earlier, role: original.slots[slot][0].role });
    }
  }
});

test('an abandoned proposal frees the entire next visit without consuming a material use', () => {
  const options = { paid: [false, true, true] };
  const [, prior] = trace(146, options);
  const [failed, retry, next] = trace(147, options);
  assert.deepEqual([failed.use, retry.use, next.use], [0, 0, 1]);
  assert.deepEqual(retry, prior);
  assert.notDeepEqual(next.slots[0][0].role, failed.slots[0][0].role);
  for (const rows of retry.slots) {
    assert.ok(rows.every(r => r.anchor === undefined));
    for (const lane of roles.keys()) assert.equal(new Set(rows.map(r => r.role[lane])).size, rows.length);
  }
  assert.deepEqual(next.slots[0].at(-1).role, next.slots[0][0].role);
});

test('failed fidelity draws and already periodic sites retain the previous rules and random stream', () => {
  for (const fidelity of [0, 0.2]) {
    const [visit] = trace(147, { fidelity });
    assert.deepEqual(visit, trace(146, { fidelity })[0]);
    assert.notDeepEqual(visit.slots[0][0].role, visit.slots[0][1].role);
  }
  const options = { period: 2, paid: [true, true, true] };
  const visits = trace(147, options);
  assert.deepEqual(visits, trace(146, options));
  assert.notDeepEqual(visits[0].slots[0][0].role, visits[1].slots[0][0].role);
  assert.deepEqual(visits[0].slots[0][0].role, visits[2].slots[0].at(-1).role);
});
