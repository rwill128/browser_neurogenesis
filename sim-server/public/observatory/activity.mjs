import { affinityChoices, affinityKeys, affinityMatch } from './affinityView.mjs';
import { claspChoices, claspKeys, claspMatch, claspIndex } from './claspView.mjs';
import { fieldChoices, fieldIndex, fieldKeys } from './fieldView.mjs';
import { tipChoices, tipMatch, tipKeys } from './tipView.mjs';
import { isThorn } from '../full-sim/js/classes/weaponGenes.mjs';
import { recordedThorn } from './weaponState.mjs';
import { inspectModulation } from '../full-sim/js/classes/modulation.mjs';
import { CLOSING_REACH_RULES } from '../full-sim/js/engine/closingReach.mjs';
import { tipSpring } from './tipSupportView.mjs';
import { sharedSupports } from './siteRelatives.mjs';
import { SEQUENCE_RULES } from '../full-sim/js/engine/sequenceGene.mjs';
import { spacingChoices, spacingActivity } from './spacingWatch.mjs';
import { appetiteKeys, appetiteChoices, appetiteActivity } from './appetiteWatch.mjs';
import { habitatKeys, habitatChoices, habitatActivity } from './habitatWatch.mjs';
import { sequenceActivity } from './sequenceView.mjs';
import { INDEPENDENT_BUD_RULES } from '../full-sim/js/engine/maturation.mjs';
import { matchedMeals } from './firstMeals.mjs';
import { openingFilters, dimOpening, deepOpening } from './seedOpening.mjs';
import { OUTLOOK_RULES } from '../full-sim/js/classes/mouthOutlook.mjs';
import { FRINGE_RULES } from '../full-sim/js/classes/mouthFringe.mjs';
import { changedForecast, completedOutlook } from './fringeView.mjs';
import { RETINAL_RULES } from '../full-sim/js/classes/retinalMotion.mjs';
import { BEARING_RULES } from '../full-sim/js/classes/pressureBearing.mjs';
import { encounterOutcome, hasMealLesson, hasPressureShift, hasBearingShift, hasSeenMeal, hasUptakeShift } from './foodHistory.mjs';
import { CHANGE_RULES } from '../full-sim/js/classes/traceAdaptation.mjs';
import { UPTAKE_RULES } from '../full-sim/js/classes/uptake.mjs';
import { arrivalOf, arrivalFilters, arrivalMask } from './bankArrivals.mjs';
import { armOrigin, differentRoles } from './armOrigins.mjs';
import { armRank } from './frameArms.mjs';
import { SHAFT_FORK_RULES } from '../full-sim/js/engine/shaftForks.mjs';
import { forkChoices, forkKeys, forkRank } from './shaftForkView.mjs';
import { segmentChoices, segmentKeys, segmentRank } from './segmentView.mjs';
import { SEGMENT_RULES } from '../full-sim/js/engine/segmentPlan.mjs';
import { activeFlexion, FLEXION_RULES } from '../full-sim/js/engine/flexion.mjs';
import { strokeActivity } from './strokeActivity.mjs';
import { mountedKey } from './mountFinder.mjs';
import { RETURN_RULES, returnIndex } from '../full-sim/js/engine/growthReturn.mjs';
import { touchingBody } from './impactView.mjs';
import { recentlyStruck } from './surfaceView.mjs';
import { bestBiteCommands } from './biteCommands.mjs';
import { pairedBiteInputs, snapshotBiteFlow } from './biteFlow.mjs';
import { extendedBranch } from './branchReach.mjs';
import { crossedRegion } from './seedJourney.mjs';
import { hasVariedTurns } from './turnView.mjs';
import { roleMask } from './alleleSource.mjs';
import { hasUnequalBrace } from './braceView.mjs';
import { hasJoinedBuilds } from './buildConnections.mjs';
import { cycleActivity, hasMultipleSites, hasLargeBuild } from './growthSites.mjs';
import { changedCommand, hasMultipleSenses, inheritedCommand, mapDecisions, MAP_CHANGE_MIN } from './responses.mjs';
import { feedingTests, feedingTestMask } from './historyCues.mjs';
import { MAP_HISTORY_RULES } from '../full-sim/js/classes/temporal.mjs';
import { hasBend } from './jointAngle.mjs';
import { backcrossChild } from './kinship.mjs';
import { motorFlow } from '../full-sim/js/classes/motorFlow.mjs';
import { POINT, pointRole, footPush } from './displayGeometry.mjs';
import { supportsFeet } from './shoreLife.mjs';
import { EyeTargetType, NodeType } from '../full-sim/js/classes/constants.js';
import { chemistryFlags, DYE_CHEMISTRY_RULES } from '../full-sim/js/classes/dyeChemistry.mjs';
import { EYE_RESPONSE_RULES } from '../full-sim/js/classes/eyeResponses.mjs';
import { MIN_RESPONSE } from '../full-sim/js/classes/photoreceptor.mjs';
import { RECEPTOR_RULES, DIRECTIONAL_RULES } from '../full-sim/js/classes/receptorGenes.mjs';
import { hasSplitSight } from './splitSight.mjs';
import { filterChoices, filterMatch } from './filterView.mjs';
import { recentSevers } from './severView.mjs';
import { linkChoices, linkKeys, linkMatch } from './linkView.mjs';
import { defenseChoices, defenseMatch, defenseKeys } from './defenseView.mjs';
import { PERIODIC_RULES, wrap } from '../full-sim/js/engine/topology.mjs';
import { TOUCH_RULES, oppositeMotors } from '../full-sim/js/classes/touchResponse.mjs';
import { RENEWAL_RULES, LOCAL_RENEWAL_RULES, withinRenewalBudget } from '../full-sim/js/classes/renewal.mjs';

