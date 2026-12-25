import { featureRecord, validFeatures } from './worldFeatures.mjs';
import { AFFINITY_RULES } from '../full-sim/js/classes/dyeAffinity.mjs';
import { dyeFlowAges } from '../full-sim/js/classes/dyeFlow.mjs';
import { readAffinityRows, readAffinity } from './affinityPacket.mjs';
import { readSevers, snapshotSevers } from './severView.mjs';
import { LINK_RULES, MOUTH_LINK_RULES } from '../full-sim/js/engine/linkTissue.mjs';
import { PURSUIT_RULES } from '../full-sim/js/classes/motionGene.mjs';
import { LINK_BYTES, validLinkPlane, writeLink, writeLinkMouth, readLinkMarks } from './linkPacket.mjs';
import { startMaps } from './mapCompute.mjs';
import { FOOT_RULES, plantedFoot } from '../full-sim/js/engine/land.mjs';
import { viewLand } from './tidelands.mjs';
import { bodyCellLimit, hasShelves, validBodyScale, EYE_SPAWN_RULES, validEyeSetting, allowsNeurons } from './dimensions.mjs';
import { checkWearDetail } from './renewalView.mjs';
import { activeFlexion, FLEXION_RULES } from '../full-sim/js/engine/flexion.mjs';
import { checkFlexionDetail } from './flexionView.mjs';
import { lightByte, lightPercent } from './mapLight.mjs';
import { climateFor } from './regionalClimate.mjs';
import { validRecolonization, validBankRecolonization } from './recolonization.mjs';
import { EPOCH_RULES, REGIONAL_RULES, validEpochData } from './epochs.mjs';
import { checkGrowthVisits } from './growthRoute.mjs';
import { RETURN_RULES, returnIndex } from '../full-sim/js/engine/growthReturn.mjs';
import { checkMountDetail } from './mountView.mjs';
import { MOUNT_RULES } from '../full-sim/js/engine/mountGene.mjs';
import { mountedSiteId, readMountedKey } from './mountFinder.mjs';
import { CLASP_RULES, validClaspGenes } from '../full-sim/js/classes/claspGenes.mjs';
import { RESPONSE_RULES, RESPONSE_FIELDS, validResponse } from '../full-sim/js/classes/membraneResponse.mjs';
import { validParentSurfaces } from './surfaceTrace.mjs';
import { readClasps, readArmorRow, readArmorPoint, packClasp, inspectBalances, readBalances } from './claspState.mjs';
import { startSelfHits, snapshotSelfHits, readSelfHits } from './selfHits.mjs';
import { startInterceptions, snapshotInterceptions, readInterceptions } from './interceptionMarks.mjs';
import { startThornHits, snapshotThornHits, readThornHits } from './thornHits.mjs';
import { startSurfacePulses, snapshotPulses, readPulses } from './surfacePulses.mjs';
import { startSharedSeeds, snapshotSharedSeeds, validSharedSeeds } from './sharedSeeds.mjs';
import { startFieldForces, snapshotForces, readForces } from './fieldForces.mjs';
import { startBirthTurns } from './birthTurns.mjs';
import { startBranchLosses, snapshotBranchLosses, readBranchLosses } from './branchLoss.mjs';
import { PARENT_GRIP_RULES, writeParentGrip, readParentGrip } from './parentGrip.mjs';
import { GRIP_HISTORY_RULES, pairWounded, writeGripHistory, readGripHistory } from './gripHistory.mjs';
import { WEAPON_RULES, SURFACE_THORN_RULES, isThorn } from '../full-sim/js/classes/weaponGenes.mjs';
import { recognizesKin, recordWeapon, readWeaponRow, readWeaponPoint } from './weaponState.mjs';
import { KIN_RULES } from '../full-sim/js/classes/kinGene.mjs';
import { recentRelative } from '../full-sim/js/engine/kinRecognition.mjs';
import { FANG_CONTROL_RULES } from '../full-sim/js/classes/fangControl.mjs';
import { recordFang, readFangRow, readFangState } from './fangState.mjs';
import { recordEmbedding, readEmbeddings } from './embeddedView.mjs';
import { RESERVOIR_RULES } from '../full-sim/js/engine/reservoir.mjs';
import { readReservoirs, recordReservoir } from './reservoirView.mjs';
import { NECTAR_RULES } from '../full-sim/js/engine/nectar.mjs';
import { nectarMark, readNectar } from './nectarView.mjs';
import { POWER_RULES, inspectPower } from '../full-sim/js/classes/tissuePower.mjs';
import { packPower, readPower } from './powerView.mjs';
import { FILTER_RULES, usesFilterWeb } from '../full-sim/js/classes/filterGenes.mjs';
import { readFilter } from './filterView.mjs';
import { validDrains } from './drainView.mjs';
import { TOUCH_RULES, oppositeMotors } from '../full-sim/js/classes/touchResponse.mjs';
import { usesRhythm } from './adaptiveView.mjs';
import { LATE_POLICY_RULES } from '../full-sim/js/classes/policySnapshot.mjs';
import { NodeType, EyeTargetType } from '../full-sim/js/classes/constants.js';
import { MEAL_HISTORY_RULES, matchedMeals } from './firstMeals.mjs';
import { OPENING_RULES, dimOpening, deepOpening } from './seedOpening.mjs';
import { feedingTestMask } from './historyCues.mjs';
import { OUTLOOK_RULES } from '../full-sim/js/classes/mouthOutlook.mjs';
import { FRINGE_RULES } from '../full-sim/js/classes/mouthFringe.mjs';
import { changedForecast, completedOutlook } from './fringeView.mjs';
import { CHANGE_RULES } from '../full-sim/js/classes/traceAdaptation.mjs';
import { RETINAL_RULES } from '../full-sim/js/classes/retinalMotion.mjs';
import { collectIslets, readIslets } from './islets.mjs';
import { BUD_RULES, DUPLICATION_RULES, FRAME_RULES, RAY_RULES } from '../full-sim/js/engine/embryonicStroke.mjs';
import { unpackArrivals } from './bankArrivals.mjs';
import { displayOrigin, checkArmOrigins } from './armOrigins.mjs';
import { SHAFT_FORK_RULES } from '../full-sim/js/engine/shaftForks.mjs';
import { readForks, recordForks, checkForkDetail } from './shaftForkView.mjs';
import { materialSite } from './frameArms.mjs';
import { SEGMENT_RULES } from '../full-sim/js/engine/segmentPlan.mjs';
import { PLAN_KINDS, planFloorView, validFloorRecord } from './planFloor.mjs';
import { PERIODIC_RULES, wrap, nearestImage } from '../full-sim/js/engine/topology.mjs';
import { chemistryFlags, dyeTarget, DYE_CHEMISTRY_RULES } from '../full-sim/js/classes/dyeChemistry.mjs';
import { EYE_RESPONSE_RULES } from '../full-sim/js/classes/eyeResponses.mjs';
import { RECEPTOR_RULES, DIRECTIONAL_RULES } from '../full-sim/js/classes/receptorGenes.mjs';
import { hasSplitSight } from './splitSight.mjs';
import { MAP_HISTORY_RULES } from '../full-sim/js/classes/temporal.mjs';
import { SEED_SIGHT_RULES } from '../full-sim/js/classes/seedPigment.mjs';
import { SEED_DIET_RULES, SEED_JAW_RULES } from './seedDiet.mjs';
import { SEED_TRAVEL_RULES } from './seedTravel.mjs';
import { STROKE_RULES } from '../full-sim/js/engine/growthStroke.mjs';
import { CLOSING_REACH_RULES } from '../full-sim/js/engine/closingReach.mjs';
import { checkPollenDetail } from './pollenReception.mjs';
import { checkRates } from './siteRates.mjs';
import { tipSpringReach, readTipEdges, checkTipDetail } from './tipSupportView.mjs';
import { SEQUENCE_RULES } from '../full-sim/js/engine/sequenceGene.mjs';
import { sequenceActivity } from './sequenceView.mjs';
import { INDEPENDENT_BUD_RULES } from '../full-sim/js/engine/maturation.mjs';
import { strokeActivity } from './strokeActivity.mjs';
import { frameBits, segmentBits, pivotBits, impactBits, impactCode, validCellFlags } from './impactView.mjs';
import { packFang, validFangScalar } from './fangGeometry.mjs';
import { crossedRegion, JOURNEY_RULES } from './seedJourney.mjs';
import { hasVariedTurns } from './turnView.mjs';
import { roleMask, TRACTS } from './alleleSource.mjs';
import { snapshotBites } from './biteHistory.mjs';
import { startRecoilHistory } from './recoilHistory.mjs';
import { validBiteCommands } from './biteCommands.mjs';
import { BITE_PRESSURE_RULES } from '../full-sim/js/engine/toothLoad.mjs';
import { CONTACT_TICKS, snapshotBiteFlow, startBiteFlow, validBiteChips, validShellContact, validSide } from './biteFlow.mjs';
import { terrainEpoch } from './terrainEpoch.mjs';
import { packNutrientSites } from './nutrientSites.mjs';
import { hasUnequalBrace } from './braceView.mjs';
import { hasJoinedBuilds } from './buildConnections.mjs';
import { cycleActivity, buildActivity } from './growthSites.mjs';
import { changedCommand, hasMultipleSenses, inheritedCommand, mapDecisions, MAP_CHANGE_MIN } from './responses.mjs';
import { backcrossChild } from './kinship.mjs';
import { POINT, MOTE, FOOD, BodyView, RecordedBody, packFoot, validFoot, checkFootDetail, readPoint, readDrift, readCoating, readSpring } from './displayGeometry.mjs';
import { FRACTURE_RULES } from '../full-sim/js/engine/fracture.mjs';
import { REMNANT_RULES, packRemnant, readRemnants } from './remnantView.mjs';
import { CURRENT_DRIFT_RULES } from '../full-sim/js/engine/currentAt.mjs';
import { validFoodStock, writeFoodMotion } from './foodMotion.mjs';
import { PLANKTON_RULES, looseStock } from '../full-sim/js/classes/plankton.mjs';
import { SURFACE_RULES } from '../full-sim/js/classes/surfaceGenes.mjs';
import { UPTAKE_RULES, feeder, lastCellMeal } from '../full-sim/js/classes/uptake.mjs';
import { writeShell, recordedHit, validLayers, shellByte } from './surfaceView.mjs';
import { RING_RULES, breached, validFootprint } from '../full-sim/js/classes/shellRing.mjs';
import { packRing, readRings } from './shellPacket.mjs';
import { motorFlow } from '../full-sim/js/classes/motorFlow.mjs';
import { formColorIndex } from './pigment.mjs';
import { hasBend } from './jointAngle.mjs';
import { activityFlags, dimDetection, eyeTargetBit, modulationFlags, validModulationFlags, pastOriginalLife, extraRenewal } from './activity.mjs';
import { RENEWAL_RULES, LOCAL_RENEWAL_RULES } from '../full-sim/js/classes/renewal.mjs';
import { inspectDevelopment } from './development.mjs';
import { TRACE_RULES } from '../full-sim/js/classes/foodScent.mjs';
import { lastMembraneSample, traceSelections } from './membraneHistory.mjs';
import { inspectExpectation } from './expectationView.mjs';
import { startExchanges, exchangeDetail } from './exchanges.mjs';
import { BEARING_RULES } from '../full-sim/js/classes/pressureBearing.mjs';
import { startFoodHistory, foodActivityReader, foodDetail } from './foodHistory.mjs';
import { packAlternates, readApproaches } from './approachChoices.mjs';
import { chaseDetail, chasePicker, chaseChoices, readChase } from './chaseWatch.mjs';
import { courseDetail, coursePicker, pursuitChoices, readPursuit } from './courseWatch.mjs';
import { startSpacingWatch, spacingDetail, readSpacing, spacingActivity, supportsSpacing } from './spacingWatch.mjs';
import { startAppetiteWatch, appetiteActivity, appetiteDetail, readAppetite, validAppetiteBits, supportsAppetite } from './appetiteWatch.mjs';
import { startHabitatWatch, habitatActivity, habitatDetail, readHabitat, validHabitatBits, supportsHabitat } from './habitatWatch.mjs';

/**
 * A display frame owns two transferable buffers. Never transfer the simulation's
 * arrays. Keep the current view's buffers attached until the next view is
 * installed, then return the retired buffers to the worker for reuse.
 * Pass no previous view when opening a different world (body IDs can repeat).
 */
const BODY = 22, ROCK = 6;

// Geometry grows with the population. The two RGBA textures and the survey
// labels have a fixed size for the life of a world.
export function geometryBytes({ bodies, points, springs, rocks, motes, particles, activities = 0, ancestry = 0, ranges = 0, surface = 0, foodMotion = 0, foodStock = 0, dyeLoad = 0, linkTissue = 0, linkMouth = 0 }) {
  return bodies * BODY * 8 + 4 * (points * POINT + springs * 2 + rocks * ROCK + motes * MOTE + particles * FOOD) +
    activities + ancestry + 8 * ranges + 2 * surface + 2 * foodMotion + 4 * foodStock + dyeLoad + LINK_BYTES * linkTissue + linkMouth;
}

// The bound dose is independent of the water texture. Preserve the finder
// threshold and complete inhibition even when a value is close to a boundary.
function dyeByte(load) {
  if (!(load > 0)) return 0;
  const code = Math.round(255 * load);
  if (load < .08) return Math.max(1, Math.min(20, code));
  if (load < .8) return Math.max(21, Math.min(203, code));
  return Math.min(255, code);
}

export function validDyePlane({ dyeLoad, points }, rules) {
  return dyeLoad === undefined || (rules >= DYE_CHEMISTRY_RULES &&
    Number.isSafeInteger(dyeLoad) && dyeLoad >= 0 && dyeLoad === points);
}

export function geometryCapacity(bytes) {
  return Math.ceil((bytes * 1.2) / 4096) * 4096;
}

function mapBuffer(cells, spare, mapBytes = cells * 10) {
  // A linked viewer reuses its full map buffer between terrain updates.
  // Retain the spare, but only send its populated prefix over HTTP.
  return spare?.byteLength === cells * 10 || spare?.byteLength === mapBytes
    ? spare : new ArrayBuffer(mapBytes);
}

function geometryBuffer(counts, old, exact) {
  const bytes = geometryBytes(counts);
  return old?.byteLength >= bytes ? old : new ArrayBuffer(exact ? bytes : geometryCapacity(bytes));
}

function planes([maps], cells) {
  return {
    field: new Uint8ClampedArray(maps, 0, cells * 4),
    chemistry: new Uint8ClampedArray(maps, cells * 4, cells * 4),
    labels: new Uint16Array(maps, cells * 8, cells),
  };
}

function geometry([, buffer], counts) {
  let offset = 0;
  const take = (Type, length) => {
    const a = new Type(buffer, offset, length);
    offset += a.byteLength;
    return a;
  };
  return {
    // Preserve integer IDs, counters and the intake comparisons in JS precision.
    bodies: take(Float64Array, counts.bodies * BODY),
    points: take(Float32Array, counts.points * POINT),
    links: take(Uint32Array, counts.springs * 2),
    rocks: take(Float32Array, counts.rocks * ROCK),
    motes: take(Float32Array, counts.motes * MOTE),
    particles: take(Float32Array, counts.particles * FOOD),
    // An optional byte at the tail per organism preserves the original
    // offsets and allows a new client to read a pre-activity runner.
    activities: take(Uint8Array, counts.activities ?? 0),
    ancestry: take(Uint8Array, counts.ancestry ?? 0),
    // Earlier optional planes are byte-aligned. Use a DataView to preserve
    // the complete JS integer ID without moving any existing offsets.
    ranges: counts.ranges ? take(DataView, counts.ranges * 8) : null,
    // Keep the existing point stride and every earlier plane in place.
    surface: counts.surface ? take(Uint8Array, counts.surface * 2) : null,
    foodMotion: counts.foodMotion ? take(Uint8Array, counts.foodMotion * 2) : null,
    // Earlier byte planes need not end on a four-byte boundary.
    foodStock: counts.foodStock === undefined ? null : take(DataView, counts.foodStock * 4),
    dyeLoad: counts.dyeLoad === undefined ? null : take(Uint8Array, counts.dyeLoad),
    linkTissue: counts.linkTissue === undefined ? null : take(Uint8Array, LINK_BYTES * counts.linkTissue),
    linkMouth: counts.linkMouth === undefined ? null : take(Uint8Array, counts.linkMouth),
  };
}

