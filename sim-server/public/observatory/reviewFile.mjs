import { validFeatures } from './worldFeatures.mjs';
import { validLinkPlane } from './linkPacket.mjs';
import { checkForkDetail } from './shaftForkView.mjs';
import { checkFootDetail } from './displayGeometry.mjs';
import { checkWearDetail } from './renewalView.mjs';
import { checkFlexionDetail } from './flexionView.mjs';
import { checkGrowthVisits } from './growthRoute.mjs';
import { checkMountDetail } from './mountView.mjs';
import { checkPollenDetail } from './pollenReception.mjs';
import { checkRates } from './siteRates.mjs';
import { checkTipDetail } from './tipSupportView.mjs';
import { validParentSurfaces } from './surfaceTrace.mjs';
import { usesRhythm } from './adaptiveView.mjs';
import { MEAL_HISTORY_RULES, matchedMeals, validMeals } from './firstMeals.mjs';
import { OPENING_RULES, validOpening, validMobilization, dimOpening, deepOpening } from './seedOpening.mjs';
import { validJourney } from './seedJourney.mjs';
import { PATH_RULES, validPathData } from './lifePath.mjs';
import { FRAME_RULES } from '../full-sim/js/engine/embryonicStroke.mjs';
import { SURFACE_RULES } from '../full-sim/js/classes/surfaceGenes.mjs';
import { BEARING_RULES } from '../full-sim/js/classes/pressureBearing.mjs';
import { RECEPTOR_RULES } from '../full-sim/js/classes/receptorGenes.mjs';
import { validFoodMotion } from './foodMotion.mjs';
import { validRingRows } from './shellPacket.mjs';
import { PERIODIC_RULES } from '../full-sim/js/engine/topology.mjs';
import { SEED_TRAVEL_RULES } from './seedTravel.mjs';
import { validBasinCohorts } from './lifeCohorts.mjs';
import { validPassages } from './passages.mjs';
import { validRelief } from './seabedPanel.mjs';
import { TERRAIN_RULES } from './terrainEpoch.mjs';
import { mapTag } from './reviewMaps.mjs';
import { expand } from './reviewInflate.mjs';
import { inspectorAt } from './reviewTrail.mjs';
import { validBites } from './biteHistory.mjs';
import { attachTissue, tissueField } from './recordedTissue.mjs';
import { dimensions, hasShelves, MAX_HEADLESS_SCALE, validBodyScale, EYE_SPAWN_RULES, validEyeSetting } from './dimensions.mjs';
import { attachFeeding, activityBytes, geometryBytes, recordedLineage, recordedParents, unpackRecording, validBiteFlow, validClaspDetail, validCoatDetail, validDyePlane, validFloorPacket, validRegionalReport, validEpochData, validateReviewGeometry } from './viewPacket.mjs';

// A review is a sequence of display frames, never a physics checkpoint.
// Each frame has independent gzip members for its description, two typed
// buffers and consecutive groups of organism inspectors in population order.
// A small directory followed by its u32le byte count and magic closes the file.
export const reviewMagic = 'NGVIEW01';
export const groupSize = 64;
export const reviewLimits = Object.freeze({
  directory: 32 * 1024 ** 2,
  description: 32 * 1024 ** 2,
  // Two RGBA8 planes and Uint16 region IDs. The reader also checks the
  // exact byte count against the scale of each sample before inflation.
  maps: 10 * dimensions(MAX_HEADLESS_SCALE).fieldSize ** 2,
  geometry: 512 * 1024 ** 2,
  group: 16 * 1024 ** 2,
});

export function identity(meta, fluid) {
  return [
    meta.seed,
    meta.habitat,
    meta.rules,
    meta.scale,
    ...(meta.bodyScale === .5 ? ['bodyScale', meta.bodyScale] : []),
    ...(meta.rules >= EYE_SPAWN_RULES ? ['spawnEyes', meta.spawnEyes] : []),
    ...(meta.fieldOrgans === false ? ['fieldOrgans',false] : []),
    ...(meta.dyes === false ? ['dyes',false] : []),
    ...(meta.planKinds ? ['plans',meta.planKinds.join(',')] : []),
    meta.width,
    meta.height,
    fluid.size,
    fluid.backend,
    ...(usesRhythm(meta.controller) ? [meta.controller] : []),
    ...(meta.epochOrigin !== undefined ? [meta.epochOrigin] : []),
    ...(meta.regionalStart !== undefined ? ['regional', meta.regionalStart] : []),
  ];
}

