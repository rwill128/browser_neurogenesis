import { planClass } from './planClass.mjs';
import { featureRecord, validFeatures } from './worldFeatures.mjs';
import { JAW_RULES, JAW_FIELDS, sameJawGenes } from '../full-sim/js/classes/jawGenes.mjs';
import { SHAFT_FORK_RULES } from '../full-sim/js/engine/shaftForks.mjs';
import { hasShelves, EYE_SPAWN_RULES, validEyeSetting } from './dimensions.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { EPOCH_RULES, REGIONAL_RULES, epochAt, noteEpoch, validEpochData } from './epochs.mjs';
import { REMNANT_RULES, validRemnantIndex } from './remnantView.mjs';
import { DYE_CHEMISTRY_RULES, validChemistry, validExposure } from '../full-sim/js/classes/dyeChemistry.mjs';
import { EYE_RESPONSE_RULES, validEyePlan, validEyeRelease, validEyeResponses } from '../full-sim/js/classes/eyeResponses.mjs';
import { validModulation, validModulationGene, validTransmission } from '../full-sim/js/classes/modulation.mjs';
import { validMotion, DEPTH_SENSE_RULES, PURSUIT_RULES } from '../full-sim/js/classes/motionGene.mjs';
import { validDepthSense } from '../full-sim/js/classes/depthSense.mjs';
import { restoreMeals } from './restoreMeals.mjs';
import { AFFINITY_RULES } from '../full-sim/js/classes/dyeAffinity.mjs';
import { FANG_BIAS_RULES } from '../full-sim/js/classes/fangControl.mjs';
import { MOTOR_GAIN_FIELDS, MOTOR_GAIN_RULES, sameMotorGains } from '../full-sim/js/classes/motorGains.mjs';
import { KIN_RULES } from '../full-sim/js/classes/kinGene.mjs';
import { TOUCH_RULES } from '../full-sim/js/classes/touchResponse.mjs';
import { RENEWAL_RULES, LOCAL_RENEWAL_RULES } from '../full-sim/js/classes/renewal.mjs';
import { FRINGE_RULES } from '../full-sim/js/classes/mouthFringe.mjs';
import { FILTER_RULES } from '../full-sim/js/classes/filterGenes.mjs';
import { VENOM_RULES, VENOM_FIELDS, WEAPON_FIELDS, sameWeaponGenes } from '../full-sim/js/classes/thornVenom.mjs';
import { CLASP_RULES, CLASP_FIELDS, sameClaspGenes } from '../full-sim/js/classes/claspGenes.mjs';
import { RESPONSE_RULES, RESPONSE_FIELDS, sameResponse } from '../full-sim/js/classes/membraneResponse.mjs';
import { PARENT_GRIP_RULES, validParentGrip } from './parentGrip.mjs';
import { GRIP_HISTORY_RULES, hasOpenGrip, validGripHistory, validOpenCombat } from './gripHistory.mjs';
import { DEFENSE_RULES, FANG_GENES, FANG_POINT_FIELDS } from '../full-sim/js/classes/fangDefense.mjs';
import { CHANGE_RULES } from '../full-sim/js/classes/traceAdaptation.mjs';
import { POLARITY_RULES, TRACE_RULES } from '../full-sim/js/classes/foodScent.mjs';
import { SOLUTE_LIMIT, SOLUTE_RULES } from './solute.mjs';
import { PROVISION_RULES, FOOD_YIELD } from '../full-sim/js/classes/provisions.mjs';
import { PLANKTON_RULES, grainMass } from '../full-sim/js/classes/plankton.mjs';
import { UPTAKE_RULES, feeder } from '../full-sim/js/classes/uptake.mjs';
import { RECEPTOR_RULES, DIRECTIONAL_RULES } from '../full-sim/js/classes/receptorGenes.mjs';
import { EXCHANGE_RULES, RECYCLING_RULES } from '../full-sim/js/classes/recycling.mjs';
import { MEMBRANE_RULES, sameMembrane } from '../full-sim/js/classes/membrane.mjs';
import { CREDIT_TIME_RULES } from '../full-sim/js/classes/creditTime.mjs';
import { ANTICIPATION_RULES } from '../full-sim/js/classes/expectation.mjs';
import { SURFACE_RULES, LOCAL_COAT_RULES, sameSurface } from '../full-sim/js/classes/surfaceGenes.mjs';
import { PATH_RULES, validPath } from './lifePath.mjs';
import { INVESTMENT_RULES, validInvestment } from '../full-sim/js/classes/investment.mjs';
import { LIFE_RULES } from '../full-sim/js/engine/germline.mjs';
import { validExperience } from './experience.mjs';
import { PASSAGE_RULES } from './passages.mjs';
import { SEED_DIET_RULES, SEED_JAW_RULES, validBite, validDiet } from './seedDiet.mjs';
import { OPENING_RULES, validOpening, validSolarWork } from './seedOpening.mjs';
import { SEED_TRAVEL_RULES, validSeedGenes, responseTime } from './seedTravel.mjs';
import { PRESSURE_RULES } from './seedPressure.mjs';
import { OCEAN_RULES, EXPOSURE_LIMIT } from './seaExposure.mjs';
import { validJourney } from './seedJourney.mjs';
import { retainMotorChoices } from './motorChoice.mjs';
import { validSource } from './alleleSource.mjs';
import { donorState } from './donor-state.mjs';
import { validProofs, validPointProof } from '../full-sim/js/engine/materialIdentity.mjs';
import { validGrowthTiming } from '../full-sim/js/engine/developmentTiming.mjs';
import { sameRetention } from '../full-sim/js/classes/retention.mjs';
import { checkedTemporalGene, MAP_HISTORY_RULES, validSeedLearning } from '../full-sim/js/classes/temporal.mjs';
import { validPendingTemporal } from '../full-sim/js/classes/deferredPolicy.mjs';
import { validCoupling } from '../full-sim/js/classes/propulsion.mjs';
import { MAX_PARTICLE_RADIUS } from '../full-sim/js/classes/Particle.js';
import { validCommandColumns } from '../full-sim/js/classes/commandFeedback.mjs';
import { dormantSize, validDormantController } from '../full-sim/js/classes/dormantCore.mjs';
import { motorFlow, setMotorFlow } from '../full-sim/js/classes/motorFlow.mjs';
import { captureRngSnapshot, applyRngSnapshot } from '../full-sim/js/engine/rngState.mjs';
import { suspendBindings, releaseBindings, restoreLedger } from './basinBindings.mjs';
import { DEFAULT_MINIMUM, FLOOR_INTERVAL, validFloorRecord } from './planFloor.mjs';
import { createBasin, dimensions, habitats, validateRules, populationLimit, dispersalLimit, MOTES_PER_AREA } from './world.mjs';
import { descentFrameCount } from './descent.mjs';
import { ancestralRegionFrameCount, restoreAncestralRegions } from './ancestralRegions.mjs';
import { policySize, policyTable, temporalCapacity, readTemporalSuffix } from './pollen-policy.mjs';
import { compactRelease, releaseLength, releaseValues } from './drifting-policy.mjs';
import { donorFrame, restDonor } from './dormant-donor.mjs';
import { seedFrame, restSeed } from './dormant-seed.mjs';
import {
  encodeBody,
  decodeBody,
  encodeParticles,
  decodeParticles,
  encodeGamete,
  decodeGamete,
  selfContactReceipt,
  sequentialWriter,
} from './specimens.mjs';

// A gzip member of length-prefixed binary frames. Each specimen owns its
// reference graph. No whole-world JSON, cloned population or float rounding.
const VERSION = 'Neurogenesis/1';
// An older engine must refuse a genetic save instead of silently giving
// every animal a different controller on its next growth event.
const GENETIC_VERSION = 'Neurogenesis/genetic-1';
const ADAPTIVE_VERSION = 'Neurogenesis/adaptive-1';
const text = new TextEncoder(),
  decode = new TextDecoder('utf-8', { fatal: true });