// Read only the packed pedigree columns. A whole recording can be scanned
// without constructing any cells, brain inspectors, display proxies or maps.
export function recordedParents(buffer, counts, regions) {
  const { bodies } = geometry([null, buffer], counts);
  const rows = [];
  const ids = new Set();
  for (let i = 0; i < bodies.length; i += BODY) {
    const id = bodies[i], parent = bodies[i + 2], donor = bodies[i + 3], region = bodies[i + 8];
    if (!Number.isSafeInteger(id) || id < 0 || ids.has(id) ||
        !Number.isSafeInteger(parent) || parent < -1 || parent >= id ||
        !Number.isSafeInteger(donor) || donor < -1 || donor >= id ||
        !Number.isSafeInteger(region) || region < 0 || region >= regions)
      throw new Error('Invalid recorded pedigree.');
    ids.add(id);
    rows.push({ id, parent, donor, region });
  }
  return rows;
}

// Build a transient ID index, then detach geometry only for members of a
// requested line. A small portrait must not keep an entire frame alive.
export function recordedLineage(buffer, packet) {
  validateReviewGeometry({ ...packet, buffers: [null, buffer] });
  const rows = recordedParents(buffer, packet.counts, packet.areas.length);
  const { bodies, points, links } = geometry([null, buffer], packet.counts);
  const byId = new Map();
  let cell = 0, edge = 0;
  for (let j = 0; j < rows.length; j++) {
    const row = rows[j], i = j * BODY;
    byId.set(row.id, j);
    row.cell = cell;
    row.edge = edge;
    cell += bodies[i + 6] * POINT;
    edge += bodies[i + 7] * 2;
  }
  return function sighting(id) {
    const j = byId.get(id);
    if (j === undefined) return;
    const { parent, donor, region, cell, edge } = rows[j];
    const i = j * BODY, generation = bodies[i + 4], age = bodies[i + 5];
    const count = bodies[i + 6], springs = bodies[i + 7];
    if (!Number.isSafeInteger(generation) || generation < 0 || !Number.isSafeInteger(age) || age < 0 || !count)
      throw new Error('Invalid recorded organism.');
    let x = 0, y = 0;
    const cells = new Float32Array(count * 4);
    for (let k = 0, at = cell; k < count; k++, at += POINT) {
      x += cells[k * 4] = points[at];
      y += cells[k * 4 + 1] = points[at + 1];
      cells[k * 4 + 2] = points[at + 2];
      cells[k * 4 + 3] = points[at + 3] >> 2;
    }
    return { id, parent, donor, generation, region, age, x: x/count, y: y/count,
      cells, links: links.slice(edge, edge + springs * 2) };
  };
}

// Optional columns for matched feeding windows. Validate counts and indices
// before walking the point plane. Only scalar values survive this call.
export function attachFeeding(rows, buffer, packet) {
  validateReviewGeometry({ ...packet, buffers: [null, buffer] });
  const { bodies, points, activities, linkMouth } = geometry([null, buffer], packet.counts);
  const { ateSeed } = activityOffsets(rows.length);
  const { weaponRows } = packet;
  if (weaponRows !== undefined && (!(packet.meta?.rules >= WEAPON_RULES) ||
      !Array.isArray(weaponRows) || !weaponRows.length || weaponRows.length > rows.length))
    throw Error('Invalid thorn roster.');
  let offset = 0, index = 0, edge = 0;
  for (let j = 0; j < rows.length; j++) {
    const i = j * BODY, age = bodies[i + 5], count = bodies[i + 6], growth = bodies[i + 18];
    const light = bodies[i + 15], food = bodies[i + 16], prey = bodies[i + 17];
    if (!Number.isSafeInteger(age) || age < 0 || !count || !Number.isSafeInteger(growth) || growth < 0 ||
        !(light >= 0 && food >= 0 && prey >= 0 && Number.isFinite(light + food + prey)))
      throw new Error('Invalid feeding record.');
    let x = 0, y = 0, eaters = 0, predators = 0, thorns = 0;
    if (weaponRows?.[index]?.[0] === j) {
      const row = readWeaponRow(weaponRows[index++],count,k=>points[offset+k*POINT+3] >> 2,packet.meta.rules);
      for (let k=1; k<row.length; k+=6) if (row[k+2] && (points[offset+row[k]*POINT+3] >> 2)===NodeType.PREDATOR) thorns++;
    }
    for (let k = 0; k < count; k++, offset += POINT) {
      x += points[offset];
      y += points[offset + 1];
      const type = points[offset + 3] >> 2;
      if (type === 0) predators++;
      if (type === 1) eaters++;
    }
    // Food includes seeds. A fang can now contribute to the same total
    // as a mouth. The activity bit records a lifetime meal, not its organ.
    if (packet.meta?.rules >= SEED_JAW_RULES && predators > thorns &&
        (activities.length <= ateSeed + (j >>> 3) || (activities[ateSeed + (j >>> 3)] & (1 << (j & 7)))))
      rows[j].ambiguousFood = true;
    // A link and a cell can both raise the same food counter. Even a recent
    // meal mark cannot cover every tick between two recorded frames.
    if (packet.meta?.rules >= MOUTH_LINK_RULES) {
      const end = edge + bodies[i + 7];
      for (let k = edge; k < end; k++) if (!linkMouth || linkMouth[k]) {
        rows[j].ambiguousFood = true;
        break;
      }
      edge = end;
    }
    // A tissue origin identifies the predator role alone. Keep mixed
    // thorn/fang bodies out of the single-predator attribution test.
    if (predators === thorns) predators = 0;
    Object.assign(rows[j], { x: x/count, y: y/count, count, age, growth, light, food, prey, eaters, predators });
  }
  if (weaponRows && index!==weaponRows.length) throw Error('Invalid thorn roster.');
}

// File-backed frames need stricter checks than buffers from a local
// worker. Bound every variable-length body walk before allocating proxies.
export function validateReviewGeometry({buffers, counts, areas, mixes, meta, frays, linkMarks, linkMeals, affinityRows, remnants}) {
  if (!validLinkPlane(counts, meta?.rules)) throw new Error('Invalid connection tissue.');
  if (!validDyePlane(counts, meta?.rules)) throw new Error('Invalid bound dye plane.');
  validateFrays(frays, counts.springs, meta?.rules);
  const { bodies, points, links, particles, foodMotion, foodStock, dyeLoad, linkTissue, linkMouth } = geometry(buffers, counts);
  readLinkMarks(linkMarks, linkTissue, meta?.tick, linkMouth, linkMeals);
  if (linkMouth) for (let i=0; i<linkMouth.length; i++)
    if (linkMouth[i] && !linkTissue[i * LINK_BYTES]) throw Error('Invalid connection mouth.');
  readAffinityRows(affinityRows, counts.points, meta?.rules, meta?.tick);
  readRemnants(remnants, meta?.rules, particles, foodMotion);
  if (foodStock && !validFoodStock(foodStock)) throw new Error('Invalid food energy in recording.');
  let cells=0, edges=0;
  const capacity = bodyCellLimit(meta?.rules);
  const bounded = (v, max) => Number.isSafeInteger(v) && v>=0 && v<=max;
  for(let i=0;i<bodies.length;i+=BODY) {
    const n=bodies[i+6], m=bodies[i+7];
    if(!bounded(bodies[i], Number.MAX_SAFE_INTEGER) || !bounded(n, counts.points-cells) || n > capacity ||
      !bounded(m, counts.springs-edges) || !bounded(bodies[i+8], areas.length-1) ||
      !bounded(bodies[i+9], mixes.length-1)) throw new Error('Invalid organism in recording.');
    for(let j=0;j<m*2;j++) if(links[edges*2+j]>=n) throw new Error('Invalid spring in recording.');
    cells+=n;
    edges+=m;
  }
  if(cells!==counts.points || edges!==counts.springs) throw new Error('Invalid recording geometry.');
  const neurons = allowsNeurons(meta?.rules, meta?.controller);
  const types = 1 + (meta?.rules >= FOOT_RULES ? NodeType.FOOT : NodeType.REPULSOR);
  for(let i=0;i<points.length;i+=POINT)
    if(!Number.isFinite(points[i]) || !Number.isFinite(points[i+1]) || !Number.isFinite(points[i+2]) ||
       !validCellFlags(points[i+3], types, meta?.rules, meta?.frameSites === true) ||
       (meta?.fieldOrgans === false && ((points[i+3] >> 2) === NodeType.ATTRACTOR ||
         (points[i+3] >> 2) === NodeType.REPULSOR)) ||
       (meta?.dyes === false && (points[i+3] >> 2) === NodeType.EMITTER) ||
       (meta?.spawnEyes === false && (points[i+3] >> 2) === NodeType.EYE) ||
       (!neurons && (points[i+3] >> 2) === NodeType.NEURON) ||
       ((points[i+3] >> 2) === NodeType.FOOT && !validFoot(points[i+4], points[i+5])) ||
       (dyeLoad?.[i / POINT] && !dyeTarget(points[i+3] >> 2)) ||
       ((points[i+3] >> 2) === NodeType.PREDATOR && !validFangScalar(points[i+5], meta?.rules)))
      throw new Error('Invalid cell in recording.');
}

// A linked terrain update uses the same clamped bytes as chemistry alpha.
function writeDepth(depth, bytes, stride) {
  for (let i = 0, j = stride - 1; j < bytes.length; i++, j += stride)
    bytes[j] = (depth?.[i] ?? 0.5) * 255;
}

// Cache the zero-RGB template for clearing recycled dye. Refresh its alpha
// in place, including when a viewer skips more than one change of relief.
const cachedDepth = new WeakMap();
function writeFields(world, { field, chemistry, labels }) {
  const { lightField, nutrientField, depthField } = world.state;
  const { densityR, densityG, densityB, Vx, Vy } = world.fluid;
  const light = lightPercent(world), climate = climateFor(world);
  labels.set(world.regions.labels);
  const n = lightField.length;
  const source = depthField ?? world;
  let depth = cachedDepth.get(source);
  if (!depth) {
    depth = { bytes: new Uint8ClampedArray(4 * n) };
    cachedDepth.set(source, depth);
  }
  const epoch = terrainEpoch(world);
  if (depth.epoch !== epoch) {
    writeDepth(depthField, depth.bytes, 4);
    depth.epoch = epoch;
  }
  // Under R131 the blue byte stores a fourth-root display value. The
  // original dye channels remain available in the chemistry texture.
  const trace = world.rules >= TRACE_RULES && world.fluid.foodTrace;
  chemistry.set(depth.bytes);
  // With a food trace every channel is overwritten below. The cached
  // depth plane already clears all three chemistry channels on reuse.
  if (!trace) field.fill(0);
  if (world.dyes !== false) for (let i = 0, j = 0; i < n; i++, j += 4) {
    const r = densityR[i],
      g = densityG[i],
      b = densityB[i];
    if (r !== 0 || g !== 0 || b !== 0) {
      chemistry[j] = r;
      chemistry[j + 1] = g;
      chemistry[j + 2] = b;
      if (!trace) field[j + 2] = r + g + b;
    }
  }
  writeWater(field, lightField, nutrientField, Vx, Vy, trace, light, climate);
  world.reefs?.light?.shadeTexture(field, lightField, light, world.fluid, climate);
}

function writeWater(field, incident, nutrients, vx, vy, trace, light, climate) {
  for (let i = 0, j = 0; i < incident.length; i++, j += 4) {
    const x = vx[i], y = vy[i];
    field[j] = lightByte(incident, i, light, climate);
    field[j + 1] = nutrients[i] * 155;
    if (trace) field[j + 2] = 255 * Math.sqrt(Math.sqrt(trace[i]));
    field[j + 3] = Math.sqrt(x*x + y*y) * 430;
  }
}

// The leading byte per body and each successive bit plane keep their
// original offsets in older saved recordings. Calculate these once per frame.
function activityOffsets(n, rules) {
  const step = Math.ceil(n / 8);
  const hinges = n + step;
  const responses = hinges + step;
  const visits = responses + step;
  const cycles = visits + step;
  const revisits = cycles + step;
  const elastic = revisits + step;
  const received = elastic + step;
  const multisite = received + step;
  const largeBuild = multisite + step;
  const crossed = largeBuild + step, combined = crossed + step;
  const unequal = combined + step, turns = unequal + step, dispersed = turns + step, restored = dispersed + step;
  const joined = restored + step, stroke = joined + step, several = stroke + step, ateSeed = several + step, survivedSeed = ateSeed + step;
  const seedSight = survivedSeed + step, duplicated = seedSight + step, dimSight = duplicated + step;
  // Body-map decisions can be read directly from a checkpoint. Keep the
  // optional food-history planes last, including on older recordings.
  const imageChange = dimSight + step, poseChange = imageChange + step;
  const splitSight = poseChange + step;
  const slipChange = splitSight + step;
  const mouthForecast = slipChange + step;
  const mouthOutlook = mouthForecast + step;
  const dimSprout = mouthOutlook + step, deepSprout = dimSprout + step, reserveSprout = deepSprout + step;
  const familyMeals = reserveSprout + step, offshoreMeals = familyMeals + step;
  const armBuds = offshoreMeals + step;
  const extraRay = armBuds + step;
  const mixedEyes = extraRay + step;
  const dyeLoss = mixedEyes + step, dyeSignal = dyeLoss + step;
  const activeSpine = dyeSignal + step;
  const kinFang = activeSpine + step, sparedRelative = kinFang + step;
  const seenMeal = rules >= KIN_RULES ? sparedRelative + step : rules >= FLEXION_RULES ? activeSpine + step : rules >= DYE_CHEMISTRY_RULES ? dyeSignal + step : rules >= EYE_RESPONSE_RULES ? mixedEyes + step : rules >= RAY_RULES ? extraRay + step : rules >= BUD_RULES ? armBuds + step : rules >= MEAL_HISTORY_RULES ? offshoreMeals + step : rules >= OPENING_RULES ? reserveSprout + step : rules >= OUTLOOK_RULES ? mouthOutlook + step : rules >= FRINGE_RULES ? mouthForecast + step : rules >= RETINAL_RULES ? slipChange + step : rules >= DIRECTIONAL_RULES ? splitSight + step :
    rules >= MAP_HISTORY_RULES ? poseChange + step : dimSight + step;
  const bearingShift = seenMeal + step, uptakeShift = bearingShift + step, pressureShift = uptakeShift + step, mealLesson = pressureShift + step;
  const grainCaught = mealLesson + step, grainMissed = grainCaught + step;
  return { hinges, responses, visits, cycles, revisits, elastic, received, multisite, largeBuild, crossed, combined, unequal, turns, dispersed, restored, joined, stroke, several, ateSeed, survivedSeed, seedSight, duplicated, dimSight, imageChange, poseChange, splitSight, slipChange, mouthForecast, mouthOutlook, dimSprout, deepSprout, reserveSprout, familyMeals, offshoreMeals, armBuds, extraRay, mixedEyes, dyeLoss, dyeSignal, activeSpine, kinFang, sparedRelative, seenMeal, bearingShift, uptakeShift, pressureShift, mealLesson, grainCaught, grainMissed };
}

// Older R111 recordings contain dim sight alone or dim sight and seen meals.
// Direct checkpoint conversions lack the history needed for the food flags.
export function activityBytes(n, rules, foodHistory = true) {
  if (rules >= RECEPTOR_RULES) {
    const foodPlanes = !foodHistory ? 0 : rules >= CHANGE_RULES ? 7 : rules >= BEARING_RULES ? 4 : rules >= UPTAKE_RULES ? 3 : 2;
    return activityOffsets(n, rules).seenMeal + foodPlanes * Math.ceil(n / 8);
  }
  const planes = rules >= DUPLICATION_RULES ? 23 : rules >= SEED_SIGHT_RULES ? 22 : rules >= SEED_DIET_RULES ? 21 : rules >= STROKE_RULES ? 19 : rules >= 67 ? 17 : rules >= 58 ? 16 : rules >= JOURNEY_RULES ? 15 : rules >= 53 ? 14 : rules >= 52 ? 13 : rules >= TRACTS ? 12 : rules >= 47 ? 10 : rules >= 46 ? 9 : rules >= 45 ? 8 : rules >= 41 ? 7 : rules >= 37 ? 6
    : rules >= 34 ? 4 : rules >= 33 ? 3 : rules >= 31 ? 2 : rules >= 28 ? 1 : 0;
  return n + planes * Math.ceil(n / 8);
}