// Snapshot observations for the viewer. No queries, commands or random
// draws go back into the simulation. One organism can match many filters.
const GROWING = 1,
  BRANCH = 2,
  TENSION = 4,
  INHERITED_AT_GROWTH = 8;

export function activityFlags(body) {
  const point = body.maturation?.active?.point;
  let flags = point ? GROWING : 0;
  if (point?.branchDepth) flags |= BRANCH;
  if (body.muscles)
    for (const spring of body.muscles) {
      // Reject the vanishing tail of relaxation. Passive stretch and
      // excitation without a load do not qualify as active tension.
      if (spring.activation >= 0.05 && spring.muscleTension > 0) {
        flags |= TENSION;
        break;
      }
    }
  if (body.brain?.brainNode?.neuronData?.deferredChanges > 0) flags |= INHERITED_AT_GROWTH;
  return flags;
}

// The body may have neurons while its inherited switch is off. An animal
// that has lost every neuron can still have a history of weight updates.
const ACTIVE = 1, UPDATED = 2, RECEIVED = 4, NO_NEURONS = 8;
export function modulationFlags(body) {
  const m = inspectModulation(body);
  return (m.active ? ACTIVE : 0) | (m.updates ? UPDATED : 0) |
    (m.inherited ? RECEIVED : 0) | (m.neurons ? 0 : NO_NEURONS);
}

export function validModulationFlags(bits) {
  return Number.isInteger(bits) && (bits & (ACTIVE | UPDATED | RECEIVED | NO_NEURONS)) === bits &&
    !((bits & NO_NEURONS) && (bits & ACTIVE));
}

// Anatomical specialization counts even between scans and before first sight.
export function eyeTargetBit(p) {
  if (p.detached || p.nodeType !== NodeType.EYE) return 0;
  return p.eyeTargetType === EyeTargetType.PARTICLE ? 1 : p.eyeTargetType === EyeTargetType.FOREIGN_BODY_POINT ? 2 : 0;
}

function hasMixedEyes(body) {
  let mask = 0;
  for (const p of body.massPoints) if ((mask |= eyeTargetBit(p)) === 3) return true;
  return false;
}