const json = (data) => text.encode(JSON.stringify(data));
const raw = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
const scalars = ['tick', 'births', 'deaths', 'changed', 'maxGeneration', 'paintVersion'];
const fields = [
  'simulationStep',
  'nextSoftBodyId',
  'mutationStats',
  'instabilityTelemetry',
  'globalEnergyCosts',
  'globalEnergyGains',
];
const select = (obj, keys) => Object.fromEntries(keys.map((k) => [k, obj[k]]));
const chunk = 2048;
const check = (ok) => {
  if (!ok) throw new Error('Invalid or incompatible Neurogenesis checkpoint.');
};
function sameTemporalGene(a, b) {
  return b && a.mask === b.mask && a.halfLife === b.halfLife && a.rate === b.rate &&
    a.mix === b.mix && a.creditDecay === b.creditDecay && a.anticipation === b.anticipation && sameRetention(a, b);
}
function sameForkSite(a, b) {
  return a === b || (a && b && a.group === b.group && a.copy === b.copy && a.role === b.role && a.on === b.on);
}
function planes({ state, fluid, checkpoint }) {
  return [
    state.nutrientField,
    state.lightField,
    state.viscosityField,
    checkpoint.baseNutrients,
    checkpoint.baseLight,
    fluid.Vx,
    fluid.Vy,
    fluid.densityR,
    fluid.densityG,
    fluid.densityB,
    ...(fluid.foodTrace ? [fluid.foodTrace] : []),
    ...(fluid.solver ? [] : [fluid.Vx0, fluid.Vy0, fluid.densityR0, fluid.densityG0, fluid.densityB0]),
  ];
}

// Only the motor samples in the current frame travel with a save. Point
// indices refer to the ordered cells of this specimen at this exact tick.
function withMotorSamples(body) {
  let rows;
  for (let i = 0; i < body.massPoints.length; i++) {
    const point = body.massPoints[i];
    if (point.nodeType !== 5 && point.nodeType !== 7) continue;
    const flow = motorFlow(point);
    if (flow) (rows ??= []).push(i, flow.x, flow.y);
  }
  return rows && { ...body.observation, motorSamples: rows };
}

function restoreMotorSamples(body) {
  const rows = body.observation.motorSamples;
  if (rows === undefined) return;
  check(Array.isArray(rows) && rows.length % 3 === 0 && rows.length <= body.massPoints.length * 3);
  let last = -1;
  for (let i = 0; i < rows.length; i += 3) {
    const index = rows[i], x = rows[i + 1], y = rows[i + 2];
    check(Number.isInteger(index) && index > last && index < body.massPoints.length);
    const p = body.massPoints[index];
    check((p.nodeType === 5 || p.nodeType === 7) && Number.isFinite(x) && Number.isFinite(y) &&
      Number.isFinite(Math.fround(x)) && Number.isFinite(Math.fround(y)));
    setMotorFlow(p, x, y);
    last = index;
  }
  delete body.observation.motorSamples;
}

function* records(w, tick, onProgress, { encodeBody, encodeParticles, encodeGamete }, reusable) {
  const { state, fluid, checkpoint, dispersal } = w;
  const donors = new Map();
  for (const b of w.population) {
    const genome = dispersal.cachedGamete(b);
    if (genome) donors.set(b.id, genome);
  }
  for (const m of dispersal.motes) if (m.donor) donors.set(donorState(m.donor).record.id, m.donor);
  const policies = w.rules >= 3 ? policyTable(dispersal.motes) : null;
  const header = {
    version: w.controller === 'adaptive' ? ADAPTIVE_VERSION : w.controller === 'genetic' ? GENETIC_VERSION : VERSION,
    ...(w.controller && { controller: w.controller }),
    ...(checkpoint.motorSamples ? { motorSamples: true } : {}),
    ...(w.rules > 1 ? { rules: w.rules } : {}),
    ...(w.epochOrigin !== undefined && { epochOrigin: w.epochOrigin }),
    ...(w.epochCensus && { epochCensus: w.epochCensus }),
    ...(w.regionalStart !== undefined && { regionalStart: w.regionalStart }),
    ...(w.rules >= REGIONAL_RULES && {
      recolonization: checkpoint.recolonizationSnapshot(),
      bankRecolonization: checkpoint.bankRecolonizationSnapshot(),
    }),
    seed: w.seed,
    habitat: w.habitat,
    scale: w.scale,
    ...(w.bodyScale === .5 && {bodyScale:w.bodyScale}),
    ...(w.rules >= EYE_SPAWN_RULES && {spawnEyes:w.spawnEyes}),
    ...featureRecord(w),
    backend: fluid.backend,
    controls: w.controls,
    ...(w.planFloor.enabled || w.planFloor.introduced || w.planFloor.minimum !== DEFAULT_MINIMUM
      ? {planFloor:{...w.planFloor}} : {}),
    cursor: captureRngSnapshot(checkpoint.rng),
    emissionDebt: checkpoint.emissionDebt,
    previousIntake: checkpoint.previousIntake,
    regions: w.regions.snapshot(),
    rocks: w.rocks,
    world: { ...select(w, scalars), admissions: w.admissions },
    state: select(state, fields),
    history: w.history,
    events: w.events,
    ripples: w.ripples,
    dispersion: dispersal.stats,
    divergence: w.checkpoint.divergence,
    bodies: w.population.length,
    ...(w.clasps && { clasps: w.clasps.length }),
    particles: state.particles.length,
    donors: donors.size,
    ...(policies ? { policyTemplates: policies.rows.length } : {}),
    ...(w.rules >= 58 ? { dormantTemplates: policies.rows.reduce((n, p) => n + Number(p.dormant !== undefined), 0) } : {}),
    motes: dispersal.motes.length,
  };
  // At the largest scales the pedigree alone can exceed the original
  // 192 MiB frame. Keep legacy worlds byte-compatible with existing saves.
  const archive = w.rules >= 26 || w.scale > 16 ? w.descent.archive() : null;
  if (archive) header.descent = archive.meta;
  const passages = w.passages;
  if (passages) header.passages = checkpoint.passageSnapshot();
  if (w.rules >= 97) header.cohorts = checkpoint.cohortSnapshot();
  const observer = w.ancestralRegions, comparison = observer?.archive(w);
  if (comparison) header.ancestralRegions = comparison.meta;
  yield json(header);
  for (const plane of planes(w)) yield raw(plane);
  yield raw(fluid.pendingInputs());
  for (let i = 0; i < header.particles; i += chunk)
    yield encodeParticles(state.particles.slice(i, i + chunk));
  for (let i = 0; i < header.bodies; i++) {
    if (i % 128 === 0) onProgress(0.1 + (0.68 * i) / header.bodies);
    const body = w.population[i];
    yield encodeBody(body, checkpoint.motorSamples ? withMotorSamples(body) : undefined);
  }
  onProgress(0.8);
  // Only stable IDs, cell indices and the current ledger cross this boundary.
  if (w.clasps) for (let i=0;i<w.clasps.length;i+=chunk) yield json(w.clasps.slice(i,i+chunk));
  // Gametes are shared by all grains from a single donor, even after its death.
  for (const donor of donors.values()) yield donorFrame(donor, encodeGamete, !!reusable);
  if (policies) {
    for (const { inputs, outputs, hidden, origins, temporal, proofs, innate, controllerOrigin, dormant } of policies.rows) {
      // Old templates retain their exact bytes. Waiting innate links have
      // a separate raw frame, never a JSON number or part of a live suffix.
      const layout = { inputs, outputs, hidden, origins, temporal, proofs, controllerOrigin };
      if (dormant !== undefined) {
        const { origin, width, inputs, outputs, proofs } = dormant;
        layout.dormant = { origin, width, inputs, outputs, proofs };
      }
      yield json(layout);
      yield raw(innate);
      if (dormant !== undefined) yield raw(dormant.values);
    }
  }
  for (let i = 0; i < header.motes; i += chunk) {
    const group = dispersal.motes.slice(i, i + chunk);
    yield json(group.map(m => {
      // Reading .embryo explicitly would fully wake every dormant seed.
      const fields = Object.create(null);
      for (const key of Object.keys(m))
        if (key !== 'embryo' && key !== 'donor' && key !== 'policy') fields[key] = m[key];
      fields.source = donorState(m.donor)?.record.id;
      if (m.policy) {
        fields.template = policies.ids.get(m.policy.template);
        if (m.policy.template.temporal)
          fields.temporalSize = releaseLength(m.policy) - m.policy.template.innate.length;
      }
      return fields;
    }));
    for (const m of group) {
      if (m.kind === 'seed') yield seedFrame(m, encodeBody);
      else if (m.policy) yield raw(releaseValues(m.policy, reusable));
    }
  }
  onProgress(0.92);
  if (archive) {
    for (const entries of archive.batches()) yield json(entries);
  } else yield json(w.descent.snapshot());
  if (comparison) for (const batch of comparison.batches()) yield json(batch);
  if (w.tick !== tick || w.paintVersion !== header.world.paintVersion || w.ancestralRegions !== observer || w.passages !== passages)
    throw new Error('The world changed while saving. Pause before creating a checkpoint.');
  yield text.encode(header.version);
  onProgress(1);
}

