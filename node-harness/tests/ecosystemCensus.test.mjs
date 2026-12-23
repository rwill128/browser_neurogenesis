import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { activeModulation, inspectModulation } from '../../sim-server/public/full-sim/js/classes/modulation.mjs';
import { createCensus, censusStream } from '../ecosystemCensus.mjs';

const points = (...types) => types.map((nodeType) => ({ nodeType }));
const area = (id) => ({ id, arrivals: { bodies: id, pollen: 1, seeds: 0 } });
const base = {
  lineageRootId: 0,
  generation: 0,
  massPoints: points(2),
  blueprintPoints: points(2, 3),
  springs: [],
  absoluteAgeTicks: 1200,
  energyGainedFromPhotosynthesis: 3,
  energyGainedFromEating: 0,
  energyGainedFromPredation: 0,
  observation: { tick: 0, regionId: 0, cellMix: '2,3', descent: { ancestry: [0, 1] } },
};

test('separates present organs, inherited roles, realized intake, mating and shared ancestry', () => {
  const census = createCensus({
    world: { tick: 1200 },
    bodies: 3,
    motes: 2,
    divergence: { tick: 1080, pairedBirths: 1 },
    regions: { areas: [area(0), area(1), area(2)] },
    state: { globalEnergyGains: { photosynthesis: 1, eating: 2, predation: 3 } },
  });
  census.body(base);
  census.body({
    ...base,
    generation: 1,
    lineageRootId: 1,
    parentBodyId: 1,
    pollenParentId: 0,
    pollenRootId: 0,
    blueprintPoints: points(2),
    absoluteAgeTicks: 10,
    massPoints: points(2, 3),
    growthGenome: { growthProgram: [
      {op: 'GROW', attempts: 12, site: {id: 'a'}},
      {op: 'WAIT', ticks: 30},
      {op: 'GROW', attempts: 15, site: {id: 'b'}},
      {op: 'GROW', attempts: 22, site: {id: 'last'}},
    ] },
    growthProgramState: {
      ip: 2, growRemaining: 11, opCounts: {GROW: 10}, siteUses: new Map([['a',1]]),
    },
    growthEventsCompleted: 1, growthNodesAdded: 2, totalGrowthEnergySpent: 23.5,
    brain: { brainNode: { neuronData: {
      isBrain: true, learningUpdates: 1, deferredChanges: 6, deferredMotorChanges: 2,
      temporal: {weights: new Float64Array(3)}, temporalUpdates: 1,
      inheritedTemporalChanges: 3, deferredTemporalChanges: 1,
    } } },
    observation: { tick: 1190, regionId: 1, cellMix: '2', descent: { ancestry: [1, 0.5, 0, 0.5] } },
  });
  census.body({
    ...base,
    generation: 2,
    parentBodyId: 0,
    blueprintPoints: points(2, 0),
    absoluteAgeTicks: 120,
    energyGainedFromPredation: 1,
    observation: {
      tick: 1080,
      regionId: 1,
      cellMix: '0,2',
      descent: { ancestry: [0, 0.75] },
    },
  });
  census.mote({ kind: 'pollen' });
  census.mote({ kind: 'seed', landed: true });
  const r = census.finish();
  assert.equal(r.lightOnlyPlan, 2);
  assert.equal(r.lightOnlyBody, 3);
  assert.equal(r.lightOnlyIntake, 2);
  assert.equal(r.noNeuronPlan, 2);
  assert.equal(r.bothPlans, 1);
  assert.equal(r.noBrainDespiteNeuronPlan, 1);
  assert.equal(r.brainWithoutNeuronPlan, 1);
  assert.equal(r.trained, 1);
  assert.equal(r.inheritedLearning, 0);
  assert.equal(r.inheritedAtGrowth, 1);
  assert.equal(r.inheritedMotorAtGrowth, 1);
  assert.deepEqual(r.development, {
    sites: 3, boundedSites: 2, boundedBodies: 1, midVisit: 1, builtAtBoundedSites: 1,
    attempts: 10, grew: 1, events: 1, added: 2, energy: 23.5,
  });
  assert.deepEqual(r.sensoryHistory, { connected: 1, updated: 1, inherited: 1, inheritedAtGrowth: 1 });
  assert.equal(r.geography.areas[0].development.sites, 0);
  assert.deepEqual(r.geography.areas[1].development, r.development);
  assert.deepEqual(r.geography.areas[1].sensoryHistory, r.sensoryHistory);
  assert.equal(r.geography.areas[0].inheritedAtGrowth, 0);
  assert.equal(r.geography.areas[1].inheritedAtGrowth, 1);
  assert.equal(r.distinctRootsPaired, 1);
  assert.equal(r.mixed, 1);
  assert.equal(r.recentBirthSurvivors120Ticks.living, 1);
  assert.equal(r.ageTicks.median, 120);
  assert.equal(r.descentSample.tick, 1080);
  assert.equal(r.maternalRoots.effective, 9 / 5);
  assert.equal(r.pedigreeFounders.effective, 2.75 ** 2 / (2.25 ** 2 + 0.5 ** 2));
  assert.equal(r.pedigreeFounders.unresolvedShare, 1 - 2.75 / 3);
  assert.equal(r.pedigreeFounders.leader, 0);
  assert.equal(r.geography.privateMaternalResidents, 1);
  assert.equal(r.geography.privatePedigreeShare, 0.5 / 3);
  assert.equal(r.geography.areas[2].ageTicks.max, null);
  assert.equal(r.geography.areas[2].residentLifetimeIntake.lightShare, null);
  assert.equal(r.dispersal.landedSeeds, 1);
  assert.equal(r.residentLifetimeIntake.lightShare, 9 / 10);
  assert.equal(r.totalIntake.lightShare, 10 / 16);
});

