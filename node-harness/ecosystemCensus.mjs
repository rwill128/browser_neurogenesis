// Offline census, one JSON line per checkpoint, in argument order.
// node node-harness/ecosystemCensus.mjs artifacts/overnight/run-*/*.ngz > census.jsonl
// No world is created or stepped. Only one living specimen is decoded at a time.
// Counts describe survivors, including recent births still alive. They cannot
// distinguish differential reproduction from mortality or establish speciation.
// "Light only" means photosynthesis without eater or predator in the given
// plan/body, or positive light but zero other lifetime gains for intake.
// Regions describe current residents, not where all of their meals occurred.
// totalIntake also includes animals that died, counting predation as a gain
// to the recipient. It is gross intake, not new energy entering the basin.
// Adaptive noBrain counts bodies without an active modulator. Training
// updates survive loss of the circuit. Pure genetic rhythms never learn.
import { validFloorRecord } from '../sim-server/public/observatory/planFloor.mjs';
import { dimensions, populationLimit, dispersalLimit, MAX_HEADLESS_SCALE, validBodyScale } from '../sim-server/public/observatory/dimensions.mjs';
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { createGunzip } from 'node:zlib';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { TRACE_RULES } from '../sim-server/public/full-sim/js/classes/foodScent.mjs';
import { CLASP_RULES } from '../sim-server/public/full-sim/js/classes/claspGenes.mjs';
import { DYE_CHEMISTRY_RULES } from '../sim-server/public/full-sim/js/classes/dyeChemistry.mjs';
import { EYE_RESPONSE_RULES, validEyeResponses } from '../sim-server/public/full-sim/js/classes/eyeResponses.mjs';
import { inspectModulation, validModulation, validTransmission } from '../sim-server/public/full-sim/js/classes/modulation.mjs';
import { validMotion } from '../sim-server/public/full-sim/js/classes/motionGene.mjs';
import { depthOf, hasIntactSpine } from '../sim-server/public/full-sim/js/engine/segmentPlan.mjs';
import { decodeBody } from '../sim-server/public/observatory/specimens.mjs';
import { descentFrameCount } from '../sim-server/public/observatory/descent.mjs';
import { ancestralRegionFrameCount } from '../sim-server/public/observatory/ancestralRegions.mjs';

const VERSION = 'Neurogenesis/1';
const GENETIC_VERSION = 'Neurogenesis/genetic-1';
const ADAPTIVE_VERSION = 'Neurogenesis/adaptive-1';
const MB = 1024 ** 2;
const roleNames = Object.fromEntries(Object.entries(N).map(([name, id]) => [id, name]));
const ratio = (n, total) => (total ? n / total : null);
const add = (map, key, n = 1) => map.set(key, (map.get(key) ?? 0) + n);
function check(ok) {
  if (!ok) throw new Error('Invalid or incomplete Neurogenesis checkpoint');
}

// Inverse Simpson diversity is the equivalent number of equally common
// categories. Pedigree weights are expectations, not measured genome fractions.
function diversity(map, population) {
  let total = 0,
    squares = 0,
    largest = 0,
    leader = null;
  for (const [key, count] of map) {
    total += count;
    squares += count * count;
    if (count > largest) {
      largest = count;
      leader = key;
    }
  }
  return {
    count: map.size,
    effective: squares ? total ** 2 / squares : 0,
    leader,
    topShare: ratio(largest, population),
    unresolvedShare: population ? Math.max(0, 1 - total / population) : null,
  };
}

function distribution(values) {
  values.sort((a, b) => a - b);
  const at = (q) => values[Math.ceil(values.length * q) - 1] ?? null;
  return { median: at(0.5), p90: at(0.9), max: at(1) };
}

function intake(light, grazing, predation) {
  const sum = light + grazing + predation;
  return {
    light,
    grazing,
    predation,
    lightShare: ratio(light, sum),
    grazingShare: ratio(grazing, sum),
    predationShare: ratio(predation, sum),
  };
}