// The browser stream and the Node block writer share one record order.
export function checkpointFrames(world, onProgress = () => {}) {
  const frames = (async function* () {
    const tick = world.tick;
    await world.fluid.settled();
    yield* records(world, tick, onProgress, { encodeBody, encodeParticles, encodeGamete });
  })();
  return new ReadableStream({
    async pull(controller) {
      const { value, done } = await frames.next();
      if (done) return controller.close();
      const length = new Uint8Array(4);
      new DataView(length.buffer).setUint32(0, value.length, true);
      controller.enqueue(length);
      // CompressionStream rejects views backed by SharedArrayBuffer.
      // The block writer below already copies into private output buffers.
      if (value.length) controller.enqueue(value.buffer instanceof ArrayBuffer ? value : Uint8Array.from(value));
    },
    cancel() {
      return frames.return();
    },
  });
}

// Sequential blocks for a compressor. The record writer owns its private
// scratch until the next record is requested. Blocks have independent lives.
export async function* checkpointBlocks(
  world,
  onProgress = () => {},
  allocate = () => new Uint8Array(1024 * 1024),
) {
  const tick = world.tick;
  await world.fluid.settled();
  const prefix = new Uint8Array(4),
    length = new DataView(prefix.buffer);
  function takeBlock() {
    const block = allocate();
    check(block instanceof Uint8Array && block.length);
    return block;
  }
  let block = takeBlock(),
    used = 0;
  for (const frame of records(world, tick, onProgress, sequentialWriter(), {})) {
    length.setUint32(0, frame.length, true);
    for (let part = 0; part < 2; part++) {
      const bytes = part ? frame : prefix;
      let offset = 0;
      while (offset < bytes.length) {
        const count = Math.min(block.length - used, bytes.length - offset);
        block.set(count === bytes.length ? bytes : bytes.subarray(offset, offset + count), used);
        used += count;
        offset += count;
        if (used === block.length) {
          yield block;
          block = takeBlock();
          used = 0;
        }
      }
    }
  }
  if (used) {
    const tail = block.subarray(0, used);
    yield used * 2 < block.length ? Uint8Array.from(tail) : tail;
  }
}

export function saveStream(world, onProgress) {
  return checkpointFrames(world, onProgress).pipeThrough(new CompressionStream('gzip'));
}

function readerFor(stream) {
  const reader = stream.getReader();
  let available = new Uint8Array(0);
  async function exact(length, target = new Uint8Array(length)) {
    let i = 0;
    while (i < length) {
      if (!available.length) {
        const next = await reader.read();
        check(!next.done);
        available = next.value;
      }
      const used = Math.min(length - i, available.length);
      target.set(available.subarray(0, used), i);
      i += used;
      available = available.subarray(used);
    }
    return target;
  }
  async function frame(max = 16 * 1024 * 1024, target) {
    const length = new DataView((await exact(4)).buffer).getUint32(0, true);
    check(length <= max && (!target || length === target.length));
    return exact(length, target);
  }
  // JSON.parse revivers visit every array index as a string. Walk the
  // parsed data directly to validate every key and decoded string instead.
  function validate(value) {
    if (typeof value === 'string') check(!value.includes('<') && !value.includes('"'));
    else if (Array.isArray(value)) {
      value.forEach(validate);
    } else if (value && typeof value === 'object') {
      for (const key of Object.keys(value)) {
        check(key !== '__proto__' && key !== 'constructor' && key !== 'prototype');
        validate(value[key]);
      }
    }
  }
  async function record(max) {
    const data = JSON.parse(decode.decode(await frame(max)));
    validate(data);
    return data;
  }
  return {
    frame,
    record,
    finish: async () => check(!available.length && (await reader.read()).done),
    cancel: () => reader.cancel(),
  };
}

/** Decode into a distinct world. A failed read restores the live basin it
 * displaced unless a newer operation has already taken over the engine. */
export async function loadStream(stream, onProgress, options) {
  return loadFrames(stream.pipeThrough(new DecompressionStream('gzip')), onProgress, options);
}