function writeBodies(world, { bodies, points, links, activities, ancestry, ranges, surface, dyeLoad, linkTissue, linkMouth }, armOrigins, arrivals, islands, selectedId, fullGripHistory) {
  const { population, ancestralRegions: census, regions, founders, bankArrival, tick } = world;
  const tagged = world.rules >= FRAME_RULES;
  let slot = 0, motorStep = false, rings, powerRows, filterRows, fangRows, weaponRows, armorRows;
  const canFoul = world.rules >= FILTER_RULES;
  const webs = usesFilterWeb(world.rules);
  const defenses = world.rules >= FANG_CONTROL_RULES;
  const weapons = world.rules >= WEAPON_RULES;
  const clasps = world.rules >= CLASP_RULES;
  let gripRows, parentGrips, plantedSlots;
  // The color/activity byte is full. Optional bit planes at the tail
  // carry birth changes, hinges, sensory responses and growth visits or cycles. Inspection sends
  // measurements and indices. Clear old bits before recycling buffers.
  const n = population.length;
  // Optional sparse roster. Legacy frames lack this information even if
  // a selected inspector listed several inherited sensory families.
  const multiSense = world.rules >= 33 ? [] : undefined;
  const feedingTests = world.rules >= OPENING_RULES ? [] : undefined;
  const renewalCounts = world.rules >= RENEWAL_RULES ? [] : undefined;
  const oppositeTouch = world.rules >= TOUCH_RULES && usesRhythm(world.controller) ? [] : undefined;
  const extraRenewals = world.rules >= LOCAL_RENEWAL_RULES ? [] : undefined;
  const lateControllers = world.rules >= LATE_POLICY_RULES ? [] : undefined;
  const tipSupports = world.rules >= CLOSING_REACH_RULES ? [] : undefined;
  const mountedSites = world.rules >= MOUNT_RULES ? [] : undefined;
  const growthReturns = world.rules >= RETURN_RULES ? [] : undefined;
  const nectar = world.rules >= NECTAR_RULES;
  let tipReaches, frays, linkMarks, linkMeals, affinityRows, embeddedTeeth, reservoirs, nectarRows;
  const canFray = world.rules >= FRACTURE_RULES;
  const shaftForks = world.rules >= SHAFT_FORK_RULES ? [] : undefined;
  const sequences = world.rules >= SEQUENCE_RULES ? [] : undefined;
  const advancedBuds = world.rules >= INDEPENDENT_BUD_RULES ? [] : undefined;
  const { hinges, responses, visits, cycles, revisits, elastic, received, multisite, largeBuild, crossed, combined, unequal, turns, dispersed, restored, joined, stroke, several, ateSeed, survivedSeed, seedSight, duplicated, dimSight, imageChange, poseChange, splitSight, slipChange, mouthForecast, mouthOutlook, dimSprout, deepSprout, reserveSprout, familyMeals, offshoreMeals, armBuds, extraRay, mixedEyes, dyeLoss, dyeSignal, activeSpine, kinFang, sparedRelative, seenMeal, bearingShift, uptakeShift, pressureShift, mealLesson, grainCaught, grainMissed } = activityOffsets(n, world.rules);
  if (activities.length > n) activities.fill(0, n);
  const readFood = activities.length > seenMeal && foodActivityReader(world);
  const mixes = [],
    index = new Map();
  let j = 0,
    k = 0,
    l = 0;
  for (const b of population) {
    const o = b.observation;
    if (o.parentGrip) (parentGrips ??= []).push(writeParentGrip(slot,o.parentGrip));
    if (o.gripHistory)
      (gripRows ??= []).push(writeGripHistory(slot,o.gripHistory,fullGripHistory || selectedId===b.id));
    let mix = index.get(o.cellMix);
    if (mix === undefined) {
      mix = mixes.length;
      index.set(o.cellMix, mix);
      mixes.push(o.cellMix);
    }
    const nd = b.brain?.brainNode?.neuronData;
    // Only parent and age cross the worker boundary. A missing controller
    // has no policy to execute. Its inherited parameters stay in the world.
    if (lateControllers && (b.latePolicy || nd?.latePolicyAge !== undefined))
      lateControllers.push(slot, b.policyParentId, nd?.latePolicyAge ?? -1);
    if (nd && multiSense && hasMultipleSenses(nd)) multiSense.push(slot);
    if (feedingTests) {
      const bits=feedingTestMask(b);
      if (bits) feedingTests.push(slot*8+bits);
    }
    // Low four bits are observations. Zero in the upper nibble means
    // a legacy frame without form colors.
    if (census) ancestry[slot] = census.status(b);
    if (ranges) ranges.setFloat64(slot * 8, o.descent.form, true);
    if (activities.length > crossed && b.alleleSource?.choices) {
      const mask = roleMask(b);
      if (mask & 1) activities[crossed + (slot >>> 3)] |= 1 << (slot & 7);
      if (mask === 3) activities[combined + (slot >>> 3)] |= 1 << (slot & 7);
    }
    if (arrivals && o.journey) {
      const route = bankArrival(b)?.route;
      if (route) arrivals.push(slot * 8 + route);
    }
    if (armOrigins) {
      const origin = displayOrigin(b, founders);
      if (origin !== null) armOrigins.push(slot, origin);
    }
    if (nd && world.rules >= MAP_HISTORY_RULES) {
      const choice = mapDecisions(b);
      if (choice?.image?.shift >= MAP_CHANGE_MIN) activities[imageChange + (slot >>> 3)] |= 1 << (slot & 7);
      if (world.rules >= RETINAL_RULES && choice?.slip?.shift >= MAP_CHANGE_MIN)
        activities[slipChange + (slot >>> 3)] |= 1 << (slot & 7);
      if (choice?.pose?.shift >= MAP_CHANGE_MIN) activities[poseChange + (slot >>> 3)] |= 1 << (slot & 7);
    }
    if (world.rules >= DIRECTIONAL_RULES && hasSplitSight(b, world.width, world.height))
      activities[splitSight + (slot >>> 3)] |= 1 << (slot & 7);
    if (world.rules >= MEAL_HISTORY_RULES && o.firstMeals?.own?.totals.length) {
      if (matchedMeals(o.firstMeals)) activities[familyMeals + (slot >>> 3)] |= 1 << (slot & 7);
      if (o.firstMeals.own.depth >= .82) activities[offshoreMeals + (slot >>> 3)] |= 1 << (slot & 7);
    }
    if (world.rules >= OPENING_RULES && o.opening) {
      if (dimOpening(o.opening)) activities[dimSprout + (slot >>> 3)] |= 1 << (slot & 7);
      if (deepOpening(o.opening)) activities[deepSprout + (slot >>> 3)] |= 1 << (slot & 7);
      if (o.opening.paid>0) activities[reserveSprout + (slot >>> 3)] |= 1 << (slot & 7);
    }
    if (world.rules >= OUTLOOK_RULES && completedOutlook(b))
      activities[mouthOutlook + (slot >>> 3)] |= 1 << (slot & 7);
    if (world.rules >= FRINGE_RULES && changedForecast(b))
      activities[mouthForecast + (slot >>> 3)] |= 1 << (slot & 7);
    if (world.rules >= FLEXION_RULES && activeFlexion(b))
      activities[activeSpine + (slot >>> 3)] |= 1 << (slot & 7);
    const food = readFood && readFood(b);
    if (food) {
      const offset = slot >>> 3, bit = 1 << (slot & 7);
      if (food.seenMeal) activities[seenMeal + offset] |= bit;
      if (food.bearingShift) activities[bearingShift + offset] |= bit;
      if (activities.length > uptakeShift && food.uptakeShift) activities[uptakeShift + offset] |= bit;
      if (activities.length > pressureShift && food.pressureShift) activities[pressureShift + offset] |= bit;
      if (activities.length > mealLesson && food.mealLesson) activities[mealLesson + offset] |= bit;
      if (activities.length > grainMissed) {
        if (food.outcome === 'caught') activities[grainCaught + offset] |= bit;
        else if (food.outcome === 'missed') activities[grainMissed + offset] |= bit;
      }
    }
    if (activities.length > duplicated && b.planChange?.duplication)
      activities[duplicated + (slot >>> 3)] |= 1 << (slot & 7);
    if (world.rules >= BUD_RULES && b.planChange?.buds)
      activities[armBuds + (slot >>> 3)] |= 1 << (slot & 7);
    if (world.rules >= RAY_RULES && b.planChange?.ray)
      activities[extraRay + (slot >>> 3)] |= 1 << (slot & 7);
    if (b.planChange) activities[n + (slot >>> 3)] |= 1 << (slot & 7);
    if (activities.length > hinges && hasBend(b)) activities[hinges + (slot >>> 3)] |= 1 << (slot & 7);
    if (nd && activities.length > responses && changedCommand(b)) activities[responses + (slot >>> 3)] |= 1 << (slot & 7);
    if (nd && activities.length > received && inheritedCommand(b)) activities[received + (slot >>> 3)] |= 1 << (slot & 7);
    if (activities.length > survivedSeed && o.seedBite) activities[survivedSeed + (slot >>> 3)] |= 1 << (slot & 7);
    if (activities.length > ateSeed && o.seedIntake > 0) activities[ateSeed + (slot >>> 3)] |= 1 << (slot & 7);
    if (activities.length > stroke) {
      const growth = strokeActivity(b);
      if (growth) activities[stroke + (slot >>> 3)] |= 1 << (slot & 7);
      if (growth === 2) activities[several + (slot >>> 3)] |= 1 << (slot & 7);
    }
    if (activities.length > joined && hasJoinedBuilds(b)) activities[joined + (slot >>> 3)] |= 1 << (slot & 7);
    if (activities.length > restored && b.brain?.brainNode?.neuronData?.dormantTransfers > 0)
      activities[restored + (slot >>> 3)] |= 1 << (slot & 7);
    if (activities.length > dispersed && crossedRegion(o.journey, regions)) activities[dispersed + (slot >>> 3)] |= 1 << (slot & 7);
    if (activities.length > turns && hasVariedTurns(b)) activities[turns + (slot >>> 3)] |= 1 << (slot & 7);
    if (activities.length > unequal && hasUnequalBrace(b)) activities[unequal + (slot >>> 3)] |= 1 << (slot & 7);
    if (activities.length > multisite) {
      const built = buildActivity(b);
      if (built?.multiSite) activities[multisite + (slot >>> 3)] |= 1 << (slot & 7);
      if (activities.length > largeBuild && built?.largeBuild) activities[largeBuild + (slot >>> 3)] |= 1 << (slot & 7);
    }
    if (activities.length > visits && b.growthProgramState?.growRemaining > 0) activities[visits + (slot >>> 3)] |= 1 << (slot & 7);
    if (activities.length > elastic && b.bends?.length) activities[elastic + (slot >>> 3)] |= 1 << (slot & 7);
    if (activities.length > cycles) {
      const used = cycleActivity(b);
      if (used) activities[cycles + (slot >>> 3)] |= 1 << (slot & 7);
      if (used === 2) activities[revisits + (slot >>> 3)] |= 1 << (slot & 7);
    }
    activities[slot] = activityFlags(b) | ((formColorIndex(b) + 1) << 4);
    bodies[j++] = b.id;
    bodies[j++] = b.lineageRootId;
    bodies[j++] = b.parentBodyId ?? -1;
    bodies[j++] = b.pollenParentId ?? -1;
    bodies[j++] = b.generation;
    bodies[j++] = b.absoluteAgeTicks;
    bodies[j++] = b.massPoints.length;
    bodies[j++] = b.springs.length;
    bodies[j++] = o.regionId;
    bodies[j++] = mix;
    bodies[j++] = o.offspring;
    bodies[j++] = o.lastMeal;
    bodies[j++] = b.creatureEnergy;
    bodies[j++] = b.currentMaxEnergy;
    bodies[j++] = b.reproductionEnergyThreshold;
    bodies[j++] = b.energyGainedFromPhotosynthesis;
    bodies[j++] = b.energyGainedFromEating;
    bodies[j++] = b.energyGainedFromPredation;
    bodies[j++] = b.growthEventsCompleted ?? 0;
    bodies[j++] = b.reefGrips ?? 0;
    bodies[j++] = nd ? (nd.learningUpdates ?? 0) : -1;
    // Adaptive worlds have no legacy neural policy. Keep updates at -1 so
    // the reader never synthesizes one. Use the vacated inheritance slot
    // for four population flags. Only the inspector needs the actual values.
    bodies[j++] = world.controller === 'adaptive' ? modulationFlags(b) : nd?.inheritedLearning ?? 0;

    const nodes = b.massPoints;
    const power = world.rules >= POWER_RULES ? inspectPower(b, world.rules) : undefined;
    if (power) (powerRows ??= []).push(packPower(slot, power));
    let fangRow, weaponRow, armorRow;
    let nectarRow = nectar && b.nectarEaten > 0 ? [slot, b.nectarEaten] : undefined;
    let filter = webs && b.filterWeb ? [slot, { ...b.filterWeb }, b.surfaceGenes.mucus] : null;
    const paidRenewal = renewalCounts && b.energyCostFromRenewal > 0;
    let cx = 0, cy = 0, beyond = 0, exceeds = false, advanced = false, hasFork = false, eyes = 0;
    for (let i = 0; i < nodes.length; i++) {
      const p = nodes[i],
        type = p.nodeType;
      if (clasps && p.reactionArmor > 0) (armorRow ??= [slot]).push(i,p.reactionArmor);
      if (weapons && (type === NodeType.PREDATOR || p.thorn || p.venomLoad > 0))
        weaponRow = recordWeapon(weaponRow,slot,i,p,world.rules,b,power?.[i] ?? 1);
      if (defenses) fangRow = recordFang(fangRow,slot,i,p);
      if (world.rules>=KIN_RULES && p.spareKin && recognizesKin(p,world.rules)) {
        if (!p.thorn) activities[kinFang + (slot >>> 3)] |= 1 << (slot & 7);
        if (recentRelative(p,tick)) activities[sparedRelative + (slot >>> 3)] |= 1 << (slot & 7);
      }
      if (type === NodeType.PREDATOR && p.embedded)
        embeddedTeeth = recordEmbedding(embeddedTeeth, world, b, i, p);
      if (type === NodeType.EMITTER && world.rules >= RESERVOIR_RULES && (p.dyeStock || p.dyeRepair))
        reservoirs = recordReservoir(reservoirs, b, i, p);
      if (nectar && (p.nectar > 0 || (type === NodeType.EATER && p.fedLastTick))) {
        const mark = nectarMark(b, p, tick);
        if (mark) (nectarRow ??= [slot, 0]).push(i, mark);
      }
      if (canFoul && p.fouling > 0) (filter ??= [slot, null, null]).push(i,p.fouling);
      if (world.fluid.land && plantedFoot(world.fluid,p)) (plantedSlots ??= []).push(k / POINT);
      if (surface) writeShell(surface, 2 * (k / POINT), p, tick);
      if (dyeLoad) dyeLoad[k / POINT] = dyeByte(p.dyeLoad);
      if (world.dyes !== false && p.dyeAffinity && world.rules >= AFFINITY_RULES)
        (affinityRows ??= []).push(k / POINT, p.dyeAffinity, dyeFlowAges(p,tick));
      if (p.ring && world.rules >= RING_RULES) (rings ??= []).push(packRing(k / POINT, p.ring));
      if (islands) { cx += p.pos.x; cy += p.pos.y; }
      if (paidRenewal) {
        if (pastOriginalLife(p)) beyond++;
        if (extraRenewals && !exceeds && extraRenewal(b,p)) exceeds = true;
      }
      if (advancedBuds && p.deferredRole !== undefined && !p.detached) advanced = true;
      points[k++] = p.pos.x;
      points[k++] = p.pos.y;
      points[k++] = p.radius;
      const flags = type * 4 + (p.neuronData?.isBrain ? 2 : 0) + (p.reefContact?.gripped ? 1 : 0);
      const material = tagged ? materialSite(b.blueprintPoints, p, i) : undefined;
      const pivot = shaftForks && material?.fork?.role === 0;
      if (pivot) hasFork = true;
      const site = material?.frameSite;
      // Only bodies still carrying their hub can supply a full set.
      if (site === 0 && mountedSites) {
        const id = mountedSiteId(b);
        if (id) mountedSites.push(slot, id);
      }
      points[k++] = flags + (p.impactLoad === undefined ? 0 : impactBits(p.impactLoad)) +
        (site !== undefined ? frameBits(site) : material?.segmentSite !== undefined && world.rules >= SEGMENT_RULES
          ? segmentBits(material.segmentSite) : pivot && !material.fork.on ? pivotBits : 0);
      // The two motor scalars carry the signed impulse offered to the
      // water. No extra per-cell bytes. Only a selected body needs its
      // requested exertion and the distinction between idle and unsampled.
      if (type === NodeType.FOOT) {
        points[k++] = p.footActuation.angle;
        points[k++] = packFoot(p);
      } else if (type === 5 || type === 7) {
        const flow = motorFlow(p);
        if (flow) motorStep = true;
        points[k++] = flow?.x ?? 0;
        points[k++] = flow?.y ?? 0;
      } else {
        // The first eye scalar was unused. Old packets carry zero.
        // Preserve the last sampled world-space bearing, including due east.
        // Keep legacy 1 for intake. Zero is unknown (old or newborn).
        // Explicit touch-only and clear samples need no extra frame bytes.
        if (type === 0 || type === 1)
          points[k++] = p.fedLastTick ? 1 : p.feedingContact === true ? 2 : p.feedingContact === false ? 3 : 0;
        else if (type === 6) {
          eyes |= eyeTargetBit(p);
          points[k++] = p.seesTarget ? 4 + p.nearestTargetDirection : 0;
          if (activities.length > seedSight && p.seesTarget && p.eyeSeedCoat >= 0)
            activities[seedSight + (slot >>> 3)] |= 1 << (slot & 7);
          if (activities.length > dimSight && dimDetection(p))
            activities[dimSight + (slot >>> 3)] |= 1 << (slot & 7);
        } else points[k++] = type === 3 && p.neuronData?.isBrain ? nd?.localMemory?.rows.length ?? 0 : 0;
        points[k++] = type === NodeType.PREDATOR ? packFang(b, p, world.rules, power?.[i] ?? 1) : p.currentExertionLevel;
      }
    }
    if (armorRow) (armorRows ??= []).push(armorRow);
    if (nectarRow) (nectarRows ??= []).push(nectarRow);
    if (weaponRow) (weaponRows ??= []).push(weaponRow);
    if (fangRow) (fangRows ??= []).push(fangRow);
    if (filter) (filterRows ??= []).push(filter);
    if (world.dyes !== false && world.rules >= DYE_CHEMISTRY_RULES) {
      const dye = chemistryFlags(b);
      if (dye & 1) activities[dyeLoss + (slot >>> 3)] |= 1 << (slot & 7);
      if (dye & 2) activities[dyeSignal + (slot >>> 3)] |= 1 << (slot & 7);
    }
    if (eyes === 3 && world.rules >= EYE_RESPONSE_RULES) activities[mixedEyes + (slot >>> 3)] |= 1 << (slot & 7);
    if (islands && nodes.length) islands.locate(slot, b, cx / nodes.length, cy / nodes.length);
    if (beyond) renewalCounts.push(slot, beyond);
    if (oppositeTouch && oppositeMotors(b)) oppositeTouch.push(slot);
    if (exceeds) extraRenewals.push(slot);
    if (advanced) advancedBuds.push(slot);
    sequences?.push(sequenceActivity(b));
    if (shaftForks && hasFork) recordForks(shaftForks, slot, b);
    if (growthReturns && returnIndex(b.growthGenome?.growthProgram) >= 0) growthReturns.push(slot);
    let supports, reaches;
    // Links index the small, current body-local point array. Rebuild them
    // from real endpoints even when a rewiring leaves the counts unchanged.
    for (let i = 0; i < b.springs.length; i++) {
      const s = b.springs[i];
      if (linkTissue) linkMarks = writeLink(linkTissue, l / 2, s, tick, linkMarks);
      if (linkMouth) linkMeals = writeLinkMouth(linkMouth, l / 2, s, tick, linkMeals);
      if (canFray && s.fray > 0) (frays ??= []).push(l / 2, Math.max(1, Math.round(255 * s.fray)));
      links[l++] = nodes.indexOf(s.p1);
      links[l++] = nodes.indexOf(s.p2);
      if (tipSupports && s.closingSite) {
        const reach = tipSpringReach(b,s,world.bodyScale);
        if (reach !== undefined) {
          (supports ??= [slot]).push(i,s.closingSite);
          (reaches ??= []).push(reach);
        }
      }
    }
    if (supports) {
      tipSupports.push(supports);
      (tipReaches ??= []).push(reaches);
    }
    slot++;
  }
  return { oppositeTouch, extraRenewals, mixes, motorStep, rings, frays, linkMarks, linkMeals, affinityRows, embeddedTeeth, reservoirs, nectarRows, powerRows, filterRows, fangRows, weaponRows, armorRows, plantedSlots, gripRows, parentGrips, multiSense, feedingTests, renewalCounts, advancedBuds, sequences, shaftForks, tipSupports, tipReaches, mountedSites, growthReturns, lateControllers };
}