function anatomy(points) {
  let mask = 0;
  for (const p of points) mask |= 1 << p.nodeType;
  return {
    lightOnly: Boolean(mask & (1 << N.PHOTOSYNTHETIC)) && !(mask & ((1 << N.EATER) | (1 << N.PREDATOR))),
    noNeuron: !(mask & (1 << N.NEURON)),
  };
}

// Spine counts refer to the inherited mesh. A lone marker can be a limb
// rather than a center, and a brace can connect two nonadjacent sections.
function recordMorphology(b, all, local) {
  function count(key) {
    all[key]++;
    local[key]++;
  }
  const plan = b.blueprintPoints;
  if (plan.length === 3) {
    count('threeCellPlans');
    if (plan.filter(p => p.nodeType === N.PHOTOSYNTHETIC).length >= 2)
      count('threeCellPlansWithAtLeastTwoChloroplasts');
  }
  const live = b.massPoints.length;
  if ((live === 1 || live === 2) && plan.length > live) count('oneOrTwoCellRemnants');
  if (!plan.some(p => p.segmentSite)) return;
  if (plan.filter(p => p.segmentSite && !depthOf(p)).length < 3) count('markedPlansUnderThreeCenters');
  else if (hasIntactSpine(b)) count('intactSpinePlans');
}

function cohort() {
  return {
    living: 0,
    lightOnlyPlan: 0,
    noNeuronPlan: 0,
    bothPlans: 0,
    noBrain: 0,
    noBrainDespiteNeuronPlan: 0,
    brainWithoutNeuronPlan: 0,
    trained: 0,
  };
}

function count(group, plan, brain) {
  group.living++;
  if (plan.lightOnly) group.lightOnlyPlan++;
  if (plan.noNeuron) group.noNeuronPlan++;
  if (plan.lightOnly && plan.noNeuron) group.bothPlans++;
  if (!brain?.isBrain) {
    group.noBrain++;
    if (!plan.noNeuron) group.noBrainDespiteNeuronPlan++;
  } else if (plan.noNeuron) group.brainWithoutNeuronPlan++;
  if (brain?.learningUpdates > 0) group.trained++;
}

function sample() {
  return {
    ...cohort(),
    morphology: {
      threeCellPlans: 0, threeCellPlansWithAtLeastTwoChloroplasts: 0, oneOrTwoCellRemnants: 0,
      intactSpinePlans: 0, markedPlansUnderThreeCenters: 0,
    },
    development: {
      sites: 0, boundedSites: 0, boundedBodies: 0, midVisit: 0, builtAtBoundedSites: 0,
      attempts: 0, grew: 0, events: 0, added: 0, energy: 0,
    },
    sensoryHistory: { connected: 0, updated: 0, inherited: 0, inheritedAtGrowth: 0 },
    lightOnlyBody: 0,
    noNeuronBody: 0,
    inheritedLearning: 0,
    inheritedAtGrowth: 0,
    inheritedMotorAtGrowth: 0,
    dormantCore: { waiting: 0, expressed: 0, coefficients: 0 },
    lightOnlyIntake: 0,
    noIntake: 0,
    paired: 0,
    distinctRootsPaired: 0,
    mixed: 0,
    points: 0,
    springs: 0,
    cells: Object.fromEntries(Object.keys(N).map((k) => [k, 0])),
    ages: [],
    generations: [],
    roots: new Map(),
    founders: new Map(),
    mixes: new Map(),
    gains: [0, 0, 0],
  };
}

