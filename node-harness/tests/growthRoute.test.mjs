import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { inspectGrowthRoute, readGrowthRoute } from '../../sim-server/public/observatory/growthRoute.mjs';
import { inspectSites, sitePanel } from '../../sim-server/public/observatory/growthSites.mjs';

const grow = (copy) => ({
  op: 'GROW',
  site: copy
    ? { id: 'site-1308-2', copiedFrom: 'site-231-0', seed: 3236801490, fidelity: 0.26 }
    : { id: 'site-231-0', seed: 2917650233, fidelity: 0.26 },
});

test('a recorded skip, a counter operation and an energy gate agree with the interpreter', async (t) => {
  const w = await createBasin({ seed: 7319, rules: 46, gpu: false });
  t.after(() => w.dispose());
  const b = w.population[0];
  const g = b.growthGenome;
  let view;
  const send = () => {
    const before = encodeBody(b);
    const { packet, transfer } = packView(w, b.id, view?.buffers);
    view = unpackView(structuredClone(packet, { transfer }), view);
    assert.deepEqual(encodeBody(b), before);
    const { sites, route } = view.development;
    assert.deepEqual(route, inspectGrowthRoute(b, inspectSites(b)));
    assert.ok(!JSON.stringify(route).includes('seed'));
    return sitePanel(sites, 'growth-compare', view.living.get(b.id), route);
  };
  const calls = (op, energy) => {
    g.growthProgram = [grow(false), op, grow(true)];
    b.growthProgramState = null;
    let n = 0;
    for (let i = 0; i < 840; i++) if (b._executeGrowthProgramStep(g, energy).site?.id === 'site-1308-2') n++;
    return n;
  };
  assert.equal(calls({ op: 'GOTO', line: 0 }, 0.9), 0);
  assert.match(send(), /Copy arose in #1308.*Jump to step 1.*Grow at site 2<.*Bypassed/s);
  assert.equal(calls({ op: 'DEC', reg: 2 }, 0.9), 838);
  assert.match(send(), /Lower counter 3.*Grow at site 2 · repeat.*Next/s);
  assert.doesNotMatch(send(), /Bypassed/);
  for (const energy of [0.8, 0.5]) {
    assert.equal(
      calls({ op: 'IF_ENERGY_GOTO', minRatio: 0.6167337, line: 0 }, energy),
      energy > 0.6 ? 0 : 838,
    );
    assert.match(send(), /Energy ≥ 61.7% → step 1/);
    assert.doesNotMatch(send(), /Bypassed/);
  }
});

test('halting, waiting, jumping past the end and conditional branches retain distinct meanings', () => {
  const panel = (steps, state = {}) => {
    const body = { growthGenome: { growthProgram: steps }, growthProgramState: state, massPoints: [] };
    const sites = inspectSites(body);
    const route = inspectGrowthRoute(body, sites);
    return sitePanel(sites, 'growth-compare', body, route);
  };
  assert.match(
    panel([grow(), { op: 'HALT' }, grow(true)], { halted: true }),
    /sequence · stopped.*Stop growing.*Bypassed/s,
  );
  assert.match(
    panel([grow(), { op: 'WAIT', ticks: 9 }, grow(true)], { waitRemaining: 4, ip: 2 }),
    /Wait 9 steps.*Waiting/s,
  );
  assert.match(panel([grow(), { op: 'GOTO', line: 999 }, grow(true)]), /Jump to step 3/);
  const condition = panel([
    grow(),
    { op: 'INC', reg: 1 },
    { op: 'IF_REG_GOTO', line: 0, reg: 1, gte: 3 },
    grow(true),
  ]);
  assert.match(condition, /Raise counter 2.*Counter 2 ≥ 3 → step 1/s);
  assert.doesNotMatch(condition, /Bypassed/);
  assert.equal(readGrowthRoute(), null);
  assert.equal(readGrowthRoute({ lines: [['GROW', '<img>']] }), null);
  assert.equal(readGrowthRoute({ lines: Array(33).fill(['HALT']) }), null);
});