function writeObjects(world, { rocks, motes, particles, foodMotion, foodStock }, counts) {
  let j = 0;
  for (const r of world.rocks) {
    rocks[j++] = r.x;
    rocks[j++] = r.y;
    rocks[j++] = r.radius;
    rocks[j++] = r.fixed ? 1 : 0;
    rocks[j++] = r.id;
    rocks[j++] = r.grips;
  }
  j = 0;
  // Reuse the display pass. Inspecting the seed bank never wakes an embryo.
  const stock = world.rules >= SEED_TRAVEL_RULES ? { afloat: 0, resting: 0, oldest: 0 } : null;
  for (const m of world.dispersal.motes) {
    if (stock && m.kind === 'seed') {
      if (m.landed) stock.resting++;
      else stock.afloat++;
      stock.oldest = Math.max(stock.oldest, m.age);
    }
    motes[j++] = m.x;
    motes[j++] = m.y;
    motes[j++] = m.vx;
    motes[j++] = m.vy;
    motes[j++] = m.life ?? 1; // A dormant seed never fades.
    // Preserve the seven-float stride. Zero is pollen, one a legacy seed,
    // and [2,3] carries the continuous coat value on new seeds.
    motes[j++] = m.kind === 'seed' ? (m.coat === undefined ? 1 : 2 + m.coat) : 0;
    motes[j++] = m.landed ? 1 : 0;
  }
  j = 0;
  let remnants;
  for (const p of world.state.particles) {
    if (foodMotion) writeFoodMotion(foodMotion, 2 * (j / FOOD), p);
    if (p.remnant !== undefined && world.rules >= REMNANT_RULES)
      remnants = packRemnant(remnants, j / FOOD, p);
    if (foodStock) {
      const amount = looseStock(p);
      if (amount === undefined) {
        // A partial source has no complete energy map. Never infer the
        // missing stock from radius, nutrients or recycled display bytes.
        delete counts.foodStock;
        foodStock = null;
      } else foodStock.setFloat32(4 * (j / FOOD), amount, true);
    }
    particles[j++] = p.pos.x;
    particles[j++] = p.pos.y;
    particles[j++] = p.size;
    particles[j++] = p.life;
  }
  return { stock, remnants };
}

export function inspectView(world, id, includeGrip = true) {
  const b = world.living.get(id);
  if (!b) return null;
  const { change, ancestors, descent } = b.observation;
  const genetic = usesRhythm(world.controller);
  const nd = genetic ? undefined : b.brain?.brainNode?.neuronData;
  const expectation = nd && inspectExpectation(nd, world.rules);
  const exchanges = exchangeDetail(world, id);
  const history = typeof world.step === 'function' && foodDetail(world, b);
  const course = courseDetail(world,b);
  const preyCourse = chaseDetail(world,b);
  const spacing = spacingDetail(world,b);
  const habitatCue = habitatDetail(world,b);
  const appetiteCue = appetiteDetail(world,b);
  const bankSites = world.bankArrival?.(b)?.sites;
  const development = inspectDevelopment(b, world.rules, world.fluid, world.living, world.dispersal);
  // An eye can be present before its first scan. Offer tests from the
  // anatomy and active wiring rather than a previous sighting.
  if (world.rules >= OPENING_RULES) {
    const choices = [];
    if (development.modulation?.active) {
      choices.push('silence');
      if (development.modulation.plasticity > 0) choices.push('freeze');
    }
    if (!genetic && b.latePolicy) choices.push('inheritance');
    const learner = nd?.weightsHH && nd.outputVectorSize > 0;
    if (learner) choices.push('learning');
    if (b.massPoints.some(p => p.nodeType === NodeType.JET || p.nodeType === NodeType.SWIMMER))
      choices.push('motor');
    if (learner && b.massPoints.some(p => !p.detached && p.nodeType === NodeType.EYE && p.eyeTargetType === EyeTargetType.PARTICLE)) {
      choices.push('vision');
      if (b.massPoints.some(p => p.nodeType === NodeType.EATER && !p.detached)) choices.push('bearing');
    }
    if (b.massPoints.some(p => !p.detached && p.nodeType === NodeType.EATER)) choices.push('mouth');
    if (choices.length) development.trialOptions = choices;
  }
  if (world.rules >= FRINGE_RULES && b.numEaterNodes) development.fringeReach = b.surfaceGenes.fringe;
  const membraneSample = lastMembraneSample(world, b);
  if (membraneSample) development.membraneSample = membraneSample;
  // Only the selected animal needs exact quantities. Use the same cell order
  // as ages, with null for a cell that has never had a feeding pass.
  if (world.rules >= UPTAKE_RULES && b.massPoints.some(p => feeder(p.nodeType) && !isThorn(p))) {
    development.uptake = b.massPoints.map(p => feeder(p.nodeType) && !isThorn(p) ? p.intakeLastTick ?? null : null);
    for (let i = 0; i < b.massPoints.length; i++) {
      const p = b.massPoints[i];
      if (!feeder(p.nodeType) || isThorn(p)) continue;
      const meal = lastCellMeal(p);
      if (meal) (development.cellMeals ??= {})[i] = meal;
    }
  }
  return {
    id,
    ...(includeGrip && b.observation.gripHistory && {
      gripRecord: writeGripHistory(id,b.observation.gripHistory,true),
      gripBalances: inspectBalances(world,id),
    }),
    ...(exchanges && { exchanges }),
    ...(history && { foodHistory: history }),
    ...(course && { course }),
    ...(preyCourse && { preyCourse }),
    ...(spacing && { spacing }),
    ...(habitatCue && { habitatCue }),
    ...(appetiteCue && { appetiteCue }),
    observation: {
      change, ancestors, backcrossChild: backcrossChild(b, world.living),
      ...(b.observation.opening && { opening: { ...b.observation.opening } }),
      ...(b.observation.seedBite && { seedBite: { ...b.observation.seedBite } }),
      ...(bankSites && { bankSites: bankSites.slice() }),
      ...(b.observation.journey && { journey: b.observation.journey.slice() }),
      ...(b.observation.seedExposure !== undefined && { seedExposure: b.observation.seedExposure }),
      policyParentId: b.policyParentId ?? null, descent: { axes: descent.axes, depth: descent.depth },
    },
    ancestry: world.descent.inspect(id),
    census: world.ancestralRegions?.detail(id),
    development,
    // Only a selected animal sends the last resolved contact normals.
    anchors: b.reefGrips ? b.massPoints.flatMap((p, index) => {
      const c = p.reefContact;
      return c?.gripped ? [{ index, nx: c.nx, ny: c.ny }] : [];
    }) : undefined,
    neural: nd && {
      inputVectorSize: nd.inputVectorSize,
      hiddenLayerSize: nd.hiddenLayerSize,
      outputVectorSize: nd.outputVectorSize,
      memoryStrength: nd.memoryStrength,
      lastReward: nd.lastReward,
      ...(nd.lastForecast !== undefined && { lastForecast: nd.lastForecast }),
      ...(expectation && { expectation }),
      ...(nd.lastInvestment && { lastInvestment: { ...nd.lastInvestment } }),
      ...(nd.dormantTransfers && { dormantTransfers: nd.dormantTransfers }),
      deferredTransfers: nd.deferredTransfers ?? 0,
      deferredChanges: nd.deferredChanges ?? 0,
      deferredMotorChanges: nd.deferredMotorChanges ?? 0,
      deferredLocalChanges: nd.deferredLocalChanges ?? 0,
    },
  };
}

/** Call between completed ticks, then postMessage(packet, transfer). */
// Pair assignments change at surveys. Positions and form membership are
// live on each frame. A headless world without a viewer pays neither cost.
const comparisons = new WeakMap();
function pairsFor(world) {
  const report = world.divergence;
  if (!report?.branches || !world.descent?.rangePairs) return null;
  if (!comparisons.has(report)) comparisons.set(report, world.descent.rangePairs());
  return comparisons.get(report);
}

// Only the live worker can lend out the map buffer. All synchronous
// consumers (recordings, linked views and exports) keep the CPU encoder.
export async function packLiveView(world, selectedId, reusableBuffers) {
  // The map size doesn't depend on the population. Give the water worker
  // the whole census and history pass to overlap with its readback, too.
  const buffers = [mapBuffer(world.fluid.size ** 2, reusableBuffers?.[0])];
  const pending = startMaps(world, buffers);
  const result = buildView(world, selectedId, reusableBuffers, {}, buffers, pending);
  if (pending) {
    const maps = await pending;
    if (!maps) writeFields(world, planes(result.transfer, result.packet.counts.cells));
    const sites = maps ? maps.nutrientSites : packNutrientSites(world);
    if (sites) result.packet.nutrientSites = sites;
  }
  return result;
}

export function packView(world, selectedId = null, reusableBuffers, options) {
  return buildView(world, selectedId, reusableBuffers, options);
}