function observe(s, b, plan, body, brain) {
  count(s, plan, brain);
  // Resident lifetime totals, including cells that have since been lost.
  // A terminal GROW repeats forever regardless of its inherited duration.
  const d = s.development;
  const program = b.growthGenome?.growthProgram ?? [];
  const state = b.growthProgramState;
  let bounded = false;
  for (let i = 0; i < program.length; i++) {
    const op = program[i];
    if (op.op !== 'GROW') continue;
    d.sites++;
    if (!(op.attempts > 1 && i < program.length - 1)) continue;
    bounded = true;
    d.boundedSites++;
    if (state?.siteUses?.get(op.site?.id) > 0) d.builtAtBoundedSites++;
  }
  if (bounded) d.boundedBodies++;
  if (state?.growRemaining > 0) d.midVisit++;
  d.attempts += state?.opCounts?.GROW ?? 0;
  if (b.growthEventsCompleted > 0) d.grew++;
  d.events += b.growthEventsCompleted ?? 0;
  d.added += b.growthNodesAdded ?? 0;
  d.energy += b.totalGrowthEnergySpent ?? 0;
  const history = s.sensoryHistory;
  if (brain?.temporal?.weights.length) history.connected++;
  if (brain?.temporalUpdates > 0) history.updated++;
  if (brain?.inheritedTemporalChanges > 0) history.inherited++;
  if (brain?.deferredTemporalChanges > 0) history.inheritedAtGrowth++;
  if (body.lightOnly) s.lightOnlyBody++;
  if (body.noNeuron) s.noNeuronBody++;
  // Keep the original birth-only series comparable across rulesets.
  if (brain?.inheritedLearning > 0) s.inheritedLearning++;
  if (brain?.deferredChanges > 0) s.inheritedAtGrowth++;
  if (brain?.deferredMotorChanges > 0) s.inheritedMotorAtGrowth++;
  // A controller can have already expressed some channels while others
  // still wait. These are innate values and never count as learning.
  if (brain?.dormantCore) s.dormantCore.waiting++;
  if (brain?.dormantTransfers) {
    s.dormantCore.expressed++;
    s.dormantCore.coefficients += brain.dormantTransfers;
  }
  if (b.pollenParentId != null) {
    s.paired++;
    if (b.pollenRootId != null && b.pollenRootId !== b.lineageRootId) s.distinctRootsPaired++;
  }
  const a = b.observation.descent.ancestry;
  if (a.length > 2) s.mixed++;
  for (let i = 0; i < a.length; i += 2) add(s.founders, a[i], a[i + 1]);
  add(s.roots, b.lineageRootId);
  add(s.mixes, b.observation.cellMix);
  s.points += b.massPoints.length;
  s.springs += b.springs.length;
  for (const p of b.massPoints) s.cells[roleNames[p.nodeType]]++;
  s.ages.push(b.absoluteAgeTicks);
  s.generations.push(b.generation);
  const l = b.energyGainedFromPhotosynthesis,
    g = b.energyGainedFromEating,
    p = b.energyGainedFromPredation;
  if (!g && !p) {
    if (l > 0) s.lightOnlyIntake++;
    else s.noIntake++;
  }
  s.gains[0] += l;
  s.gains[1] += g;
  s.gains[2] += p;
}

function summary({ ages, generations, roots, founders, mixes, gains, ...s }) {
  return {
    ...s,
    ageTicks: distribution(ages),
    generation: distribution(generations),
    maternalRoots: diversity(roots, s.living),
    pedigreeFounders: diversity(founders, s.living),
    inheritedCellMixes: diversity(mixes, s.living),
    residentLifetimeIntake: intake(...gains),
  };
}

