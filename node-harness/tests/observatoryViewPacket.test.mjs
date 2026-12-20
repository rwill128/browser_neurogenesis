import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';

function send(world, id, reuse) {
  const { packet, transfer } = packView(world, id, reuse);
  assert.equal(packet.buffers, transfer);
  const copy = structuredClone(packet, { transfer });
  for (const buffer of transfer) assert.equal(buffer.byteLength, 0);
  return copy;
}

test('a real snapshot retains all geometry, families and selected telemetry without transferring physics', async () => {
  const w = await createBasin({ seed: 1321, gpu: false });
  for (let i = 0; i < 12; i++) w.step();
  const source = w.living.get(0);
  const positions = w.population.map((b) => b.massPoints.map((p) => [p.pos.x, p.pos.y]));
  const original = w.fluid.Vx.slice();
  const packet = send(w, 0);
  const v = unpackView(packet);
  assert.equal(v.selectedId, 0);
  assert.equal(v.living.size, w.living.size);
  assert.equal(v.population.length, w.population.length);
  assert.deepEqual(v.descent.inspect(0), w.descent.inspect(0));
  assert.deepEqual(v.living.get(0).observation.ancestors, source.observation.ancestors);
  assert.equal(v.living.get(0).observation.change, source.observation.change);
  assert.equal(v.descent.inspect(1), null);
  const nd = v.living.get(0).brain.brainNode.neuronData;
  assert.equal(nd.hiddenLayerSize, source.brain.brainNode.neuronData.hiddenLayerSize);
  assert.equal(nd.memoryStrength, source.brain.brainNode.neuronData.memoryStrength);
  assert.ok(!('weightsIH' in nd));
  assert.ok(!('step' in v || 'checkpoint' in v || 'brush' in v));
  assert.ok(!('blueprintPoints' in v.living.get(0)));
  for (let i = 0; i < w.population.length; i++) {
    const b = w.population[i],
      proxy = v.population[i];
    assert.equal(proxy, v.living.get(b.id));
    assert.equal(proxy.lineageRootId, b.lineageRootId);
    assert.equal(proxy.parentBodyId, b.parentBodyId ?? null);
    assert.equal(proxy.pollenParentId, b.pollenParentId ?? null);
    assert.equal(proxy.observation.cellMix, b.observation.cellMix);
    assert.equal(proxy.energyGainedFromPredation, b.energyGainedFromPredation);
    assert.equal(proxy.massPoints.length, b.massPoints.length);
    assert.equal(proxy.springs.length, b.springs.length);
    for (const [n, p] of b.massPoints.entries()) {
      const q = proxy.massPoints[n];
      assert.deepEqual(q.pos, { x: Math.fround(p.pos.x), y: Math.fround(p.pos.y) });
      assert.equal(q.radius, Math.fround(p.radius));
      assert.equal(q.nodeType, p.nodeType);
      assert.equal(!!q.neuronData?.isBrain, !!p.neuronData?.isBrain);
      assert.equal(!!q.reefContact?.gripped, !!p.reefContact?.gripped);
    }
    for (const [n, s] of b.springs.entries()) {
      assert.equal(proxy.springs[n].p1, proxy.massPoints[b.massPoints.indexOf(s.p1)]);
      assert.equal(proxy.springs[n].p2, proxy.massPoints[b.massPoints.indexOf(s.p2)]);
    }
    for (const k of ['x', 'y'])
      assert.ok(Math.abs(proxy.getAveragePosition()[k] - b.getAveragePosition()[k]) < 1e-4);
    for (const k of ['minX', 'maxX', 'minY', 'maxY', 'width', 'height'])
      assert.ok(Math.abs(proxy.getBoundingBox()[k] - b.getBoundingBox()[k]) < 1e-4);
  }
  assert.equal(v.state.particles.length, w.state.particles.length);
  assert.equal(v.dispersal.motes.length, w.dispersal.motes.length);
  for (const [i, m] of w.dispersal.motes.entries()) {
    assert.equal(v.dispersal.motes[i].kind, m.kind);
    assert.equal(v.dispersal.motes[i].x, Math.fround(m.x));
    assert.ok(!('donor' in v.dispersal.motes[i] || 'embryo' in v.dispersal.motes[i]));
  }
  assert.deepEqual(
    v.reefs
      .visible(0, 0, 320, 320)
      .map((r) => r.id)
      .sort(),
    w.reefs
      .visible(0, 0, 320, 320)
      .map((r) => r.id)
      .sort(),
  );
  assert.deepEqual(w.fluid.Vx, original);
  assert.deepEqual(
    w.population.map((b) => b.massPoints.map((p) => [p.pos.x, p.pos.y])),
    positions,
  );
  w.step();
  assert.equal(v.tick + 1, w.tick);
  w.dispose();
});