function buildView(world, selectedId = null, reusableBuffers, {
  exactGeometry = false, fullGripHistory = exactGeometry, omitWater = false, depthOnly = false,
} = {}, liveBuffers, pendingMaps) {
  // Start only at a live display or recording boundary. A checkpoint being
  // converted directly to a recording has no step() and no strike history.
  let biteFlow, selfHits, thornHits, interceptions, surfacePulses, sharedSeeds, fieldForces, branchLosses, foodHistory = false;
  if (typeof world.step === 'function') {
    startBirthTurns(world);
    startBranchLosses(world);
    branchLosses=snapshotBranchLosses(world);
    startFieldForces(world);
    fieldForces=snapshotForces(world);
    startSelfHits(world);
    selfHits=snapshotSelfHits(world);
    startInterceptions(world);
    interceptions=snapshotInterceptions(world);
    startThornHits(world);
    thornHits=snapshotThornHits(world);
    startSurfacePulses(world);
    surfacePulses=snapshotPulses(world);
    if (startSharedSeeds(world)) sharedSeeds = snapshotSharedSeeds(world);
    startExchanges(world);
    foodHistory = startFoodHistory(world);
    startRecoilHistory(world);
    if (startBiteFlow(world)) biteFlow = snapshotBiteFlow(world);
  }
  const severedLinks = snapshotSevers(world);
  const planFloor = planFloorView(world);
  const { population, fluid, state } = world;
  const counts = {
    bodies: population.length,
    activities: activityBytes(population.length, world.rules, foodHistory),
    points: 0,
    springs: 0,
    rocks: world.rocks.length,
    motes: world.dispersal.motes.length,
    particles: state.particles.length,
    cells: fluid.size ** 2,
  };
  if (world.ancestralRegions) counts.ancestry = population.length;
  const rangePairs = pairsFor(world);
  // A viewer can keep a comparison after the last ranked pair disappears,
  // or choose two living forms by ID. Carry the same eight-byte ID through
  // the existing packing pass even on a survey with zero qualifying pairs.
  if (world.descent?.rangePairs) counts.ranges = population.length;
  const pursuit = coursePicker(world);
  const chase = chasePicker(world);
  const spacingResponses = startSpacingWatch(world) ? [] : null;
  const appetiteWatch = startAppetiteWatch(world);
  const appetiteResponses = appetiteWatch ? [] : null;
  const habitatWatch = startHabitatWatch(world);
  const habitatResponses = habitatWatch ? [] : null;
  for (let slot=0; slot<population.length; slot++) {
    const b = population[slot];
    const choice = appetiteWatch && appetiteActivity(world,b,appetiteWatch);
    if (choice) appetiteResponses.push(slot*16 + choice);
    const bits = habitatWatch && habitatActivity(world,b,habitatWatch);
    if (bits) habitatResponses.push(slot*64 + bits);
    spacingResponses?.push(spacingActivity(world,b));
    pursuit?.consider(b);
    chase?.consider(b);
    counts.points += b.massPoints.length;
    counts.springs += b.springs.length;
  }
  if (world.rules >= SURFACE_RULES) counts.surface = counts.points;
  if (world.rules >= CURRENT_DRIFT_RULES) counts.foodMotion = counts.particles;
  if (world.rules >= PLANKTON_RULES) counts.foodStock = counts.particles;
  if (world.dyes !== false && world.rules >= DYE_CHEMISTRY_RULES) counts.dyeLoad = counts.points;
  if (world.rules >= LINK_RULES) counts.linkTissue = counts.springs;
  if (world.rules >= MOUTH_LINK_RULES) counts.linkMouth = counts.springs;
  const mapBytes = depthOnly ? counts.cells : omitWater ? 0 : counts.cells * 10;
  const buffers = liveBuffers ?? [mapBuffer(counts.cells, reusableBuffers?.[0], mapBytes)];
  buffers[1] = geometryBuffer(counts, reusableBuffers?.[1], exactGeometry);
  const arrays = geometry(buffers, counts);
  if (depthOnly) writeDepth(state.depthField, new Uint8ClampedArray(buffers[0], 0, counts.cells), 1);
  let sites;
  if (!depthOnly && !omitWater && !pendingMaps) {
    writeFields(world, planes(buffers, counts.cells));
    sites = packNutrientSites(world);
  }
  const armOrigins = world.rules >= DUPLICATION_RULES ? [] : null;
  const arrivals = world.bankArrival ? [] : null;
  const islands = collectIslets(world.referenceBanks);
  const { oppositeTouch, extraRenewals, mixes, motorStep, rings, frays, linkMarks, linkMeals, affinityRows, embeddedTeeth, reservoirs, nectarRows, powerRows, filterRows, fangRows, weaponRows, armorRows, plantedSlots, gripRows, parentGrips, multiSense, feedingTests, renewalCounts, advancedBuds, sequences, shaftForks, tipSupports, tipReaches, mountedSites, growthReturns, lateControllers } =
    writeBodies(world, arrays, armOrigins, arrivals, islands, selectedId, fullGripHistory);
  const { stock, remnants } = writeObjects(world, arrays, counts);
  if (arrays.foodStock && counts.foodStock === undefined) {
    // Incomplete particle records drop the stock plane. Close that gap
    // even for reused worker buffers where we keep the spare capacity.
    const tail = arrays.foodStock.byteOffset + arrays.foodStock.byteLength;
    new Uint8Array(buffers[1]).copyWithin(arrays.foodStock.byteOffset, tail,
      tail + (arrays.dyeLoad?.byteLength ?? 0) + (arrays.linkTissue?.byteLength ?? 0) + (arrays.linkMouth?.byteLength ?? 0));
    if (exactGeometry) buffers[1] = buffers[1].slice(0, geometryBytes(counts));
  }

  // Small immutable histories and reports are cloned by postMessage. Include
  // no body references, genomes, experience buffers or motes' payloads.
  const { examples, turns, changes } = traceSelections(world) ?? {};
  const pursuits = pursuit && pursuitChoices(world,pursuit);
  const chases = chase && chaseChoices(world,chase);
  const packet = {
    buffers,
    ...(examples?.length && { traceBodies: examples }),
    ...(turns?.length && { traceTurns: turns }),
    ...(changes?.length && { traceChanges: changes }),
    counts,
    mixes,
    ...(rings && { rings }),
    ...(frays && { frays }),
    ...(linkMarks && { linkMarks }),
    ...(linkMeals && { linkMeals }),
    ...(affinityRows && { affinityRows }),
    ...(severedLinks && { severedLinks }),
    ...(remnants && { remnants }),
    ...(powerRows && { powerRows }),
    ...(filterRows && { filterRows }),
    ...(fangRows && { fangRows }),
    ...(embeddedTeeth && { embeddedTeeth }),
    ...(reservoirs && { reservoirs }),
    ...(nectarRows && { nectarRows }),
    ...(weaponRows && { weaponRows }),
    ...(armorRows && { armorRows }),
    ...(plantedSlots && { plantedSlots }),
    ...(gripRows && { gripRows }),
    ...(parentGrips && { parentGrips }),
    ...(world.rules >= RESPONSE_RULES && typeof world.step === 'function' && { birthTurns:true }),
    ...(world.clasps?.length && { clasps:world.clasps.map(row =>
      packClasp(row,world.tick,pairWounded(world,row.a,row.b,row),
        fullGripHistory||row.a===selectedId||row.b===selectedId,world)) }),
    ...(armOrigins ? { armOrigins } : {}),
    ...(multiSense && { multiSense }),
    ...(feedingTests && { feedingTests }),
    ...(renewalCounts && { renewalCounts }),
    ...(oppositeTouch && { oppositeTouch }),
    ...(extraRenewals && { extraRenewals }),
    ...(advancedBuds && { advancedBuds }),
    ...(sequences && { sequences }),
    ...(shaftForks && { shaftForks }),
    ...(tipSupports && { tipSupports }),
    ...(mountedSites && { mountedSites }),
    ...(growthReturns && { growthReturns }),
    ...(tipReaches && { tipReaches }),
    ...(lateControllers && { lateControllers }),
    ...(arrivals ? { arrivals } : {}),
    ...(islands ? { islets: islands.finish() } : {}),
    bites: snapshotBites(world),
    ...(biteFlow ? { biteFlow } : {}),
    ...(selfHits && { selfHits }),
    ...(interceptions && { interceptions }),
    ...(thornHits && { thornHits }),
    ...(surfacePulses && { surfacePulses }),
    ...(sharedSeeds && { sharedSeeds }),
    ...(fieldForces && { fieldForces }),
    ...(branchLosses && { branchLosses }),
    ...(spacingResponses && { spacingResponses }),
    ...(habitatResponses && { habitatResponses }),
    ...(appetiteResponses && { appetiteResponses }),
    ...(pursuits?.length && { pursuit:pursuits[0] }),
    ...(pursuits?.length > 1 && { morePursuits:packAlternates(pursuits) }),
    ...(chases?.length && { chase:chases[0] }),
    ...(chases?.length > 1 && { moreChases:packAlternates(chases) }),
    ...(world.rules >= BEARING_RULES && world.state.spatialGrid?.observeBiteFlow?.inputs ? { biteInputs:true, biteCommands:true } : {}),
    ...(sites && { nutrientSites: sites }),
    ...(world.terrain ? { relief: world.terrain.relief } : {}),
    detail: inspectView(world, selectedId, false),
    meta: {
      motorVectors: true,
      motorStep,
      eyeBearings: true,
      ...(world.rules >= FRAME_RULES ? { frameSites: true } : {}),
      ancestryTick: world.ancestralRegions?.tick ?? null,
      width: world.width,
      height: world.height,
      scale: world.scale,
      ...(world.bodyScale === .5 && {bodyScale:world.bodyScale}),
      ...(world.rules >= EYE_SPAWN_RULES && {spawnEyes:world.spawnEyes}),
      ...featureRecord(world),
      area: world.area,
      seed: world.seed,
      ...(world.rules >= EPOCH_RULES && world.epochOrigin !== undefined && { epochOrigin: world.epochOrigin }),
      ...(world.epochCensus && { epochCensus: world.epochCensus.slice() }),
      ...(world.regionalStart !== undefined && { regionalStart: world.regionalStart }),
      habitat: world.habitat,
      ...(usesRhythm(world.controller) && { controller: world.controller }),
      rules: world.rules,
      founders: world.founders,
      fieldSize: fluid.size,
      tick: world.tick,
      paintVersion: world.paintVersion,
      births: world.births,
      admissions: world.admissions && { ...world.admissions },
      deaths: world.deaths,
      maxGeneration: world.maxGeneration,
      changed: world.changed,
      history: world.history.slice(),
      events: world.events.slice(),
      ripples: world.ripples.slice(),
      divergence: world.divergence,
      rangePairs,
    },
    controls: { ...world.controls },
    ...(planFloor && { planFloor }),
    fluid: {
      size: fluid.size,
      scaleX: fluid.scaleX,
      scaleY: fluid.scaleY,
      backend: fluid.backend,
      ...(fluid.waterWorker || world.state.drift?.stats.workers ? {
        helpers: { flow: !!fluid.waterWorker, drift: world.state.drift?.stats.workers ?? 0 },
      } : {}),
      published: fluid.solver?.published,
    },
    areas: world.regions.areas.map((a) => ({
      ...a,
      arrivals: { ...a.arrivals },
      departures: { ...a.departures },
    })),
    stats: { ...world.dispersal.stats },
    ...(world.rules >= REGIONAL_RULES && {
      recolonization: world.recolonization, bankRecolonization: world.bankRecolonization,
    }),
    ...(world.rules >= 97 && { cohorts: world.cohorts }),
    ...(stock && { stock }),
    ...(world.passages ? { passages: {
      ...world.passages, regions: { ...world.passages.regions }, bank: { ...world.passages.bank },
    } } : {}),
    deaths: (state.instabilityTelemetry?.recentDeaths ?? []).map(
      ({ bodyId, unstableReason, absoluteAgeTicks, creatureEnergy }) => ({
        bodyId,
        unstableReason,
        absoluteAgeTicks,
        creatureEnergy,
      }),
    ),
  };
  return { packet, transfer: buffers };
}

// Keep the two link indices intact for the anatomy readers. Only injured
// springs cross the wire. One display byte per spring in affected frames
// gives recorded bodies random access without materializing their shapes.
function validateFrays(rows, count, rules) {
  if (rows === undefined) return;
  if (!(rules >= FRACTURE_RULES && Array.isArray(rows) && rows.length &&
        rows.length % 2 === 0 && rows.length <= 2 * count)) throw Error('Invalid spring damage.');
  let previous = -1;
  for (let i = 0; i < rows.length; i += 2) {
    const edge = rows[i], byte = rows[i + 1];
    if (!Number.isSafeInteger(edge) || edge <= previous || edge >= count ||
        !Number.isInteger(byte) || byte < 1 || byte > 255) throw Error('Invalid spring damage.');
    previous = edge;
  }
}