export const filterGroups = [
  ['Body plan', [
    ['mirroredArms', 'Mirrored arms'],
    ['radialArms', 'Radial arms'],
    ['matchingArms', 'Matching arm tissues'],
    ['thornArms', 'Repeated thorns'],
    ...forkChoices,
    ...segmentChoices,
    ['activeSpine', 'Active spine muscles'],
    ['duplicatedArm', 'Arm duplicated at birth'],
    ['extraRay', 'Gained a radial arm'],
    ['armBuds', 'Arm cells divided at birth'],
    ['armCarrier', 'Inherited a copied arm'],
    ['armRoles', 'Different organs on copied arms'],
    ['pastLifespan', 'Cells past their original lifespan'],
    ['extraRenewal', 'Cells exceeding the body’s renewal limit'],
    ['elastic', 'Elastic joint'],
    ['hinge', 'Living hinge from the plan'],
    ['reshaped', 'Reshaped at birth'],
    ['reshapedLearned', 'Reshaped with inherited learning'],
  ]],
  ['Adaptive rhythms', [
    ['adaptiveBrain', 'Active brain'],
    ['adaptiveRhythm', 'Rhythm alone'],
    ['adaptiveNoNeurons', 'No neural cells'],
    ['adaptiveLearned', 'Updated through learning'],
    ['adaptiveInherited', 'Inherited learned changes'],
  ]],
  ['Development', [
    ['growing', 'Growing a cell'],
    ['branch', 'Growing a branch'],
    ['waitingPolicy', 'Waiting for a first neuron'],
    ['lateController', 'Inherited wiring after birth'],
    ['inheritedSequence', 'Has an inherited growth sequence'],
    ['livingStages', 'Living cells from two or more stages'],
    ['advancedBud', 'Grew around a blocked bud'],
    ['tipSupport', 'Tip with an added spring'],
    ['sharedSupport', 'Added springs from a shared site'],
    ['reach', 'Extended branch'],
    ['activeTip', 'Active tip on extended branch'],
    ['stroke', 'Tissue from a growth stroke'],
    ['severalArms', 'Multiple arms from one stroke'],
    ['mountedStroke', 'Matching joints for an enabled stroke'],
    ['joinedBuilds', 'Linked successive builds'],
    ['variedTurns', 'Different branch turns'],
    ['unequalBrace', 'Grew unequal brace arms'],
    ['largeBuild', 'Four or more cells from one build'],
    ['multisite', 'Cells from multiple growth sites'],
    ['visit', 'Retrying a growth site'],
    ['growthReturn', 'Final site points to an earlier site'],
    ['cycle', 'Built from a cyclic plan'],
    ['revisit', 'Revisited a growth phase'],
  ]],
  ['Movement and contact', [
    ['deepWater', 'In deep water'],
    ['muscle', 'Tensing a muscle'],
    ['oppositeTouch', 'Opposite touch responses'],
    ['jet', 'Discharging a jet'],
    ['paddle', 'Pushing water with a swimmer'],
    ['hasFoot', 'Has a foot'],
    ['footPush', 'Pushing against ground with a foot'],
    ...spacingChoices,
    ...habitatChoices,
    ...appetiteChoices,
    ['impact', 'Touching another body'],
    ['biteInputs', 'Both brains after a bite'],
    ['biteCommands', 'Motor test after a bite'],
    ['shellHit', 'Shell recently struck'],
    ['shellBreach', 'Shell broken through'],
    ['grip', 'Gripping a rock'],
  ]],
  ['Dye chemistry', [
    ['dyeLoss', 'Activity reduced by 10%+'],
    ['dyeSignal', 'Detecting dye at 5%+'],
  ]],
  ['Fangs and defense', [...tipChoices,...defenseChoices]],
  ['Dye movement',affinityChoices],
  ['Living links',linkChoices],
  ['Living grips',claspChoices],
  ['Push and pull',fieldChoices],
  ['Feeding', [
    ['mouthOnly', 'Mouth without a fang'],
    ['fangOnly', 'Fang without a mouth'],
    ['mouthAndFang', 'Mouth and fang together'],
    ...filterChoices,
    ['meal', 'Fed in the last second'],
    ['preyMeal', 'Has eaten live prey'],
    ['preyMajority', 'Over half of intake from prey'],
    ['lodgedMeal', 'Fed while lodged · 60 ticks'],
    ['familyMeals','First meals · compare a parent'],
    ['offshoreMeals','First meals · born in deep water'],
    ['grainCaught', 'Watched particle · ate'],
    ['grainMissed', 'Watched particle · no meal'],
    ['seedSight', 'Seeing a seed'],
    ['dimSight', 'Seeing in dim light'],
    ['mixedEyes', 'Food and body eyes'],
    ['splitSight', 'Eyes on different targets'],
    ['bearingShift', 'Food bearing changed a command'],
    ['uptakeShift', 'Intake changed a command'],
    ['seenMeal', 'Ate food seen earlier'],
    ['seedMeal', 'Fed on a seed'],
    ['survivedSeed', 'Sprouted after a bite'],
  ]],
  ['Reproduction and dispersal', [
    ['hybrid', 'Two parents'],
    ...openingFilters,
    ...arrivalFilters,
    ['dispersed', 'Pollen or seed crossed regions'],
    ['importedRole', 'Organ role from the other parent'],
    ['combinedRoles', 'Role choices from both parents'],
    ['bothLiving', 'Both parents alive'],
    ['backcross', 'Backcross with living parents'],
  ]],
  ['Learning', [
    ['mouthOutlook', '12-step energy forecast'],
    ['mouthForecast', 'Mouth signal changed forecast'],
    ['mealLesson', 'Meal feedback changed thrust'],
    ...feedingTests.map(([id,label])=>[id,label]),
    ['multiSense', 'Multiple senses in memory'],
    ['response', 'Responding to sensory history'],
    ['imageChange', 'Target position changed thrust'],
    ['poseChange', 'Posture changed thrust'],
    ['pressureShift', 'Touch direction changed thrust'],
    ['slipChange', 'Retinal motion changed thrust'],
    ['received', 'Inherited sensory response'],
    ['transfer', 'Inherited learning'],
    ['developed', 'Learning inherited at growth'],
    ['restoredCore', 'Wiring skipped a generation'],
    ['distributed', 'Local neural memory'],
  ]],
];
export const filters = [['all', 'All organisms'], ...filterGroups.flatMap(([, rows]) => rows)];

