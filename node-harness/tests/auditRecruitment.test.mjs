import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { auditRecruitment, recruitmentSummary } from '../../scripts/audit-recruitment.mjs';

function visit(at, end, depth = 0.82, light = 0.1, density = 16) {
  return {
    at,
    end,
    depth,
    light,
    density,
    plankton: 3,
    detritus: 1,
    lost: 2,
    energy: { maintenance: 5, gross: 6 },
  };
}
function born(id, visits, attrs = {}) {
  return { id, born: visits[0].at, visits, death: null, donor: null, parent: null, green: 0, ...attrs };
}

test('local birth, crossing, return, terminal death and incomplete follow-up stay separate', () => {
  const rows = [
    born(1, [visit(10, 610)], { initial: true }),
    born(2, [visit(10, 610)], { parent: 1 }),
    born(3, [visit(10, 11), visit(11, 610, 0.81), visit(610, 610)]),
    born(4, [visit(10, 610), visit(610, 610, 0.81)]),
    born(5, [visit(10, 610)], { death: 610 }),
    born(6, [visit(10, 100), visit(100, 150, 0.81)], { death: 150 }),
    born(7, [visit(11, 100)], { death: 100 }),
    born(8, [visit(10, 20, 0.45), visit(20, 610)]),
    born(9, [visit(610, 610)], { parent: 2 }),
    born(10, [visit(610, 610)], { parent: 3 }),
  ];
  const d = recruitmentSummary(rows, 610).offshore;
  assert.deepEqual([d.initial, d.born, d.entered], [1, 8, 1]);
  assert.deepEqual(d.follow[600], {
    eligible: 5,
    censored: 3,
    stayed: 1,
    returned: 1,
    elsewhere: 1,
    diedBeforeExit: 1,
    diedAfterExit: 1,
    parents: 2,
    stayedCovered: 1,
  });
  assert.deepEqual(d.examples, [{ parent: 2, child: 9, tick: 610, age: 600, retained: null }]);
  assert.equal(d.after600, 1);
  assert.equal(d.bodyTicks, 600 + 600 + 1 + 600 + 600 + 90 + 89 + 590);
});

test('seed light is the incident reading at opening, independent of the patch and parents at admission', () => {
  const rows = [
    born(1, [visit(1, 100, 0.4)], { death: 100 }),
    born(2, [visit(2, 100, 0.4)], { death: 100 }),
    born(3, [visit(200, 800, 0.45, 0.1, 15), visit(800, 1400, 0.45, 0.1, 16)], {
      parent: 1,
      donor: 2,
      opening: { light: 0.0799, solar: 0, paid: 7 },
      journey: [8, 1, 2, 60, 1, 2, 1, 2, 140, 5, 8, 2, 200, 5, 8],
    }),
    born(4, [visit(310, 910, 0.45, 0.15, 22), visit(910, 1400, 0.45, 0.15, 22)], {
      parent: 1,
      donor: 2,
      green: 2,
      opening: { light: 0.08, solar: 1, paid: 2 },
    }),
    born(5, [visit(1300, 1400, 0.3, 0.12, 18)], { parent: 3 }),
  ];
  const { emergence, shelf, dim, dimRich } = recruitmentSummary(rows, 1400);
  assert.equal(emergence.lowNoGreen.parents1200, 1);
  assert.equal(emergence.lowNoGreen.flightTicks, 80);
  assert.equal(emergence.lowNoGreen.waitingTicks, 60);
  assert.equal(emergence.lowNoGreen.repeated, 1);
  assert.equal(emergence.otherGreen.mixed, 1);
  assert.equal(emergence.otherGreen.eligible1200, 0);
  assert.equal(shelf.seedFollow[600].eligible, 2);
  assert.equal(shelf.directLinks, 1);
  assert.equal(shelf.seedDirectLinks, 1);
  assert.equal(shelf.seedParents, 1);
  assert.equal(shelf.follow[600].parents, 2); // Both parents died before the arrivals.
  assert.equal(dim.sprouts, 1);
  assert.equal(dimRich.sprouts, 0);
  assert.equal(dimRich.entered, 1);
  assert.equal(dimRich.directLinks, 0);
});

test('the full recording and habitat labels are inert and temporary on a real world', async () => {
  const make = () => createBasin({ seed: 4621, rules: 136, scale: 1, gpu: false, habitat: 'archipelago' });
  const control = await make();
  let middle, end;
  try {
    for (let i = 0; i < 610; i++) {
      control.step();
      if (control.tick === 600) middle = await digest(control);
    }
    end = await digest(control);
  } finally {
    control.dispose();
  }
  const w = await make();
  try {
    const result = await auditRecruitment(w, { ticks: 610, checkTick: 600, expect: middle, details: true });
    assert.equal(result.hash, end);
    assert.equal(result.rows.filter((x) => !x.initial).length, w.births);
    assert.deepEqual(
      result.patches.map((x) => x.tick),
      [600, 610],
    );
    assert.equal('observeFood' in w.state.spatialGrid, false);
    assert.equal('observeExchange' in w.state.spatialGrid, false);
  } finally {
    w.dispose();
  }
});