function readBodies(view, packet, { bodies, points, links, activities, ancestry, ranges, surface, dyeLoad, linkTissue, linkMouth }, recording) {
  const rings = readRings(packet, surface);
  const { frays } = packet;
  const linkMarks = readLinkMarks(packet.linkMarks, linkTissue, view.tick, linkMouth, packet.linkMeals);
  const affinities = readAffinityRows(packet.affinityRows, points.length / POINT, view.rules, view.tick);
  view.hasAffinity = view.dyes && view.rules >= AFFINITY_RULES && !packet.affinitySkipped;
  validateFrays(frays, links.length / 2, view.rules);
  let fray;
  if (frays) {
    fray = new Uint8Array(links.length / 2);
    for (let i = 0; i < frays.length; i += 2) fray[frays[i]] = frays[i + 1];
  }
  const { powerRows, filterRows, fangRows, weaponRows, armorRows } = packet;
  if (weaponRows !== undefined && (!(view.rules >= WEAPON_RULES) || !Array.isArray(weaponRows) ||
      !weaponRows.length || weaponRows.length > packet.counts.bodies))
    throw new Error('Invalid thorn roster.');
  let weaponIndex = 0;
  if (armorRows !== undefined && (!(view.rules >= CLASP_RULES) || !Array.isArray(armorRows) ||
      !armorRows.length || armorRows.length > packet.counts.bodies))
    throw new Error('Invalid hardened tissue roster.');
  let armorIndex = 0;
  const {gripRows,parentGrips}=packet;
  if (parentGrips!==undefined && (!(view.rules>=PARENT_GRIP_RULES) || !Array.isArray(parentGrips) ||
      !parentGrips.length || parentGrips.length>packet.counts.bodies))
    throw Error('Invalid parental grip roster.');
  let parentGripIndex=0;
  if (gripRows !== undefined && (!(view.rules>=GRIP_HISTORY_RULES) || !Array.isArray(gripRows) ||
      !gripRows.length || gripRows.length>packet.counts.bodies))
    throw Error('Invalid grip history roster.');
  let gripIndex=0;
  if (fangRows !== undefined && (!(view.rules >= FANG_CONTROL_RULES) || !Array.isArray(fangRows) ||
      !fangRows.length || fangRows.length > packet.counts.bodies))
    throw new Error('Invalid fang roster.');
  let fangIndex = 0;
  if (filterRows !== undefined && (!(view.rules >= FILTER_RULES) || !Array.isArray(filterRows) ||
      !filterRows.length || filterRows.length > packet.counts.bodies))
    throw new Error('Invalid filter roster.');
  let filterIndex = 0;
  if (powerRows !== undefined && (!(view.rules >= POWER_RULES) || !Array.isArray(powerRows) ||
      !powerRows.length || powerRows.length > packet.counts.bodies))
    throw new Error('Invalid cell power roster.');
  let powerIndex = 0;
  // Ground contact can change without a change in cell type. Keep a
  // sparse list for replay, including animals outside the camera.
  const { plantedSlots } = packet;
  let planted;
  if (plantedSlots !== undefined) {
    if (!view.fluid.land || !Array.isArray(plantedSlots) || !plantedSlots.length ||
        plantedSlots.length > points.length / POINT) throw new Error('Invalid planted feet.');
    planted = new Set();
    let prior = -1;
    for (const i of plantedSlots) {
      if (!Number.isInteger(i) || i <= prior || i >= points.length / POINT ||
          (points[i*POINT+3] & 1)) throw new Error('Invalid planted cell.');
      prior = i;
      planted.add(i);
    }
  }
  const source = recording ? { points, links, planted, surface, rings, dyeLoad, fray, linkTissue, linkMarks, linkMouth, affinities, tick: view.tick, eyeBearings: view.eyeBearings, motorVectors: packet.meta.motorVectors } : null;
  const { population, living } = view;
  const version = ++view.version;
  view.hasArrivals = unpackArrivals(packet);
  const arrivals = packet.arrivals;
  let arrivalIndex = 0;
  view.hasArmOrigins = checkArmOrigins(packet, bodies, BODY);
  const origins = packet.armOrigins;
  let originIndex = 0;
  const multi = packet.multiSense;
  view.hasMultiSense = multi !== undefined;
  if (view.hasMultiSense && (view.rules < 33 || !Array.isArray(multi) || multi.length > packet.counts.bodies))
    throw new Error('Invalid sensory history roster.');
  let multiIndex = 0;
  const tests=packet.feedingTests;
  view.hasFeedingTests=tests!==undefined;
  if (view.hasFeedingTests && (view.rules<OPENING_RULES || !Array.isArray(tests) || tests.length>packet.counts.bodies))
    throw new Error('Invalid feeding response roster.');
  let testIndex=0;
  // An empty roster means no matches. An absent one means this frame
  // cannot answer the question, even if individual details show ages.
  const renewalCounts = packet.renewalCounts;
  view.hasRenewalCounts = renewalCounts !== undefined;
  if (view.hasRenewalCounts && (!(view.rules >= RENEWAL_RULES) || !Array.isArray(renewalCounts) ||
      renewalCounts.length % 2 || renewalCounts.length > 2 * packet.counts.bodies))
    throw new Error('Invalid renewal roster.');
  const oppositeTouch = packet.oppositeTouch;
  view.hasOppositeTouch = oppositeTouch !== undefined;
  if (view.hasOppositeTouch && (!(view.rules >= TOUCH_RULES) || !usesRhythm(packet.meta.controller) ||
      !Array.isArray(oppositeTouch) || oppositeTouch.length > packet.counts.bodies))
    throw new Error('Invalid touch response roster.');
  let touchIndex = 0;
  const extraRenewals = packet.extraRenewals;
  view.hasExtraRenewal = extraRenewals !== undefined;
  if (view.hasExtraRenewal && (!(view.rules >= LOCAL_RENEWAL_RULES) || !view.hasRenewalCounts ||
      !Array.isArray(extraRenewals) || extraRenewals.length > packet.counts.bodies))
    throw new Error('Invalid local renewal roster.');
  let renewalIndex = 0, extraIndex = 0;
  const { nectarRows } = packet;
  if (nectarRows !== undefined && (!(view.rules >= NECTAR_RULES) || !Array.isArray(nectarRows) ||
      !nectarRows.length || nectarRows.length > packet.counts.bodies)) throw Error('Invalid nectar roster.');
  let nectarIndex = 0;
  const shaftForks = packet.shaftForks;
  view.hasShaftForks = shaftForks !== undefined;
  if (view.hasShaftForks && (!(view.rules >= SHAFT_FORK_RULES) || !Array.isArray(shaftForks) ||
      shaftForks.length % 4 || shaftForks.length > 4 * packet.counts.bodies))
    throw Error('Invalid shaft fork roster.');
  let forkIndex = 0;
  const spacingResponses = packet.spacingResponses;
  if (spacingResponses !== undefined && (!supportsSpacing(view) || !Array.isArray(spacingResponses) ||
      spacingResponses.length !== packet.counts.bodies)) throw new Error('Invalid spacing roster.');
  const appetites = packet.appetiteResponses;
  if (appetites !== undefined && (!supportsAppetite(view) || !Array.isArray(appetites) ||
      appetites.length > packet.counts.bodies)) throw new Error('Invalid appetite roster.');
  let appetiteIndex = 0;
  const habitats = packet.habitatResponses;
  if (habitats !== undefined && (!supportsHabitat(view) || !Array.isArray(habitats) ||
      habitats.length > packet.counts.bodies)) throw new Error('Invalid habitat roster.');
  let habitatIndex = 0;
  const sequences = packet.sequences;
  view.hasSequences = sequences !== undefined;
  if (view.hasSequences && (!(view.rules >= SEQUENCE_RULES) || !Array.isArray(sequences) ||
      sequences.length !== packet.counts.bodies)) throw new Error('Invalid sequence roster.');
  const advancedBuds = packet.advancedBuds;
  view.hasAdvancedBuds = advancedBuds !== undefined;
  if (view.hasAdvancedBuds && (!(view.rules >= INDEPENDENT_BUD_RULES) || !Array.isArray(advancedBuds) ||
      advancedBuds.length > packet.counts.bodies))
    throw new Error('Invalid advanced bud roster.');
  let advancedIndex = 0;
  const mountedSites = packet.mountedSites;
  view.hasMountedSites = mountedSites !== undefined;
  if (view.hasMountedSites && (!(view.rules >= MOUNT_RULES) || !Array.isArray(mountedSites) ||
      mountedSites.length % 2 || mountedSites.length > 2 * packet.counts.bodies))
    throw Error('Invalid growth joint roster.');
  let mountIndex = 0;
  const growthReturns = packet.growthReturns;
  view.hasGrowthReturns = growthReturns !== undefined;
  if (view.hasGrowthReturns && (!(view.rules >= RETURN_RULES) || !Array.isArray(growthReturns) ||
      growthReturns.length > packet.counts.bodies)) throw Error('Invalid growth return roster.');
  let returnSlot = 0;
  const tipSupports = packet.tipSupports;
  view.hasTipSupports = tipSupports !== undefined;
  if (view.hasTipSupports && (!(view.rules >= CLOSING_REACH_RULES) || !Array.isArray(tipSupports) ||
      tipSupports.length > packet.counts.bodies)) throw Error('Invalid tip support roster.');
  const tipReaches = packet.tipReaches;
  if (tipReaches !== undefined && (!Array.isArray(tipReaches) || tipReaches.length !== tipSupports?.length))
    throw Error('Invalid tip support reaches.');
  view.tipOwners.length = 0;
  let tipIndex = 0;
  const late = packet.lateControllers;
  view.hasLateControllers = late !== undefined;
  if (view.hasLateControllers && (!(view.rules >= LATE_POLICY_RULES) || !Array.isArray(late) ||
      late.length % 3 || late.length > 3 * packet.counts.bodies)) throw new Error('Invalid neural inheritance roster.');
  let lateIndex = 0;
  const { hinges, responses, visits, cycles, revisits, elastic, received, multisite, largeBuild, crossed, combined, unequal, turns, dispersed, restored, joined, stroke, several, ateSeed, survivedSeed, seedSight, duplicated, dimSight, imageChange, poseChange, splitSight, slipChange, mouthForecast, mouthOutlook, dimSprout, deepSprout, reserveSprout, familyMeals, offshoreMeals, armBuds, extraRay, mixedEyes, dyeLoss, dyeSignal, activeSpine, kinFang, sparedRelative, seenMeal, bearingShift, uptakeShift, pressureShift, mealLesson, grainCaught, grainMissed } = activityOffsets(packet.counts.bodies, view.rules);
  const step = Math.ceil(packet.counts.bodies / 8);
  view.hasChemistry = view.dyes && view.rules >= DYE_CHEMISTRY_RULES && activities.length >= dyeSignal + step;
  view.hasKin = view.rules >= KIN_RULES && activities.length >= sparedRelative + step;
  view.hasFlexion = view.rules >= FLEXION_RULES && activities.length >= activeSpine + step;
  view.hasMixedEyes = view.rules >= EYE_RESPONSE_RULES && activities.length >= mixedEyes + step;
  view.hasExtraRay = view.rules >= RAY_RULES && activities.length >= extraRay + step;
  view.hasArmBuds = view.rules >= BUD_RULES && activities.length >= armBuds + step;
  view.hasDimSight = view.rules >= RECEPTOR_RULES && activities.length >= dimSight + step;
  view.hasMapChanges = view.rules >= MAP_HISTORY_RULES && activities.length >= poseChange + step;
  view.hasSlipChange = view.rules >= RETINAL_RULES && activities.length >= slipChange + step;
  view.hasSplitSight = view.rules >= DIRECTIONAL_RULES && activities.length >= splitSight + step;
  view.hasMouthOutlook = view.rules >= OUTLOOK_RULES && activities.length >= mouthOutlook + step;
  view.hasMouthForecast = view.rules >= FRINGE_RULES && activities.length >= mouthForecast + step;
  view.hasSeenMeal = view.hasDimSight && step > 0 && activities.length >= seenMeal + step;
  view.hasBearingShift = view.hasSeenMeal && activities.length >= bearingShift + step;
  view.hasUptakeShift = view.rules >= UPTAKE_RULES && view.hasBearingShift && activities.length >= uptakeShift + step;
  view.hasPressureShift = view.rules >= BEARING_RULES && view.hasUptakeShift && activities.length >= pressureShift + step;
  view.hasMealLesson = view.rules >= CHANGE_RULES && view.hasPressureShift && activities.length >= mealLesson + step;
  // Early R134 recordings end at mealLesson. Only advertise the pair together.
  view.hasEncounters = view.hasMealLesson && activities.length >= grainMissed + step;
  let j = 0,
    k = 0,
    l = 0;
  for (let i = 0; i < packet.counts.bodies; i++) {
    const id = bodies[j++];
    let b = living.get(id);
    if (!b) {
      b = recording ? new RecordedBody(id, source, k, l) : new BodyView(id);
      living.set(id, b);
    }
    population[i] = b;
    b.version = version;
    b.multiSense = multi?.[multiIndex] === i;
    if (b.multiSense) multiIndex++;
    const activity = view.hasSequences ? sequences[i] : 0;
    if (activity !== 0 && activity !== 1 && activity !== 2) throw new Error('Invalid sequence activity.');
    b.sequenceActivity = activity;
    const response = spacingResponses === undefined ? 0 : spacingResponses[i];
    if (!Number.isInteger(response) || Math.abs(response)>2) throw new Error('Invalid spacing response.');
    b.spacingActivity = response;
    b.appetiteActivity = 0;
    if (appetites?.[appetiteIndex] < (i+1)*16) {
      const code = appetites[appetiteIndex++];
      if (!Number.isInteger(code) || !validAppetiteBits(code-i*16)) throw new Error('Invalid appetite response.');
      b.appetiteActivity = code-i*16;
    }
    b.habitatActivity = 0;
    if (habitats?.[habitatIndex] < (i+1)*64) {
      const code = habitats[habitatIndex++];
      if (!Number.isInteger(code) || !validHabitatBits(code-i*64)) throw new Error('Invalid habitat response.');
      b.habitatActivity = code-i*64;
    }
    b.advancedBud = advancedBuds?.[advancedIndex] === i;
    if (b.advancedBud) advancedIndex++;
    b.growthReturn = growthReturns?.[returnSlot] === i;
    if (b.growthReturn) returnSlot++;
    b.feedingTests=0;
    if (tests?.[testIndex]<(i+1)*8) {
      const bits=tests[testIndex++]-i*8;
      if (!Number.isInteger(bits) || bits<1 || bits>7 || typeof tests[testIndex-1]!=='number')
        throw new Error('Invalid feeding response roster.');
      b.feedingTests=bits;
    }
    b.arrivalRoute = 0;
    if (arrivals?.[arrivalIndex] < (i + 1) * 8) b.arrivalRoute = arrivals[arrivalIndex++] % 8;
    b.armOrigin = null;
    if (origins?.[originIndex] === i) {
      b.armOrigin = origins[originIndex + 1];
      originIndex += 2;
    }
    const marker = activities[i] ?? 0;
    b.activityFlags = marker & 15;
    const bit = 1 << (i & 7);
    b.importedRole = !!(activities[crossed + (i >>> 3)] & bit);
    b.combinedRoles = !!(activities[combined + (i >>> 3)] & bit);
    b.duplicatedArm = !!(activities[duplicated + (i >>> 3)] & bit);
    b.extraRay = view.hasExtraRay && !!(activities[extraRay + (i >>> 3)] & bit);
    b.armBuds = view.hasArmBuds && !!(activities[armBuds + (i >>> 3)] & bit);
    b.seesDim = view.hasDimSight && !!(activities[dimSight + (i >>> 3)] & bit);
    b.imageChange = view.hasMapChanges && !!(activities[imageChange + (i >>> 3)] & bit);
    b.poseChange = view.hasMapChanges && !!(activities[poseChange + (i >>> 3)] & bit);
    b.slipChange = view.hasSlipChange && !!(activities[slipChange + (i >>> 3)] & bit);
    b.dyeFlags = view.hasChemistry ? ((activities[dyeLoss + (i >>> 3)] & bit ? 1 : 0) |
      (activities[dyeSignal + (i >>> 3)] & bit ? 2 : 0)) : 0;
    b.mixedEyes = view.hasMixedEyes && !!(activities[mixedEyes + (i >>> 3)] & bit);
    b.kinFang = view.hasKin && !!(activities[kinFang + (i >>> 3)] & bit);
    b.sparedRelative = (b.kinFang || (view.hasKin && view.rules>=SURFACE_THORN_RULES)) && !!(activities[sparedRelative + (i >>> 3)] & bit);
    b.activeSpine = view.hasFlexion && !!(activities[activeSpine + (i >>> 3)] & bit);
    b.splitSight = view.hasSplitSight && !!(activities[splitSight + (i >>> 3)] & bit);
    b.seenMeal = view.hasSeenMeal && !!(activities[seenMeal + (i >>> 3)] & bit);
    b.bearingShift = view.hasBearingShift && !!(activities[bearingShift + (i >>> 3)] & bit);
    b.familyMeals = view.rules >= MEAL_HISTORY_RULES && !!(activities[familyMeals + (i >>> 3)] & bit);
    b.offshoreMeals = view.rules >= MEAL_HISTORY_RULES && !!(activities[offshoreMeals + (i >>> 3)] & bit);
    b.dimSprout = view.rules >= OPENING_RULES && !!(activities[dimSprout + (i >>> 3)] & bit);
    b.deepSprout = view.rules >= OPENING_RULES && !!(activities[deepSprout + (i >>> 3)] & bit);
    b.reserveSprout = view.rules >= OPENING_RULES && !!(activities[reserveSprout + (i >>> 3)] & bit);
    b.mouthOutlook = view.hasMouthOutlook && !!(activities[mouthOutlook + (i >>> 3)] & bit);
    b.mouthForecast = view.hasMouthForecast && !!(activities[mouthForecast + (i >>> 3)] & bit);
    b.mealLesson = view.hasMealLesson && !!(activities[mealLesson + (i >>> 3)] & bit);
    b.grainCaught = view.hasEncounters && !!(activities[grainCaught + (i >>> 3)] & bit);
    b.grainMissed = view.hasEncounters && !!(activities[grainMissed + (i >>> 3)] & bit);
    if (b.grainCaught && b.grainMissed) b.grainCaught = b.grainMissed = false;
    b.pressureShift = view.hasPressureShift && !!(activities[pressureShift + (i >>> 3)] & bit);
    b.uptakeShift = view.hasUptakeShift && !!(activities[uptakeShift + (i >>> 3)] & bit);
    b.seesSeed = !!(activities[seedSight + (i >>> 3)] & bit);
    b.survivedSeed = !!(activities[survivedSeed + (i >>> 3)] & bit);
    b.ateSeed = !!(activities[ateSeed + (i >>> 3)] & bit);
    b.strokeActivity = activities[several + (i >>> 3)] & bit ? 2 : activities[stroke + (i >>> 3)] & bit ? 1 : 0;
    b.joinedBuilds = !!(activities[joined + (i >>> 3)] & bit);
    b.restoredCore = !!(activities[restored + (i >>> 3)] & bit);
    b.dispersed = !!(activities[dispersed + (i >>> 3)] & bit);
    b.variedTurns = !!(activities[turns + (i >>> 3)] & bit);
    b.unequalBrace = !!(activities[unequal + (i >>> 3)] & bit);
    b.largeBuild = !!(activities[largeBuild + (i >>> 3)] & bit);
    b.multiSite = !!(activities[multisite + (i >>> 3)] & bit);
    b.inheritedCommand = !!(activities[received + (i >>> 3)] & bit);
    b.elastic = !!(activities[elastic + (i >>> 3)] & bit);
    b.cycleActivity = activities[revisits + (i >>> 3)] & bit ? 2 : activities[cycles + (i >>> 3)] & bit ? 1 : 0;
    b.midVisit = !!(activities[visits + (i >>> 3)] & (1 << (i & 7)));
    b.changedCommand = !!(activities[responses + (i >>> 3)] & (1 << (i & 7)));
    b.hinged = !!(activities[hinges + (i >>> 3)] & (1 << (i & 7)));
    b.reshaped = !!(activities[packet.counts.bodies + (i >>> 3)] & (1 << (i & 7)));
    b.ancestryStatus = ancestry[i];
    b.formId = ranges?.getFloat64(i * 8, true);
    b.formColorIndex = marker >> 4 ? (marker >> 4) - 1 : undefined;
    const o = b.observation;
    if (gripRows?.[gripIndex]?.[0]===i)
      o.gripHistory=readGripHistory(gripRows[gripIndex++],id,view.tick,view.rules);
    else if (o.gripHistory) o.gripHistory=undefined;
    b.lineageRootId = bodies[j++];
    const parent = bodies[j++],
      donor = bodies[j++];
    b.parentBodyId = o.parent = parent < 0 ? null : parent;
    b.pollenParentId = o.donor = donor < 0 ? null : donor;
    if (parentGrips?.[parentGripIndex]?.[0]===i)
      o.parentGrip=readParentGrip(parentGrips[parentGripIndex++],b,view.tick);
    else if (o.parentGrip) o.parentGrip=undefined;
    b.generation = bodies[j++];
    b.absoluteAgeTicks = bodies[j++];
    const cellCount = bodies[j++],
      springCount = bodies[j++];
    if (shaftForks?.[forkIndex] === i) {
      b.shaftForks = readForks(shaftForks, forkIndex, cellCount);
      forkIndex += 4;
    } else if (b.shaftForks) b.shaftForks = undefined;
    if (mountedSites?.[mountIndex] === i) {
      b.mountedSite = readMountedKey(mountedSites[mountIndex+1],points,k,cellCount,links,l,springCount);
      mountIndex += 2;
    } else b.mountedSite = null;
    if (tipSupports?.[tipIndex]?.[0] === i) {
      const reaches = tipReaches ? tipReaches[tipIndex] ?? null : undefined;
      b.tipEdges = readTipEdges(tipSupports[tipIndex++],links,l,cellCount,springCount,reaches);
      view.tipOwners.push(b);
    } else b.tipEdges = null;
    if (powerRows?.[powerIndex]?.[0] === i) b.cellPower = readPower(powerRows[powerIndex++], cellCount);
    else if (b.cellPower) b.cellPower = undefined;
    if (fangRows?.[fangIndex]?.[0] === i)
      b.fangState = readFangRow(fangRows[fangIndex++],cellCount,n => points[k+n*POINT+3] >> 2);
    else if (b.fangState) b.fangState = undefined;
    if (weaponRows?.[weaponIndex]?.[0] === i)
      b.weaponState = readWeaponRow(weaponRows[weaponIndex++],cellCount,n => points[k+n*POINT+3] >> 2,view.rules);
    else if (b.weaponState) b.weaponState = undefined;
    if (armorRows?.[armorIndex]?.[0] === i)
      b.armorState = readArmorRow(armorRows[armorIndex++],cellCount);
    else if (b.armorState) b.armorState = undefined;
    let fangCursor = 2, weaponCursor = 1, armorCursor = 1;
    if (b.filterWeb) b.filterWeb = b.mucus = undefined;
    if (b.fouledFangs) b.fouledFangs = undefined;
    if (filterRows?.[filterIndex]?.[0] === i)
      readFilter(filterRows[filterIndex++], b, view.rules, view.tick, cellCount, n => points[k+n*POINT+3] >> 2);
    b.oppositeTouch = oppositeTouch?.[touchIndex] === i;
    if (b.oppositeTouch) touchIndex++;
    b.extraRenewal = extraRenewals?.[extraIndex] === i;
    if (b.extraRenewal) extraIndex++;
    b.pastLifespan = 0;
    if (renewalCounts?.[renewalIndex] === i) {
      const count = renewalCounts[renewalIndex + 1];
      if (!Number.isSafeInteger(count) || count < 1 || !(count <= cellCount)) throw new Error('Invalid renewal roster.');
      b.pastLifespan = count;
      renewalIndex += 2;
    }
    if (o.journey) delete o.journey;
    if (o.seedExposure !== undefined) delete o.seedExposure;
    if (o.bankSites) delete o.bankSites;
    if (o.seedBite) delete o.seedBite;
    if (o.opening) delete o.opening;
    o.regionId = bodies[j++];
    o.cellMix = packet.mixes[bodies[j++]];
    o.offspring = bodies[j++];
    o.lastMeal = bodies[j++];
    b.creatureEnergy = bodies[j++];
    b.currentMaxEnergy = bodies[j++];
    b.reproductionEnergyThreshold = bodies[j++];
    b.energyGainedFromPhotosynthesis = bodies[j++];
    b.energyGainedFromEating = bodies[j++];
    if (b.nectarEaten !== undefined) delete b.nectarEaten;
    if (b.nectarMarks) b.nectarMarks = undefined;
    if (nectarRows?.[nectarIndex]?.[0] === i)
      readNectar(nectarRows[nectarIndex++], b, points, k, cellCount);
    b.energyGainedFromPredation = bodies[j++];
    b.growthEventsCompleted = bodies[j++];
    b.reefGrips = bodies[j++];
    const updates = bodies[j++],
      inherited = bodies[j++];
    if (view.controller === 'adaptive') {
      if (updates !== -1 || !validModulationFlags(inherited))
        throw new Error('Invalid adaptive activity record.');
      b.modulationFlags = inherited;
    } else if (b.modulationFlags !== undefined) delete b.modulationFlags;
    b.waitingPolicy = false;
    o.policyParentId = null;
    let started;
    if (late?.[lateIndex] === i) {
      const source = late[lateIndex+1], age = late[lateIndex+2];
      if (!Number.isSafeInteger(source) || source < 0 || (source !== parent && source !== donor) ||
          !Number.isSafeInteger(age) || age < -1 || age > b.absoluteAgeTicks || (age < 0) !== (updates < 0))
        throw new Error('Invalid neural inheritance record.');
      o.policyParentId = source;
      b.waitingPolicy = age < 0;
      if (!b.waitingPolicy) started = age;
      lateIndex += 3;
    }
    if (updates >= 0) {
      b.brain ??= { brainNode: { neuronData: {} } };
      const nd = b.brain.brainNode.neuronData;
      nd.learningUpdates = updates;
      if (!b.restoredCore && nd.dormantTransfers) delete nd.dormantTransfers;
      nd.inheritedLearning = inherited;
      if (started !== undefined) nd.latePolicyAge = started;
      else if (nd.latePolicyAge !== undefined) delete nd.latePolicyAge;
      nd.localUnitCount = 0;
    } else b.brain = null;

    let sx = 0,
      sy = 0,
      x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    b.hasImpact = false;
    if (recording) b.recentShell = 0;
    for (let n = 0; n < cellCount; n++) {
      const x = points[k++], y = points[k++], r = points[k++];
      const flags = points[k++], first = points[k++], second = points[k++];
      const type = flags >> 2;
      if (dyeLoad?.[k / POINT - 1] && !dyeTarget(type)) throw new Error('Invalid bound dye target.');
      if (impactCode(flags)) b.hasImpact = true;
      if (type === 3 && (flags & 2) && b.brain) b.brain.brainNode.neuronData.localUnitCount = first;
      if (recording) {
        // The finder can count measured jet and swimmer impulses without
        // materializing every animal just to test its motor activity.
        if ((type === 5 || type === 7) && source.motorVectors && (first || second)) b.flowMask |= 1 << type;
        if (surface && b.recentShell < 2) {
          const at = 2 * (k / POINT - 1);
          if (recordedHit(surface[at + 1], view.tick) !== undefined)
            b.recentShell = breached({ shell: surface[at], ring: rings?.get(at / 2) }) ? 2 : 1;
        }
      } else {
        const p = (b.massPoints[n] ??= { pos: {} });
        readPoint(p, x, y, r, flags, first, second, view.eyeBearings, packet.meta.motorVectors);
        if (planted || p.planted) p.planted = !!planted?.has(k / POINT - 1);
        readCoating(p, surface, rings, k / POINT - 1, view.tick, dyeLoad);
        readAffinity(p, affinities, k / POINT - 1);
        if (b.fangState || p.fangExtension !== undefined)
          fangCursor = readFangState(p,n,b.fangState,fangCursor);
        if (b.armorState || p.reactionArmor !== undefined)
          armorCursor = readArmorPoint(p,n,b.armorState,armorCursor);
        if (b.weaponState || p.fangAngle !== undefined)
          weaponCursor = readWeaponPoint(p,n,b.weaponState,weaponCursor);
      }
      sx += x;
      sy += y;
      x0 = Math.min(x0, x - r);
      y0 = Math.min(y0, y - r);
      x1 = Math.max(x1, x + r);
      y1 = Math.max(y1, y + r);
    }
    b.center.x = cellCount ? sx / cellCount : view.width / 2;
    b.center.y = cellCount ? sy / cellCount : view.height / 2;
    const bounds = b.bounds;
    bounds.minX = cellCount ? x0 : 0;
    bounds.minY = cellCount ? y0 : 0;
    bounds.maxX = cellCount ? x1 : 0;
    bounds.maxY = cellCount ? y1 : 0;
    bounds.width = bounds.maxX - bounds.minX;
    bounds.height = bounds.maxY - bounds.minY;
    if (recording) {
      b.cellCount = cellCount;
      b.springCount = springCount;
      l += springCount * 2;
      continue;
    }
    b.massPoints.length = cellCount;
    for (let s = 0; s < springCount; s++) {
      const spring = (b.springs[s] ??= {});
      readSpring(spring, b.massPoints, links, l, fray, linkTissue, linkMarks, linkMouth);
      l += 2;
    }
    b.springs.length = springCount;
  }
  population.length = packet.counts.bodies;
  // Never recycle a dead body's object as a new animal. The inspector may
  // still hold a reference to its last view.
  if (living.size !== population.length) {
    for (const death of packet.deaths) {
      const b = living.get(death.bodyId);
      if (!b || b.version === version) continue;
      b.unstableReason = death.unstableReason;
      b.absoluteAgeTicks = death.absoluteAgeTicks ?? b.absoluteAgeTicks;
      b.creatureEnergy = death.creatureEnergy ?? b.creatureEnergy;
    }
    for (const [id, b] of living) if (b.version !== version) living.delete(id);
  }
  // Reading in population order also rejects duplicate or invalid slots.
  if (powerRows && powerIndex !== powerRows.length) throw new Error('Invalid cell power roster.');
  if (armorRows && armorIndex !== armorRows.length) throw new Error('Invalid hardened tissue roster.');
  if (parentGrips && parentGripIndex!==parentGrips.length) throw Error('Invalid parental grip roster.');
  if (gripRows && gripIndex !== gripRows.length) throw Error('Invalid grip history roster.');
  if (weaponRows && weaponIndex !== weaponRows.length) throw new Error('Invalid thorn roster.');
  if (fangRows && fangIndex !== fangRows.length) throw new Error('Invalid fang roster.');
  if (filterRows && filterIndex !== filterRows.length) throw new Error('Invalid filter roster.');
  if (multi && multiIndex !== multi.length) throw new Error('Invalid sensory history roster.');
  if (tests && testIndex!==tests.length) throw new Error('Invalid feeding response roster.');
  if (appetites && appetiteIndex!==appetites.length) throw new Error('Invalid appetite roster.');
  if (habitats && habitatIndex!==habitats.length) throw new Error('Invalid habitat roster.');
  if (oppositeTouch && touchIndex !== oppositeTouch.length) throw new Error('Invalid touch response roster.');
  if (extraRenewals && extraIndex !== extraRenewals.length) throw new Error('Invalid local renewal roster.');
  if (renewalCounts && renewalIndex !== renewalCounts.length) throw new Error('Invalid renewal roster.');
  if (nectarRows && nectarIndex !== nectarRows.length) throw Error('Invalid nectar roster.');
  if (late && lateIndex !== late.length) throw new Error('Invalid neural inheritance roster.');
  if (shaftForks && forkIndex !== shaftForks.length) throw Error('Invalid shaft fork roster.');
  if (advancedBuds && advancedIndex !== advancedBuds.length) throw new Error('Invalid advanced bud roster.');
  if (tipSupports && tipIndex !== tipSupports.length) throw Error('Invalid tip support roster.');
  if (mountedSites && mountIndex !== mountedSites.length) throw Error('Invalid growth joint roster.');
  if (growthReturns && returnSlot !== growthReturns.length) throw Error('Invalid growth return roster.');
  applyViewDetail(view, packet.detail);
}