function received(nd, flags) {
  return nd?.inheritedLearning > 0 || (flags & INHERITED_AT_GROWTH);
}

// Use the target's light at the eye, before sensitivity, bleaching and aging.
export function dimDetection(p) {
  return p.nodeType === NodeType.EYE && p.seesTarget && p.eyeIrradiance > 0 && p.eyeIrradiance < MIN_RESPONSE;
}

// Read the current mesh, never intake history or the inherited plan. In a
// recording the type is already in the point flags, so leave shapes lazy.
function feedingAnatomy(world,body) {
  const packed = body.source?.points;
  const cells = packed ? null : body.massPoints;
  const n = packed ? body.cellCount : cells?.length ?? 0;
  let mouth = false, fang = false;
  for (let i = 0; i < n; i++) {
    if (!packed && cells[i].detached) continue;
    const type = packed ? packed[body.pointOffset + i * POINT + 3] >> 2 : cells[i].nodeType;
    if (type === NodeType.EATER) mouth = true;
    if (type === NodeType.PREDATOR && !(packed ? recordedThorn(body.weaponState,i) : isThorn(cells[i]))) fang = true;
    if (mouth && fang) return 'mouthAndFang';
  }
  if (!mouth) mouth = linkMatch(world,body,'linkMouth');
  return mouth ? (fang ? 'mouthAndFang' : 'mouthOnly') : fang ? 'fangOnly' : null;
}

// Sample the displayed depth beneath the center, independent of light,
// membrane genes and regional averages. Recorded centers need no mesh.
const deepByte = Math.ceil(.82 * 255);
function inDeepWater(world, body) {
  const chemistry = world.textures?.chemistry, depth = world.state?.depthField;
  if (!world.fluid || (!chemistry && !depth)) return false;
  const { size, scaleX, scaleY } = world.fluid;
  let { x, y } = body.getAveragePosition();
  if (world.rules >= PERIODIC_RULES) {
    x = wrap(x, world.width);
    y = wrap(y, world.height);
  }
  const i = Math.max(0, Math.min(size - 1, Math.floor(x / scaleX)));
  const j = Math.max(0, Math.min(size - 1, Math.floor(y / scaleY)));
  const at = i + j * size;
  return (chemistry ? chemistry[at * 4 + 3] : Math.round(depth[at] * 255)) >= deepByte;
}