test('distinguishes inherited spines, residual markers and small surviving bodies by region', () => {
  const census = createCensus({
    world: { tick: 1200 }, bodies: 6, motes: 0,
    divergence: { tick: 1080 }, regions: { areas: [area(0), area(1)] },
    state: { globalEnergyGains: { photosynthesis: 0, eating: 0, predation: 0 } },
  });
  function body(regionId, types, sites, edges, live = types.length) {
    const blueprintPoints = points(...types).map((p, i) => ({ ...p, segmentSite: sites[i] }));
    census.body({
      ...base, blueprintPoints, massPoints: blueprintPoints.slice(0, live),
      blueprintSprings: edges.map(([p1Index, p2Index]) => ({ p1Index, p2Index })),
      observation: { ...base.observation, regionId },
    });
  }
  // A shuffled and reversed spring still connects the inherited centers.
  body(0, [2, 2, 3], [16, 8, 24], [[0, 1], [2, 0]], 1);
  body(0, [2, 2, 2], [8, 16, -17], [[0, 1], [1, 2]], 2);
  body(0, [2, 3], [], [[0, 1]]);
  body(1, [2, 3, 3], [16, 24, 32], [[0, 1], [1, 2]]);
  body(1, [2, 3, 3, 3], [8, 16, 24, 32], [[0, 1], [1, 2], [1, 3]]);
  body(1, [2, 3, 3, 3], [8, 16, 24, 32], [[0, 1], [1, 2], [2, 3]]);
  const result = census.finish();
  assert.deepEqual(result.morphology, {
    threeCellPlans: 3, threeCellPlansWithAtLeastTwoChloroplasts: 2, oneOrTwoCellRemnants: 2,
    intactSpinePlans: 2, markedPlansUnderThreeCenters: 1,
  });
  assert.deepEqual(result.geography.areas[0].morphology, {
    ...result.morphology, threeCellPlans: 2, intactSpinePlans: 1,
  });
  assert.deepEqual(result.geography.areas[1].morphology, {
    threeCellPlans: 1, threeCellPlansWithAtLeastTwoChloroplasts: 0, oneOrTwoCellRemnants: 0,
    intactSpinePlans: 1, markedPlansUnderThreeCenters: 0,
  });
});

test('streams real specimens, skips dormant embryos and rejects truncation or trailing data', async (t) => {
  const w = await createBasin({ scale: 1, gpu: false, seed: 1321 });
  t.after(() => w.dispose());
  // Compare a census and its pedigree at the same observation boundary.
  for (let i = 0; i < 10; i++) {
    for (let step = 0; step < 120; step++) w.step();
    if (w.dispersal.motes.some(m => m.kind === 'seed')) break;
  }
  const savedTick = w.tick;
  const data = Buffer.from(await new Response(saveStream(w)).arrayBuffer());
  const r = await censusStream(Readable.from([data]));
  assert.equal(r.controller, 'neural');
  assert.equal(r.living, w.population.length);
  assert.equal(r.grips.active,w.clasps.length);
  assert.equal(r.grips.bothWays,w.clasps.filter(row=>row.forward && row.backward).length);
  assert.equal(
    r.points,
    w.population.reduce((n, b) => n + b.massPoints.length, 0),
  );
  assert.equal(r.pedigreeFounders.effective, w.divergence.effectiveFounders);
  assert.equal(
    r.trained,
    w.population.filter((b) => b.brain.brainNode?.neuronData?.learningUpdates > 0).length,
  );
  assert.equal(
    r.geography.areas.reduce((n, a) => n + a.living, 0),
    w.population.length,
  );
  assert.equal(r.dispersal.seeds, w.dispersal.motes.filter((m) => m.kind === 'seed').length);
  assert.ok(r.dispersal.seeds > 0);
  assert.equal(r.dispersal.pollen + r.dispersal.seeds, w.dispersal.motes.length);
  const raw = gunzipSync(data);
  // Keep the public fields (including trace), dropping five CPU scratch planes.
  // Reading this layout should never require a GPU or a second world.
  const end = 4 + raw.readUInt32LE();
  const header = JSON.parse(raw.subarray(4, end));
  const gpuHeader = Buffer.from(JSON.stringify({ ...header, backend: 'WebGPU' }));
  const size = Buffer.alloc(4);
  size.writeUInt32LE(gpuHeader.length);
  const plane = 4 + raw.readUInt32LE(end);
  const publicEnd = end + (header.rules >= 131 ? 11 : 10) * plane;
  const gpu = gzipSync(Buffer.concat([size, gpuHeader, raw.subarray(end, publicEnd), raw.subarray(publicEnd + 5 * plane)]));
  const gpuResult = await censusStream(Readable.from([gpu]));
  assert.deepEqual(gpuResult, { ...r, backend: 'WebGPU' });
  for (const bad of [
    data.subarray(0, -10),
    gzipSync(Buffer.concat([raw.subarray(0, publicEnd - plane), raw.subarray(publicEnd)])),
    gzipSync(raw.subarray(0, -1)),
    gzipSync(Buffer.concat([raw, Buffer.of(1)])),
  ]) {
    await assert.rejects(censusStream(Readable.from([bad])));
  }
  assert.equal(w.tick, savedTick);
});