// A recording can validate the selected cells from their count alone.
// Old inspectors may omit clasp sites. Never invent a neutral allele.
export function validClaspDetail(rules, body, sites) {
  const response = rules >= RESPONSE_RULES;
  if (sites === undefined) return !response;
  if (!(rules >= CLASP_RULES) || !body || !Array.isArray(sites) ||
      sites.length !== (body.cellCount ?? body.massPoints.length)) return false;
  for (const p of sites) {
    if (!p || !validClaspGenes(p)) return false;
    if (response ? !validResponse(p) : RESPONSE_FIELDS.some(key => Object.hasOwn(p,key))) return false;
  }
  return true;
}

// Check unrounded thickness against the same cell in the map. Read the
// recorded plane directly so inspecting a film need not expand its mesh.
export function validCoatDetail(rules, body, data, hasPlane = true) {
  const count = body?.cellCount ?? body?.massPoints.length;
  if (!validLayers(data, count, rules)) return false;
  // Older linked viewers request geometry without the coating bytes.
  // Still validate the selected cells, but there is no map to compare.
  if (!data?.layers || !hasPlane) return true;
  for (let i = 0; i < count; i++) {
    const shown = body.source ? body.source.surface?.[2 * (body.pointOffset / POINT + i)] :
      shellByte(body.massPoints[i]);
    if (shown !== shellByte({ shell:data.layers[2*i+1] })) return false;
  }
  return true;
}

// A selection at an unchanged tick and revision needs no geometry updates.
// Keep view.version stable so that the renderer can reuse both field textures.
export function applyViewDetail(view, detail) {
  const b = detail && view.living.get(detail.id);
  if (detail) {
    checkFootDetail(view, b, detail.development);
    checkForkDetail(view, b, detail.development);
    checkFlexionDetail(view, b, detail.development?.flexion);
    checkTipDetail(view,b,detail.development?.sites);
    checkMountDetail(view,b,detail.development?.sites);
    checkRates(view, b, detail.development);
    checkPollenDetail(view, b, detail.development);
    checkGrowthVisits(view, b, detail.development);
    if (!validCoatDetail(view.rules,b,detail.development?.surface,view.hasCoatingPlane)) throw Error('Invalid coating detail.');
  }
  let history;
  if (detail?.observation?.parentGrip!==undefined) throw Error('Invalid parental grip location.');
  if (detail?.observation?.gripHistory !== undefined) throw Error('Invalid grip history location.');
  if (detail?.gripRecord !== undefined) {
    if (!(view.rules>=GRIP_HISTORY_RULES) || !b?.observation.gripHistory || detail.gripRecord?.[0]!==detail.id)
      throw Error('Invalid grip history subject.');
    history=readGripHistory(detail.gripRecord,b.id,view.tick,view.rules);
    // A same-tick selection may expand the recent list, never revise the
    // frame's lifetime totals or replace records with another timeline.
    const stored=writeGripHistory(b.id,b.observation.gripHistory,true);
    if (stored.some((x,i)=>x!==detail.gripRecord[i]) || detail.gripRecord[stored.length]===-1)
      throw Error('Inconsistent grip history.');
  }
  if (detail && (!validClaspDetail(view.rules,b,detail.development?.claspSites) ||
      !validParentSurfaces(view,b,detail.development)))
    throw Error('Invalid clasp site detail.');
  if (detail) checkWearDetail(view, b, detail.development);
  view.gripBalances = readBalances(view,detail);
  view.selectedId = detail?.id ?? null;
  view.exchanges = detail?.exchanges ?? null;
  view.foodHistory = detail?.foodHistory ?? null;
  view.course = detail?.course ?? null;
  view.preyCourse = detail?.preyCourse ?? null;
  view.spacing = readSpacing(view,b,detail?.spacing);
  view.habitatCue = readHabitat(view,detail?.habitatCue);
  view.appetiteCue = readAppetite(view,b,detail?.appetiteCue);
  view.development = detail?.development ?? null;
  view.anchors = detail?.anchors ?? null;
  view.censusDetail = detail?.census ?? null;
  view.descent.selected = detail?.ancestry ?? null;
  if (detail) {
    if (history) b.observation.gripHistory=history;
    Object.assign(b.observation, detail.observation);
    const nd = b.brain?.brainNode?.neuronData;
    if (nd) {
      // Older packets and earlier frames may predate these readings.
      // A seek can reuse the same body object in both directions.
      if (detail.neural?.lastReward === undefined && nd.lastReward !== undefined) delete nd.lastReward;
      if (detail.neural?.lastForecast === undefined && nd.lastForecast !== undefined) delete nd.lastForecast;
      if (!detail.neural?.expectation && nd.expectation) delete nd.expectation;
      if (!detail.neural?.lastInvestment && nd.lastInvestment) delete nd.lastInvestment;
      Object.assign(nd, detail.neural);
    }
  }
}