function matched(body, flags, filter, tick, living, regions, founders) {
  switch (filter) {
    case 'fringeMotor': case 'traceMotor': case 'fangMotor':
      return (body.feedingTests ?? feedingTestMask(body)) & (filter==='fringeMotor'?1:filter==='traceMotor'?2:4);
    case 'multiSense':
      return body.multiSense ?? hasMultipleSenses(body.brain?.brainNode?.neuronData);
    case 'response':
      return body.changedCommand ?? changedCommand(body);
    case 'received':
      return body.inheritedCommand ?? inheritedCommand(body);
    case 'growing':
      return flags & GROWING;
    case 'stroke':
    case 'severalArms':
      return (body.strokeActivity ?? strokeActivity(body)) >= (filter === 'stroke' ? 1 : 2);
    case 'joinedBuilds':
      return body.joinedBuilds ?? hasJoinedBuilds(body);
    case 'variedTurns':
      return body.variedTurns ?? hasVariedTurns(body);
    case 'unequalBrace':
      return body.unequalBrace ?? hasUnequalBrace(body);
    case 'largeBuild':
      return body.largeBuild ?? hasLargeBuild(body);
    case 'multisite':
      return body.multiSite ?? hasMultipleSites(body);
    case 'visit':
      return body.midVisit ?? (body.growthProgramState?.growRemaining > 0);
    case 'cycle':
    case 'revisit':
      return (body.cycleActivity ?? cycleActivity(body)) >= (filter === 'cycle' ? 1 : 2);
    case 'branch':
      return flags & BRANCH;
    case 'reach':
      return !!extendedBranch(body);
    case 'activeTip':
      return !!extendedBranch(body)?.activity;
    case 'muscle':
      return flags & TENSION;
    case 'jet':
    case 'paddle': {
      const type = filter === 'jet' ? 7 : 5;
      if (body.flowMask != null) return !!(body.flowMask & (1 << type));
      for (const p of body.massPoints ?? []) {
        if (p.nodeType !== type) continue;
        const flow = motorFlow(p);
        if (flow && (flow.x || flow.y)) return true;
      }
      return false;
    }
    case 'impact':
      return touchingBody(body);
    case 'shellHit':
    case 'shellBreach':
      return recentlyStruck(body, tick, filter === 'shellBreach');
    case 'grip':
      return body.reefGrips > 0;
    case 'familyMeals': return body.familyMeals ?? matchedMeals(body.observation.firstMeals);
    case 'offshoreMeals': return body.offshoreMeals ?? (body.observation.firstMeals?.own?.depth >= .82 &&
      body.observation.firstMeals.own.totals.length > 0);
    case 'dimSprout': return body.dimSprout ?? dimOpening(body.observation.opening);
    case 'deepSprout': return body.deepSprout ?? deepOpening(body.observation.opening);
    case 'reserveSprout': return body.reserveSprout ?? (body.observation.opening?.paid > 0);
    case 'survivedSeed':
      return body.survivedSeed ?? !!body.observation.seedBite;
    case 'seedSight':
      return body.seesSeed ?? body.massPoints?.some(p => p.nodeType === 6 && p.seesTarget && p.eyeSeedCoat >= 0);
    case 'seedMeal':
      return body.ateSeed ?? (body.observation.seedIntake > 0);
    case 'preyMeal': return body.energyGainedFromPredation > 0;
    case 'preyMajority': return body.energyGainedFromPredation >
      body.energyGainedFromEating + body.energyGainedFromPhotosynthesis;
    case 'meal':
      return body.observation.lastMeal >= 0 && tick - body.observation.lastMeal < 60;
    case 'elastic':
      return body.elastic ?? !!body.bends?.length;
    case 'hinge':
      return body.hinged ?? hasBend(body);
    case 'armCarrier':
    case 'armRoles': {
      const source = armOrigin(body, founders);
      return source != null && source !== body.id && (filter === 'armCarrier' || !!differentRoles(body));
    }
    case 'duplicatedArm':
      return body.duplicatedArm ?? !!body.planChange?.duplication;
    case 'extraRay':
      return body.extraRay ?? !!body.planChange?.ray;
    case 'armBuds':
      return body.armBuds ?? !!body.planChange?.buds;
    case 'reshaped':
      return body.reshaped ?? !!body.planChange;
    case 'reshapedLearned':
      return (body.reshaped ?? !!body.planChange) && received(body.brain?.brainNode?.neuronData, flags);
    case 'importedRole':
      return body.importedRole ?? !!(roleMask(body) & 1);
    case 'combinedRoles':
      return body.combinedRoles ?? (roleMask(body) === 3);
    case 'dispersed':
      return body.dispersed ?? crossedRegion(body.observation?.journey, regions);
    case 'hybrid':
      return body.pollenParentId != null;
    case 'bothLiving':
    case 'backcross':
      return body.pollenParentId != null && living?.has(body.parentBodyId) && living.has(body.pollenParentId)
        && (filter === 'bothLiving' || backcrossChild(body, living) != null);
    case 'distributed': {
      const nd = body.brain?.brainNode?.neuronData;
      return nd?.localUnitCount || nd?.localMemory?.rows.length;
    }
    case 'restoredCore':
      return body.restoredCore ?? (body.brain?.brainNode?.neuronData?.dormantTransfers > 0);
    case 'developed':
      return flags & INHERITED_AT_GROWTH;
    case 'transfer':
      return received(body.brain?.brainNode?.neuronData, flags);
    default:
      return true;
  }
}

