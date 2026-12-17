#!/usr/bin/env node
/** Opt-in, reduced laboratory fixture. See docs/TRAIT-ACCESS.md. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { Founder } from '../sim-server/public/observatory/founders.mjs';
import { EyeTargetType, NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';

const roles = Object.fromEntries(Object.entries(N).map(([key, value]) => [value, key]));
const profiles = b => [b.growthGenome, ...b.growthGenome.growthStages.map(s => s.profile)];

async function fixture(seed, rules) {
  // Only this CLI's founder construction is intercepted. Keep the first
  // triangle of each normal scaffold, before its controller is initialized.
  const original = Founder.prototype.createShape;
  Founder.prototype.createShape = function (x, y) {
    original.call(this, x, y);
    this.blueprintPoints.length = 3;
    this.blueprintSprings = this.blueprintSprings.filter(e => e.p1Index < 3 && e.p2Index < 3);
    assert.equal(this.blueprintSprings.length, 3);
    for (const [i, p] of this.blueprintPoints.entries()) {
      p.nodeType = i === 0 ? N.SWIMMER : N.PHOTOSYNTHETIC;
      p.neuronDataBlueprint = null;
      p.canBeGrabber = false;
      delete p.eyeTargetType;
    }
    for (const profile of profiles(this))
      profile.newNodeTypeWeights = profile.newNodeTypeWeights.filter(e => e.nodeType !== N.NEURON);
    this._instantiatePhenotypeFromBlueprint(x, y);
    this._calculateBlueprintRadius();
  };
  try {
    const w = await createBasin({ seed, scale: 1, gpu: false, rules });
    assert.equal(w.dispersal.motes.length, 0);
    for (const b of w.population) {
      b.dispersalGenes.allocation = 0;
      assert.equal(b.brain.brainNode, null);
      assert(b.massPoints.every(p => !p.neuronData && !p.canBeGrabber && p.nodeType !== N.EYE));
      assert(profiles(b).every(p => p.newNodeTypeWeights.every(e => e.nodeType !== N.NEURON)));
    }
    return w;
  } finally {
    Founder.prototype.createShape = original;
  }
}

// A fork has a central triangle with three distinct adjacent triangles.
// A chain of triangles also has high-degree vertices, so degree alone fails.
function fork(b) {
  if (b.blueprintPoints.length < 6) return false;
  const edges = b.blueprintPoints.map(() => new Set());
  for (const { p1Index: i, p2Index: j } of b.blueprintSprings) {
    edges[i].add(j);
    edges[j].add(i);
  }
  const third = (i, j, k) => [...edges[i]].find(p => p !== k && edges[j].has(p));
  for (let i = 0; i < edges.length; i++) for (const j of edges[i]) for (const k of edges[j]) {
    if (i >= j || j >= k || !edges[i].has(k)) continue;
    const tips = new Set([third(i, j, k), third(j, k, i), third(k, i, j)]);
    if (!tips.has(undefined) && tips.size === 3) return true;
  }
  return false;
}

function fingerprint(nd) {
  const hash = createHash('sha256');
  for (const matrix of [nd.weightsIH, nd.weightsHH, nd.weightsHO])
    for (const row of matrix) hash.update(row instanceof Float64Array ? row : Float64Array.from(row));
  return hash.digest('hex').slice(0, 16);
}

async function run(seed, ticks, rules) {
  const w = await fixture(seed, rules);
  const first = { inheritedGrip: null, inheritedForeignEye: null, liveGrip: null, liveForeignEye: null };
  const tissues = {}, observed = new WeakSet(), probes = new WeakMap();
  const report = { fixture: 'reduced laboratory triangle', rules: w.rules, seed, ticks, founders: w.founders,
    neuralBirths: 0, trained: 0, tissues, first };
  const mark = (key, b, data) => {
    first[key] ??= { tick: w.tick, id: b.id, generation: b.generation, ...data };
  };
  try {
    for (let t = 0; t <= ticks; t++) {
      if (t) w.step();
      for (const b of w.population) {
        const nd = b.brain?.brainNode?.neuronData;
        if (!observed.has(b)) {
          observed.add(b);
          for (const p of b.blueprintPoints) {
            tissues[roles[p.nodeType]] ??= t;
            if (p.canBeGrabber) mark('inheritedGrip', b);
            if (p.nodeType === N.EYE && p.eyeTargetType === EyeTargetType.FOREIGN_BODY_POINT)
              mark('inheritedForeignEye', b);
          }
          if (b.dispersalGenes.allocation > 0) mark('pollenAllocation', b);
          if (b.pollenParentId != null) mark('germination', b, { donor: b.pollenParentId });
          if (!first.fork && fork(b)) mark('fork', b, { points: b.blueprintPoints.length });
          if (b.blueprintPoints.some(p => p.nodeType === N.NEURON)) {
            assert(nd?.weightsHH);
            report.neuralBirths++;
            mark('neuralBirth', b, { inputs: nd.inputVectorSize, hidden: nd.hiddenLayerSize,
              outputs: nd.outputVectorSize, inherited: nd.inheritedLearning });
            if (nd.inheritedLearning > 0) mark('transfer', b, { amount: nd.inheritedLearning });
            probes.set(b, { matrix: nd.weightsIH, hash: fingerprint(nd) });
          }
        }
        if (!first.liveGrip && b.massPoints.some(p => p.canBeGrabber)) mark('liveGrip', b);
        if (!first.liveForeignEye && b.massPoints.some(p =>
          p.nodeType === N.EYE && p.eyeTargetType === EyeTargetType.FOREIGN_BODY_POINT)) mark('liveForeignEye', b);
        if (!probes.has(b) || !nd?.pendingState) continue;
        const probe = probes.get(b);
        if (!first.organInput) {
          assert(nd.pendingState.every(Number.isFinite));
          const channels = nd.policyLayout.inputs.filter((key, i) => key.startsWith('organ/') && nd.pendingState[i] !== 0).length;
          if (channels) mark('organInput', b, { channels });
        }
        if (!first.sighting && b.massPoints.some(p => p.nodeType === N.EYE && p.seesTarget)) mark('sighting', b);
        if (!probe.swam && b.massPoints.some(p => p.nodeType === N.SWIMMER && p.swimmerActuation?.magnitude > 0)) {
          probe.swam = true;
          mark('swimmerCommand', b);
        }
        if (probe.trained) continue;
        if (nd.learningUpdates > 0) {
          probe.trained = true;
          report.trained++;
          // Exclude a new matrix after a topology change from this comparison.
          if (probe.swam && nd.weightsIH === probe.matrix && !first.weightChange) {
            const after = fingerprint(nd);
            if (after !== probe.hash) mark('weightChange', b, { before: probe.hash, after });
          }
        }
      }
    }
    console.log(JSON.stringify({ ...report, living: w.population.length, births: w.births,
      deaths: w.deaths, maxGeneration: w.maxGeneration, dispersal: w.dispersal.stats }, null, 2));
  } finally {
    w.dispose();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: {
    rules: { type: 'string' }, seed: { type: 'string', default: '1321' }, ticks: { type: 'string', default: '5800' },
  } });
  const seed = Number(values.seed), ticks = Number(values.ticks);
  assert(Number.isSafeInteger(seed) && Number.isSafeInteger(ticks) && ticks >= 0, 'Use an integer seed and nonnegative ticks.');
  await run(seed, ticks, values.rules === undefined ? undefined : Number(values.rules));
}