for (const rules of [130, 131]) test('R' + rules + ' texture uploads preserve all four channels, survey boundaries and traffic', async () => {
  const w = await createBasin({ scale: 3, seed: 17, gpu: false, rules });
  const f = w.fluid,
    s = w.state;
  w.controls.light = 137;
  f.foodTrace?.set([.12, .01, .88, 1, 0]);
  f.densityR.set([0.5, 1.5, 300, -12, 128.5]);
  f.densityG.set([12.25, 51.5, 221]);
  f.densityB.set([20.5, 61, 0]);
  f.Vx.set([0, 0.2, -1.2]);
  f.Vy.set([0.9, -0.2, 1.2]);
  const v = unpackView(send(w, null));
  const field = new Uint8ClampedArray(f.size ** 2 * 4);
  const chemistry = new Uint8ClampedArray(field.length);
  for (let i = 0; i < f.size ** 2; i++) {
    const transmission = w.reefs.light?.transmission(
      (i % f.size + 0.5) * f.scaleX, (Math.floor(i / f.size) + 0.5) * f.scaleY) ?? 1;
    field.set(
      [
        (s.lightField[i] * 255 * w.controls.light) / 100 * transmission,
        s.nutrientField[i] * 155,
        rules === 130 ? f.densityR[i] + f.densityG[i] + f.densityB[i] : 255 * Math.sqrt(Math.sqrt(f.foodTrace[i])),
        Math.sqrt(f.Vx[i] ** 2 + f.Vy[i] ** 2) * 430,
      ],
      4 * i,
    );
    chemistry.set([f.densityR[i], f.densityG[i], f.densityB[i], s.depthField[i] * 255], 4 * i);
  }
  assert.deepEqual(field, v.textures.field);
  assert.deepEqual(chemistry, v.textures.chemistry);
  assert.deepEqual(v.regions.labels, w.regions.labels);
  for (let y = -5; y <= w.height + 10; y += 41)
    for (let x = -5; x <= w.width + 10; x += 37) {
      const id = w.regions.regionAt(x, y).id;
      assert.equal(v.regions.regionAt(x, y), v.regions.areas[id]);
    }
  w.regions.areas[0].arrivals.seeds++;
  assert.notEqual(v.regions.areas[0].arrivals.seeds, w.regions.areas[0].arrivals.seeds);
  unpackView(send(w, null), v);
  assert.deepEqual(v.regions.areas, w.regions.areas);
  w.dispose();
});