// Aggregate crossing events and ancestry restricted to one survey area.
// Repeated crossings count again. Shared ancestry does not imply contact
// between present residents. The survey boundaries impose no physical barrier.
export function createCensus(header) {
  const { scale, seed, habitat, backend, controls, world, regions, divergence, dispersion } = header;
  const controller = header.controller ?? 'neural';
  const all = sample(),
    local = regions.areas.map(sample);
  const recent = cohort(),
    byGeneration = new Map(),
    byStrategy = new Map();
  const motes = { pollen: 0, seeds: 0, landedSeeds: 0 };
  // Adaptive offspring can inherit individual weights from both parents.
  // There is no single policy parent to credit in that mode.
  const neuralTransfer = controller === 'adaptive'
    ? { inFlight: 0, fromPollen: null, fromRecipient: null }
    : { inFlight: 0, fromPollen: 0, fromRecipient: 0 };
  function body(b) {
    const plan = anatomy(b.blueprintPoints),
      actual = anatomy(b.massPoints);
    const m = controller === 'adaptive' && inspectModulation(b);
    const brain = m ? { isBrain: m.active, learningUpdates: m.updates, inheritedLearning: Number(m.inherited) }
      : b.brain?.brainNode?.neuronData;
    if (controller === 'neural' && b.pollenParentId != null && b.policyParentId != null && brain?.inheritedLearning > 0) {
      if (b.policyParentId === b.pollenParentId) neuralTransfer.fromPollen++;
      else if (b.policyParentId === b.parentBodyId) neuralTransfer.fromRecipient++;
    }
    const region = local[b.observation.regionId];
    check(region && Number.isSafeInteger(b.generation));
    recordMorphology(b, all.morphology, region.morphology);
    observe(all, b, plan, actual, brain);
    observe(region, b, plan, actual, brain);
    if (b.parentBodyId != null && b.observation.tick > world.tick - 120) count(recent, plan, brain);
    if (!byGeneration.has(b.generation)) byGeneration.set(b.generation, cohort());
    count(byGeneration.get(b.generation), plan, brain);
    const strategy = (plan.lightOnly ? 'lightOnly' : 'other') + (plan.noNeuron ? 'NoNeuron' : 'Neuron');
    if (!byStrategy.has(strategy)) byStrategy.set(strategy, new Map());
    add(byStrategy.get(strategy), b.lineageRootId);
  }

  function mote(m) {
    if (m.kind === 'seed') {
      motes.seeds++;
      if (m.landed) motes.landedSeeds++;
    } else {
      check(m.kind === 'pollen');
      motes.pollen++;
      if (controller === 'adaptive') {
        if (m.modulationChanges || m.eyeChanges?.some(r => r.inherited) ||
            m.dyeChanges?.some(r => r.inherited)) neuralTransfer.inFlight++;
      } else if (controller === 'neural' && (m.template !== undefined || m.policy)) neuralTransfer.inFlight++;
    }
  }

  function finish() {
    check(all.living === header.bodies && motes.pollen + motes.seeds === header.motes);
    const occupancy = new Map(),
      founderAreas = new Map(),
      traffic = { bodies: 0, seeds: 0, pollen: 0 };
    for (const s of local) {
      for (const root of s.roots.keys()) add(occupancy, root);
      for (const id of s.founders.keys()) add(founderAreas, id);
    }
    let privatePedigreeMass = 0;
    for (const [id, mass] of all.founders) if (founderAreas.get(id) === 1) privatePedigreeMass += mass;
    let privateResidents = 0,
      privateRoots = 0;
    const areas = regions.areas.map(
      ({
        id,
        name,
        depth,
        light,
        nutrients,
        viscosity,
        births,
        deaths,
        seedBirths,
        introduced,
        arrivals,
        departures,
      }) => {
        const s = local[id];
        let privateCount = 0;
        for (const [root, n] of s.roots) {
          if (occupancy.get(root) === 1) {
            privateCount += n;
            privateRoots++;
          }
        }
        privateResidents += privateCount;
        for (const k of Object.keys(traffic)) traffic[k] += arrivals[k];
        return {
          id,
          name,
          depth,
          light,
          nutrients,
          viscosity,
          births,
          deaths,
          seedBirths,
          ...(introduced && {introduced}),
          arrivals,
          departures,
          privateMaternalResidents: privateCount,
          ...summary(s),
        };
      },
    );
    const strategies = {};
    for (const [key, roots] of byStrategy) {
      const living = [...roots.values()].reduce((a, b) => a + b, 0);
      strategies[key] = { living, maternalRoots: diversity(roots, living) };
    }
    const { tick, pairedBirths, hybridBirths, branches, contrasts, replacements, candidates } = divergence;
    const removed = header.state.globalEnergyGains;
    return {
      seed,
      habitat,
      scale,
      ...(header.bodyScale === .5 && { bodyScale:header.bodyScale }),
      backend,
      controller,
      rules: header.rules ?? 1,
      controls,
      ...world,
      ...(header.planFloor && {planFloor:header.planFloor}),
      ...summary(all),
      totalIntake: intake(
        all.gains[0] + removed.photosynthesis,
        all.gains[1] + removed.eating,
        all.gains[2] + removed.predation,
      ),
      recentBirthSurvivors120Ticks: recent,
      byGeneration: Object.fromEntries(byGeneration),
      strategies,
      dispersal: { ...dispersion, ...motes },
      neuralTransfer,
      descentSample: { tick, pairedBirths, hybridBirths, branches, contrasts, replacements, candidates },
      geography: {
        crossings: traffic,
        privateMaternalRoots: privateRoots,
        privateMaternalResidents: privateResidents,
        privatePedigreeShare: ratio(privatePedigreeMass, all.living),
        areas,
      },
    };
  }
  return { body, mote, finish };
}