function readRocks(view, counts, { rocks }) {
  let j = 0;
  for (let i = 0; i < counts.rocks; i++) {
    const r = (view.rocks[i] ??= {});
    r.x = rocks[j++];
    r.y = rocks[j++];
    r.radius = rocks[j++];
    r.fixed = !!rocks[j++];
    r.id = rocks[j++];
    r.grips = rocks[j++];
  }
  view.rocks.length = counts.rocks;
}

function createView() {
  const rocks = [],
    visible = [],
    population = [],
    fluid = {};
  const view = {
    version: 0,
    controls: {},
    fluid,
    population,
    living: new Map(),
    tipOwners: [],
    state: { particles: [], softBodyPopulation: population, fluidField: fluid },
    dispersal: { motes: [] },
    descent: {
      inspect(id) {
        return this.selected?.id === id ? this.selected : null;
      },
    },
    rocks,
    reefs: {
      rocks,
      visible(left, top, right, bottom) {
        visible.length = 0;
        // Match the live reef index: one image of each physical rock,
        // nearest the query midpoint. Keep packet positions canonical.
        const periodic = view.rules >= PERIODIC_RULES;
        const cx = (left + right) / 2, cy = (top + bottom) / 2;
        for (const r of rocks) {
          const x = periodic ? nearestImage(r.x, cx, view.width) : r.x;
          const y = periodic ? nearestImage(r.y, cy, view.height) : r.y;
          if (x + r.radius >= left && x - r.radius <= right && y + r.radius >= top && y - r.radius <= bottom)
            visible.push(x === r.x && y === r.y ? r : { ...r, x, y });
        }
        return visible;
      },
    },
    regions: {
      regionAt(x, y) {
        const n = fluid.size;
        if (view.rules >= PERIODIC_RULES) {
          x = wrap(x, view.width);
          y = wrap(y, view.height);
        }
        const gx = Math.max(0, Math.min(n - 1, Math.floor(x / fluid.scaleX)));
        const gy = Math.max(0, Math.min(n - 1, Math.floor(y / fluid.scaleY)));
        return this.areas[this.labels[gy * n + gx]];
      },
    },
  };
  return view;
}

/** Reuse proxies only within one world. The returned view never steps or saves. */
export function unpackView(packet, previousView) {
  return readFrame(packet, previousView ?? createView(), false);
}

// The live canvas streams drift from the current packet. Body proxies stay
// eager so selected cells and links keep their identities across transfers.
export function unpackDisplay(packet, previousView) {
  return readFrame(packet, previousView ?? createView(), false, true);
}

// Only immutable recordings can keep per-body offsets into a packet.
export function unpackRecording(packet, islandCache) {
  return readFrame(packet, createView(), true, true, islandCache);
}

// One row per directed pair in ascending ID order. A blocked final strike
// can follow earlier payments in the same window. Never balance reciprocal
// payments against one another or infer a payout from an old shell mark.
export function validBiteFlow(flow, { rules, tick }) {
  const count = n => Number.isSafeInteger(n) && n >= 0;
  if (!(rules >= SURFACE_RULES && count(tick) && count(flow?.since) &&
      flow.since >= tick - 60 && flow.since < tick && Array.isArray(flow.rows) && flow.rows.length)) return false;
  let previous;
  for (const row of flow.rows) {
    if (!row) return false;
    const { a, b, gain, blocked, hits, last, paid, fang, target } = row;
    if (row.footprint !== undefined) {
      const p = row.footprint;
      if (!(rules >= RING_RULES && target >= 0 && tick - last < CONTACT_TICKS &&
          Array.isArray(p) && p.length === 2 && validFootprint(p[0], p[1], rules))) return false;
    }
    if (row.embeddedLast !== undefined && (row.embeddedLast !== true || !(paid > 0 &&
        paid <= row.embeddedGain) || row.coatedLast || row.footprint)) return false;
    if (row.embeddedGain !== undefined && (!(rules >= BITE_PRESSURE_RULES) ||
        !Number.isFinite(row.embeddedGain) || !(row.embeddedGain > 0 && row.embeddedGain <= gain))) return false;
    if (row.link !== undefined) {
      const link = row.link;
      if (!(rules >= PURSUIT_RULES && link && paid > 0) ||
          row.embeddedLast || row.footprint || row.coatedLast) return false;
      if (link.edge === -1) {
        if (!Number.isFinite(link.x) || !Number.isFinite(link.y) || link.fraction !== undefined) return false;
      } else if (!count(link.edge) || !count(target) || !Number.isFinite(link.fraction) ||
          link.fraction < 0 || link.fraction > 1 || link.x !== undefined || link.y !== undefined) return false;
    }
    if (row.contact !== undefined && !validShellContact(row, flow.since, rules, tick)) return false;
    if (Object.hasOwn(row, 'coatedLast') && (row.coatedLast !== true || !row.contact ||
        row.contact.tick !== last || row.contact.paid !== paid)) return false;
    if (!validBiteCommands(row,flow.since,rules,tick)) return false;
    if (row.side !== undefined && !validSide(row, flow.since, rules)) return false;
    if (!count(a) || !count(b) || a === b ||
        (previous && (a < previous.a || (a === previous.a && b <= previous.b))) ||
        !count(last) || last <= flow.since || last > tick ||
        !count(hits) || !hits || !count(blocked) || blocked > hits ||
        !Number.isFinite(gain) || !Number.isFinite(paid) || paid < 0 || paid > gain ||
        (gain === 0) !== (blocked === hits) || (!paid && !blocked) ||
        (paid > 0 && hits - blocked === 1 && gain !== paid) ||
        !(fang === -1 || count(fang)) || !(target === -1 || count(target))) return false;
    previous = row;
  }
  return validBiteChips(flow, rules, tick) && validDrains(flow, rules);
}

// The latest endpoints can disappear independently. Checking their indices
// on a recording must not materialize the shapes of every animal in a fight.
function readBiteFlow(flow, living, rules) {
  if (flow === undefined) return null;
  if (!validDrains(flow, rules, living)) throw new Error('Invalid cell reserves in display frame.');
  for (const { a, b, fang, target, footprint, link } of flow.rows) {
    const attacker = living.get(a), prey = living.get(b);
    if ((!attacker && !prey) || fang >= (attacker?.cellCount ?? attacker?.massPoints.length ?? 0) ||
        target >= (prey?.cellCount ?? prey?.massPoints.length ?? 0))
      throw new Error('Invalid bite endpoint in display frame.');
    if (link?.edge >= 0) {
      if (prey instanceof RecordedBody) {
        const i = prey.linkOffset + 2*link.edge, { links } = prey.source;
        if (link.edge >= prey.springCount || (links[i] !== target && links[i+1] !== target))
          throw new Error('Invalid bitten link in recording.');
      } else {
        const s = prey.springs[link.edge], donor = prey.massPoints[target];
        if (!s || (s.p1 !== donor && s.p2 !== donor))
          throw new Error('Invalid bitten link in display frame.');
      }
    }
    if (footprint) {
      const ring = prey instanceof RecordedBody
        ? prey.source.rings?.get(prey.pointOffset / POINT + target)
        : prey?.massPoints[target]?.ring;
      if (!ring) throw new Error('Missing coating frame for bite footprint.');
    }
    if (fang >= 0) {
      const role = attacker instanceof RecordedBody
        ? attacker.source.points[attacker.pointOffset + POINT * fang + 3] >> 2
        : attacker.massPoints[fang].nodeType;
      if (role !== 0) throw new Error('Invalid fang in display frame.');
    }
  }
  return flow;
}

export { validEpochData };

export function validRegionalReport({ meta, areas, recolonization, bankRecolonization, passages }) {
  const { rules, habitat, tick, width, height } = meta;
  if (!(rules >= REGIONAL_RULES)) return recolonization === undefined && bankRecolonization === undefined;
  if (!validRecolonization(recolonization, tick, areas.length, width, height)) return false;
  return bankRecolonization === undefined || (hasShelves(habitat) && passages?.banks > 0 &&
    validBankRecolonization(bankRecolonization, tick, passages.banks, width, height));
}

// Older recordings and runners omit this optional census. When present,
// each living body must belong to exactly one plan category.
export function validFloorPacket({ planFloor, meta, counts }) {
  if (planFloor === undefined) return true;
  if (!validFeatures(meta) || !validFloorRecord(planFloor, meta.rules, meta.tick)) return false;
  const c = planFloor.counts;
  if (!c || Array.isArray(c) || Object.keys(c).length !== PLAN_KINDS.length) return false;
  const groups = PLAN_KINDS.map(kind => c[kind]);
  return groups.every((n,i) => Number.isSafeInteger(n) && n >= 0 &&
    (!n || !meta.planKinds || meta.planKinds.includes(PLAN_KINDS[i]))) &&
    groups.reduce((sum,n) => sum+n,0) === counts.bodies;
}

function readFrame(packet, view, recording, streamDrift = recording, islandCache) {
  if (!validFloorPacket(packet)) throw new Error('Invalid body plan census.');
  if (!validRegionalReport(packet)) throw new Error('Invalid regional population record.');
  if (packet.meta.bodyScale !== undefined && !validBodyScale(packet.meta.bodyScale, packet.meta.rules))
    throw new Error('Invalid creature size in display frame.');
  if (!validFeatures(packet.meta)) throw new Error('Invalid world features in display frame.');
  if (!validEyeSetting(packet.meta.spawnEyes,packet.meta.rules)) throw new Error('Invalid eye setting in display frame.');
  if (!validEpochData(packet.meta)) throw new Error('Invalid epoch origin in display frame.');
  if (!validLinkPlane(packet.counts, packet.meta.rules)) throw new Error('Invalid connection tissue.');
  if (!validDyePlane(packet.counts, packet.meta.rules)) throw new Error('Invalid bound dye plane.');
  Object.assign(view, packet.meta);
  view.planFloor = packet.planFloor;
  view.bodyScale = packet.meta.bodyScale ?? 1;
  view.spawnEyes = packet.meta.spawnEyes ?? true;
  view.planKinds = packet.meta.planKinds ?? PLAN_KINDS;
  view.dyes = packet.meta.dyes ?? true;
  view.fieldOrgans = packet.meta.fieldOrgans ?? true;
  if (packet.meta.regionalStart === undefined && view.regionalStart !== undefined) delete view.regionalStart;
  view.recolonization = packet.recolonization;
  view.bankRecolonization = packet.bankRecolonization;
  if (packet.meta.epochCensus === undefined && view.epochCensus !== undefined) delete view.epochCensus;
  if (packet.meta.epochOrigin === undefined && view.epochOrigin !== undefined) delete view.epochOrigin;
  view.hasLinkTissue = packet.counts.linkTissue !== undefined;
  view.hasLinkMouth = packet.counts.linkMouth !== undefined;
  view.hasDyeLoad = packet.counts.dyeLoad !== undefined;
  if (!usesRhythm(packet.meta.controller)) delete view.controller;
  view.eyeBearings = packet.meta.eyeBearings === true;
  view.hasBiteCommands = view.rules >= BEARING_RULES && packet.biteCommands === true;
  view.hasBiteInputs = view.rules >= BEARING_RULES && packet.biteInputs === true;
  view.hasFrameArms = view.rules >= FRAME_RULES && packet.meta.frameSites === true;
  // A just-loaded world has no measured jet or swimming impulses yet.
  view.motorStep = packet.meta.motorVectors === true && packet.meta.motorStep !== false;
  view.ancestryTick = packet.meta.ancestryTick ?? null;
  view.rangePairs = packet.meta.rangePairs ?? null;
  view.bites = packet.bites ?? null;
  view.nutrientSites = packet.nutrientSites;
  view.relief = packet.relief ?? null;
  view.hasDuplications = view.rules >= DUPLICATION_RULES && packet.counts.activities >= activityBytes(packet.counts.bodies, DUPLICATION_RULES);
  view.hasSeedSight = view.rules >= SEED_SIGHT_RULES && packet.counts.activities >= activityBytes(packet.counts.bodies, SEED_SIGHT_RULES);
  view.hasSeedDiet = view.rules >= SEED_DIET_RULES && packet.counts.activities >= activityBytes(packet.counts.bodies, SEED_DIET_RULES);
  view.hasStrokes = view.rules >= STROKE_RULES && packet.counts.activities >= activityBytes(packet.counts.bodies, STROKE_RULES);
  view.hasBuildLinks = view.rules >= 67 && packet.counts.activities >= activityBytes(packet.counts.bodies, 67);
  view.hasDormantData = view.rules >= 58 && packet.counts.activities >= activityBytes(packet.counts.bodies, 58);
  view.hasJourneyData = view.rules >= JOURNEY_RULES && packet.counts.activities >= activityBytes(packet.counts.bodies, JOURNEY_RULES);
  view.hasTurnData = view.rules >= 53 && packet.counts.activities >= activityBytes(packet.counts.bodies, 53);
  view.hasBraceData = view.rules >= 52 && packet.counts.activities >= activityBytes(packet.counts.bodies, 52);
  view.hasFormIds = packet.counts.ranges === packet.counts.bodies;
  Object.assign(view.controls, packet.controls);
  Object.assign(view.fluid, packet.fluid);
  viewLand(view, islandCache);
  view.buffers = packet.buffers;
  view.textures = planes(packet.buffers, packet.counts.cells);
  view.regions.labels = view.textures.labels;
  view.regions.areas = packet.areas;
  view.dispersal.stats = packet.stats;
  view.dispersal.stock = packet.stock;
  view.passages = packet.passages;
  view.cohorts = packet.cohorts;
  view.islets = readIslets(packet);
  const arrays = geometry(packet.buffers, packet.counts);
  view.hasCoatingPlane = recording || !!arrays.surface;
  readBodies(view, packet, arrays, recording);
  view.chase = readChase(view,packet.chase);
  view.pursuit = readPursuit(view, packet.pursuit);
  view.chases = readApproaches(view,view.chase,packet.moreChases,readChase,'chase');
  view.pursuits = readApproaches(view,view.pursuit,packet.morePursuits,readPursuit,'pursuit');
  view.embeddedTeeth = readEmbeddings(packet.embeddedTeeth, view, packet.counts.points);
  view.reservoirs = readReservoirs(packet.reservoirs, view, packet.counts.points);
  if (packet.birthTurns !== undefined && (packet.birthTurns !== true || !(view.rules >= RESPONSE_RULES)))
    throw Error('Invalid birth turn marker.');
  view.hasBirthTurns = packet.birthTurns === true;
  view.clasps = readClasps(packet.clasps, view, packet.counts.points);
  view.selfHits=readSelfHits(packet.selfHits,view,packet.counts.points);
  view.interceptions=readInterceptions(packet.interceptions,view,packet.counts.points);
  view.thornHits=readThornHits(packet.thornHits,view,packet.counts.points);
  view.surfacePulses=readPulses(packet.surfacePulses,view,packet.counts.points);
  if (packet.sharedSeeds !== undefined && !validSharedSeeds(packet.sharedSeeds, view.tick, view.rules))
    throw new Error('Invalid shared seed history');
  view.sharedSeeds = packet.sharedSeeds;
  view.fieldForces=readForces(packet.fieldForces,view,packet.counts.points);
  view.severedLinks=readSevers(packet.severedLinks,view);
  view.branchLosses=readBranchLosses(packet.branchLosses,view);
  for (const name of ['traceBodies','traceTurns','traceChanges']) {
    const examples = packet[name];
    const first = name === 'traceChanges' ? CHANGE_RULES : TRACE_RULES;
    if (examples !== undefined && (!(view.rules >= first) || !Array.isArray(examples) ||
        !examples.length || examples.length > 12 || new Set(examples).size !== examples.length ||
        !examples.every(id => Number.isSafeInteger(id) && view.living.has(id))))
      throw new Error('Invalid food trace selection');
    view[name] = examples;
  }
  view.biteFlow = readBiteFlow(packet.biteFlow, view.living, view.rules);
  readRocks(view, packet.counts, arrays);
  const remnants = readRemnants(packet.remnants, view.rules, arrays.particles, arrays.foodMotion);
  readDrift(view, arrays, streamDrift, remnants);
  return view;
}