// Independent observations can overlap. Keep the same predicates as the
// organism finder and choose a stable example even when IDs exceed 32 bits.
export const rangeActivities = [
  ['response', 'Sensory effect'],
  ['jet', 'Jet flow'],
  ['paddle', 'Swimmer flow'],
  ['muscle', 'Tensing muscle'],
  ['grip', 'Holding rock'],
  ['meal', 'Fed recently'],
  ['branch', 'Growing branch'],
  ['distributed', 'Local memory'],
  ['transfer', 'Inherited learning'],
  ['developed', 'Received at growth'],
];

export function rangeActivity(world, members) {
  const counts = rangeActivities.map(() => 0);
  const examples = rangeActivities.map(() => null);
  let n = 0;
  for (const { id } of members) {
    const body = world.living.get(id);
    if (!body) continue;
    n++;
    const flags = body.activityFlags ?? activityFlags(body);
    for (let i = 0; i < rangeActivities.length; i++) {
      if (!matched(body, flags, rangeActivities[i][0], world.tick, world.living)) continue;
      counts[i]++;
      if (examples[i] == null || id < examples[i]) examples[i] = id;
    }
  }
  return { n, counts, examples };
}

// Eligibility is per living cell. A body can outlive every original cell
// through ordinary growth, and can lose cells it once paid to maintain.
// A higher setting alone is insufficient. Compare the cumulative work
// on a living cell with the base setting at unlimited energy and supply.
export function extraRenewal(body,p) {
  return p.renewalBias > 0 && p.renewedTicks > 0 && !p.detached &&
    !withinRenewalBudget(p.ageTicks,p.maxAgeTicks,body.surfaceGenes.renewal,p.renewedTicks);
}

export function pastOriginalLife(p) {
  return p.ageTicks >= p.maxAgeTicks && p.maxAgeTicks > 0 && !p.detached &&
    p.renewedTicks > 0 && p.ageTicks - p.renewedTicks < p.maxAgeTicks;
}

export function pastLifespan(body) {
  if (body.pastLifespan !== undefined) return body.pastLifespan;
  if (!(body.energyCostFromRenewal > 0)) return 0;
  let count = 0;
  for (const p of body.massPoints) if (pastOriginalLife(p)) count++;
  return count;
}

function rankOf(world, body, key) {
  if (forkKeys.has(key)) return world.rules >= SHAFT_FORK_RULES ? forkRank(body, key) : 0;
  if (segmentKeys.has(key)) return world.rules >= SEGMENT_RULES ? segmentRank(body, key) : 0;
  if (key !== 'pastLifespan') return armRank(body, key);
  return world.rules >= RENEWAL_RULES ? pastLifespan(body) : 0;
}