test('a historical CPU checkpoint without a trace still streams its living specimens', async t => {
  const w = await createBasin({ scale: 1, gpu: false, seed: 1321, rules: 130 });
  t.after(() => w.dispose());
  const data = Buffer.from(await new Response(saveStream(w)).arrayBuffer());
  const result = await censusStream(Readable.from([data]));
  assert.equal(result.living, w.population.length);
  assert.equal(result.points, w.population.reduce((n, b) => n + b.massPoints.length, 0));
});

for (const controller of ['adaptive', 'genetic']) {
  test(`streams ${controller} rhythms and checks the controller, body and trailer tags`, async t => {
    const w = await createBasin({ scale: 1, gpu: false, seed: 1321, controller });
    t.after(() => w.dispose());
    for (let i = 0; i < 60; i++) w.step();
    const data = Buffer.from(await new Response(saveStream(w)).arrayBuffer());
    const result = await censusStream(Readable.from([data]));
    assert.equal(result.controller, controller);
    assert.equal(result.living, w.population.length);
    assert.equal(result.noBrain, result.living - w.population.filter(activeModulation).length);
    assert.equal(result.trained, w.population.filter(b => b.modulation?.updates > 0).length);
    assert.equal(result.trained > 0, controller === 'adaptive');
    assert.equal(result.inheritedLearning, w.population.filter(b => inspectModulation(b)?.inherited).length);

    const raw = gunzipSync(data);
    const end = 4 + raw.readUInt32LE();
    const header = JSON.parse(raw.subarray(4, end));
    const records = raw.subarray(end, -4 - header.version.length);
    function frame(text) {
      const size = Buffer.alloc(4);
      size.writeUInt32LE(Buffer.byteLength(text));
      return Buffer.concat([size, Buffer.from(text)]);
    }
    function altered(patch, trailer = header.version) {
      const changed = frame(JSON.stringify({ ...header, ...patch }));
      return censusStream(Readable.from([gzipSync(Buffer.concat([changed, records, frame(trailer)]))]));
    }
    const other = controller === 'adaptive' ? 'genetic' : 'adaptive';
    const version = `Neurogenesis/${other}-1`;
    for (const patch of [{ controller: other }, { controller: undefined }, { rules: 146 }, { policyTemplates: 1 }]) {
      await assert.rejects(altered(patch));
    }
    await assert.rejects(altered({ version, controller: other }, version));
    await assert.rejects(altered({}, version));
  });
}

test('adaptive inheritance includes sensory weights and counts each grain only once', () => {
  const census = createCensus({
    controller: 'adaptive', world: { tick: 1200 }, bodies: 1, motes: 4,
    divergence: { tick: 1080 }, regions: { areas: [area(0)] },
    state: { globalEnergyGains: { photosynthesis: 0, eating: 0, predation: 0 } },
  });
  const changes = [{ inherited: [.1] }];
  census.body({
    ...base, eyeResponses: changes,
    modulation: { gene: { enabled: true, reliance: .5 }, updates: 1, inherited: false },
  });
  census.mote({ kind: 'pollen', modulationChanges: [.2], dyeChanges: changes });
  census.mote({ kind: 'pollen', eyeChanges: changes });
  census.mote({ kind: 'pollen', dyeChanges: changes });
  census.mote({ kind: 'pollen', eyeChanges: [{ inherited: null }] });
  const result = census.finish();
  assert.equal(result.noBrain, 1);
  assert.equal(result.trained, 1);
  assert.equal(result.inheritedLearning, 1);
  assert.deepEqual(result.neuralTransfer, { inFlight: 3, fromPollen: null, fromRecipient: null });
});
