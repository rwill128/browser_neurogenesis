import test from 'node:test';
import assert from 'node:assert/strict';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { motorKeys, motorNoise } from '../../sim-server/public/full-sim/js/engine/motorNoise.mjs';
import {
  snapshotBites,
  closestSwitch,
  validBites,
} from '../../sim-server/public/observatory/biteHistory.mjs';
import { sigmoid, Vec2 } from '../../sim-server/public/full-sim/js/utils.js';
import cfg from '../../sim-server/public/full-sim/js/config.js';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { biteScene, bitePanel } from '../../sim-server/public/observatory/bitePanel.mjs';

// A synthetic one-fang contact pass under the actual physical transfer loop.

function run({ missing = false, held = false, both = false } = {}) {
  const id = 7,
    w = { tick: 81, seed: 1321, rules: 50, state: { spatialGrid: [[]] } },
    g = w.state.spatialGrid;
  const outputs = ['locus/7/0/0/PREDATOR/0', 'locus/7/0/0/PREDATOR/1'];
  const z = motorNoise(w.seed, id, 80, motorKeys(outputs)[0]),
    stdDev = 0.3;
  const mean = 1.5 - z * stdDev,
    sampledAction = mean + z * stdDev;
  const nd = {
    pendingState: [1],
    temporalUpdates: 1,
    temporal: { weights: [1], received: null },
    biasesO: [-1.5 - z * stdDev],
    weightsHO: [[0]],
    hiddenState: [1],
    policyLayout: { outputs },
    currentFrameActionDetails: held ? [] : [{ outputIndex: 0, sampledAction, mean, stdDev }],
  };
  if (missing) delete nd.temporal.received;
  const p = {
    nodeType: 0,
    pos: new Vec2(10, 10),
    radius: 1,
    policyOrigin: 'locus/7/0',
    predatorRadiusGene: 10,
    currentExertionLevel: sigmoid(sampledAction),
    __actuationEvaluatedThisTick: true,
    applyForce() {},
  };
  const b = Object.assign(Object.create(SoftBody.prototype), {
    id,
    massPoints: [p],
    springs: [],
    brain: { brainNode: { neuronData: nd } },
    spatialGrid: g,
    creatureEnergy: 99,
    currentMaxEnergy: 100,
    energyGainedFromPredation: 0,
    absoluteAgeTicks: 80,
    ticksSinceBirth: 80,
    _getDyeEcologyStateAtBodyCenter() {
      return {};
    },
    _resolveDyeEffectScale() {
      return 1;
    },
    _applyEdgeLengthHardCap() {
      return { clamped: 0 };
    },
    _applyNodeAgingAndSenescence() {
      return 0;
    },
    _tempVec1: new Vec2(),
    _tempVec2: new Vec2(),
  });
  const add = (id, energy, cells) => {
    const prey = {
      id,
      creatureEnergy: energy,
      springs: [],
      massPoints: cells.map(([x, extra]) => ({
        nodeType: 2,
        radius: 0.5,
        pos: new Vec2(10 + x, 10),
        ...extra,
      })),
    };
    for (const pointRef of prey.massPoints) g[0].push({ pointRef, bodyRef: prey });
    return prey;
  };
  add(0, 3, [
    [0.1, { isFixed: true }],
    [0.2, { detached: true }],
  ]);
  add(1, 0, [[0.3]]);
  const q = add(14, 0.75, [[7], [5]]),
    t = add(15, 10, [[5]]);
  if (both) add(16, 1, [[1]]);
  g.pointCounts = [g[0].length];
  snapshotBites(w);
  b._finalizeUpdateAndCheckStability(1 / 60);
  const log = snapshotBites(w);
  assert.equal(log.length, missing || held || both ? 0 : 1);
  if (!missing && !held && !both) {
    const [e] = log;
    assert.equal(e.prey, 14);
    assert.equal(e.target, 1);
    assert.equal(e.stored, 1);
    assert.equal(e.taken, 0.75 + 1 + 1.7 * p.currentExertionLevel);
    assert.equal(q.creatureEnergy, 0);
    assert.equal(t.creatureEnergy, 10 - (1 + 1.7 * p.currentExertionLevel));
    assert.deepEqual([...b.preyPredatedThisTick], ['0:14', '0:15']);
    return e;
  }
}

test('one switch can reach multiple bodies, clip storage and ignore inactive targets', (t) => {
  const settings = {
    GRID_COLS: 1,
    GRID_ROWS: 1,
    GRID_CELL_SIZE: 100,
    ENERGY_SAPPED_PER_PREDATION_BASE: 1,
    ENERGY_SAPPED_PER_PREDATION_MAX_BONUS: 1.7,
  };
  const saved = Object.fromEntries(Object.keys(settings).map((k) => [k, cfg[k]]));
  t.after(() => Object.assign(cfg, saved));
  Object.assign(cfg, settings);
  const e = run();
  for (const c of [{ missing: true }, { held: true }, { both: true }]) run(c);
  assert(validBites([e], 81));
  assert(!validBites([e], 80));
  assert(!validBites(Array(9).fill(e), 81));
  for (const patch of [
    { id: e.prey },
    { target: -1 },
    { taken: 0 },
    { stored: e.taken + 1 },
    { actual: 1 },
    { received: e.actual },
    { prey: '23' },
    { front: { ...e.front, links: [[0, 1]] } },
    { front: { ...e.front, cells: [[0, 0, 'x', 0]] } },
  ])
    assert(!validBites([{ ...e, ...patch }], 81));
});