test('alternating buffers preserve hooks and proxy identity through reorder, death and loading', async () => {
  const w = await createBasin({ gpu: false });
  const v = unpackView(send(w, 0));
  const body = v.living.get(0),
    other = v.living.get(1),
    controls = v.controls;
  const point = other.massPoints[0],
    spring = other.springs[0],
    particle = v.state.particles[0];
  const hook = (v.brush = () => {});
  const first = v.buffers;
  w.population.reverse();
  assert.equal(unpackView(send(w, 1), v), v);
  assert.equal(v.controls, controls);
  assert.equal(v.brush, hook);
  assert.equal(v.population.at(-1), body);
  assert.equal(v.selectedId, 1);
  const reuse = structuredClone(first, { transfer: first });
  assert.equal(v.textures.field.length, 96 ** 2 * 4);
  w.population.pop();
  w.living.delete(0);
  w.state.instabilityTelemetry = {
    recentDeaths: [{ bodyId: 0, unstableReason: 'energy_depleted', absoluteAgeTicks: 41, creatureEnergy: 0 }],
  };
  const { packet, transfer } = packView(w, 0, reuse);
  assert.equal(transfer[0], reuse[0]);
  assert.equal(transfer[1], reuse[1]);
  unpackView(structuredClone(packet, { transfer }), v);
  assert.equal(v.selectedId, null);
  assert.equal(v.living.has(0), false);
  assert.equal(body.unstableReason, 'energy_depleted');
  assert.equal(body.absoluteAgeTicks, 41);
  assert.equal(v.living.get(1), other);
  assert.equal(other.massPoints[0], point);
  assert.equal(other.springs[0], spring);
  assert.equal(v.state.particles[0], particle);
  const next = await createBasin({ seed: 2, scale: 2, gpu: false });
  const fresh = unpackView(send(next, 1, v.buffers));
  assert.notEqual(fresh.living.get(1), other);
  assert.equal(fresh.textures.field.length, 192 ** 2 * 4);
  assert.deepEqual(fresh.regions.labels, next.regions.labels);
  next.dispose();
  w.dispose();
});

test('recycling never leaves stale dye, terrain or rewired endpoints in a frame', async () => {
  const w = await createBasin({ gpu: false });
  const b = w.population[0];
  w.fluid.densityR.fill(255);
  w.fluid.densityG.fill(125.5);
  w.fluid.foodTrace.fill(1);
  const first = send(w, b.id);
  const before = unpackView(first);
  assert.equal(before.textures.chemistry[0], 255);
  assert.equal(before.textures.field[2], 255);
  const oldP1 = before.living.get(b.id).springs[0].p1;
  const pair = b.springs[0];
  [pair.p1, pair.p2] = [pair.p2, pair.p1];
  w.fluid.densityR.fill(0);
  w.fluid.densityG.fill(0);
  w.fluid.foodTrace.fill(0);
  w.state.depthField = new Float32Array(w.state.depthField.length).fill(0.5);
  w.controls.light = 0;
  const view = unpackView(send(w, b.id, before.buffers), before);
  assert.equal(view.living.get(b.id).springs[0].p2, oldP1);
  assert.deepEqual([...view.textures.chemistry.slice(0, 4)], [0, 0, 0, 128]);
  assert.equal(view.textures.field[0], 0);
  assert.equal(view.textures.field[2], 0);
  w.dispose();
});

test('development is a selected-only observation with independent plan geometry and tissue ages', async t => {
  const w = await createBasin({ gpu: false });
  t.after(() => w.dispose());
  const b = w.population[0];
  const g = b.growthGenome;
  b.absoluteAgeTicks = g.growthStages[1].startAgeTicks;
  for (const p of b.massPoints) p.ageTicks = b.absoluteAgeTicks;
  b.massPoints.at(-1).ageTicks = 12;
  b.growthNodesAdded = 2;
  b.totalGrowthEnergySpent = 17.5;
  const view = unpackView(send(w, b.id));
  const d = view.development;
  assert.equal(d.stage, 1);
  assert.equal(d.minEnergy, g.growthStages[1].profile.minEnergyRatioToGrow);
  assert.equal(d.ages.filter(age => age < b.absoluteAgeTicks).length, 1);
  assert.equal(d.added, 2);
  assert.equal(d.lost, 2);
  assert.equal(d.energy, 17.5);
  assert.equal(d.links.length, b.blueprintSprings.length);
  assert.equal(d.points.length, b.blueprintPoints.length);
  const x = b.blueprintPoints[0].relX;
  d.points[0][0] = x + 1;
  assert.equal(b.blueprintPoints[0].relX, x);
  assert.ok(!view.population.some(p => p.development || p.growthGenome));
  b.absoluteAgeTicks = g.growthStages.at(-1).endAgeTicks + 1;
  unpackView(send(w, b.id), view);
  assert.equal(view.development.stage, -1);
  assert.equal(view.development.minEnergy, g.minEnergyRatioToGrow);
  unpackView(send(w, null), view);
  assert.equal(view.development, null);
});
