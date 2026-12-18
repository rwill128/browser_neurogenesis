import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createBirthSpace,
  spaceInitialPopulation,
} from '../../sim-server/public/full-sim/js/engine/birthSpace.mjs';
import { buildReproductionIndex } from '../../sim-server/public/full-sim/js/engine/reproductionIndex.mjs';
import { meshClear } from '../../sim-server/public/full-sim/js/engine/meshClearance.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { seedState } from '../../sim-server/public/observatory/seed-state.mjs';
import { restSeed, seedFrame } from '../../sim-server/public/observatory/dormant-seed.mjs';

const config = {
  WORLD_WIDTH: 600,
  WORLD_HEIGHT: 600,
  GRID_CELL_SIZE: 24,
  BODY_REPULSION_RADIUS_FACTOR: 1.65,
  OFFSPRING_PLACEMENT_CLEARANCE_RADIUS: 3,
  EVOLUTION_RULES: 69,
};
const old = { ...config, EVOLUTION_RULES: 68 };
const point = (x, y, radius = 1) => ({ pos: { x, y }, radius });
function form(...massPoints) {
  const [p1, p2] = massPoints;
  return {
    massPoints,
    springs: p2 ? [{ p1, p2 }] : [],
    getAveragePosition: () => (p2 ? { x: (p1.pos.x + p2.pos.x) / 2, y: (p1.pos.y + p2.pos.y) / 2 } : p1.pos),
    translateBody(dx, dy) {
      for (const p of massPoints) {
        p.pos.x += dx;
        p.pos.y += dy;
      }
    },
  };
}

test('direct and translated placement check both spans against adults, parents and pending siblings', () => {
  const bridge = form(point(48, 192), point(336, 192));
  const cross = form(point(384, 100), point(384, 340));
  const disk = form(point(384, 148));
  for (const [child, other, dx, dy] of [
    [cross, bridge, -192, -20],
    [disk, bridge, -192, 44],
    [bridge, disk, 192, -44],
  ]) {
    const original = structuredClone(child.massPoints);
    const adults = [other],
      space = createBirthSpace(config);
    for (const settings of [old, config]) {
      const trial = createBirthSpace(settings);
      const index = buildReproductionIndex(adults, adults, settings);
      const accepted = settings === old;
      for (const lookup of [null, index]) {
        assert.equal(trial.canPlace(child, null, adults, lookup, dx, dy), accepted);
        assert.equal(trial.canPlace(child, other, adults, lookup, dx, dy), accepted);
      }
      trial.reserve(other);
      assert.equal(trial.canPlace(child, null, [], null, dx, dy), accepted);
    }
    assert.ok(space.canPlace(child, null, adults, null, dx, dy + 191));
    assert.deepEqual(child.massPoints, original);
  }
});

test('initial spacing retries a crossing without rerolling or forcing a nonintersecting neighbor apart', () => {
  const a = form(point(48, 192), point(336, 192));
  const b = form(point(192, 84), point(192, 300));
  const c = form(point(120, 162), point(180, 162));
  let draws = 0;
  const draw = () => {
    ++draws;
    return 0.75;
  };
  spaceInitialPopulation([a, b, c], old, draw, 20);
  assert.equal(draws, 0);
  spaceInitialPopulation([a, b, c], config, draw, 20);
  assert.equal(draws, 2);
  assert.equal(b.getAveragePosition().x, 440);
  assert.equal(c.getAveragePosition().x, 150);
});

test('a bud checks its entire proposed span against waiting seedlings, including the interior of long links', () => {
  const space = createBirthSpace(config);
  const adult = form(point(192, 20), point(50, 20)),
    anchors = adult.massPoints;
  const seedling = form(point(72, 192), point(348, 192));
  assert.ok(space.clearNewLinks(adult, anchors, 192, 336, 1));
  space.reserve(seedling);
  assert.ok(space.clearReserved(192, 336, 1));
  assert.equal(space.clearNewLinks(adult, anchors, 192, 336, 1), false);
  assert.equal(space.clearNewLinks(adult, [], 192, 192, 1), false);
  assert.ok(space.clearNewLinks(adult, anchors, 192, 140, 1));
  const sibling = form(point(192, 80));
  space.reserve(sibling);
  assert.equal(space.clearNewLinks(adult, anchors, 192, 140, 1), false);
  const live = form(point(120, 48), point(280, 48));
  space.reserve(live, 1);
  assert.ok(space.clearNewLinks(adult, anchors, 192, 65, 1), 'grown adults stay in the live index');
});

