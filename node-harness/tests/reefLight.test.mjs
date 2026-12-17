import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { mulberry32 } from '../../js/engine/random.mjs';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { rebuildSpatialGrid } from '../../js/engine/stepWorld.mjs';
import { Particle } from '../../js/classes/Particle.js';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { createReefs } from '../../sim-server/public/observatory/reefs.mjs';
import { createReefLight } from '../../sim-server/public/observatory/reefLight.mjs';
import { loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { chamber, leaf, prepare, data } from '../muscleAssay.mjs';

function rock(x, y, radius = 10, fixed = true) {
  return { id: 1, x, y, radius, mass: 6, fixed, vx: 0, vy: 0, grips: 0 };
}
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, a + ' != ' + b);

test('a projected sphere leaves upstream water bright, with a soft edge and a diffuse floor', () => {
  const center = 100 + 10 * Math.SQRT1_2;
  const r = rock(100, 100),
    l = createReefLight([r, { ...r, id: 2 }], 300, 200);
  close(l.transmission(89, 89), 1);
  close(l.transmission(112, 112), 0.2);
  close(l.transmission(center + 10, center + 10), 0.6);
  close(l.transmission(center + 10 * Math.SQRT1_2, center - 10 * Math.SQRT1_2), 0.6);
  close(l.transmission(center + 13, center + 13), 1);
});

test('a physical drifting rock vacates its shadow and a fixed rock keeps it without editing the resource plane', () => {
  for (const fixed of [false, true]) {
    const r = rock(100, 100, 10, fixed),
      lightField = new Float32Array(96 * 96).fill(0.71);
    const state = {
      particles: [],
      softBodyPopulation: [],
      lightField,
      fluidField: { scaleX: 5, scaleY: 5, Vx: [1], Vy: [0], IX: () => 0, addVelocity() {} },
    };
    const reefs = createReefs({
      state,
      config: { WORLD_WIDTH: 600, WORLD_HEIGHT: 440, EVOLUTION_RULES: 18 },
      snapshot: [r],
    });
    const before = lightField.slice();
    close(reefs.light.transmission(112, 112), 0.2);
    for (let i = 0; i < 160; i++) reefs.step(DT);
    close(reefs.light.transmission(112, 112), fixed ? 0.2 : 1);
    close(reefs.light.transmission(r.x + 12, r.y + 12), 0.2);
    assert.deepEqual(lightField, before);
  }
});

test('a shaded tip, its policy input, photosynthetic intake and a clear eye ray agree', async () => {
  await prepare();
  for (const rules of [14, 18]) {
    config.EVOLUTION_RULES = rules;
    const b = leaf(2001),
      { state, fluid } = chamber(b);
    const [root, eye, tip] = b.massPoints;
    const { x, y } = tip.pos;
    const r = rock(x - 5.65, y - 5.65, 5);
    assert.ok(b.massPoints.every((p) => Math.hypot(p.pos.x - r.x, p.pos.y - r.y) > r.radius + p.radius));
    fluid.reefs = createReefs({
      state,
      config,
      snapshot: [r],
    });
    const rng = mulberry32(11);
    const target = withRandomSource(rng, () => new Particle(x, y, fluid));
    state.particles.push(target);
    rebuildSpatialGrid(state, config);
    withRandomSource(rng, () => b.updateSelf(DT, fluid));
    const level = rules >= 18 ? 0.2 : 1;
    assert.ok(eye.seesTarget);
    close(eye.eyeTransmission, level);
    const nd = data(b),
      i = nd.policyLayout.inputs.findLastIndex((k) => k.endsWith('/Local light'));
    close(nd.pendingState[i], level);
    close(
      b.energyGainedFromPhotosynthesisThisTick,
      ((level * config.PHOTOSYNTHESIS_EFFICIENCY * tip.radius) / 5) * DT,
    );
    assert.ok(root.neuronData);
  }
});