// Rank by fork depth, surviving old cells, arm pose or connected spine length, breaking
// ties by ID. Other filters keep the ID cycle. Retain no candidate array.
// Hold the current match until the user advances or it stops qualifying.
export function observeLife(world, filter = 'all', region = null, current = null, advance = false, also = 'all') {
  // Apply the cheaper filters before reading a recorded mesh. Either
  // selector can request pose ranking. No second population scan.
  const priority = k => forkKeys.has(k) ? 5 : k === 'pastLifespan' ? 4 : k === 'thornArms' || segmentKeys.has(k) ? 3 : k === 'matchingArms' ? 2 :
    k === 'mirroredArms' || k === 'radialArms' ? 1 : 0;
  if (priority(also) > priority(filter)) [filter, also] = [also, filter];
  const ranked = priority(filter) > 0;
  const requirePose = priority(also) > 0 && also !== filter;
  const mask = (arrivalMask.get(filter) ?? 0) | (arrivalMask.get(also) ?? 0);
  const primary = !ranked && filter !== 'all' && !arrivalMask.has(filter);
  const extra = !requirePose && also !== 'all' && also !== filter && !arrivalMask.has(also);
  let compared, decision, bites, lodged, commands, clasps, fields, shared;
  const severs = filter==='linkSever' || also==='linkSever' ? recentSevers(world) ?? new Map() : undefined;
  const adaptive = world.controller === 'adaptive';
  const check = (b, flags, key, modulation) => {
    if (key === 'activeSpine') return world.rules >= FLEXION_RULES && (b.activeSpine ?? activeFlexion(b));
    if (key === 'oppositeTouch') return world.rules >= TOUCH_RULES && (b.oppositeTouch ?? oppositeMotors(b));
    if (key === 'extraRenewal') return world.rules >= LOCAL_RENEWAL_RULES &&
      (b.extraRenewal ?? (b.energyCostFromRenewal > 0 && b.massPoints.some(p=>extraRenewal(b,p))));
    if (key === 'adaptiveBrain') return adaptive && !!(modulation & ACTIVE);
    if (key === 'adaptiveRhythm') return adaptive && !(modulation & ACTIVE);
    if (key === 'adaptiveNoNeurons') return adaptive && !!(modulation & NO_NEURONS);
    if (key === 'adaptiveInherited') return adaptive && !!(modulation & RECEIVED);
    if (key === 'adaptiveLearned') return adaptive && !!(modulation & UPDATED);
    if (key === 'lodgedMeal') {
      if (!lodged) {
        const flow = world.biteFlow ?? (!world.buffers && snapshotBiteFlow(world));
        lodged = new Set();
        for (const row of flow?.rows ?? []) if (row.embeddedGain > 0) lodged.add(row.a);
      }
      return lodged.has(b.id);
    }
    if (key === 'biteCommands') return (commands ??= bestBiteCommands(
      world.biteFlow ?? (!world.buffers && snapshotBiteFlow(world)),world.rules,world.tick)).has(b.id);
    if (key === 'biteInputs') return (bites ??= pairedBiteInputs(world)).has(b.id);
    if (key === 'waitingPolicy') return b.waitingPolicy ?? !!b.latePolicy;
    if (key === 'lateController') return b.brain?.brainNode?.neuronData?.latePolicyAge !== undefined;
    if (key === 'mountedStroke') return !!mountedKey(world,b);
    if (key === 'growthReturn') return world.rules >= RETURN_RULES &&
      (b.growthReturn ?? returnIndex(b.growthGenome?.growthProgram) >= 0);
    if (key === 'sharedSupport') return world.rules >= CLOSING_REACH_RULES &&
      (shared??=sharedSupports(world)).has(b.id);
    if (key === 'tipSupport') return world.rules >= CLOSING_REACH_RULES &&
      (world.buffers ? !!b.tipEdges : b.springs.some(s => tipSpring(b,s,world.bodyScale)));
    if (key === 'inheritedSequence' || key === 'livingStages') return world.rules >= SEQUENCE_RULES &&
      (b.sequenceActivity ?? sequenceActivity(b)) >= (key === 'livingStages' ? 2 : 1);
    if (key === 'advancedBud') return world.rules >= INDEPENDENT_BUD_RULES &&
      (b.advancedBud ?? b.massPoints.some(p => !p.detached && p.deferredRole !== undefined));
    if (key === 'deepWater') return inDeepWater(world, b);
    if (key === 'spacingNear') return spacingActivity(world,b) > 0;
    if (key === 'spacingFar') return spacingActivity(world,b) < 0;
    if (key === 'spacingLike') return Math.abs(spacingActivity(world,b)) === 1;
    if (key === 'spacingUnlike') return Math.abs(spacingActivity(world,b)) === 2;
    if (appetiteKeys.has(key)) return appetiteActivity(world,b) & appetiteKeys.get(key);
    if (habitatKeys.has(key)) return habitatActivity(world,b) & habitatKeys.get(key);
    if (key === 'hasFoot' || key === 'footPush') {
      if (!supportsFeet(world)) return false;
      const n = b.cellCount ?? b.massPoints.length;
      for (let i = 0; i < n; i++) {
        if (!b.source && b.massPoints[i].detached) continue;
        if (key === 'hasFoot' ? pointRole(b,i) === NodeType.FOOT : footPush(b,i) > 0) return true;
      }
      return false;
    }
    if (key === 'grainCaught' || key === 'grainMissed')
      return world.rules >= CHANGE_RULES && (b[key] ?? encounterOutcome(world,b) === (key === 'grainCaught' ? 'caught' : 'missed'));
    if (key === 'mouthOutlook') return world.rules >= OUTLOOK_RULES && (b.mouthOutlook ?? completedOutlook(b));
    if (key === 'mouthForecast') return world.rules >= FRINGE_RULES && (b.mouthForecast ?? changedForecast(b));
    if (key === 'mealLesson') return world.rules >= CHANGE_RULES && (b.mealLesson ?? hasMealLesson(world,b));
    if (key === 'imageChange' || key === 'poseChange' || key === 'slipChange') {
      if (key === 'slipChange' && !(world.rules >= RETINAL_RULES)) return false;
      if (!(world.rules >= MAP_HISTORY_RULES)) return false;
      if (b[key] !== undefined) return b[key];
      // Direct worlds may have both selectors active. Reuse only for
      // this animal during this scan, never across ticks or seeks.
      if (compared !== b) {
        compared = b;
        decision = mapDecisions(b);
      }
      return decision?.[key === 'imageChange' ? 'image' : key === 'slipChange' ? 'slip' : 'pose']?.shift >= MAP_CHANGE_MIN;
    }
    if (key === 'bearingShift') return world.rules >= RECEPTOR_RULES && (b.bearingShift ?? hasBearingShift(world, b));
    if (key === 'pressureShift') return world.rules >= BEARING_RULES && (b.pressureShift ?? hasPressureShift(world,b));
    if (key === 'uptakeShift') return world.rules >= UPTAKE_RULES && (b.uptakeShift ?? hasUptakeShift(world, b));
    if (key === 'seenMeal') return world.rules >= RECEPTOR_RULES && (b.seenMeal ?? hasSeenMeal(world, b));
    if (key === 'dimSight') return world.rules >= RECEPTOR_RULES && (b.seesDim ?? b.massPoints?.some(dimDetection));
    if (key === 'fouled' || key.startsWith('filter')) return filterMatch(world, b, key);
    if (tipKeys.has(key)) return tipMatch(world,b,key);
    if (claspKeys.has(key)) return claspMatch(world,b,key,clasps ??= claspIndex(world));
    if (fieldKeys.has(key)) return ((fields??={})[key]??=fieldIndex(world,key)).has(b.id);
    if (affinityKeys.has(key)) return affinityMatch(world,b,key);
    if (key === 'mouthOnly' || key === 'fangOnly' || key === 'mouthAndFang')
      return feedingAnatomy(world,b) === key;
    if (linkKeys.has(key)) return linkMatch(world,b,key,severs);
    if (defenseKeys.has(key)) return defenseMatch(world,b,key);
    if (key === 'dyeLoss' || key === 'dyeSignal')
      return world.rules >= DYE_CHEMISTRY_RULES && !!((b.dyeFlags ?? chemistryFlags(b)) & (key === 'dyeLoss' ? 1 : 2));
    if (key === 'mixedEyes') return world.rules >= EYE_RESPONSE_RULES && (b.mixedEyes ?? hasMixedEyes(b));
    if (key === 'splitSight') return world.rules >= DIRECTIONAL_RULES && (b.splitSight ?? hasSplitSight(b, world.width, world.height));
    return matched(b, flags, key, world.tick, world.living, world.regions, world.founders);
  };
  const pivot = ranked && current != null
    ? world.living ? world.living.get(current) : world.population.find(b => b.id === current)
    : null;
  const target = pivot ? rankOf(world, pivot, filter) : 0;
  let firstRank = 0, nextRank = 0;
  let activeBrains = 0,
    learners = 0,
    grips = 0,
    transmitted = 0,
    count = 0,
    first = null,
    next = null,
    latest = null;
  for (const b of world.population) {
    const flags = b.activityFlags ?? activityFlags(b);
    let modulation;
    if (adaptive) {
      modulation = b.modulationFlags ?? modulationFlags(b);
      if (modulation & ACTIVE) activeBrains++;
      if (modulation & UPDATED) learners++;
      if (modulation & RECEIVED) transmitted++;
    } else {
      const nd = b.brain?.brainNode?.neuronData;
      if (nd?.learningUpdates) learners++;
      if (received(nd, flags)) transmitted++;
    }
    if (b.reefGrips) grips++;
    if (region != null && b.observation.regionId !== region) continue;
    if (mask && (arrivalOf(world, b) & mask) !== mask) continue;
    if (extra && !check(b, flags, also, modulation)) continue;
    const rank = ranked ? (b === pivot ? target : rankOf(world, b, filter)) : 0;
    if (ranked ? !rank : primary && !check(b, flags, filter, modulation)) continue;
    if (requirePose && !rankOf(world, b, also)) continue;
    count++;
    if (!first || rank > firstRank || (rank === firstRank && b.id < first.id)) {
      first = b;
      firstRank = rank;
    }
    if (!latest || b.generation > latest.generation) latest = b;
    const follows = rank < target || (rank === target && (b.id > current || (!advance && b.id === current)));
    if (current != null && follows && (!next || rank > nextRank || (rank === nextRank && b.id < next.id))) {
      next = b;
      nextRank = rank;
    }
  }
  return { learners, activeBrains, grips, transmitted, count, body: current == null && !ranked ? latest : (next ?? first) };
}