test('reserved meshes match a direct physical oracle across tile seams and translated proposals', () => {
  const rng = mulberry32(918),
    space = createBirthSpace(config),
    legacy = createBirthSpace(old);
  const sample = () => {
    const x = 90 + rng() * 390,
      y = 90 + rng() * 390;
    return form(point(x, y, 0.5 + 5 * rng()), point(x + 150 * rng() - 75, y + 150 * rng() - 75));
  };
  const occupied = Array.from({ length: 50 }, sample);
  for (const b of occupied) {
    space.reserve(b);
    legacy.reserve(b);
  }
  let added = 0,
    cleared = 0;
  for (let i = 0; i < 1000; ++i) {
    const b = sample(),
      dx = 48 * rng(),
      dy = -48 * rng();
    const free = legacy.clear(b, null, dx, dy);
    const expected = free && occupied.every((other) => meshClear(b, other, dx, dy));
    assert.equal(space.clear(b, null, dx, dy), expected);
    if (free && !expected) added++;
    if (expected) cleared++;
  }
  assert.ok(added > 30 && cleared > 30);
});

test('dormant linked geometry survives a save and a failed germination probe without waking or retaining tissue', async (t) => {
  const world = await createBasin({ rules: 69, scale: 1, gpu: false, seed: 1321 });
  t.after(() => world.dispose());
  const seed = (w) => w.dispersal.motes.find((m) => m.kind === 'seed');
  while (!seed(world) && world.tick < 300) world.step();
  const m = seed(world);
  assert.ok(m);
  const cold = (mote) => typeof Object.getOwnPropertyDescriptor(mote, 'embryo').get === 'function';
  const check = (mote) => {
    const s = seedState(mote);
    assert.ok(s.springs.length);
    for (const link of s.springs) {
      assert.ok(s.massPoints.includes(link.p1) && s.massPoints.includes(link.p2));
      assert.deepEqual(Object.keys(link).sort(), ['p1', 'p2']);
    }
    assert.ok(cold(mote));
    return seedFrame(mote, encodeBody);
  };
  const raw = check(m);
  const archive = await new Response(saveStream(world)).blob();
  const restored = await loadStream(archive.stream(), undefined, { gpu: false });
  t.after(() => restored.dispose());
  assert.deepEqual(check(seed(restored)), raw);
  const child = decodeBody(raw, {});
  const legacy = restSeed({}, child, 68);
  assert.equal(seedState(legacy).springs, undefined);
  // Stretch one real link in a separate geometry fixture to isolate its
  // interior from all disk checks. No physical step runs on this fixture.
  const { p1, p2 } = child.springs[0];
  for (const p of child.massPoints) {
    p.pos.x = 100;
    p.pos.y = 90;
  }
  p1.pos.x = 140;
  p2.pos.x = 260;
  const waiting = restSeed({}, child, 69),
    before = check(waiting);
  const adult = form(point(360, 140)),
    candidate = seedState(waiting);
  assert.ok(createBirthSpace(old).canPlace(candidate, null, [adult], null, 160, 50));
  assert.equal(createBirthSpace(config).canPlace(candidate, null, [adult], null, 160, 50), false);
  assert.deepEqual(check(waiting), before);
  assert.deepEqual(encodeBody(waiting.embryo), before);

  // Exercise the actual germination path with a zero-duration probe
  // and an explicit adult index. The only change between attempts is
  // whether the index contains the single obstructing cell.
  const nursery = restSeed({ kind: 'seed', landed: true, readyAt: 0, age: 1, life: 5 }, child, 69);
  const center = seedState(nursery).getAveragePosition();
  nursery.x = center.x + 160;
  nursery.y = center.y + 50;
  restored.dispersal.motes.splice(0, restored.dispersal.motes.length, nursery);
  restored.state.nutrientField.fill(1);
  restored.state.lightField.fill(1);
  restored.fluid.reefs = null;
  const attempt = (adults) => {
    nursery.readyAt = 0;
    return restored.dispersal.step(0, 1, buildReproductionIndex(adults, adults, config));
  };
  assert.equal(attempt([adult]).length, 0);
  assert.deepEqual(check(nursery), before);
  const admitted = attempt([]);
  assert.equal(admitted.length, 1);
  assert.equal(admitted[0], nursery.embryo);
  const placed = admitted[0].getAveragePosition();
  assert.equal(placed.x, nursery.x);
  assert.equal(placed.y, nursery.y);
});