test('germination waits for incident light outside the physical rock and spends only one resource debit', async (t) => {
  const w = await createBasin({ seed: 1321, rules: 18, gpu: false });
  t.after(() => w.dispose());
  const child = leaf(2001),
    r = rock(190, 190, 20);
  const m = {
    kind: 'seed',
    embryo: child,
    landed: true,
    x: 214,
    y: 214,
    age: 1,
    readyAt: 0,
    life: 3,
  };
  child.dispersalGenes = { dormancy: 0.8 };
  w.population.length = 0;
  w.fluid.reefs = createReefs({ state: w.state, config, snapshot: [r] });
  w.dispersal.motes.push(m);
  w.state.lightField.fill(0.55);
  w.state.nutrientField.fill(1);
  const i = w.fluid.IX(Math.floor(m.x / w.fluid.scaleX), Math.floor(m.y / w.fluid.scaleY));
  const base = w.state.lightField[i];
  assert.ok(Math.hypot(m.x - r.x, m.y - r.y) > r.radius + child.blueprintRadius);
  assert.deepEqual(w.dispersal.step(DT, 1), []);
  assert.equal(w.state.lightField[i], base);
  assert.equal(w.state.nutrientField[i], 1);
  r.x -= 45;
  w.fluid.reefs.step(DT);
  m.readyAt = 0;
  const queue = w.dispersal.step(DT, 1);
  assert.equal(queue.length, 1);
  assert.equal(queue[0], child);
  assert.equal(w.state.lightField[i], Math.fround(base - config.REPRO_RESOURCE_LIGHT_DEBIT_PER_OFFSPRING));
});

test('rebuilding from a checkpoint preserves an under-rock brush edit without double attenuation', async (t) => {
  const w = await createBasin({ seed: 1321, rules: 18, gpu: false });
  t.after(() => w.dispose());
  for (let i = 0; i < 12; i++) w.step();
  const rock = w.rocks.find((r) => !r.fixed);
  const x = rock.x + rock.radius,
    y = rock.y + rock.radius;
  const k = w.fluid.IX(Math.floor(x / w.fluid.scaleX), Math.floor(y / w.fluid.scaleY));
  const normal = w.state.lightField[k];
  w.brush('shade', x, y);
  const edited = w.state.lightField[k];
  assert.ok(edited < normal * 0.1);
  const value = w.reefs.light.transmission(x, y);
  close(value, 0.2);
  const saved = await new Response(saveStream(w)).blob();
  const copy = await loadStream(saved.stream());
  t.after(() => copy.dispose());
  assert.equal(copy.state.lightField[k], edited);
  assert.equal(copy.reefs.light.transmission(x, y), value);
  assert.deepEqual(copy.checkpoint.baseLight, w.checkpoint.baseLight);
  copy.rocks.find((r) => r.id === rock.id).x += 50;
  copy.reefs.light.rebuild();
  assert.equal(copy.state.lightField[k], edited);
  close(copy.reefs.light.transmission(x, y), 1);
});

test('the tiled light field and view texture agree with direct projection at edges, overlaps and high exposure', () => {
  const n = 89,
    width = 420,
    height = 356;
  const rng = mulberry32(1321);
  const rocks = Array.from({ length: 80 }, () => rock(width * rng(), height * rng(), 2 + 24 * rng(), false));
  const source = new Float32Array(n * n).fill(0.89);
  const field = new Uint8ClampedArray(n * n * 4).fill(255);
  const shade = createReefLight(rocks, width, height);
  const fluid = { size: n, scaleX: width / n, scaleY: height / n };
  for (let step = 0; step < 3; ++step) {
    for (const r of rocks) {
      r.x = (r.x + width * 0.19) % width;
      r.y = (r.y + height * 0.09) % height;
    }
    shade.rebuild();
    field.fill(255);
    shade.shadeTexture(field, source, 160, fluid);
    for (let k = 0; k < n * n; k++) {
      const x = ((k % n) + 0.5) * fluid.scaleX,
        y = (Math.floor(k / n) + 0.5) * fluid.scaleY;
      let direct = 1;
      for (const r of rocks) {
        const u = ((x - r.x + (y - r.y)) * Math.SQRT1_2) / r.radius - 1;
        const v = ((x - r.x - (y - r.y)) * Math.SQRT1_2) / r.radius;
        const t = Math.min(1, Math.max(0, (Math.hypot(u * Math.SQRT1_2, v) - 0.8) / 0.4));
        direct = Math.min(direct, 0.2 + 0.8 * t * t * (3 - 2 * t));
      }
      close(shade.transmission(x, y), direct);
      assert.equal(field[k * 4], Math.min(255, Math.round(source[k] * 255 * 1.6 * direct)));
      assert.equal(field[k * 4 + 1], 255);
    }
  }
});
