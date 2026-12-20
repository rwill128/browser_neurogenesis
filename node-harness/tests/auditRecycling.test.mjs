import assert from 'node:assert/strict';
import test from 'node:test';
import { auditRecycling } from '../../scripts/audit-recycling.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { digest } from '../../scripts/replay-world.mjs';

async function make(t, rules = 119) {
  const w = await createBasin({ seed: 4093, scale: 1, rules, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  return w;
}

test('cell exposure counts cover pressure boundaries independently of the reporting center', async t => {
  const w = await make(t);
  w.state.depthField.fill(.9);
  let cells = 0, shallow = 0;
  const f = w.fluid, pos = w.population[0].massPoints[0].pos;
  const index = p => f.IX(Math.floor(p.x/f.scaleX), Math.floor(p.y/f.scaleY));
  const i = index(pos);
  w.state.depthField[i] = .2;
  for (const b of w.population) for (const p of b.massPoints) {
    cells++;
    shallow += index(p.pos) === i;
  }
  const { exposures, start, end } = await auditRecycling(w, 1);
  assert.equal(start, 0);
  assert.equal(end, 1);
  assert.ok(cells > shallow && shallow > 0);
  assert.equal(exposures.shelf.updates, shallow);
  assert.equal(exposures.slope.updates, 0);
  assert.equal(exposures.offshore.updates, cells - shallow);
  for (const r of [exposures.shelf,exposures.offshore]) {
    assert.equal(r.reused, 0);
    assert.ok(Math.abs(r.demand - r.updates * DT) < 1e-10);
    assert.ok(r.charged > r.without);
  }
});

test('a measured 120 ticks preserves the uninstrumented world, removes listeners and charges real cells', async t => {
  const w = await make(t), expected = await make(t);
  const result = await auditRecycling(w, 120);
  for (let i = 0; i<120; i++) expected.step();
  assert.equal(result.digest, await digest(expected));
  assert.equal('observeRecycling' in w.state.spatialGrid, false);
  assert.ok(Object.values(result.exposures).some(x => x.reused>0 && x.cheaper>0 && x.dearer>0));
  assert.equal(result.closing.living, expected.population.length);
  assert.equal(result.kids.length, result.activity.offshore.direct + result.activity.offshore.sprouts);
  await assert.rejects(auditRecycling(w, -1));
  await assert.rejects(auditRecycling(await make(t,118), 1));
});