// The Node runner inflates with the same strict gzip decoder ahead of
// parsing. Keep all frame, specimen and world checks in this one reader.
export async function loadFrames(stream, onProgress = () => {}, { maxScale = Infinity, gpu = true, captureReview, startEpochs = false } = {}) {
  const input = readerFor(stream);
  let w, incoming, rollback;
  function discard() {
    rollback?.();
    if (w) w.dispose();
    else if (incoming) {
      // Construction can reject after allocating a device and changing config.
      releaseBindings(incoming);
      incoming.dispose();
    }
  }
  try {
    if (captureReview !== undefined) check(typeof captureReview === 'function');
    const h = await input.record(32 * 1024 * 1024);
    const adaptive = h.version === ADAPTIVE_VERSION;
    const genetic = adaptive || h.version === GENETIC_VERSION;
    check(genetic ? h.controller === (adaptive ? 'adaptive' : 'genetic') :
      h.version === VERSION && h.controller === undefined);
    check(Object.hasOwn(habitats, h.habitat) && Number.isSafeInteger(h.seed));
    // The first archive format omitted the rule number. Normalize once
    // so hybrid embryos, live bodies and the world use the same checks.
    if (!Object.hasOwn(h, 'rules')) h.rules = 1;
    validateRules(h.rules);
    check(validEyeSetting(h.spawnEyes,h.rules) && validFeatures(h));
    const eyes = genetic && h.rules >= EYE_RESPONSE_RULES;
    const chemistry = h.rules >= DYE_CHEMISTRY_RULES, receptors = genetic && chemistry;
    if (genetic) check(h.rules >= 147 && h.policyTemplates === 0);
    check(h.motorSamples === undefined || (h.motorSamples === true && h.rules >= 26));
    if (h.scale > (typeof maxScale === 'function' ? maxScale(h.habitat) : maxScale))
      throw new Error('Open this large checkpoint with the headless runner and attach the viewer.');
    const { area, fieldSize, founders } = dimensions(h.scale, h.rules, h.habitat);
    const bounded = (n, limit) => Number.isSafeInteger(n) && n >= 0 && n <= limit;
    check(
      bounded(h.bodies, populationLimit(area, h.rules)) &&
        bounded(h.particles, 1200 * area) &&
        bounded(h.motes, dispersalLimit(area, h.rules)) &&
        bounded(h.donors, h.bodies + h.motes),
    );
    check(
      Array.isArray(h.rocks) &&
        h.rocks.length <= 10 * area &&
        h.history?.length > 0 &&
        h.history.length <= 121,
    );
    check(['CPU', 'WebGPU'].includes(h.backend) && h.world.tick === h.state.simulationStep);
    check(validEpochData({ rules: h.rules, tick: h.world.tick, epochOrigin: h.epochOrigin,
      epochCensus: h.epochCensus, regionalStart: h.regionalStart }));
    check((h.rules >= REGIONAL_RULES) === (h.recolonization !== undefined));
    if (h.bankRecolonization !== undefined) check(h.rules >= REGIONAL_RULES && hasShelves(h.habitat));
    if (startEpochs === 'regional') {
      if (h.rules !== EPOCH_RULES - 1 && h.rules !== EPOCH_RULES)
        throw new Error('Choose a rules 174 or 175 save. Newer worlds already have regional climates.');
      check(bounded(h.world.tick, Number.MAX_SAFE_INTEGER));
      if (h.rules === EPOCH_RULES) {
        // Keep the existing local solar budget. Complete an ongoing global
        // decline and recovery before starting the first staggered epoch.
        const phase = epochAt(h.seed, h.world.tick, h.epochOrigin);
        h.regionalStart = h.world.tick === phase.start ? phase.start : phase.end;
        delete h.epochCensus;
      } else h.epochOrigin = h.world.tick;
      h.rules = REGIONAL_RULES;
    } else if (startEpochs) {
      // The two formats have identical anatomy, history and solver state.
      // An ordinary load, background handoff or recovery never upgrades.
      if (h.rules !== EPOCH_RULES - 1)
        throw new Error('Choose a rules 174 checkpoint. Use Load a world for other saves.');
      check(bounded(h.world.tick, Number.MAX_SAFE_INTEGER));
      h.rules = EPOCH_RULES;
      h.epochOrigin = h.world.tick;
    }
    if (gpu?.strict && h.backend !== 'WebGPU') throw new Error('Use CPU mode to open CPU saves.');
    check(validFloorRecord(h.planFloor, h.rules, h.world.tick));
    const introduced = h.planFloor?.introduced ?? 0;
    const starting = founders + introduced;
    check(h.bodies === starting + h.world.births - h.world.deaths);
    if (h.rules >= 26) {
      // Decode one specimen at a time. The claimed count must already
      // agree with the world and its segmented live ancestry index.
      check(h.descent !== undefined && h.world.admissions === undefined &&
        bounded(h.world.births, Number.MAX_SAFE_INTEGER - starting) &&
        bounded(h.world.deaths, starting + h.world.births) &&
        bounded(h.state.nextSoftBodyId, Number.MAX_SAFE_INTEGER) &&
        h.state.nextSoftBodyId >= h.bodies);
    }
    check(h.rules >= 3 ? bounded(h.policyTemplates, h.motes) : h.policyTemplates === undefined);
    check(h.rules >= 58 ? bounded(h.dormantTemplates, h.policyTemplates) : h.dormantTemplates === undefined);
    descentFrameCount(h.descent, h.bodies);
    ancestralRegionFrameCount(h.ancestralRegions, h.bodies, h.motes, h);
    w = await createBasin({
      seed: h.seed,
      scale: h.scale,
      habitat: h.habitat,
      gpu: h.backend === 'WebGPU' && gpu,
      resume: h,
      beforeBind(fluid) {
        incoming = fluid;
        rollback = suspendBindings(fluid);
      },
    });
    if (w.fluid.backend !== h.backend) throw new Error('Reopening this world requires a WebGPU device.');
    const { state, fluid, checkpoint, dispersal } = w;
    Object.assign(w, select(h.world, scalars));
    if (h.planFloor) {
      w.planFloor.enabled = h.planFloor.enabled;
      w.planFloor.minimum = h.planFloor.minimum;
      w.planFloor.introduced = introduced;
    }
    let regionalIntroductions = 0;
    for (const area of w.regions.areas) if (area.introduced !== undefined) {
      check(bounded(area.introduced, introduced - regionalIntroductions));
      regionalIntroductions += area.introduced;
    }
    check(regionalIntroductions === introduced);
    if (w.admissions) {
      const a = h.world.admissions;
      check(a?.limit === w.admissions.limit && bounded(a.delayedTicks, w.tick) &&
        bounded(a.parentTicks, a.delayedTicks * a.limit) &&
        bounded(a.seedTicks, a.delayedTicks * MOTES_PER_AREA * area) &&
        a.delayedTicks <= a.parentTicks + a.seedTicks);
      Object.assign(w.admissions, select(a, ['delayedTicks', 'parentTicks', 'seedTicks']));
    }
    Object.assign(state, select(h.state, fields));
    // A paused read can sample contact before the first grid rebuild.
    if (h.rules >= SURFACE_RULES)
      Object.defineProperty(state.spatialGrid, 'surfaceTick', { value: w.tick, writable: true, configurable: true });
    restoreLedger(fluid, state.mutationStats);
    for (const k of ['light', 'current', 'food', 'mutation']) {
      check(Number.isFinite(h.controls[k]) && h.controls[k] >= 0 && h.controls[k] <= 200);
      w.controls[k] = h.controls[k];
    }
    w.history.push(...h.history);
    w.events.push(...h.events);
    for (const ripple of h.ripples) w.ripples.push(ripple);
    check(applyRngSnapshot(checkpoint.rng, h.cursor));
    checkpoint.emissionDebt = h.emissionDebt;
    checkpoint.previousIntake = h.previousIntake;
    for (const plane of planes(w)) {
      await input.frame(plane.byteLength, raw(plane));
      const supply = h.rules >= EXCHANGE_RULES && (plane === state.nutrientField || plane === checkpoint.baseNutrients);
      const limit = h.rules >= SOLUTE_RULES ? SOLUTE_LIMIT : Infinity;
      if (!w.dyes && [fluid.densityR,fluid.densityG,fluid.densityB,fluid.densityR0,fluid.densityG0,fluid.densityB0].includes(plane))
        check(plane.every(n => n === 0));
      else if (plane === fluid.foodTrace) check(plane.every(n => n >= 0 && n <= 1));
      else check(plane.every(supply ? n => Number.isFinite(n) && n >= 0 && n <= limit : Number.isFinite));
    }
    // Restore targets from the original planes. Never overwrite the live
    // fields here, which include depletion and lingering shade.
    w.terrain?.refresh(w, true);
    fluid.setViscosityField(state.viscosityField);
    const pending = await input.frame(fieldSize ** 2 * 32);
    check(pending.byteLength % 32 === 0);
    fluid.restoreInputs(new Float32Array(pending.buffer));
    for (let i = 0; i < h.particles; i += chunk) {
      const batch = decodeParticles(await input.frame(), state);
      check(batch.length === Math.min(chunk, h.particles - i));
      for (const p of batch) {
        if (p.remnant !== undefined)
          check(h.rules >= REMNANT_RULES && validRemnantIndex(p.remnant) && p.detritusEnergy > 0);
        if (h.rules >= 61) check(Number.isFinite(p.radius) && p.radius > 0 && p.radius <= MAX_PARTICLE_RADIUS);
        if (p.foodFraction !== undefined) {
          check(h.rules >= 66 && Number.isFinite(p.foodFraction) && p.foodFraction > 0 &&
            p.foodFraction < 1 && p.size === p.radius && !p.isEaten && p.life > 0 &&
            (p.detritusEnergy === undefined || (Number.isFinite(p.detritusEnergy) && p.detritusEnergy > 0)));
        }
        if (h.rules >= PLANKTON_RULES) {
          // A scrap records remaining energy. A grain keeps its original
          // load, independent of the water at the save location.
          if (Object.hasOwn(p, 'planktonEnergy')) {
            const unit = grainMass(h.rules, h.habitat === 'tidelands') * FOOD_YIELD;
            check(!Object.hasOwn(p, 'detritusEnergy') && Number.isFinite(p.planktonEnergy) &&
              p.planktonEnergy >= .1 * unit && p.planktonEnergy <= 2 * unit);
          } else {
            check(Number.isFinite(p.detritusEnergy) && p.detritusEnergy > 0 &&
              Number.isFinite(p.detritusEnergy / (p.foodFraction ?? 1)));
          }
        } else check(!Object.hasOwn(p, 'planktonEnergy'));
        if (h.rules >= 36)
          check(bounded(p.walkKey, Number.MAX_SAFE_INTEGER) && bounded(p.walkAge, Number.MAX_SAFE_INTEGER));
        else check(p.walkKey === undefined && p.walkAge === undefined);
      }
      state.particles.push(...batch);
    }
    // Related cells inherit many identical channel names. Restore that
    // sharing for immutable strings only. Keep every layout array private.
    // Bound both the dictionary and its keys for arbitrarily large archives.
    const labels = new Map();
    function shareLabels(layout) {
      if (!layout) return;
      for (const list of [layout.inputs, layout.outputs, layout.origins]) {
        if (!Array.isArray(list)) continue;
        for (let i = 0; i < list.length; i++) {
          const name = list[i];
          if (typeof name !== 'string' || name.length > 256) continue;
          const existing = labels.get(name);
          if (existing !== undefined) list[i] = existing;
          else {
            if (labels.size >= 524288) labels.clear();
            labels.set(name, name);
          }
        }
      }
    }
    const neurons = fluid.config.SPAWN_NEURONS;
    const excluded = point => (!neurons && point?.nodeType === NodeType.NEURON) ||
      (!w.spawnEyes && point?.nodeType === NodeType.EYE) || (!w.dyes && point?.nodeType === NodeType.EMITTER) ||
      (!w.fieldOrgans && (point?.nodeType === NodeType.ATTRACTOR || point?.nodeType === NodeType.REPULSOR));
    function germline(body) {
      if (h.planKinds) check(h.planKinds.includes(planClass(body)));
      check(genetic ? validMotion(body.motionGene, undefined, h.rules) : body.motionGene === undefined);
      check(validGrowthTiming(body, h.rules, h.habitat === 'tidelands', w.spawnEyes, neurons, w.dyes, w.fieldOrgans));
      if (!w.spawnEyes || !neurons || !w.dyes || !w.fieldOrgans) {
        check(!body.blueprintPoints.some(excluded) && !body.massPoints?.some(excluded));
        check(!body.maturation?.pending?.some(job => excluded(job.point)));
        check(!body.regeneration?.jobs?.some(job => excluded(job.bud?.recipe)));
      }
      if (h.rules >= 62) {
        check(validCoupling(body.waterCoupling));
        check(Number.isFinite(body.motorImpulseMagnitudeCap) && body.motorImpulseMagnitudeCap >= 0 &&
          body.motorImpulseMagnitudeCap <= 5);
      } else check(body.waterCoupling === undefined);
      const gene = body.temporalGene;
      check((gene !== undefined) === (h.rules >= 33));
      if (gene !== undefined) {
        const checked = checkedTemporalGene(gene, h.rules);
        check((gene.creditDecay !== undefined) === (h.rules >= CREDIT_TIME_RULES));
        check((gene.anticipation !== undefined) === (h.rules >= ANTICIPATION_RULES));
        check(gene.mix === undefined || h.rules >= 39);
        check((gene.keepCore !== undefined) === (h.rules >= 43));
        return checked;
      }
    }
    function specimen(bytes) {
      const b = decodeBody(bytes, state, h.rules);
      germline(b);
      if (b.depthSense !== undefined)
        check(genetic && h.rules >= DEPTH_SENSE_RULES && b.id >= 0 &&
          validDepthSense(b.depthSense, b.absoluteAgeTicks - 1));
      // Last sighting only. The animal may since have died or moved away.
      if (b.preyTargetId !== undefined)
        check(genetic && h.rules >= PURSUIT_RULES && b.id >= 0 && b.absoluteAgeTicks > 0 &&
          b.motionGene.preySense && bounded(b.preyTargetId, state.nextSoftBodyId - 1) && b.preyTargetId !== b.id);
      check(adaptive ? validModulation(b, h.rules) : b.modulation === undefined);
      check(eyes ? validEyeResponses(b, false, h.rules) : b.eyeResponses === undefined);
      check(receptors ? validEyeResponses(b, true, h.rules) : b.dyeReceptors === undefined);
      check(validExposure(b, chemistry, w.dyes));
      if (genetic) check(b.brain.brainNode === null && !b.latePolicy &&
        (adaptive || !b.observation?.experience?.updates) && b.massPoints.every(p => !p.neuronData?.isBrain));
      // Only a cold cache can supply the precomputed collector geometry.
      check(b.collectors === undefined && b.aperture === undefined);
      const o = b.observation;
      if (o?.parentGrip !== undefined)
        check(h.rules>=PARENT_GRIP_RULES && b.id>=0 && validParentGrip(o.parentGrip,
          b.parentBodyId,b.pollenParentId,b.id,o.journey?.[3]));
      if (o?.gripHistory !== undefined)
        check(h.rules >= GRIP_HISTORY_RULES && b.id >= 0 && validGripHistory(
          o.gripHistory,b.id,w.tick,o.tick,state.nextSoftBodyId,h.rules));
      if (h.rules >= OPENING_RULES && b.id >= 0 && o?.journey !== undefined) {
        const q = o.opening;
        // The trail retains the reserve at admission, even after thinning.
        check(bounded(b.pollenParentId, b.id - 1) && o.donor === b.pollenParentId && o.journey?.[12] === o.tick &&
          validOpening(q, b.dispersalGenes, b, fluid.config) &&
          (o.seedBite === undefined || o.seedBite?.remaining === q.before) &&
          o.path?.energy?.[0] === q.before - q.paid);
      } else check(o?.opening === undefined);
      if (h.rules >= SEED_TRAVEL_RULES) check(validSeedGenes(b.dispersalGenes));
      if (h.rules >= SEED_DIET_RULES) {
        check(validDiet(b.dispersalGenes));
        if (o?.seedIntake !== undefined || o?.lastCoat !== undefined)
          check(Number.isFinite(o.seedIntake) && o.seedIntake > 0 &&
            Number.isFinite(o.lastCoat) && o.lastCoat >= 0 && o.lastCoat <= 1);
        if (o?.seedExposure !== undefined)
          check(h.rules >= OCEAN_RULES && hasShelves(h.habitat) && o.journey &&
            Number.isFinite(o.seedExposure) && o.seedExposure >= 0 && o.seedExposure <= EXPOSURE_LIMIT);
        if (o?.fangSeedIntake !== undefined)
          check(h.rules >= SEED_JAW_RULES && Number.isFinite(o.fangSeedIntake) &&
            o.fangSeedIntake > 0 && o.fangSeedIntake <= o.seedIntake);
        if (o?.seedBite !== undefined)
          check(validBite(o.seedBite, o.journey, (o.journey?.[12] ?? o.tick) - 1, o.seedBite?.remaining) &&
            o.seedBite.eater < state.nextSoftBodyId);
        if (o?.resistantCoat !== undefined)
          check(Number.isFinite(o.resistantCoat) && o.resistantCoat >= 0 && o.resistantCoat <= 1);
      }
      if (h.rules >= 61) {
        for (const p of b.massPoints) {
          if (!feeder(p.nodeType)) continue;
          if (p.ageTicks === 0 && selfContactReceipt(p, b, h.rules)) continue;
          // An emerging bud can touch food during the final contact pass,
          // after the ordinary feed reset. Contact can transfer zero energy.
          const sampled = p.ageTicks > 0 || (h.rules >= UPTAKE_RULES && b.id >= 0 &&
            p.ageTicks === 0 && p.feedingContact === true);
          check(sampled ? typeof p.fedLastTick === 'boolean' : p.fedLastTick === undefined);
          if (h.rules >= 66) check(sampled ? typeof p.feedingContact === 'boolean' : p.feedingContact === undefined);
        }
        for (const { point } of b.maturation?.pending ?? [])
          check(point.fedLastTick === undefined && point.feedingContact === undefined && point.impactLoad === undefined);
      }
      check(validSource(b, h.rules));
      if (b.planChange?.brace !== undefined) check(h.rules >= 42);
      const nd = b.brain.brainNode?.neuronData;
      if (h.rules >= 58) check(validDormantController(nd, b.brain.brainNode));
      else if (nd) check(!Object.hasOwn(nd, 'controllerOrigin') && !Object.hasOwn(nd, 'dormantCore') && !Object.hasOwn(nd, 'dormantExport') &&
        !Object.hasOwn(nd, 'dormantTransfers') && !(nd.pendingGrowth && Object.hasOwn(nd.pendingGrowth, 'canRelay')));
      if (h.rules >= 38) {
        for (const p of b.massPoints) check(validPointProof(p));
        for (const item of b.maturation?.pending ?? []) check(validPointProof(item.point));
        check(validProofs(nd?.policyLayout?.proofs) && validProofs(nd?.pendingProofs));
      } else check(nd?.policyLayout?.proofs === undefined && nd?.pendingProofs === undefined);
      if (nd?.weightsHH) {
        check((nd.temporal !== undefined) === (h.rules >= 33));
        check(Array.isArray(nd.commandFeedback) === (h.rules >= 60));
      }
      if (nd?.temporal) {
        check((nd.temporal.received !== undefined) === (h.rules >= 45));
        check(sameTemporalGene(nd.temporal.gene, b.temporalGene));
      }
      if (nd?.pendingGrowth?.temporal !== undefined) {
        check(h.rules >= 33 && validPendingTemporal(nd));
        shareLabels(nd.pendingGrowth.temporal);
      }
      shareLabels(nd?.policyLayout);
      if (b.latePolicy) {
        shareLabels(b.latePolicy.template);
        shareLabels(b.latePolicy.template.dormant);
      }
      return b;
    }
    let livingIntroductions = 0;
    for (let i = 0; i < h.bodies; i++) {
      if (i % 128 === 0) onProgress(0.1 + (0.68 * i) / h.bodies);
      const b = specimen(await input.frame());
      check(bounded(b.id, state.nextSoftBodyId - 1) && !w.living.has(b.id));
      check(typeof b.observation?.change === 'string' && !b.observation.change.includes('<'));
      if (b.birthOrigin === 'floor_spawn') {
        check(++livingIntroductions <= introduced && b.id >= founders && b.parentBodyId == null &&
          b.pollenParentId == null && b.generation === 0 && b.lineageRootId === b.id &&
          b.observation.tick % FLOOR_INTERVAL === 1);
      }
      check(restoreMeals(b, h.rules, w.tick, fluid.config));
      if (h.rules >= LIFE_RULES) check(validExperience(b, state.nextSoftBodyId));
      else check(!Object.hasOwn(b.observation, 'experience'));
      if (h.rules >= INVESTMENT_RULES) check(validInvestment(b));
      if (h.rules >= PATH_RULES) check(validPath(b, w));
      else check(!Object.hasOwn(b.observation, 'path'));
      if (b.observation.journey !== undefined) check(validJourney(b.observation.journey, w.tick));
      if (checkpoint.motorSamples) restoreMotorSamples(b);
      // Offline recordings inspect each body but never advance it. Release
      // training-only allocations *after* the same validation as a resume.
      // Keep recurrent activations, output weights and sensory projections.
      const nd = captureReview && b.brain.brainNode?.neuronData;
      if (nd) {
        retainMotorChoices(b);
        nd.weightsIH = nd.weightsHH = nd.innatePolicy = null;
        nd.eligibility = nd.experienceBuffer = null;
      }
      w.population.push(b);
      w.living.set(b.id, b);
    }
    if (state.claspPass) {
      let sites=0;
      for (const b of w.population) sites+=b.massPoints.length;
      check(bounded(h.clasps, Math.floor(sites/2)));
      for(let i=0;i<h.clasps;i+=chunk) {
        const rows=await input.record();
        check(Array.isArray(rows) && rows.length===Math.min(chunk,h.clasps-i));
        state.claspPass.restore(rows,w.living,w.tick,check,w.width,w.height);
      }
      if (h.rules>=GRIP_HISTORY_RULES) for (const {a,b,row} of state.claspPass.links)
        check(hasOpenGrip(a,b.id,w.tick,row.age) && hasOpenGrip(b,a.id,w.tick,row.age) &&
          validOpenCombat(a,b,w.tick));
    } else check(h.clasps===undefined);
    // A first child may already have died. Where both records survive,
    // verify the direction of the link before the viewer can follow it.
    if (h.rules >= LIFE_RULES) for (const parent of w.population) {
      const first = parent.observation.experience.first;
      if (!first) continue;
      const child = w.living.get(first.id);
      if (!child) continue;
      if (first.route === 'pollen') check(child.pollenParentId === parent.id);
      else check(child.parentBodyId === parent.id && (first.route === 'seed') === (child.pollenParentId != null));
    }
    onProgress(0.8);
    Object.assign(dispersal.stats, h.dispersion);
    if (h.rules >= SEED_TRAVEL_RULES)
      check(Number.isFinite(dispersal.stats.oldestAtSprout) && dispersal.stats.oldestAtSprout >= 0);
    if (h.rules >= SEED_DIET_RULES) {
      const s = h.dispersion;
      if (h.rules >= SEED_JAW_RULES)
        check(Number.isFinite(s?.fangSeedIntake) && s.fangSeedIntake >= 0 && s.fangSeedIntake <= s.seedIntake);
      check(s && bounded(s.seedContacts, Number.MAX_SAFE_INTEGER) &&
        bounded(s.matchedContacts, s.seedContacts) && bounded(s.bittenSeeds, s.matchedContacts) &&
        bounded(s.eatenSeeds, s.bittenSeeds) && bounded(s.eatenAfloat, s.eatenSeeds) &&
        bounded(s.sproutedAfterBite, s.bittenSeeds - s.eatenSeeds) &&
        Number.isFinite(s.seedIntake) && s.seedIntake >= 0 && (s.bittenSeeds > 0) === (s.seedIntake > 0));
    }
    const exposed = hasShelves(h.habitat) && h.rules >= OCEAN_RULES;
    if (exposed) check(bounded(h.dispersion.waterlogged, h.dispersion.pollinated));
    const pressure = exposed && h.rules >= PRESSURE_RULES;
    if (pressure) {
      const s = h.dispersion;
      check(bounded(s.ruptured, s.pollinated - s.eatenSeeds - s.germinated) &&
        bounded(s.rupturedAfterBite, s.ruptured) && Number.isFinite(s.ruptureEnergy) &&
        s.ruptureEnergy >= 0 && (s.ruptureEnergy > 0) === (s.ruptured > 0) &&
        Number.isFinite(s.buriedEnergy) && s.buriedEnergy >= 0 && s.buriedEnergy <= s.ruptureEnergy);
    }
    if (h.rules >= 97) checkpoint.restoreCohorts(h.cohorts);
    else check(h.cohorts === undefined);
    if (h.passages !== undefined) checkpoint.restorePassages(h.passages);
    else check(h.rules < PASSAGE_RULES || !hasShelves(h.habitat));
    const donors = new Map();
    const eyeGenes = eyes ? new Map() : null;
    const dyeGenes = receptors ? new Map() : null;
    // A donor can be gone when its pollen drifts into another habitat.
    // Keep its sensory gene for the template check even in a review import.
    const donorGenes = h.rules >= CREDIT_TIME_RULES ? new Map() : null;
    for (let i = 0; i < h.donors; i++) {
      const donor = decodeGamete(await input.frame(), h.rules);
      check(donor.genome.depthSense === undefined && donor.genome.preyTargetId === undefined);
      const id = donor.record.id;
      const gene = germline(donor.genome);
      const live = w.living.get(id);
      check(eyes ? validEyePlan(donor.genome, live, false, h.rules) : donor.genome.eyeGenes === undefined);
      if (eyes) eyeGenes.set(id, donor.genome.eyeGenes);
      check(chemistry ? validChemistry(donor.genome.chemistry, live?.chemistry) : donor.genome.chemistry === undefined);
      check(receptors ? validEyePlan(donor.genome, live, true, h.rules) : donor.genome.dyeGenes === undefined);
      if (receptors) dyeGenes.set(id, donor.genome.dyeGenes);
      if (genetic && live) check(validMotion(donor.genome.motionGene, live.motionGene, h.rules));
      check(adaptive ? validModulationGene(donor.genome.modulationGene, live?.modulation?.gene, h.rules)
        : donor.genome.modulationGene === undefined);
      if (live && h.rules >= OPENING_RULES)
        check(donor.genes.mobilization === live.dispersalGenes.mobilization);
      if (live && h.rules >= DIRECTIONAL_RULES)
        check(donor.genome.surfaceGenes.directionality === live.surfaceGenes.directionality);
      if (live && h.rules >= RECYCLING_RULES)
        check(donor.genome.surfaceGenes.recycling === live.surfaceGenes.recycling);
      if (live && h.rules >= TRACE_RULES) check(donor.genome.surfaceGenes.chemoreception === live.surfaceGenes.chemoreception);
      if (live && h.rules >= CHANGE_RULES) check(donor.genome.surfaceGenes.traceMemory === live.surfaceGenes.traceMemory);
      if (live && h.rules >= FRINGE_RULES) check(donor.genome.surfaceGenes.fringe === live.surfaceGenes.fringe);
      if (live && h.rules >= FILTER_RULES) check(donor.genome.surfaceGenes.mucus === live.surfaceGenes.mucus);
      if (live && h.rules >= DEFENSE_RULES) for (const key of FANG_GENES)
        check(donor.genome.surfaceGenes[key] === live.surfaceGenes[key]);
      if (live && h.rules >= VENOM_RULES) {
        const plan = donor.genome.blueprintPoints;
        check(plan.length === live.blueprintPoints.length &&
          plan.every((p, i) => sameWeaponGenes(p, live.blueprintPoints[i]) &&
            (h.rules < CLASP_RULES || sameClaspGenes(p, live.blueprintPoints[i])) &&
            (h.rules < RESPONSE_RULES || sameResponse(p, live.blueprintPoints[i])) &&
            (h.rules < TOUCH_RULES || p.touchBias === live.blueprintPoints[i].touchBias) &&
            (h.rules < LOCAL_COAT_RULES || p.coatTarget === live.blueprintPoints[i].coatTarget) &&
            (h.rules < AFFINITY_RULES || p.dyeAffinity === live.blueprintPoints[i].dyeAffinity) &&
            (h.rules < FANG_BIAS_RULES || p.fangBias === live.blueprintPoints[i].fangBias) &&
            (h.rules < MOTOR_GAIN_RULES || sameMotorGains(p, live.blueprintPoints[i])) &&
            (h.rules < JAW_RULES || sameJawGenes(p, live.blueprintPoints[i])) &&
            (h.rules < SHAFT_FORK_RULES || sameForkSite(p.fork, live.blueprintPoints[i].fork)) &&
            (h.rules < KIN_RULES || p.spareKin === live.blueprintPoints[i].spareKin) &&
            (h.rules < LOCAL_RENEWAL_RULES || (p.policyLocus === live.blueprintPoints[i].policyLocus &&
              p.renewalBias === live.blueprintPoints[i].renewalBias))));
      }
      if (live && h.rules >= RENEWAL_RULES) check(donor.genome.surfaceGenes.renewal === live.surfaceGenes.renewal);
      if (live && h.rules >= POLARITY_RULES) check(donor.genome.surfaceGenes.tracePolarity === live.surfaceGenes.tracePolarity);
      if (live && h.rules >= RECEPTOR_RULES) check(donor.genome.surfaceGenes.sensitivity === live.surfaceGenes.sensitivity);
      if (live && h.rules >= PROVISION_RULES) check(donor.genome.surfaceGenes.packing === live.surfaceGenes.packing);
      if (live && h.rules >= MEMBRANE_RULES) check(sameMembrane(donor.genome.surfaceGenes, live.surfaceGenes));
      if (live && h.rules >= SURFACE_RULES) check(sameSurface(donor.genome.surfaceGenes, live.surfaceGenes));
      if (donorGenes) {
        check(!live || live.temporalGene.creditDecay === gene.creditDecay);
        check(!live || live.temporalGene.anticipation === gene.anticipation);
        donorGenes.set(id, gene);
      }
      if (h.rules >= SEED_TRAVEL_RULES) check(validSeedGenes(donor.genes));
      if (h.rules >= SEED_DIET_RULES) check(validDiet(donor.genes));
      check(!donors.has(id));
      // A pinned census still needs IDs for parents of every dormant seed
      // or pollen grain, including parents absent from the living sample.
      const stored = captureReview ? { record: { id } } : restDonor(donor);
      donors.set(id, stored);
      const living = !captureReview && w.living.get(id);
      if (living) dispersal.restoreGamete(living, stored);
    }
    const templates = [];
    let transient;
    async function parameters(count, borrow = false) {
      if (borrow && (!transient || transient.length < count)) transient = new Float64Array(count);
      const data = borrow ? transient.subarray(0, count) : new Float64Array(count);
      await input.frame(8 * count, raw(data));
      check(data.every(Number.isFinite));
      return data;
    }
    let dormantTemplates = 0;
    for (let i = 0; i < (h.policyTemplates ?? 0); i++) {
      const layout = await input.record();
      check(h.rules >= 58 || (layout.controllerOrigin === undefined && layout.dormant === undefined));
      check(layout.dormant?.values === undefined);
      check((layout.temporal !== undefined) === (h.rules >= 33));
      if (layout.temporal) checkedTemporalGene(layout.temporal, h.rules);
      check(layout.proofs === undefined || h.rules >= 38);
      check(layout.temporal?.mix === undefined || h.rules >= 39);
      check((layout.temporal?.creditDecay !== undefined) === (h.rules >= CREDIT_TIME_RULES));
      check((layout.temporal?.anticipation !== undefined) === (h.rules >= ANTICIPATION_RULES));
      check((layout.temporal?.keepCore !== undefined) === (h.rules >= 43));
      const count = policySize(layout);
      check(validCommandColumns(layout, h.rules >= 60, undefined, h.rules));
      const capacity = layout.temporal ? temporalCapacity(layout) : null;
      const innate = await parameters(count, !!captureReview);
      if (layout.dormant !== undefined) {
        dormantTemplates++;
        check(dormantTemplates <= h.dormantTemplates);
        const values = await parameters(dormantSize(layout.dormant), !!captureReview);
        if (!captureReview) {
          layout.dormant.values = values;
          shareLabels(layout.dormant);
        }
      }
      if (!captureReview) shareLabels(layout);
      templates.push({
        count, capacity, temporal: layout.temporal,
        template: captureReview ? null : { ...layout, innate },
      });
    }
    check(dormantTemplates === (h.dormantTemplates ?? 0));
    let bitten = 0, dormant = 0;
    for (let i = 0; i < h.motes; i += chunk) {
      const batch = await input.record();
      check(batch.length === Math.min(chunk, h.motes - i));
      for (const { source, template, temporalSize, ...m } of batch) {
        check(!Object.hasOwn(m, 'policy') && !Object.hasOwn(m, 'latePolicy') && !Object.hasOwn(m, 'latePolicyAge') &&
          m.reclaim === undefined && m.tracePolarity === undefined &&
          m.traceMemory === undefined && m.traceBaseline === undefined && m.fringe === undefined &&
          m.mucus === undefined && m.filterWeb === undefined && m.fouling === undefined &&
          !FANG_GENES.some(key => Object.hasOwn(m,key)) && !FANG_POINT_FIELDS.some(key => Object.hasOwn(m,key)) &&
          !WEAPON_FIELDS.some(key => Object.hasOwn(m,key)) && !VENOM_FIELDS.some(key => Object.hasOwn(m,key)) &&
          !CLASP_FIELDS.some(key => Object.hasOwn(m,key)) && !Object.hasOwn(m,'reactionArmor') &&
          !RESPONSE_FIELDS.some(key => Object.hasOwn(m,key)) && !Object.hasOwn(m,'renewalBias') && !Object.hasOwn(m,'touchBias') &&
          !Object.hasOwn(m,'coatTarget') && !Object.hasOwn(m,'dyeAffinity') && !Object.hasOwn(m,'fangBias') &&
          !MOTOR_GAIN_FIELDS.some(key => Object.hasOwn(m,key)) &&
          m.footActuation === undefined && m.numFootNodes === undefined && m.energyCostFromFootNodes === undefined &&
          !JAW_FIELDS.some(key => Object.hasOwn(m,key)) && !Object.hasOwn(m,'fangBend') && !Object.hasOwn(m,'jawCommand') &&
          !Object.hasOwn(m,'spareKin') &&
          m.renewal === undefined && m.energyCostFromRenewal === undefined &&
          m.renewedTicks === undefined && m.renewalStep === undefined &&
          m.opening === undefined && m.mobilization === undefined &&
          (m.kind === 'seed' || m.solarWork === undefined));
        // A single invalid start or end point can poison the swept index
        // margin, hiding every other seed from every mouth in the world.
        if (h.rules >= SEED_DIET_RULES) {
          check(Number.isFinite(m.x) && m.x >= 0 && m.x < w.width &&
            Number.isFinite(m.y) && m.y >= 0 && m.y < w.height &&
            Number.isFinite(m.vx) && Number.isFinite(m.vy) && m.consumed === undefined);
          if (m.kind === 'pollen') check(m.bitten === undefined && m.leaving === undefined && m.coat === undefined);
        }
        if (m.releaseX !== undefined || m.releaseY !== undefined)
          check(m.kind === 'pollen' && Number.isFinite(m.releaseX) && Number.isFinite(m.releaseY));
        if (m.parentGrip !== undefined) check(h.rules>=PARENT_GRIP_RULES && m.kind==='seed');
        if (m.journey !== undefined)
          check(m.kind === 'seed' && (validJourney(m.journey, w.tick, 8) ||
            (m.landed && validJourney(m.journey, w.tick, 12))));
        if (h.rules >= 3 && m.kind === 'pollen') check(typeof m.passesPolicy === 'boolean');
        check(receptors && m.kind === 'pollen' ? validEyeRelease(m.dyeChanges, dyeGenes.get(source), adaptive, true, h.rules)
          : m.dyeChanges === undefined);
        check(eyes && m.kind === 'pollen' ? validEyeRelease(m.eyeChanges, eyeGenes.get(source), adaptive, false, h.rules)
          : m.eyeChanges === undefined);
        check(adaptive && m.kind === 'pollen' ? validTransmission(m.modulationChanges) : m.modulationChanges === undefined);
        if (template !== undefined) {
          check(m.kind === 'pollen' && m.passesPolicy === true && bounded(template, templates.length - 1));
          const ref = templates[template];
          if (donorGenes) {
            // Both snapshots belong to the emitter. Mutation comes later, at fusion.
            const gene = donorGenes.get(source);
            check(h.rules >= MAP_HISTORY_RULES ? sameTemporalGene(ref.temporal, gene)
              : ref.temporal.creditDecay === gene?.creditDecay);
          }
          check(ref.capacity !== null ? bounded(temporalSize, ref.capacity) : temporalSize === undefined);
          const live = await parameters(ref.count + (temporalSize ?? 0), !!captureReview);
          if (ref.capacity !== null) readTemporalSuffix(live, ref.count, ref.capacity);
          if (!captureReview) m.policy = compactRelease({ template: ref.template, live });
        } else check(temporalSize === undefined);
        if (m.kind === 'seed') {
          dormant++;
          if (pressure) check(m.journey !== undefined);
          if (exposed) check(Number.isFinite(m.exposure) && m.exposure >= 0 &&
            (m.exposure < EXPOSURE_LIMIT || (m.exposure === EXPOSURE_LIMIT && m.landed)));
          const child = specimen(await input.frame());
          check(child.depthSense === undefined && child.preyTargetId === undefined);
          if (m.parentGrip !== undefined) check(validParentGrip(m.parentGrip,
            child.parentBodyId,child.pollenParentId,state.nextSoftBodyId,m.journey?.[3]));
          check(child.observation?.firstMeals === undefined);
          check(validSolarWork(m, child, fluid.config));
          if (h.rules >= RECYCLING_RULES) check(child.id === -1);
          if (h.rules >= MEMBRANE_RULES) check(child.tunedDepth === child.surfaceGenes.optimum);
          if (h.rules >= CREDIT_TIME_RULES) check(validSeedLearning(child));
          if (h.rules >= SEED_TRAVEL_RULES) {
            check(Number.isFinite(m.age) && m.age >= 0 && Number.isFinite(m.readyAt) && m.readyAt >= 0);
            check(typeof m.landed === 'boolean');
            if (!m.landed || m.response !== undefined) {
              check(Number.isFinite(m.settleAt) && m.settleAt >= 0);
              // Preserve the saved value if two math libraries differ by a few ulps.
              check(Number.isFinite(m.response) &&
                Math.abs(m.response - responseTime(child.dispersalGenes.inertia)) < 1e-12);
            }
            m.life = null;
          }
          if (h.rules >= SEED_DIET_RULES) {
            check(Number.isFinite(m.coat) && m.coat >= 0 && m.coat <= 1);
            check(m.leaving === null || (m.leaving === child.parentBodyId && bounded(m.leaving, state.nextSoftBodyId - 1)));
            if (m.bitten !== undefined) {
              check(validBite(m.bitten, m.journey, w.tick, child.creatureEnergy) &&
                m.bitten.eater < state.nextSoftBodyId);
              bitten++;
            }
            check(Number.isFinite(child.creatureEnergy) && child.creatureEnergy > 0);
          }
          if (captureReview) {
            const { seedParents, parentBodyId, pollenParentId } = child;
            m.embryo = { seedParents, parentBodyId, pollenParentId };
          } else restSeed(m, child, h.rules, true);
        } else {
          check(m.kind === 'pollen' && donors.has(source));
          m.donor = donors.get(source);
        }
        dispersal.motes.push(m);
      }
    }
    if (h.rules >= SEED_DIET_RULES) {
      const s = h.dispersion;
      if (pressure) check(s.pollinated === s.germinated + s.eatenSeeds + s.ruptured + dormant);
      check(s.bittenSeeds - s.eatenSeeds - s.sproutedAfterBite - (pressure ? s.rupturedAfterBite : 0) === bitten);
    }
    onProgress(0.92);
    if (h.descent !== undefined) await w.descent.restoreArchive(h.descent, input.record, w.living);
    else w.descent.restore(await input.record(192 * 1024 * 1024));
    if (h.ancestralRegions !== undefined)
      w.ancestralRegions = await restoreAncestralRegions(w, h.ancestralRegions, input.record);
    checkpoint.setSurvey(h.divergence);
    check(decode.decode(await input.frame(128)) === h.version);
    await input.finish();
    if (h.rules >= REGIONAL_RULES) checkpoint.restoreRecolonization(h.recolonization, h.bankRecolonization);
    if (w.epochCensus) noteEpoch(w, epochAt(w.seed, w.tick, w.epochOrigin));
    onProgress(1);
    if (captureReview) {
      // Never return a partial simulation. The writer owns no world references
      // after the capture, and failure still takes the cleanup path below.
      w.step = w.checkpoint = undefined;
      const result = await captureReview(w);
      discard();
      return result;
    }
    return w;
  } catch (error) {
    discard();
    await input.cancel().catch(() => {});
    throw error;
  }
}