test('a frozen endpoint at exactly the smaller radius is outside that radius', () => {
  const grid = Array.from({ length: 4 }, () => []);
  const b = { spatialGrid: grid },
    p = { pos: { x: 0, y: 0 } };
  const pointRef = { pos: { x: 1, y: 0 } };
  const endpoint = { x: 3, y: 0, pointRef, bodyRef: { creatureEnergy: 4 } };
  grid[1].push(endpoint);
  grid.pointCounts = [0, 1, 0, 0];
  grid.contactBounds = new Float64Array(20);
  grid[3].push({ ...endpoint, x: 1 });
  grid.pointCounts[3] = 1;
  assert.equal(closestSwitch(b, p, 3, 4, 0, 0, 4, 1), endpoint);
  assert.equal(closestSwitch(b, p, 4, 3, 0, 0, 4, 1), endpoint);
  assert.equal(closestSwitch(b, p, 3, 2, 0, 0, 4, 1), undefined);
  grid.contactBounds = null;
  assert.equal(closestSwitch(b, p, 3, 4, 0, 0, 4, 1), undefined);
});

test('observed fresh bites survive skipped display frames and retain sub-unit differences in reach', async () => {
  const world = await createBasin({ seed: 1321, scale: 4, rules: 50, habitat: 'basin', gpu: false });
  try {
    assert.equal(world.state.spatialGrid.observeBite, undefined);
    const prior = packView(world).packet;
    assert.deepEqual(prior.bites, []);
    while (world.tick < 180) world.step();
    const packet = packView(world).packet;
    assert.deepEqual(prior.bites, []);
    const view = unpackView(packet);
    assert.deepEqual(
      view.bites.map((e) => [e.tick, e.id, e.prey, e.taken > 0]),
      [
        [97, 31, 318, false],
        [161, 172, 123, true],
        [175, 226, 895, true],
      ],
    );
    const [miss, hit, edge] = view.bites;
    assert.equal(miss.received, 7.894029392349598);
    assert.equal(hit.actual, 4.917026509143339);
    assert.equal(hit.taken, 1.9596473451350604);
    const [x, y] = edge.back.cells[edge.target];
    const gap = Math.hypot(x, y);
    assert(edge.actual > gap && edge.actual - gap < 0.001);
    const picture = biteScene(edge);
    assert(!picture.includes('NaN'));
    assert(picture.includes(gap.toFixed(3)) && picture.includes(edge.actual.toFixed(3)));
    delete packet.bites;
    assert.equal(unpackView(packet, view).bites, null);
  } finally {
    world.dispose();
  }
});

test('a live panel holds evidence while animals die, refreshes explicitly and never leaks across a seek', (t) => {
  const previous = globalThis.document;
  t.after(() => {
    if (previous) globalThis.document = previous;
    else delete globalThis.document;
  });
  const elements = {};
  const getElementById = (id) =>
    (elements[id] ??= {
      replaceChildren() {
        this.innerHTML = '';
      },
    });
  globalThis.document = { getElementById };
  const make = (tick) => ({
    tick,
    id: 4,
    prey: 3,
    fang: 0,
    target: 0,
    actual: 4,
    received: 2,
    taken: 1,
    stored: 0,
    front: { cells: [[0, 0, 1, 0]], links: [] },
    back: { cells: [[3, 0, 1, 5]], links: [] },
  });
  const world = {
    tick: 3,
    bites: [make(3)],
    living: new Map([
      [3, {}],
      [4, {}],
    ]),
  };
  const panel = bitePanel({ current: () => world });
  const open = getElementById('biteOpen');
  open.open = true;
  open.ontoggle();
  const scene = getElementById('biteScene');
  assert.match(scene.innerHTML, /Tick 3/);
  world.tick = 9;
  world.bites = [make(7), make(8)];
  world.living.delete(3);
  panel.refresh();
  assert.match(scene.innerHTML, /Tick 3/);
  assert.equal(elements.bitePair.disabled, true);
  assert.equal(elements.biteCount.textContent, '1 shown');
  assert.equal(elements.biteLatest.hidden, false);
  elements.biteLatest.onclick();
  assert.match(scene.innerHTML, /Tick 8/);
  elements.biteNext.onclick();
  assert.match(scene.innerHTML, /Tick 7/);
  world.recorded = true;
  world.tick = 2;
  world.bites = [make(2)];
  panel.refresh();
  assert.match(scene.innerHTML, /Tick 2/);
  assert.equal(elements.biteCount.textContent, '1 recorded');
  assert.equal(elements.biteLatest.hidden, true);
  world.bites = null;
  panel.refresh();
  assert.equal(elements.bitePanel.hidden, true);
  assert.equal(scene.innerHTML, '');
});