// Length-prefixed records. Skipping a large plane, donor,
// embryo or history consumes bytes without allocating a buffer of that size.
async function inspect(chunks, visitBody) {
  const input = chunks[Symbol.asyncIterator]();
  let buffer = Buffer.alloc(0);
  async function exact(n, skip = false) {
    const result = skip ? null : Buffer.allocUnsafe(n);
    for (let i = 0; i < n; ) {
      if (!buffer.length) {
        const next = await input.next();
        check(!next.done);
        buffer = next.value;
      }
      const used = Math.min(n - i, buffer.length);
      if (!skip) buffer.copy(result, i, 0, used);
      buffer = buffer.subarray(used);
      i += used;
    }
    return result;
  }
  async function frame(skip = false, limit = 16 * MB, required) {
    const length = (await exact(4)).readUInt32LE();
    check(length <= limit && (required === undefined || length === required));
    return exact(length, skip);
  }
  const h = JSON.parse(await frame(false, 32 * MB));
  const adaptive = h.version === ADAPTIVE_VERSION;
  const rhythm = adaptive || h.version === GENETIC_VERSION;
  check(rhythm ? h.controller === (adaptive ? 'adaptive' : 'genetic') && h.rules >= 147 && h.policyTemplates === 0
    : h.version === VERSION && h.controller === undefined);
  const eyes = rhythm && h.rules >= EYE_RESPONSE_RULES;
  const receptors = rhythm && h.rules >= DYE_CHEMISTRY_RULES;
  const area = h.scale ** 2,
    bytes = area * 96 ** 2 * 4;
  const bounded = (n, max) => Number.isSafeInteger(n) && n >= 0 && n <= max;
  check(
    ['CPU', 'WebGPU'].includes(h.backend) &&
      (h.bodyScale === undefined || validBodyScale(h.bodyScale, h.rules)) &&
      bounded(h.scale, MAX_HEADLESS_SCALE) &&
      h.scale > 0 &&
      bounded(h.bodies, populationLimit(area, h.rules ?? 1)) &&
      bounded(h.particles, 1200 * area) &&
      bounded(h.motes, dispersalLimit(area, h.rules ?? 1)) &&
      bounded(h.donors, h.motes + h.bodies) &&
      h.state.simulationStep === h.world.tick &&
      validFloorRecord(h.planFloor, h.rules, h.world.tick) &&
      h.bodies === dimensions(h.scale, h.rules ?? 1, h.habitat).founders + (h.planFloor?.introduced ?? 0) +
        h.world.births - h.world.deaths,
  );
  check(h.rules >= 3 ? bounded(h.policyTemplates, h.motes) : h.policyTemplates === undefined);
  check(h.rules >= 58 ? bounded(h.dormantTemplates, h.policyTemplates) : h.dormantTemplates === undefined);
  const descentFrames = descentFrameCount(h.descent, h.bodies);
  const comparisonFrames = ancestralRegionFrameCount(h.ancestralRegions, h.bodies, h.motes, h);
  const census = createCensus(h);
  const planes = (h.backend === 'CPU' ? 15 : 10) + Number(h.rules >= TRACE_RULES);
  for (let i = 0; i < planes; i++) await frame(true, bytes, bytes);
  await frame(true, bytes * 8);
  for (let i = 0; i < h.particles; i += 2048) await frame(true);
  let points=0;
  for (let i = 0; i < h.bodies; i++) {
    const body = decodeBody(await frame(), h.state, h.rules ?? 1, h.bodyScale);
    check(rhythm ? validMotion(body.motionGene, undefined, h.rules) : body.motionGene === undefined);
    check(adaptive ? validModulation(body, h.rules) : body.modulation === undefined);
    check(eyes ? validEyeResponses(body) : body.eyeResponses === undefined);
    check(receptors ? validEyeResponses(body, true) : body.dyeReceptors === undefined);
    if (rhythm) check(body.brain.brainNode === null && !body.latePolicy &&
      (adaptive || !body.observation?.experience?.updates) && body.massPoints.every(p => !p.neuronData?.isBrain));
    points+=body.massPoints.length;
    census.body(body);
    visitBody?.(body);
  }
  const grips={active:0,transferring:0,bothWays:0,cleaning:0,oldest:0};
  check(h.rules >= CLASP_RULES ? bounded(h.clasps,Math.floor(points/2)) : h.clasps===undefined);
  for(let i=0;i<h.clasps;i+=2048){
    const rows=JSON.parse(await frame());
    check(Array.isArray(rows) && rows.length===Math.min(2048,h.clasps-i));
    for(const r of rows) {
      check(Number.isFinite(r.flow) && bounded(r.age,h.world.tick) && r.age>0);
      grips.active++;
      if(r.flow) grips.transferring++;
      if(r.forward>0 && r.backward>0) grips.bothWays++;
      if(r.scrubA>0 || r.scrubB>0) grips.cleaning++;
      grips.oldest=Math.max(grips.oldest,r.age);
    }
  }
  for (let i = 0; i < h.donors; i++) await frame(true);
  const policyFrames = 2 * (h.policyTemplates ?? 0) + (h.dormantTemplates ?? 0);
  for (let i = 0; i < policyFrames; i++) await frame(true);
  for (let i = 0; i < h.motes; i += 2048) {
    const batch = JSON.parse(await frame());
    check(batch.length === Math.min(2048, h.motes - i));
    for (const m of batch) {
      check(adaptive && m.kind === 'pollen' ? validTransmission(m.modulationChanges) : m.modulationChanges === undefined);
      // Donor genomes are skipped, so only check the sensory release tags.
      check(eyes && m.kind === 'pollen' ? Array.isArray(m.eyeChanges) : m.eyeChanges === undefined);
      check(receptors && m.kind === 'pollen' ? Array.isArray(m.dyeChanges) : m.dyeChanges === undefined);
      census.mote(m);
      if (m.kind === 'seed') await frame(true);
      else if (m.template !== undefined) {
        check(m.passesPolicy === true && bounded(m.template, h.policyTemplates - 1));
        await frame(true);
      }
    }
  }
  for (let i = 0; i < descentFrames; i++) await frame(true, h.descent ? 16 * MB : 192 * MB);
  for (let i = 0; i < comparisonFrames; i++) await frame(true);
  check((await frame(false, 128)).toString() === h.version);
  check(!buffer.length && (await input.next()).done);
  const result=census.finish();
  if(h.rules >= CLASP_RULES) result.grips=grips;
  return result;
}

// Optional read-only visitor for sampling a bounded number of living
// specimens without materializing a second world or waking dormant seeds.
export function censusStream(compressed, visitBody) {
  return pipeline(compressed, createGunzip({ chunkSize: 256 * 1024 }), chunks => inspect(chunks, visitBody));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length < 3) {
    console.error('Usage: node node-harness/ecosystemCensus.mjs checkpoint.ngz [checkpoint.ngz ...]');
    process.exitCode = 1;
  }
  for (const file of process.argv.slice(2)) {
    const result = await censusStream(createReadStream(file, { highWaterMark: 256 * 1024 }));
    console.log(JSON.stringify({ file, ...result }));
  }
}