function check(ok) {
  if (!ok) throw new Error('Invalid or incomplete Neurogenesis recording.');
}
const decoder = new TextDecoder('utf-8', { fatal: true });
const natural = (x) => Number.isSafeInteger(x) && x >= 0;
function parse(data) {
  // Labels ultimately enter the same panels as live observations. Accept
  // plain values only and never merge arbitrary method or prototype keys.
  return JSON.parse(decoder.decode(data), (key, v) => {
    check(!/[<>"\x00]/.test(key));
    check(key !== '__proto__' && key !== 'constructor' && key !== 'prototype');
    if (typeof v === 'string') check(!/[<>"\x00]/.test(v));
    if (typeof v === 'number') check(Number.isFinite(v));
    return v;
  });
}

const metaKeys = new Set([
  'motorVectors',
  'motorStep',
  'eyeBearings',
  'frameSites',
  'ancestryTick',
  'width',
  'height',
  'scale',
  'bodyScale',
  'spawnEyes', 'dyes', 'fieldOrgans', 'planKinds',
  'area',
  'seed',
  'habitat',
  'controller',
  'rules',
  'epochOrigin',
  'epochCensus',
  'regionalStart',
  'founders',
  'fieldSize',
  'tick',
  'paintVersion',
  'births',
  'admissions',
  'deaths',
  'maxGeneration',
  'changed',
  'history',
  'events',
  'ripples',
  'divergence',
  'rangePairs',
]);
function validate(packet, frame) {
  const { meta, fluid, counts: c, areas } = packet;
  check(Object.keys(meta).every((k) => metaKeys.has(k)));
  check(validEpochData(meta) && validRegionalReport(packet) && validFloorPacket(packet));
  if (meta.controller !== undefined) check(usesRhythm(meta.controller) && meta.rules >= 147);
  if (meta.bodyScale !== undefined) check(validBodyScale(meta.bodyScale, meta.rules));
  check(validEyeSetting(meta.spawnEyes,meta.rules) && validFeatures(meta));
  check(natural(meta.seed) && natural(meta.rules) && natural(meta.scale));
  if (meta.frameSites !== undefined) check(meta.rules >= FRAME_RULES && meta.frameSites === true);
  if (packet.bites !== undefined) check(meta.rules >= 45 && validBites(packet.bites, meta.tick));
  if (packet.biteFlow !== undefined) check(validBiteFlow(packet.biteFlow, meta));
  if (packet.biteCommands !== undefined) check(packet.biteInputs === true && packet.biteCommands === true);
  if (packet.biteInputs !== undefined) check(meta.rules >= BEARING_RULES && packet.biteInputs === true);
  const d = dimensions(meta.scale, meta.rules, meta.habitat);
  if (packet.stock !== undefined) {
    const s = packet.stock;
    check(meta.rules >= SEED_TRAVEL_RULES && natural(s?.afloat) && natural(s.resting) &&
      s.afloat + s.resting <= c.motes && Number.isFinite(s.oldest) && s.oldest >= 0);
  }
  if (meta.rules >= 97 || packet.cohorts !== undefined)
    check(meta.rules >= 97 && validBasinCohorts(packet.cohorts, meta.tick, meta.births));
  if (packet.passages !== undefined)
    check(meta.rules >= 78 && hasShelves(meta.habitat) && validPassages(packet.passages, meta.tick, packet.stats));
  if (packet.relief !== undefined) check(meta.rules >= TERRAIN_RULES && hasShelves(meta.habitat) && validRelief(packet.relief, d.fieldSize));
  check(
    meta.tick === frame.tick &&
      meta.width === d.width &&
      meta.height === d.height &&
      meta.area === d.area &&
      meta.fieldSize === d.fieldSize &&
      c.cells === d.fieldSize ** 2 &&
      fluid.size === d.fieldSize &&
      fluid.scaleX > 0 &&
      fluid.scaleY > 0 &&
      ['CPU', 'WebGPU'].includes(fluid.backend) &&
      ['basin', 'archipelago', 'tidelands', 'twilight', 'rapids'].includes(meta.habitat) &&
      (meta.rules < 77 || meta.founders === d.founders),
  );
  for (const k of ['bodies', 'points', 'springs', 'rocks', 'motes', 'particles', 'activities'])
    check(natural(c[k]));
  check([c.ancestry, c.ranges].every((n) => n === undefined || n === c.bodies));
  check(c.surface === undefined || (meta.rules >= SURFACE_RULES && c.surface === c.points));
  check(validRingRows(packet));
  check(validFoodMotion(c, meta.rules));
  check(validDyePlane(c, meta.rules));
  check(validLinkPlane(c, meta.rules));
  check(c.activities >= c.bodies && c.activities <= activityBytes(c.bodies, Math.max(meta.rules, 41)));
  // A partial food-history plane could make the same observation available
  // for some animals but silently missing for others.
  if (meta.rules >= RECEPTOR_RULES && c.bodies)
    check((c.activities - c.bodies) % Math.ceil(c.bodies / 8) === 0);
  check(
    Array.isArray(packet.mixes) &&
      Array.isArray(areas) &&
      areas.length > 0 &&
      Array.isArray(packet.deaths) &&
      Array.isArray(meta.history) &&
      Array.isArray(meta.events) &&
      Array.isArray(meta.ripples) &&
      !packet.detail,
  );
  check(
    areas.every((a, i) => a.id === i && typeof a.name === 'string') &&
      (meta.rangePairs == null ||
        (Array.isArray(meta.rangePairs) &&
          meta.rangePairs.every((pair) => Array.isArray(pair) && pair.length === 2 && pair.every(natural)))),
  );
  check(
    frame.parts.length === 3 + Math.ceil(c.bodies / groupSize) &&
      (frame.parts[1].raw === c.cells * 10 || frame.parts[1].raw === c.cells * 10 + mapTag.length) &&
      frame.parts[2].raw === geometryBytes(c),
  );
}

// Read the trailing directory once. Never retain a decompressed frame in
// the file reader. Selecting an animal fetches just its group of inspectors.
async function directory(file) {
  const end = file.size - 4 - reviewMagic.length;
  check(end > 0);
  const trailer = await file.slice(end).arrayBuffer();
  check(decoder.decode(new Uint8Array(trailer, 4)) === reviewMagic);
  const length = new DataView(trailer).getUint32(0, true);
  check(length > 0 && length <= reviewLimits.directory && length < end);
  const start = end - length;
  const rows = JSON.parse(decoder.decode(await file.slice(start, end).arrayBuffer()));
  check(Array.isArray(rows) && rows.length > 0);
  let offset = 0,
    previous = -1;
  const limits = [reviewLimits.description, reviewLimits.maps, reviewLimits.geometry];
  const frames = rows.map((row) => {
    check(
      Array.isArray(row) && row.length >= 7 && row.length % 2 === 1 && natural(row[0]) && row[0] > previous,
    );
    previous = row[0];
    const parts = [];
    for (let i = 1; i < row.length; i += 2) {
      const length = row[i],
        raw = row[i + 1],
        cap = limits[parts.length] ?? reviewLimits.group;
      check(natural(length) && length > 0 && length <= cap + 1024 ** 2 && natural(raw));
      // A tagged map has four additional bytes, and no extra cells.
      const filtered = parts.length === 1 && raw % 10 === mapTag.length;
      check(raw <= cap + (filtered ? mapTag.length : 0));
      parts.push({ offset, length, raw, filtered });
      offset += length;
      check(offset <= start);
    }
    return { file, tick: row[0], parts };
  });
  check(offset === start);
  return frames;
}

export function openReview(file) {
  return openRecordings([file]);
}

// A headless run may span multiple independently published files. Read
// their compact directories in any selection order. Keep one identity
// check for the entire sequence, including lazy seeks into a later file.
export async function openRecordings(files) {
  const segments = [];
  for (const file of files) segments.push(await directory(file));
  check(segments.length);
  segments.sort((a, b) => a[0].tick - b[0].tick);
  for (let i = 1; i < segments.length; i++) {
    if (segments[i][0].tick <= segments[i - 1].at(-1).tick)
      throw new Error('Recordings overlap. Select one sequence of files from the same run.');
  }
  const frames = segments.flat();
  const islandCache = {};
  let signature, period;
  async function describe(index, signal) {
    check(natural(index));
    const entry = frames[index];
    check(entry);
    const { file } = entry;
    const member = (i) => expand(file, entry.parts[i], signal);
    const packet = parse(await member(0));
    validate(packet, entry);
    const key = JSON.stringify(identity(packet.meta, packet.fluid));
    check(signature === undefined || signature === key);
    return { entry, file, member, packet, key };
  }
  function accept(key, meta) {
    // Other reads can finish while we inflate. Only the first complete
    // successful read may establish the identity for the sequence.
    check(signature === undefined || signature === key);
    if (!signature && meta.rules >= PERIODIC_RULES) {
      period = Object.freeze({ width: meta.width, height: meta.height });
    }
    signature = key;
  }
  return {
    ticks: frames.map((f) => f.tick),
    // Established by the first validated read. No extra frame inflation.
    get period() { return period; },
    async lineage(index, signal) {
      const { member, packet, key } = await describe(index, signal);
      const get = recordedLineage(await member(2), packet);
      accept(key, packet.meta);
      return get;
    },
    async parents(index, signal, feeding = false) {
      const { member, packet, key } = await describe(index, signal);
      const buffer = await member(2);
      const rows = recordedParents(buffer, packet.counts, packet.areas.length);
      if (feeding) attachFeeding(rows, buffer, packet);
      // Optional on either version. Never interpret a missing V2 receipt
      // as evidence that a new-rule cross inherited every role intact.
      const field = tissueField(packet.meta.rules);
      check((field === 'tissueV2' ? packet.tissueV1 : packet.tissueV2) === undefined);
      const s = packet[field];
      if (s !== undefined) {
        check(packet.meta.rules >= 24 && typeof s === 'string' && s.length % 4 === 0);
        const bytes = Uint8Array.fromBase64
          ? Uint8Array.fromBase64(s, { lastChunkHandling: 'strict' })
          : Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
        attachTissue(rows, bytes, packet.meta.rules);
      }
      accept(key, packet.meta);
      return rows;
    },
    async frame(index, signal) {
      const { entry, file, member, packet, key } = await describe(index, signal);
      packet.buffers = await Promise.all([member(1), member(2)]);
      validateReviewGeometry(packet);
      const labels = new Uint16Array(packet.buffers[0], packet.counts.cells * 8);
      for (let i = 0; i < labels.length; i++) check(labels[i] < packet.areas.length);
      // A fresh view isolates failures and keeps stale observations from
      // leaking into a different frame when the user seeks backwards.
      const view = unpackRecording(packet, islandCache);
      view.hasPositionSources = tissueField(view.rules) === 'tissueV2' && packet.tissueV2 !== undefined;
      if (packet.relief) {
        const encoded = new Uint8ClampedArray(1);
        for (const spot of packet.relief) if (spot) {
          encoded[0] = spot[2] * 255;
          check(encoded[0] === view.textures.chemistry[spot[0] * 4 + 3]);
        }
      }
      const positions = new Map();
      for (let i = 0; i < view.population.length; i++) positions.set(view.population[i].id, i);
      check(positions.size === view.population.length);
      accept(key, packet.meta);
      return {
        view,
        async detail(id, signal) {
          const i = positions.get(id);
          if (i === undefined) return null;
          const block = entry.parts[3 + Math.floor(i / groupSize)];
          const group = parse(await expand(file, block, signal));
          const slot = i % groupSize;
          const data = inspectorAt(group, slot, Math.min(groupSize, positions.size - (i - slot)), view.rules);
          check(
            data?.id === id &&
              data.observation &&
              Array.isArray(data.observation.ancestors) &&
              data.development,
          );
          const animal = view.living.get(id);
          checkFootDetail(view, animal, data.development);
          checkForkDetail(view, animal, data.development);
          check(validClaspDetail(view.rules,animal,data.development.claspSites));
          check(validCoatDetail(view.rules,animal,data.development.surface));
          check(validParentSurfaces(view,animal,data.development));
          checkTipDetail(view,animal,data.development.sites);
          checkMountDetail(view,animal,data.development.sites);
          checkRates(view, animal, data.development);
          checkPollenDetail(view, animal, data.development);
          checkGrowthVisits(view, animal, data.development);
          checkWearDetail(view, animal, data.development);
          checkFlexionDetail(view, animal, data.development.flexion);
          const { path, experience, seed } = data.development;
          const { opening, journey, seedBite } = data.observation;
          const meals = data.development.firstMeals;
          check(validMeals(meals,view.rules,view.tick,animal.absoluteAgeTicks,
            animal.parentBodyId,animal.pollenParentId,true,path));
          if (view.rules >= MEAL_HISTORY_RULES)
            check(animal.familyMeals === matchedMeals(meals) && animal.offshoreMeals ===
              (meals.own.depth >= .82 && meals.own.totals.length > 0));
          check(validMobilization(seed,view.rules));
          if (view.rules >= OPENING_RULES) {
            const b = view.living.get(id);
            if (journey !== undefined) check(b.pollenParentId != null && validJourney(journey,view.tick) &&
              journey[12] === view.tick-experience?.age && validOpening(opening,seed) &&
              path?.energy?.[0] === opening.before-opening.paid &&
              (!seedBite || seedBite.remaining === opening.before));
            else check(opening === undefined);
            check(b.dimSprout === dimOpening(opening) && b.deepSprout === deepOpening(opening) &&
              b.reserveSprout === (opening?.paid > 0));
          } else check(opening === undefined);
          if (view.rules >= PATH_RULES) {
            check(experience && experience.age <= view.tick &&
              validPathData(path, view, experience.age, experience.first));
          } else check(path === undefined);
          return data;
        },
      };
    },
  };
}
