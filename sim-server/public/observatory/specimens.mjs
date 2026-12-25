import { JAW_RULES, HELD_JAW_RULES, JAW_FIELDS, validJawGenes, validBend, sameJawGenes } from '../full-sim/js/classes/jawGenes.mjs';
import { INDEPENDENT_BUD_RULES } from '../full-sim/js/engine/maturation.mjs';
import { bodyCellLimit } from './dimensions.mjs';
import { FANG_MECHANICS_RULES } from '../full-sim/js/engine/fangMechanics.mjs';
import { OPENING_RULES, validMobilization, validOpening } from './seedOpening.mjs';
import { TOUCH_RULES } from '../full-sim/js/classes/touchResponse.mjs';
import { EMBEDDING_RULES, validEmbedding } from '../full-sim/js/engine/embedding.mjs';
import { RESERVOIR_RULES, validReservoir } from '../full-sim/js/engine/reservoir.mjs';
import { NECTAR_RULES, validNectar } from '../full-sim/js/engine/nectar.mjs';
import { FRACTURE_RULES } from '../full-sim/js/engine/fracture.mjs';
import { validRegeneration } from '../full-sim/js/engine/regeneration.mjs';
import { RENEWAL_RULES, LOCAL_RENEWAL_RULES, validRenewal } from '../full-sim/js/classes/renewal.mjs';
import { FRINGE_RULES } from '../full-sim/js/classes/mouthFringe.mjs';
import { FILTER_RULES, usesFilterWeb, validFilterWeb, validFouling, validMucus } from '../full-sim/js/classes/filterGenes.mjs';
import { validFangBias, validWeaponGenes } from '../full-sim/js/classes/weaponGenes.mjs';
import { FANG_BIAS_RULES } from '../full-sim/js/classes/fangControl.mjs';
import { MOTOR_GAIN_FIELDS, MOTOR_GAIN_RULES, validMotorGains, sameMotorGains } from '../full-sim/js/classes/motorGains.mjs';
import { KIN_RULES } from '../full-sim/js/classes/kinGene.mjs';
import { CLASP_RULES, CLASP_FIELDS, validClaspGenes, sameClaspGenes } from '../full-sim/js/classes/claspGenes.mjs';
import { RESPONSE_RULES, RESPONSE_FIELDS, validResponse, sameResponse } from '../full-sim/js/classes/membraneResponse.mjs';
import { VENOM_RULES, VENOM_FIELDS, WEAPON_FIELDS, sameWeaponGenes, validVenomPoint } from '../full-sim/js/classes/thornVenom.mjs';
import { DEFENSE_RULES, FANG_GENES, FANG_POINT_FIELDS, validFangGenes, validFangPoint } from '../full-sim/js/classes/fangDefense.mjs';
import { CHANGE_RULES } from '../full-sim/js/classes/traceAdaptation.mjs';
import { POLARITY_RULES, TRACE_RULES } from '../full-sim/js/classes/foodScent.mjs';
import { validProvisions } from '../full-sim/js/classes/provisions.mjs';
import { validReceptorPlan, validEyeState } from '../full-sim/js/classes/receptorGenes.mjs';
import { RECYCLING_RULES, reclaimCapacity, EXCHANGE_RULES, validExchange } from '../full-sim/js/classes/recycling.mjs';
import { UPTAKE_RULES, feeder } from '../full-sim/js/classes/uptake.mjs';
import { validPressure } from '../full-sim/js/classes/pressureBearing.mjs';
import { validMembrane } from '../full-sim/js/classes/membrane.mjs';
import { validForecast } from '../full-sim/js/classes/energyForecast.mjs';
import { ANTICIPATION_RULES } from '../full-sim/js/classes/expectation.mjs';
import { AFFINITY_RULES, validAffinity } from '../full-sim/js/classes/dyeAffinity.mjs';
import { LOCAL_COAT_RULES, validCoatTarget, validSurfacePlan, validShell } from '../full-sim/js/classes/surfaceGenes.mjs';
import { CIRCULATION_RULES } from '../full-sim/js/engine/circulation.mjs';
import { validAxis, validRestAxis } from '../full-sim/js/classes/materialAxis.mjs';
import { LINK_RULES, MOUTH_LINK_RULES, LINK_FIELDS, LINK_FIELDS_183, validLinkGenes } from '../full-sim/js/engine/linkGenes.mjs';
import { validFrame } from '../full-sim/js/engine/embryonicStroke.mjs';
import {
  MAX_BYTES, MAX_SLOTS, MAX_DEPTH, check, smallInteger,
  NIL, UNDEF, FALSE, TRUE, NUMBER, TEXT, REF, LIST, NUMBERS, SET, MAP,
  VECTOR, SCHEMA, RECORD, WORLD, PATCH, INTEGER,
} from './specimenFormat.mjs';
import { sharedRow, labelSize, storeDormant } from './dormant-frame.mjs';
import { compactGrowth, writePackedPairs } from '../full-sim/js/classes/growthPairs.mjs';
import { validBrace } from '../full-sim/js/engine/braces.mjs';
import { validFlexion } from '../full-sim/js/engine/flexion.mjs';
import { validBends } from '../full-sim/js/engine/bending.mjs';
import { restoreTemporal, validAdmission, checkedTemporalGene } from '../full-sim/js/classes/temporal.mjs';
import { LATCH_RULES, validGripHistory } from '../full-sim/js/classes/gripLatch.mjs';
import { validNeuralSupply } from '../full-sim/js/classes/neuralPower.mjs';
import { validCommands, validCommandColumns } from '../full-sim/js/classes/commandFeedback.mjs';
import { FANG_CONTROL_RULES } from '../full-sim/js/classes/fangControl.mjs';
import { DEPTH_DRIVE_RULES } from '../full-sim/js/classes/motionGene.mjs';
import { MOTOR_DEPTH_LABEL } from '../full-sim/js/classes/organSenses.mjs';
import { LATE_POLICY_RULES, policySize, temporalSuffix } from '../full-sim/js/classes/policySnapshot.mjs';
import { paired } from '../full-sim/js/classes/deferredPolicy.mjs';
import { bodyPrefix, reserveBody, bodyFields, prepareHeader } from '../full-sim/js/classes/bodySlots.mjs';
import { validCredit } from '../full-sim/js/classes/eligibility.mjs';
import { Vec2 } from '../full-sim/js/utils.js';
import { SoftBody } from '../full-sim/js/classes/SoftBody.js';
import { Brain } from '../full-sim/js/classes/Brain.js';
import { packedPolicyEnabled, PolicyRow } from '../full-sim/js/classes/neuralInheritance.mjs';
import { MassPoint, pointFields, readPointFields } from '../full-sim/js/classes/MassPoint.js';
import { Spring, assignBudMuscle, springFields } from '../full-sim/js/classes/Spring.js';
import { closingSiteForTip, CLOSING_REACH_RULES, validClosingLength } from '../full-sim/js/engine/closingReach.mjs';
import { validPointProof } from '../full-sim/js/engine/materialIdentity.mjs';
import { Particle } from '../full-sim/js/classes/Particle.js';
import { SEED_SIGHT_RULES } from '../full-sim/js/classes/seedPigment.mjs';
import { EyeTargetType, NodeType } from '../full-sim/js/classes/constants.js';
import { FOOT_RULES } from '../full-sim/js/engine/land.mjs';
import { Founder } from './founders.mjs';

export { dormantFrame } from './dormant-frame.mjs';

// Independent little-endian frames. Each owns its reference table and record
// schemas, so streaming an ocean never retains earlier specimens. Type numbers
// are part of the format. No input string is resolved to a constructor.
const BODY = 1,
  PARTICLES = 2,
  VERSION = 1;
const linkMarks = ['frayAt', 'cutAt', 'cutTick', 'stingAt', 'stingTick'];
const linkState = [...linkMarks, 'coat', 'venomStock', 'fray'];
const fraction = (v, cap = 1) => Number.isFinite(v) && v >= 0 && v <= cap;
const validMark = (at, tick) => (at === undefined && tick === undefined) ||
  (fraction(at) && Number.isSafeInteger(tick) && tick >= 0);

const prototypes = [
  Object.prototype,
  null,
  SoftBody.prototype,
  Founder.prototype,
  MassPoint.prototype,
  Spring.prototype,
  Brain.prototype,
  Particle.prototype,
];
const worldKeys = new Set(['nutrientField', 'lightField', 'spatialGrid', 'particles']);

// A bare prefix must not exempt a born cell from comparison with its
// inherited site. Check the original build, even if its anchors have died.
function postnatalOrigin(body, point) {
  const id = point?.policyOrigin;
  if (typeof id !== 'string' || id.length > 216 || !(body.growthEventsCompleted > 0) || !validPointProof(point))
    return false;
  const local = /^grown\/(0|[1-9]\d*)\/(0|[1-9]\d*)$/.exec(id);
  // A birth index may exceed today's point count after shedding.
  if (local) return Number.isSafeInteger(+local[1]) && +local[1] <= body.absoluteAgeTicks &&
    Number.isSafeInteger(+local[2]) && +local[2] < body.blueprintPoints.length + body.growthNodesAdded;

  const site = /^dev\/(site-\d+-\d+)\/(0|[1-9]\d*)\/(0|[1-9]\d*)\/[01]\/(?:tip|brace)\/(?:-?1|0)\//.exec(id);
  const uses = body.growthProgramState?.siteUses;
  if (!site || !(uses instanceof Map) || !Number.isSafeInteger(uses.get(site[1])) ||
      !(+site[2] < uses.get(site[1])) || !Number.isSafeInteger(+site[3])) return false;

  // The first proof record describes this cell. Its two length-prefixed
  // references may themselves contain addresses with many nested slashes.
  const record = point.materialProof?.split('|', 1)[0] ?? id;
  let offset = site[0].length;
  for (let i = 0; i < 2; i++) {
    if (i && record[offset++] !== '/') return false;
    const end = record.indexOf('_', offset);
    if (end < 0 || !/^[1-9]\d{0,2}$/.test(record.slice(offset, end))) return false;
    offset = end + 1 + Number(record.slice(offset, end));
    if (!/^(?:locus|dev)\/.+\.\d+$/.test(record.slice(end + 1, offset))) return false;
  }
  return offset === record.length;
}

const encoder = new TextEncoder(),
  decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
function safeKey(key, proto) {
  return (
    key !== '__proto__' &&
    key !== 'prototype' &&
    key !== 'constructor' &&
    !key.includes('\0') &&
    !(proto && key in proto)
  );
}

function external(proto, key) {
  if (proto === Particle.prototype) return key === 'fluidField';
  return (proto === SoftBody.prototype || proto === Founder.prototype) && worldKeys.has(key);
}

// The public encoders return owned bytes. A nested encode borrows separate
// scratch space. The block writer below has a private buffer per stream.
const independent = {};
const nonNumeric = value => typeof value !== 'number';

// Across specimens keep only bounded, immutable field layouts and their
// schema header bytes. A frame assigns its own schema IDs in encounter order,
// so cache eviction (or a nested encode) can never change the wire format.
const headers = new Map();
let cachedBytes = 0;
function sameKeys(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
function remember(slot, fields, prefix) {
  if (cachedBytes + prefix.length > 512 * 1024 || headers.size >= 512) {
    headers.clear();
    cachedBytes = 0;
  }
  let bucket = headers.get(slot);
  if (!bucket) headers.set(slot, (bucket = []));
  if (bucket.length === 12) bucket.pop();
  bucket.unshift({ fields, prefix });
  cachedBytes += prefix.length;
}

function encode(root, kind, scratch = independent, observations, dormant) {
  let bytes = scratch.spare ?? new Uint8Array(4096),
    view = new DataView(bytes.buffer),
    cursor = 0;
  scratch.spare = undefined;
  let withheld = 0, writingParents = false;
  // Store (compact offset, omitted content) pairs. Content is a schema
  // or vector byte block, ASCII name list, zero byte count, or null reserve.
  function omit(span, size) {
    (dormant.spans ??= []).push(cursor, span);
    withheld += size;
    check(cursor + withheld <= MAX_BYTES);
  }
  let schemaCount = 0, nextRef = 0;
  const refs = new Map(),
    schemas = new Map(),
    pairs = new Map();
  // A new policy and its innate baseline are identical. Even after training,
  // unused input columns and dormant effectors often remain unchanged.
  const nd = root.brain?.brainNode?.neuronData;
  if (nd?.innatePolicy) {
    const pair = (a, b) => {
      if (a && b && a !== b && a.length === b.length) {
        pairs.set(a, b);
        pairs.set(b, a);
      }
    };
    for (const key of ['weightsIH', 'weightsHH', 'weightsHO']) {
      nd[key]?.forEach((row, i) => pair(row, nd.innatePolicy[key]?.[i]));
    }
    pair(nd.biasesO, nd.innatePolicy.biasesO);
    pair(nd.biasesH, nd.innatePolicy.biasesH);
  }
  function reserve(n) {
    if (cursor + n <= bytes.length) return;
    check(cursor + n <= MAX_BYTES);
    const bigger = new Uint8Array(Math.min(MAX_BYTES, Math.max(2 * bytes.length, cursor + n)));
    bigger.set(bytes);
    bytes = bigger;
    view = new DataView(bytes.buffer);
  }
  function byte(n) {
    reserve(1);
    bytes[cursor++] = n;
  }
  function uint(n) {
    while (n >= 128) {
      byte(128 | (n & 127));
      n >>>= 7;
    }
    byte(n);
  }
  function number(n) {
    reserve(8);
    view.setFloat64(cursor, n, true);
    cursor += 8;
  }
  function string(s) {
    check(s.length <= MAX_BYTES);
    const start = cursor;
    uint(s.length);
    reserve(s.length);
    for (let i = 0; i < s.length; i++) {
      const code = s.charCodeAt(i);
      if (code >= 128) {
        cursor = start;
        const utf8 = encoder.encode(s);
        uint(utf8.length);
        reserve(utf8.length);
        bytes.set(utf8, cursor);
        cursor += utf8.length;
        return;
      }
      bytes[cursor++] = code;
    }
  }
  // The canonical list and every row are unique by construction. Their
  // reference numbers still occupy their original slots. Let the general
  // writer register or reuse the first row's exact schema for this graph.
  function writePairList(order, values, depth) {
    byte(LIST);
    uint(order.length);
    nextRef++;
    const id = write({ ...order[0], weight: values[0] }, depth + 1);
    nextRef += order.length - 1;
    for (let i = 1; i < order.length; i++) {
      byte(RECORD);
      uint(id);
      byte(INTEGER + order[i].nodeTypeA);
      byte(INTEGER + order[i].nodeTypeB);
      write(values[i], depth + 2);
    }
  }
  function write(v, depth) {
    check(depth <= MAX_DEPTH);
    if (v === null) return byte(NIL);
    if (v === undefined) return byte(UNDEF);
    if (typeof v === 'boolean') return byte(v ? TRUE : FALSE);
    if (typeof v === 'number') {
      if (smallInteger(v)) return byte(INTEGER + v);
      byte(NUMBER);
      return number(v);
    }
    if (typeof v === 'string') {
      byte(TEXT);
      return string(v);
    }
    check(typeof v === 'object');
    const ref = refs.get(v);
    if (ref !== undefined) {
      byte(REF);
      return uint(ref);
    }
    refs.set(v, nextRef++);
    // The archive can include the last display readings without mutating
    // the live observation or changing how its graph references resolve.
    if (observations && v === root.observation) v = observations;
    // Preserve the version-one number and patch tags byte for byte.
    if (Array.isArray(v) || v instanceof Float64Array) {
      const base = pairs.get(v);
      if (base && refs.has(base)) {
        byte(PATCH);
        uint(refs.get(base));
        const start = cursor,
          size = Math.ceil(v.length / 8);
        reserve(size);
        bytes.fill(0, cursor, cursor + size);
        cursor += size;
        for (let i = 0; i < v.length; i++) {
          if (Object.is(v[i], base[i])) continue;
          bytes[start + (i >> 3)] |= 1 << (i & 7);
          number(v[i]);
        }
        return;
      }
      if (dormant && v.length >= 8 && depth < MAX_DEPTH && Array.isArray(v) &&
          (v === nd?.policyLayout?.inputs || v === nd?.policyLayout?.outputs ||
            v === root.latePolicy?.template?.inputs || v === root.latePolicy?.template?.outputs)) {
        const size = labelSize(v);
        if (size) {
          byte(LIST);
          uint(v.length);
          omit(v.slice(), size);
          return;
        }
      }
      let numeric = v.length >= 8;
      // Generic indexed reads on both lists and numeric rows can cause an
      // engine to box the entire row during a save. findIndex also visits
      // holes, keeping sparse arrays out of the dense numeric wire format.
      if (numeric && Array.isArray(v)) numeric = Array.prototype.findIndex.call(v, nonNumeric) < 0;
      byte(numeric ? NUMBERS : LIST);
      uint(v.length);
      if (numeric) {
        reserve(v.length * 8);
        if (!dormant || writingParents) {
          const start = cursor;
          for (let i = 0; i < v.length; i++, cursor += 8) view.setFloat64(cursor, v[i], true);
          if (writingParents && v.length >= 16 && v.length <= 128) {
            const shared = sharedRow(bytes, view, start, cursor - start);
            if (shared) {
              cursor = start;
              omit(shared, shared.length);
            }
          }
        } else {
          // Skip long runs of +0. Signed zero, denormals, and the ordinary
          // typed-row/patch distinction go through the original writer.
          for (let i = 0; i < v.length;) {
            const x = v[i++];
            if (!Object.is(x, 0)) { number(x); continue; }
            const first = i - 1;
            while (i < v.length && Object.is(v[i], 0)) i++;
            const size = (i - first) * 8;
            if (size >= 48) omit(size, size);
            else { bytes.fill(0, cursor, cursor + size); cursor += size; }
          }
        }
      } else {
        for (const item of v) write(item, depth + 1);
      }
      return;
    }
    if (v instanceof Vec2) {
      byte(VECTOR);
      number(v.x);
      number(v.y);
      return;
    }
    if (v instanceof Set || v instanceof Map) {
      byte(v instanceof Set ? SET : MAP);
      uint(v.size);
      if (v instanceof Set) for (const x of v) write(x, depth + 1);
      else
        for (const [k, x] of v) {
          write(k, depth + 1);
          write(x, depth + 1);
        }
      return;
    }
    const proto = Object.getPrototypeOf(v),
      type = prototypes.indexOf(proto);
    check(type >= 0);
    const fields = proto === MassPoint.prototype ? pointFields(v)
      : proto === Spring.prototype ? springFields(v)
      : proto === SoftBody.prototype || proto === Founder.prototype ? bodyFields(v)
      : Object.keys(v);
    const flags = v.__growthGenomeSanitized === true ? 1 : 0;
    // A slot only holds keys of this exact length, prototype and flags.
    const slot = (fields.length * prototypes.length + type) * 2 + flags;
    const first = schemas.get(slot);
    let schema = first;
    while (schema && !sameKeys(schema.fields, fields)) schema = schema.next;
    if (!schema) {
      const bucket = headers.get(slot);
      let header;
      if (bucket)
        for (const candidate of bucket) {
          if (sameKeys(candidate.fields, fields)) {
            header = candidate;
            break;
          }
        }
      if (header) {
        // A class prototype can gain a method since its header was cached.
        if (proto) for (const field of fields) check(!(field in proto));
        if (dormant) omit(header.prefix, header.prefix.length);
        else {
          reserve(header.prefix.length);
          bytes.set(header.prefix, cursor);
          cursor += header.prefix.length;
        }
      } else {
        const start = cursor;
        byte(SCHEMA);
        byte(type);
        byte(flags);
        uint(fields.length);
        for (const field of fields) {
          check(safeKey(field, proto));
          string(field);
        }
        if (cursor - start <= 65536) remember(slot, fields, bytes.slice(start, cursor));
      }
      schema = { fields, id: schemaCount++, next: first };
      schemas.set(slot, schema);
    } else {
      byte(RECORD);
      uint(schema.id);
    }
    if (proto === SoftBody.prototype || proto === Founder.prototype || proto === Particle.prototype) {
      for (const field of fields) {
        if (dormant && v === root && field === 'creatureEnergy') {
          // The reserve can change width as it is spent. Keep a hole for
          // the current tag and value instead of waking to resize the frame.
          dormant.energy = v[field];
          omit(null, smallInteger(dormant.energy) ? 1 : 9);
        } else if (dormant && v === root && field === 'seedParents') {
          writingParents = true;
          write(v[field], depth + 1);
          writingParents = false;
        } else if (external(proto, field) && v[field] != null) byte(WORLD);
        else write(v[field], depth + 1);
      }
    } else {
      for (let i = 0; i < fields.length; i++) {
        const k = fields[i];
        if (k === 'anchorEdgeNodePairWeights' && writePackedPairs(v, writePairList, depth + 1)) continue;
        write(v[k], depth + 1);
      }
    }
    return schema.id;
  }
  byte(VERSION);
  byte(kind);
  write(root, 0);
  if (dormant) {
    check(cursor + withheld <= MAX_BYTES);
    dormant.size = cursor + withheld;
  }
  if (bytes.length <= 1024 * 1024) scratch.spare = bytes;
  return scratch === independent ? bytes.slice(0, cursor) : bytes.subarray(0, cursor);
}

const emptyField = { value: undefined, writable: true, enumerable: true, configurable: true };
function allocateRecord(proto, fields) {
  // Start hot mesh and particle records with the same storage layout as
  // fresh instances. The blank instances skip defaults and RNG.
  // Only explicit local classes are eligible, never a saved constructor.
  if (proto === MassPoint.prototype) return MassPoint.forRestore();
  if (proto === Spring.prototype) return Spring.forRestore();
  if (proto === Particle.prototype) return Particle.forRestore();

  if (proto === SoftBody.prototype || proto === Founder.prototype) {
    const end = bodyPrefix(fields);
    if (end > 0) {
      // Restrict the large allocation to recognized complete body records.
      const value = proto === SoftBody.prototype ? SoftBody.forRestore() : Object.create(proto);
      prepareHeader(value, fields, end);
      reserveBody(value, fields, end);
      return value;
    }
  }
  const value = Object.create(proto);
  // Dynamic assignment of large records can put hot bodies and
  // controllers into dictionary storage indefinitely after a restore. Define
  // all validated own fields as ordinary data properties before linking any
  // references. Keep the same prototype, insertion order and descriptors.
  if (fields.length >= 16 && proto !== null)
    for (const field of fields) Object.defineProperty(value, field, emptyField);
  return value;
}

// The same ordered field names occur on thousands of independent frames.
// Compare the entire validated length-prefixed byte sequence. Neither keys
// nor indices from a partial match can affect the next decoding pass.
const nameLists = new Map();
let nameBytes = 0;
function matchNames(view, at, n) {
  const bucket = nameLists.get(n);
  if (!bucket) return;
  candidate: for (const entry of bucket) {
    const { raw } = entry;
    const size = raw.byteLength;
    if (at + size > view.byteLength) continue;
    let i = 0;
    for (; i + 4 <= size; i += 4)
      if (view.getUint32(at + i) !== raw.getUint32(i)) continue candidate;
    for (; i < size; i++)
      if (view.getUint8(at + i) !== raw.getUint8(i)) continue candidate;
    return entry;
  }
}

function rememberNames(view, start, size, names) {
  // Own a bounded copy. The caller may reuse or mutate a frame buffer.
  if (size > 65536 || !(view.buffer instanceof ArrayBuffer)) return;
  if (nameBytes + size > 512 * 1024 || nameLists.size >= 512) {
    nameLists.clear();
    nameBytes = 0;
  }
  const prefix = new Uint8Array(size);
  prefix.set(new Uint8Array(view.buffer, view.byteOffset + start, size));
  let bucket = nameLists.get(names.length);
  if (!bucket) nameLists.set(names.length, bucket = []);
  if (bucket.length === 12) bucket.pop();
  bucket.unshift({ raw: new DataView(prefix.buffer), names });
  nameBytes += size;
}

function decode(bytes, state, kind, rules) {
  check(bytes instanceof Uint8Array && bytes.length <= MAX_BYTES);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const refs = [],
    schemas = [];
  let cursor = 0,
    slots = 0;
  function byte() {
    check(cursor < bytes.length);
    return bytes[cursor++];
  }
  function uint() {
    let n = 0;
    for (let factor = 1; factor <= 128 ** 3; factor *= 128) {
      const b = byte();
      n += (b & 127) * factor;
      if (b < 128) return n;
    }
    check(false);
  }
  function number() {
    check(cursor + 8 <= bytes.length);
    const value = view.getFloat64(cursor, true);
    cursor += 8;
    return value;
  }
  function string() {
    const size = uint();
    check(cursor + size <= bytes.length);
    cursor += size;
    return decoder.decode(bytes.subarray(cursor - size, cursor));
  }
  function count(size, minimumBytes = size) {
    slots += size;
    check(slots <= MAX_SLOTS && minimumBytes <= bytes.length - cursor);
  }
  // A bounded lookahead only selects an allocation site. The normal reader
  // still validates every scalar, byte boundary, and reference below.
  function shortNumbers(at, n) {
    for (let j = 0; j < n; j++) {
      const code = bytes[at++];
      if (code === NUMBER) at += 8;
      else if (!(code >= INTEGER)) return false;
    }
    return true;
  }
  const packWeights = kind === BODY && packedPolicyEnabled();
  const shared = new Set();
  let polarityOwner, forecastOwner, mobilizationOwner, openingOwner, liveOnly, lateOwner;
  let weaponPlans, weaponPoints, unarmed;
  let hasLinks = rules === undefined ? undefined : rules >= LINK_RULES;
  let hasLinkMouths = rules === undefined ? undefined : rules >= MOUTH_LINK_RULES;
  let hasClaspGenes = rules === undefined ? undefined : rules >= CLASP_RULES;
  let hasResponse = rules === undefined ? undefined : rules >= RESPONSE_RULES;
  let hasTouchBias = rules === undefined ? undefined : rules >= TOUCH_RULES;
  let hasAffinity = rules === undefined ? undefined : rules >= AFFINITY_RULES;
  let hasFangBias = rules === undefined ? undefined : rules >= FANG_BIAS_RULES;
  let hasMotorGains = rules === undefined ? undefined : rules >= MOTOR_GAIN_RULES;
  let hasJaws = rules === undefined ? undefined : rules >= JAW_RULES;
  let hasKin = rules === undefined ? undefined : rules >= KIN_RULES;
  let hasCoatTarget = rules === undefined ? undefined : rules >= LOCAL_COAT_RULES;
  let hasRenewalBias = rules === undefined ? undefined : rules >= LOCAL_RENEWAL_RULES;
  // Headerless seeds and donor frames can wake in another world's context.
  // The calling checkpoint already enforced its own version on import.
  const lastRole = rules < FOOT_RULES ? NodeType.REPULSOR : NodeType.FOOT;
  const role = value => Number.isInteger(value) && value >= 0 && value <= lastRole;
  let pads;
  function read(depth, inputMatrix = false, inputRow = false) {
    check(depth <= MAX_DEPTH);
    const tag = byte();
    if (tag >= INTEGER) return tag - INTEGER;
    if (tag === NIL) return null;
    if (tag === UNDEF) return undefined;
    if (tag === TRUE || tag === FALSE) return tag === TRUE;
    if (tag === NUMBER) return number();
    if (tag === TEXT) {
      const value = string();
      // The saved simulation contains generated labels only. Reject markup
      // delimiters before these strings reach portraits or the history list.
      check(!/[<"]/.test(value));
      return value;
    }
    if (tag === REF) {
      const id = uint();
      check(id < refs.length);
      const v = refs[id];
      if (packWeights) shared.add(v);
      return v;
    }
    if (tag === VECTOR) {
      const v = new Vec2(number(), number());
      refs.push(v);
      return v;
    }
    if (tag === PATCH) {
      const base = refs[uint()];
      check(Array.isArray(base) || base instanceof Float64Array);
      const size = Math.ceil(base.length / 8),
        start = cursor;
      count(base.length, size);
      cursor += size;
      const v = inputRow ? new PolicyRow(base.length) : new Array(base.length);
      refs.push(v);
      for (let i = 0; i < v.length; i++) {
        check(typeof base[i] === 'number');
        v[i] = bytes[start + (i >> 3)] & (1 << (i & 7)) ? number() : base[i];
      }
      return v;
    }
    if (tag === LIST || tag === NUMBERS) {
      const n = uint();
      count(n);
      if (depth === 0) check(kind === PARTICLES && n <= 2048);
      if (tag === NUMBERS) {
        check(cursor + 8 * n <= bytes.length);
        // Keep numeric rows separate from heterogeneous lists. Sharing one
        // array allocation site can leave every restored weight boxed.
        const row = inputRow ? new PolicyRow(n) : new Array(n);
        refs.push(row);
        for (let i = 0; i < n; i++, cursor += 8) row[i] = view.getFloat64(cursor, true);
        return row;
      }
      // The writer uses ordinary lists below eight elements. A short
      // controller row shares the same hot loops as its wider relatives.
      if (n > 0 && n < 8 && shortNumbers(cursor, n)) {
        const row = new Array(n);
        refs.push(row);
        for (let i = 0; i < n; i++) row[i] = read(depth + 1);
        return row;
      }
      const v = new Array(n);
      refs.push(v);
      for (let i = 0; i < n; i++) v[i] = read(depth + 1, false, inputMatrix);
      return v;
    }
    if (tag === SET || tag === MAP) {
      const n = uint();
      count(tag === SET ? n : 2 * n);
      const v = tag === SET ? new Set() : new Map();
      refs.push(v);
      for (let i = 0; i < n; i++) {
        if (tag === SET) v.add(read(depth + 1));
        else v.set(read(depth + 1), read(depth + 1));
      }
      return v;
    }
    let schema;
    if (tag === SCHEMA) {
      const type = byte(),
        flags = byte(),
        n = uint();
      check(type < prototypes.length && n <= 4096 && flags <= 1);
      const proto = prototypes[type],
        start = cursor,
        hit = matchNames(view, start, n);
      let fields;
      if (hit) {
        fields = hit.names;
        cursor += hit.raw.byteLength;
        // Recheck every prototype, including methods added since validation.
        if (proto) for (const key of fields) check(!(key in proto));
      } else {
        fields = [];
        for (let i = 0; i < n; i++) {
          const key = string();
          check(safeKey(key, proto));
          fields.push(key);
        }
        check(new Set(fields).size === n);
        rememberNames(view, start, cursor - start, fields);
      }
      // Only a body point can carry recovered material. In particular,
      // reject even zero on nested pollen, blueprint or ancestor records.
      if (fields.includes('embedded'))
        check(kind === BODY && proto === MassPoint.prototype && !(rules < EMBEDDING_RULES));
      if (fields.includes('remnant')) check(kind === PARTICLES && proto === Particle.prototype);
      if (fields.includes('fray'))
        check(kind === BODY && proto === Spring.prototype && !(rules < FRACTURE_RULES));
      if (fields.includes('regeneration'))
        check(kind === BODY && (proto === SoftBody.prototype || proto === Founder.prototype) && !(rules < FRACTURE_RULES));
      if (fields.includes('lastExchange'))
        check(kind === BODY && (proto === SoftBody.prototype || proto === Founder.prototype) && !(rules < EXCHANGE_RULES));
      if (fields.includes('reclaim'))
        check(kind === BODY && proto === MassPoint.prototype && !(rules < RECYCLING_RULES));
      if (fields.includes('traceBaseline'))
        check(kind === BODY && proto === MassPoint.prototype && !(rules < CHANGE_RULES));
      const polarity = fields.includes('tracePolarity'), memory = fields.includes('traceMemory');
      // The same body-wide recipe carries each successive allele. Cold
      // specimens without a rules header still require the earlier traits.
      if (memory) check(polarity && !(rules < CHANGE_RULES));
      else if (polarity) check(!(rules >= CHANGE_RULES));
      // The lifetime predictor also has a fringe record. It belongs
      // exclusively to the live controller and cannot travel in pollen.
      const fit = !memory && fields.includes('fringe');
      if (fields.includes('fringe')) check(!(rules < FRINGE_RULES) && (!fit || kind === BODY));
      else if (memory) check(!(rules >= FRINGE_RULES));
      // The later allele belongs to the same unique surface recipe, even
      // when waking a seed or donor without a rules header.
      if (fields.includes('renewal'))
        check(memory && fields.includes('fringe') && !(rules < RENEWAL_RULES));
      // The secretion allele must appear on the same unique recipe as
      // the earlier surface traits. The physical effects are never genes.
      if (fields.includes('mucus')) check(fields.includes('renewal') && !(rules < FILTER_RULES));
      else if (polarity) check(!(rules >= FILTER_RULES));
      if (FANG_GENES.some(key => fields.includes(key)))
        check(fields.includes('mucus') && !(rules < DEFENSE_RULES) && FANG_GENES.every(key => fields.includes(key)));
      else if (polarity) check(!(rules >= DEFENSE_RULES));
      const defensePoint = FANG_POINT_FIELDS.some(key => fields.includes(key));
      if (defensePoint) check(kind === BODY && !(rules < DEFENSE_RULES) && proto === MassPoint.prototype);
      // A weapon locus can be silent on a non-weapon organ. Its full
      // recipe travels in pollen. The local stock and dose never do.
      // Rods carry their own venom capacity and stock. These are distinct
      // from the venom and stock of either endpoint. The germline and
      // repair recipes carry only capacities, even on a cold restore.
      const link = fields.includes('girth');
      const spring = proto === Spring.prototype;
      const rod = spring || (proto === Object.prototype &&
        (fields.includes('p1Index') && fields.includes('p2Index') ||
         fields.includes('rigid') && fields.includes('length')));
      if (rod) {
        hasLinks ??= link;
        // Meal flashes are transient display state, absent from checkpoints.
        check(hasLinks === link && !fields.includes('feedTick') && !fields.includes('feedAt'));
      }
      if (link) {
        // Headerless donors and seeds still use one consistent layout.
        // A mouth belongs to this exact link, never to either endpoint.
        const mouth = fields.includes('mouth');
        hasLinkMouths ??= mouth;
        check(rod && kind !== PARTICLES && !(rules < LINK_RULES) &&
          hasLinkMouths === mouth && LINK_FIELDS_183.every(k => fields.includes(k)) && !fields.includes('fangAngle') &&
          !fields.includes('thorn') && !fields.includes('venomLoad'));
        if (!spring) check(!linkState.some(k => fields.includes(k)));
      } else check(!fields.includes('barb') && !fields.includes('conductivity') && !fields.includes('mouth'));
      if (linkMarks.some(k => fields.includes(k))) check(spring && link);
      if (rod && fields.includes('coat')) check(spring && link);
      const weapon = !link && WEAPON_FIELDS.some(key => fields.includes(key));
      const venomPoint = !link && VENOM_FIELDS.some(key => fields.includes(key));
      if (weapon) check(!(rules < VENOM_RULES) && kind !== PARTICLES &&
        (proto === Object.prototype || (kind === BODY && proto === MassPoint.prototype)) &&
        WEAPON_FIELDS.every(key => fields.includes(key)));
      else if (proto === MassPoint.prototype) unarmed = true;
      if (venomPoint) check(weapon && proto === MassPoint.prototype);
      // A dormant seed can wake without a world header. Require the same
      // generation of field layout on every site in its body and plan.
      const clasp = CLASP_FIELDS.some(key => fields.includes(key));
      if (clasp) check(weapon && CLASP_FIELDS.every(key => fields.includes(key)));
      // Signed regulatory genes follow every clasp recipe, even on a
      // closed pore. Reject partial pairs and mixed headerless archives.
      const response = RESPONSE_FIELDS.some(key => fields.includes(key));
      if (response) check(clasp && RESPONSE_FIELDS.every(key => fields.includes(key)));
      const renewalBias = fields.includes('renewalBias');
      if (renewalBias) check(response);
      const touchBias = fields.includes('touchBias');
      if (touchBias) check(renewalBias);
      const coatTarget = fields.includes('coatTarget');
      if (coatTarget) check(touchBias);
      const affinity = fields.includes('dyeAffinity');
      if (affinity) check(coatTarget && weapon);
      const fangBias = fields.includes('fangBias');
      if (fangBias) check(affinity && weapon);
      const motorGains = MOTOR_GAIN_FIELDS.some(k => fields.includes(k));
      if (motorGains) check(fangBias && MOTOR_GAIN_FIELDS.every(k => fields.includes(k)));
      const kin = fields.includes('spareKin');
      if (kin) check(motorGains);
      const jaws = JAW_FIELDS.some(k => fields.includes(k));
      if (jaws) check(kin && JAW_FIELDS.every(k => fields.includes(k)));
      if (fields.includes('jawCommand')) check(rules === undefined || rules >= HELD_JAW_RULES);
      if (fields.includes('fangBend') || fields.includes('jawCommand')) check(jaws && kind === BODY && proto === MassPoint.prototype);
      if (weapon) {
        hasClaspGenes ??= clasp;
        check(hasClaspGenes === clasp);
        hasResponse ??= response;
        check(hasResponse === response);
        hasRenewalBias ??= renewalBias;
        check(hasRenewalBias === renewalBias);
        hasTouchBias ??= touchBias;
        check(hasTouchBias === touchBias);
        hasCoatTarget ??= coatTarget;
        check(hasCoatTarget === coatTarget);
        hasAffinity ??= affinity;
        check(hasAffinity === affinity);
        hasFangBias ??= fangBias;
        check(hasFangBias === fangBias);
        hasMotorGains ??= motorGains;
        check(hasMotorGains === motorGains);
        hasJaws ??= jaws;
        check(hasJaws === jaws);
        hasKin ??= kin;
        check(hasKin === kin);
      }
      const nectar = fields.includes('nectar');
      if (nectar) check(kind === BODY && proto === MassPoint.prototype && !(rules < NECTAR_RULES));
      if (fields.includes('nectarEaten')) check(kind === BODY && !(rules < NECTAR_RULES) &&
        (proto === SoftBody.prototype || proto === Founder.prototype));
      const reservoir = fields.includes('dyeStock') || fields.includes('dyeRepair') || fields.includes('dyeBlend');
      if (reservoir) check(kind === BODY && proto === MassPoint.prototype && !(rules < RESERVOIR_RULES) && fields.includes('dyeStock') && fields.includes('dyeBlend'));
      const reacted = fields.includes('reactionArmor');
      if (reacted) check(clasp && proto === MassPoint.prototype);
      const web = fields.includes('filterWeb'), fouling = fields.includes('fouling');
      if (web) check(kind === BODY && (rules === undefined || usesFilterWeb(rules)) &&
        (proto === SoftBody.prototype || proto === Founder.prototype));
      if (fouling) check(kind === BODY && !(rules < FILTER_RULES) && proto === MassPoint.prototype);
      const renewalBill = fields.includes('energyCostFromRenewal');
      const renewalPoint = fields.includes('renewedTicks') || fields.includes('renewalStep');
      if (renewalBill || renewalPoint) check(kind === BODY && !(rules < RENEWAL_RULES));
      const advanced = fields.includes('deferredRole');
      if (advanced) check(kind === BODY && !(rules < INDEPENDENT_BUD_RULES));
      if (renewalPoint || advanced) check(proto === MassPoint.prototype);
      if (fields.includes('footActuation')) check(kind === BODY && proto === MassPoint.prototype);
      if (fields.includes('numFootNodes') || fields.includes('energyCostFromFootNodes'))
        check(kind === BODY && !(rules < FOOT_RULES) && (proto === SoftBody.prototype || proto === Founder.prototype));
      const weightedRole = fields.includes('nodeType') && fields.includes('weight');
      const weightedPair = fields.includes('nodeTypeA') || fields.includes('nodeTypeB');
      const late = fields.includes('latePolicy'), lateAge = fields.includes('latePolicyAge');
      if (late || lateAge) check(kind === BODY && !(rules < LATE_POLICY_RULES));
      // The mouth forecast also calls its starting balance 'opening'.
      // The seed receipt belongs only to the post-admission observation.
      const mobilization = fields.includes('mobilization');
      const opening = fields.includes('opening') && fields.includes('journey');
      if (mobilization || opening) check(!(rules < OPENING_RULES) && kind !== PARTICLES);
      check(!fields.includes('solarWork'));
      schema = { proto, flags, fields, polarity, fit, mobilization, opening, renewalBill, renewalPoint, advanced, late, lateAge, web, fouling, defensePoint, link, weapon, venomPoint, reacted, reservoir, nectar, weightedRole, weightedPair };
      schemas.push(schema);
    } else {
      check(tag === RECORD);
      schema = schemas[uint()];
      check(schema);
    }
    const { proto, fields, flags } = schema;
    count(fields.length);
    const v = allocateRecord(proto, fields);
    if (schema.renewalBill || schema.late || schema.web) check(depth === 0);
    if (schema.lateAge) {
      check(!lateOwner);
      lateOwner = v;
    }
    if (schema.renewalPoint || schema.advanced || schema.fouling || schema.defensePoint || schema.venomPoint || schema.reacted || schema.reservoir || schema.nectar) (liveOnly ??= new Set()).add(v);
    // Only one body-wide recipe per specimen or donor. Checking the
    // owner also covers nested plans, pending buds and parent records.
    if (schema.mobilization) {
      check(!mobilizationOwner);
      mobilizationOwner = v;
    }
    if (schema.opening) {
      check(kind === BODY && !openingOwner);
      openingOwner = v;
    }
    if (schema.fit) {
      check(!forecastOwner);
      forecastOwner = v;
    }
    if (schema.polarity) {
      check(!polarityOwner && kind !== PARTICLES && !(rules < POLARITY_RULES));
      polarityOwner = v;
    }
    refs.push(v);
    if (kind === BODY && proto === MassPoint.prototype) {
      readPointFields(v, fields, () => read(depth + 1), rules);
      // Older auxiliary point records can be sparse. An actual cell or
      // a positioned bud must always have a role.
      if (v.nodeType !== undefined || v.pos !== undefined) check(role(v.nodeType));
      const pad = v.footActuation;
      if (pad != null) {
        // Two feet can share an inherited rhythm, never the mutable push.
        pads ??= new Set();
        check(v.nodeType === NodeType.FOOT && !pads.has(pad) &&
          Object.getPrototypeOf(pad) === Object.prototype && Object.keys(pad).length === 2 &&
          Number.isFinite(pad.angle) && fraction(pad.magnitude));
        pads.add(pad);
      }
      if (schema.defensePoint) for (const key of FANG_POINT_FIELDS)
        if (fields.includes(key)) check(v[key] !== undefined);
      if (schema.reservoir) check(v.dyeStock !== undefined && (!fields.includes('dyeRepair') || v.dyeRepair !== undefined));
      if (schema.advanced) check(role(v.deferredRole) &&
        typeof v.policyOrigin === 'string' && v.policyOrigin.startsWith('dev/'));
    } else for (const field of fields) {
      if (external(proto, field)) {
        const link = byte();
        check(link === WORLD || link === NIL || link === UNDEF);
        v[field] = link === WORLD ? state[field] : link === NIL ? null : undefined;
      } else if (field === 'contractility' && proto === Spring.prototype &&
          fields[6] === field && fields[7] === 'activationIntervalGene' && fields[8] === 'actuationCooldownByChannel') {
        assignBudMuscle(v, read(depth + 1));
      } else {
        v[field] = read(depth + 1, packWeights && field === 'weightsIH');
      }
    }
    if (schema.weightedRole) check(role(v.nodeType));
    if (schema.weightedPair) check(role(v.nodeTypeA) && role(v.nodeTypeB));
    if (schema.link) {
      check(validLinkGenes(v) && (v.coat === undefined || fraction(v.coat, v.armor)) &&
        (v.venomStock === undefined || fraction(v.venomStock, v.venom)) &&
        (v.frayAt === undefined || fraction(v.frayAt)) &&
        validMark(v.cutAt, v.cutTick) && validMark(v.stingAt, v.stingTick));
    }
    if (schema.weapon) {
      check(validWeaponGenes(v));
      if (hasClaspGenes) check(validClaspGenes(v));
      if (hasResponse) check(validResponse(v));
      if (hasTouchBias) check(Number.isFinite(v.touchBias) && Math.abs(v.touchBias) <= 1);
      if (hasCoatTarget) check(validCoatTarget(v.coatTarget));
      if (hasAffinity) check(validAffinity(v.dyeAffinity));
      if (hasFangBias) check(validFangBias(v.fangBias));
      if (hasMotorGains) check(validMotorGains(v));
      if (hasJaws) {
        check(validJawGenes(v));
        if (fields.includes('jawCommand')) check(v.nodeType === NodeType.PREDATOR && !v.thorn && validBend(v.jawCommand));
        if (fields.includes('fangBend')) check(v.nodeType === NodeType.PREDATOR && !v.thorn && validBend(v.fangBend));
      }
      if (hasKin) check(typeof v.spareKin === 'boolean');
      if (hasRenewalBias) check(Number.isFinite(v.renewalBias) && Math.abs(v.renewalBias) <= 1);
      if (schema.reacted) check(Number.isFinite(v.reactionArmor) && v.reactionArmor >= 0 && v.reactionArmor <= v.hardening);
      if (proto === MassPoint.prototype) (weaponPoints ??= []).push(v);
      else (weaponPlans ??= new Set()).add(v);
      if (schema.venomPoint) {
        for (const key of VENOM_FIELDS) if (fields.includes(key)) check(v[key] !== undefined);
        check(validVenomPoint(v));
      }
    }
    if (schema.web) check(Array.isArray(v.massPoints) && validFilterWeb(v, state.simulationStep));
    if (flags & 1)
      Object.defineProperty(v, '__growthGenomeSanitized', {
        value: true,
        configurable: true,
        writable: true,
      });
    return v;
  }
  check(byte() === VERSION && byte() === kind);
  const root = read(0);
  check(cursor === bytes.length);
  if (rules >= RESERVOIR_RULES && kind !== PARTICLES) {
    const strength = (kind === BODY ? root : root.genome)?.emitterStrength;
    check(Number.isFinite(strength) && strength >= 0 && strength <= 3);
  }
  if (lateOwner) check(lateOwner === root?.brain?.brainNode?.neuronData &&
    Number.isSafeInteger(lateOwner.latePolicyAge));
  if (hasLinks && kind !== PARTICLES) {
    const plan = (kind === BODY ? root : root.genome)?.blueprintSprings;
    check(Array.isArray(plan) && plan.every(s => s?.girth !== undefined &&
      Number.isInteger(s.p1Index) && Number.isInteger(s.p2Index)));
    if (kind === BODY && root.id === -1) {
      // Dormant embryos have never grown, regrown, spent or been struck.
      check(Array.isArray(root.springs) && root.springs.length === plan.length &&
        plan.every((s,i) => root.springs[i] instanceof Spring &&
          LINK_FIELDS.every(k => root.springs[i][k] === s[k]) &&
          !linkState.some(k => root.springs[i][k] !== undefined)));
    }
  }
  if (weaponPlans || weaponPoints || (rules >= VENOM_RULES && kind !== PARTICLES)) {
    const plan = (kind === BODY ? root : root.genome)?.blueprintPoints;
    check(!unarmed && Array.isArray(plan) && plan.length === weaponPlans?.size);
    const loci = new Map();
    const embryo = kind === BODY && root.id === -1;
    for (const p of plan) {
      check(weaponPlans.delete(p) && role(p.nodeType));
      if (hasRenewalBias) check(p.policyLocus == null ? embryo :
        typeof p.policyLocus === 'string' && p.policyLocus.startsWith('locus/') && !loci.has(p.policyLocus));
      if (p.policyLocus != null) loci.set(p.policyLocus, p);
    }
    if (hasRenewalBias && kind === BODY) {
      check(Array.isArray(root.massPoints));
      // An embryo has not shed or grown tissue. Newly formed loci have
      // only provisional names until admission, but still carry the gene.
      if (embryo) check(root.massPoints.length === plan.length && plan.every((p,i) =>
        root.massPoints[i]?.policyOrigin === (p.policyLocus ?? 'embryo/' + i) &&
        root.massPoints[i].renewalBias === p.renewalBias &&
        (!hasTouchBias || root.massPoints[i].touchBias === p.touchBias) &&
        (!hasCoatTarget || root.massPoints[i].coatTarget === p.coatTarget) &&
        (!hasAffinity || root.massPoints[i].dyeAffinity === p.dyeAffinity) &&
        (!hasFangBias || root.massPoints[i].fangBias === p.fangBias) &&
        (!hasMotorGains || sameMotorGains(root.massPoints[i],p)) &&
        (!hasJaws || sameJawGenes(root.massPoints[i],p)) &&
        (!hasKin || root.massPoints[i].spareKin === p.spareKin)));
      else if (hasTouchBias) {
        let grown = 0;
        for (const p of root.massPoints) if (!loci.has(p?.policyOrigin))
          check(++grown <= root.growthNodesAdded && postnatalOrigin(root, p));
      }
      else check(root.massPoints.every(p => loci.has(p?.policyOrigin) ||
        (typeof p?.policyOrigin === 'string' && (p.policyOrigin.startsWith('dev/') || p.policyOrigin.startsWith('grown/')))));
    }
    // Includes pending buds and retired supports. A postnatal outgrowth
    // need not correspond to a blueprint site.
    if (weaponPoints) for (const p of weaponPoints) {
      const site = loci.get(p.policyOrigin);
      if (site) check(sameWeaponGenes(p, site) && (!hasClaspGenes || sameClaspGenes(p, site)) &&
        (!hasResponse || sameResponse(p, site)) && (!hasRenewalBias || p.renewalBias === site.renewalBias) &&
        (!hasTouchBias || p.touchBias === site.touchBias) && (!hasCoatTarget || p.coatTarget === site.coatTarget) &&
        (!hasAffinity || p.dyeAffinity === site.dyeAffinity) &&
        (!hasFangBias || p.fangBias === site.fangBias) &&
        (!hasMotorGains || sameMotorGains(p,site)) &&
        (!hasJaws || sameJawGenes(p,site)) &&
        (!hasKin || p.spareKin === site.spareKin));
      else if (hasRenewalBias && typeof p.policyOrigin === 'string') check(!p.policyOrigin.startsWith('locus/'));
    }
  }
  if (liveOnly) {
    // Only tissue that has actually lived can have these receipts.
    check(root.id >= 0 && Array.isArray(root.massPoints));
    for (const p of root.massPoints) if (liveOnly.delete(p)) {
      check(!p.detached && validReservoir(root,p,rules) && validNectar(root,p,rules));
      if (FANG_POINT_FIELDS.some(key => p[key] !== undefined)) check(validFangPoint(p, root.surfaceGenes));
    }
    if (liveOnly.size) checkRetiredSupports(root, liveOnly, rules);
  }
  if (mobilizationOwner) check(mobilizationOwner === (kind === BODY ? root.dispersalGenes : root.genes) &&
    validMobilization(mobilizationOwner,OPENING_RULES));
  else check(kind === PARTICLES || !(rules >= OPENING_RULES));
  if (openingOwner) check(openingOwner === root.observation && root.id >= 0 &&
    mobilizationOwner && validOpening(openingOwner.opening,mobilizationOwner));
  if (forecastOwner) check(forecastOwner === root?.brain?.brainNode?.neuronData?.expectation &&
    forecastOwner.fringe && typeof forecastOwner.fringe === 'object');
  if (polarityOwner) check(polarityOwner === (kind === BODY ? root?.surfaceGenes : root?.genome?.surfaceGenes) &&
    Number.isFinite(polarityOwner.tracePolarity) && polarityOwner.tracePolarity >= 0 && polarityOwner.tracePolarity <= 1 &&
    polarityOwner.chemoreception !== undefined &&
    (!Object.hasOwn(polarityOwner,'mucus') || validMucus(polarityOwner)) &&
    (!Object.hasOwn(polarityOwner,'toxin') || validFangGenes(polarityOwner)) &&
    (!Object.hasOwn(polarityOwner,'traceMemory') || (Number.isFinite(polarityOwner.traceMemory) &&
      polarityOwner.traceMemory >= 0 && polarityOwner.traceMemory <= 1)) &&
    (!Object.hasOwn(polarityOwner,'fringe') || (Number.isFinite(polarityOwner.fringe) &&
      polarityOwner.fringe >= 0 && polarityOwner.fringe <= 1)));
  else check(kind === PARTICLES || !(rules >= POLARITY_RULES));
  if (packWeights && root?.growthGenome) root.growthGenome = compactGrowth(root.growthGenome, shared);
  return root;
}

// A growing bud can outlive its anchor. Until advanceMaturation drops an
// unsupported instruction it still references the old point by identity.
// Preserve those references unchanged, but never allow a pending bud to
// carry an earlier cell's reserve, injury or renewal history.
function checkRetiredSupports(body, remaining, rules) {
  const program = body.maturation;
  check(Array.isArray(program?.pending));
  const supports = new Set();
  for (const item of program.pending) {
    check(!remaining.has(item.point) && !item.point.detached && Array.isArray(item.links));
    supports.add(item.axis);
    for (const s of item.links) supports.add(s.p1);
  }
  if (program.active) {
    supports.add(program.active.point);
    for (const { s } of program.active.rods) supports.add(s.p1);
  }
  for (const p of remaining) {
    check(p.detached === true && supports.has(p) && validReservoir(body,p,rules) && validNectar(body,p,rules));
    if (FANG_POINT_FIELDS.some(key => p[key] !== undefined)) check(validFangPoint(p, body.surfaceGenes, true));
    if (p.fouling !== undefined) check(body.surfaceGenes?.mucus !== undefined && validFouling(p,true,rules));
  }
  check(validRenewal(body,rules,false,[...remaining]));
}

// Allocate world arrays before decoding. Fill particles in place so restored
// bodies retain their world links. Dormant embryos retain null links until
// germination. A seed mote's embryo uses a body frame, its metadata stays
// with the outer world. A body's seedParents and observation are local data.
function writeBody(body, scratch, observations) {
  check(body instanceof SoftBody);
  return encode(body, BODY, scratch, observations);
}
export function encodeBody(body, observations) {
  return writeBody(body, undefined, observations);
}

// All private spans are made by our own encoder, never read from a save.
// Only dormantFrame may expand a compact byte array into a body frame.
export function captureDormant(body, record) {
  check(body instanceof SoftBody);
  const parts = {};
  record.bytes = encode(body, BODY, undefined, undefined, parts);
  storeDormant(record.bytes, parts);
}

export function selfContactReceipt(point, body, rules) {
  // A fang can bud after the feeding reset and meet its own tissue in
  // the final pose. That opens an empty receipt, even at zero load.
  // Only contact with another animal sets the feeding sensor.
  const bud = body.maturation?.active;
  return (rules === undefined || rules >= FANG_MECHANICS_RULES) && body.id >= 0 &&
    point.nodeType === NodeType.PREDATOR && !point.thorn && point.ageTicks === 0 &&
    bud?.point === point && bud.elapsed === 0 && point.intakeLastTick === 0 &&
    point.fedLastTick === false && point.feedingContact === undefined;
}

// A headerless specimen may predate metered feeding. When there is an
// amount, even zero, it must belong to a live feeder's completed sample.
function validUptake(point, body, rules) {
  const amount = point.intakeLastTick;
  if (amount === undefined) return !(rules >= UPTAKE_RULES && point.fedLastTick !== undefined);
  if (point.feedingContact === undefined) return selfContactReceipt(point, body, rules);
  return body.id >= 0 && !(rules < UPTAKE_RULES) && Number.isFinite(amount) && amount >= 0 &&
    typeof point.feedingContact === 'boolean' && point.fedLastTick === (amount > 0) &&
    (point.ageTicks > 0 || (point.ageTicks === 0 && point.feedingContact));
}

function validUnexposedPoint(p) {
  return p.traceBaseline === undefined && p.localReserve === undefined && p.reclaim === undefined && p.recycling === undefined && p.chemoreception === undefined &&
    p.intakeLastTick === undefined && p.pressureX === undefined && p.pressureY === undefined && validEyeState(p, false);
}

function validUnexposedPlan(plan, rules, genes = plan.dispersalGenes) {
  // Cold seeds and pollen can also be opened without a world header.
  const trait = plan.surfaceGenes?.recycling;
  if (trait === undefined) {
    if (rules >= RECYCLING_RULES) return false;
  } else if (rules < RECYCLING_RULES || !Number.isFinite(trait) || trait < 0 || trait > 1 ||
      plan.surfaceGenes.directionality === undefined) return false;
  const density = plan.surfaceGenes?.chemoreception;
  if (density === undefined) {
    if (rules >= TRACE_RULES) return false;
  } else if (rules < TRACE_RULES || !Number.isFinite(density) || density < 0 || density > 1 ||
      trait === undefined) return false;
  if (plan.chemoreception !== undefined || genes?.chemoreception !== undefined) return false;
  if (plan.recycling !== undefined || genes?.recycling !== undefined || genes?.ring !== undefined) return false;
  return plan.intakeLastTick === undefined && plan.surfaceGenes?.intakeLastTick === undefined &&
    genes?.intakeLastTick === undefined && !plan.blueprintPoints?.some(p => !validUnexposedPoint(p));
}

function validReclaim(p, capacity) {
  if (p.recycling !== undefined || p.chemoreception !== undefined) return false;
  // Newly built tissue has not yet paid for its first metabolic step.
  if (capacity === undefined || p.ageTicks === 0) return p.reclaim === undefined;
  return Number.isSafeInteger(p.ageTicks) && p.ageTicks > 0 &&
    Number.isFinite(p.reclaim) && p.reclaim >= 0 && p.reclaim <= capacity;
}

// Dormant donors and seeds also wake without a world header. In that
// case check any supplied allele, without assuming a particular version.
function checkTemporalPlan(gene, rules) {
  if (rules !== undefined) check((gene?.anticipation !== undefined) === (rules >= ANTICIPATION_RULES));
  if (gene) checkedTemporalGene(gene, rules);
}

const policyFields = new Set(['inputs', 'outputs', 'hidden', 'temporal', 'controllerOrigin',
  'innate', 'origins', 'proofs', 'dormant']);

// Specimen V1 stores typed rows as number lists. Reject nonnumeric entries
// before conversion, including strings that Float64Array would coerce.
function policyValues(row) {
  check(Array.isArray(row) && row.every(Number.isFinite));
  return Float64Array.from(row);
}

// At conception the donor supplies weights only. After the first neuron
// grows, only the living network and its age of expression remain.
function restoreLatePolicy(b, state, rules) {
  const policy = b.latePolicy, nd = b.brain.brainNode?.neuronData;
  if (policy === undefined && nd?.latePolicyAge === undefined) return;
  const donor = b.policyParentId;
  check(Number.isSafeInteger(b.id) && Number.isSafeInteger(donor) && donor >= 0 &&
    (donor === b.parentBodyId || donor === b.pollenParentId) &&
    (b.id === -1 ? state.nextSoftBodyId === undefined || donor < state.nextSoftBodyId : donor < b.id));
  if (policy === undefined) {
    check(b.id >= 0 && nd.isBrain && nd.weightsHH && Number.isSafeInteger(b.absoluteAgeTicks) &&
      nd.latePolicyAge >= 0 && nd.latePolicyAge <= b.absoluteAgeTicks);
    return;
  }
  check(b.brain.brainNode === null && !b.massPoints.some(p => p.nodeType === NodeType.NEURON || p.neuronData?.isBrain));
  check(policy && Object.getPrototypeOf(policy) === Object.prototype &&
    Object.keys(policy).length === 2 && policy.template && policy.live);
  const t = policy.template;
  // A dormant seed wakes from its own frame without a world header. As for
  // a live policy, the retraction gene dates the return of fang motor rows.
  const version = rules ?? (b.numFootNodes !== undefined ? FOOT_RULES : Array.isArray(t.inputs) && t.inputs.some(key =>
    typeof key === 'string' && key.endsWith('/' + MOTOR_DEPTH_LABEL)) ? DEPTH_DRIVE_RULES :
    b.surfaceGenes?.retraction !== undefined ? FANG_CONTROL_RULES : LATE_POLICY_RULES);
  check(Object.getPrototypeOf(t) === Object.prototype && Object.keys(t).every(k => policyFields.has(k)) &&
    t.innate !== policy.live && t.temporal && Object.getPrototypeOf(t.temporal) === Object.prototype &&
    t.temporal.creditDecay !== undefined && t.temporal.anticipation !== undefined && t.temporal.keepCore !== undefined);
  if (t.dormant !== undefined) {
    check(t.dormant && Object.getPrototypeOf(t.dormant) === Object.prototype &&
      t.dormant.values !== policy.live && t.dormant.values !== t.innate);
    t.dormant.values = policyValues(t.dormant.values);
  }
  const count = policySize(t);
  check(t.innate?.length === count && validCommandColumns(t, true, undefined, version));
  for (let j = 0; j < t.outputs.length; j += 2) check(paired(t.outputs, j));
  t.innate = policyValues(t.innate);
  policy.live = policyValues(policy.live);
  temporalSuffix(t, policy.live);
}

// Streaming census readers have the checkpoint header but no live fluid field.
export function decodeBody(bytes, state, rules, bodyScale = state.fluidField?.config?.BODY_LENGTH_SCALE ?? 1) {
  const b = decode(bytes, state, BODY, rules);
  check(b instanceof SoftBody && b.brain instanceof Brain && b.brain.softBody === b);
  check(Array.isArray(b.massPoints) && Array.isArray(b.springs));
  const cells = bodyCellLimit(rules);
  check(b.massPoints.length <= cells && (b.blueprintPoints?.length ?? 0) <= cells);
  if (rules >= FOOT_RULES || b.numFootNodes !== undefined || b.energyCostFromFootNodes !== undefined) {
    let feet = 0;
    for (const p of b.massPoints) if (p?.nodeType === NodeType.FOOT) {
      feet++;
      check(p.footActuation != null && fraction(p.currentExertionLevel));
      if (b.id < 0) check(!p.footActuation.magnitude && !p.footActuation.angle && !p.currentExertionLevel);
    }
    check(b.numFootNodes === feet);
    const cost = b.energyCostFromFootNodes;
    if (cost !== undefined) check(Number.isFinite(cost) && cost >= 0 && (!cost || b.id >= 0));
  }
  checkTemporalPlan(b.temporalGene, rules);
  check(validFrame(b, rules) && validFlexion(b, rules));
  check(validAxis(b, rules));
  check(validProvisions(b, rules));
  check(validSurfacePlan(b, rules) && validMembrane(b, rules));
  check(validReceptorPlan(b, rules));
  check(validUnexposedPlan(b, rules));
  const billed = b.id >= 0 && b.absoluteAgeTicks > 0;
  if (b.nectarEaten !== undefined) check(billed && Number.isFinite(b.nectarEaten) &&
    b.nectarEaten > 0 && b.nectarEaten <= b.energyGainedFromEating + 1e-9);
  if (b.lastExchange !== undefined) check(billed && validExchange(b.lastExchange));
  else check(!billed || !(rules >= EXCHANGE_RULES));
  const points = new Set(b.massPoints);
  // Two living cells may have identical thicknesses, but a hit on one
  // must never mutate the other through a shared archive reference.
  let coatings;
  function ownsCoating(ring) {
    coatings ??= new Set();
    if (coatings.has(ring.thickness)) return false;
    coatings.add(ring.thickness);
    if (ring.arcs) {
      if (coatings.has(ring.arcs)) return false;
      coatings.add(ring.arcs);
    }
    return true;
  }
  const recycling = b.surfaceGenes?.recycling !== undefined;
  const receptors = b.id >= 0 && b.surfaceGenes?.sensitivity !== undefined;
  const capacity = b.id >= 0 && recycling ? reclaimCapacity(b.surfaceGenes.recycling) : undefined;
  // Only the two supports can ingest stored plankton in the absence of
  // a contact. Keep touch and uptake separate in the sensory history.
  const web = b.filterWeb;
  check(
    b.massPoints.every(
      (p, i) =>
        p instanceof MassPoint &&
        (!(rules >= LATCH_RULES) || (typeof p.isGrabbing === 'boolean' &&
          (!p.isGrabbing || (p.canBeGrabber && b.id >= 0)) &&
          (!p.reefContact?.gripped || p.isGrabbing))) &&
        p.pos instanceof Vec2 &&
        p.prevPos instanceof Vec2 &&
        p.force instanceof Vec2 &&
        (p.fouling === undefined || (b.surfaceGenes?.mucus !== undefined && validFouling(p,false,rules))) &&
        (p.embedded === undefined || (b.id >= 0 && validEmbedding(p.embedded,p,undefined,rules) &&
          Number.isSafeInteger(p.embedded.id) && p.embedded.id >= 0 && p.embedded.id !== b.id &&
          typeof p.embedded.site === 'string' && p.embedded.site.length <= 216 &&
          /^(locus|dev|grown)\//.test(p.embedded.site))) &&
        validShell(p, rules, state.simulationStep, b.id < 0) &&
        (p.ring === undefined || ownsCoating(p.ring)) &&
        validEyeState(p, receptors, b.surfaceGenes?.directionality) &&
        validReclaim(p, capacity) &&
        (p.traceBaseline === undefined || (b.id >= 0 && b.surfaceGenes?.traceMemory !== undefined &&
          p.nodeType !== NodeType.EYE && Number.isFinite(p.traceBaseline) && p.traceBaseline >= 0 && p.traceBaseline < 1)) &&
        // A distribution can predate a change in stock or capacity.
        (p.localReserve === undefined || ((rules === undefined || rules >= CIRCULATION_RULES) &&
          b.id >= 0 && Number.isFinite(p.localReserve) && p.localReserve >= 0)) &&
        (p.eyeSeedCoat === undefined || ((rules === undefined || rules >= SEED_SIGHT_RULES) &&
          p.nodeType === NodeType.EYE && (p.eyeSeedCoat === -1 ||
            (Number.isFinite(p.eyeSeedCoat) && p.eyeSeedCoat >= 0 && p.eyeSeedCoat <= 1 &&
              p.eyeTargetType === EyeTargetType.PARTICLE && p.seesTarget === true &&
              p.eyeTransmission > 0 && p.eyeTransmission <= 1)))) &&
        (p.impactLoad === undefined || ((rules === undefined || rules >= 70) &&
          b.absoluteAgeTicks > 0 && Number.isFinite(p.impactLoad) && p.impactLoad >= 0)) &&
        validPressure(p, rules, b.id >= 0) && validUptake(p, b, rules) &&
        (p.fedLastTick === undefined || ((rules === undefined || rules >= 61) &&
          feeder(p.nodeType) && typeof p.fedLastTick === 'boolean')) &&
        (p.feedingContact === undefined || ((rules === undefined || rules >= 66) &&
          typeof p.fedLastTick === 'boolean' && typeof p.feedingContact === 'boolean' &&
          (!p.fedLastTick || p.feedingContact || (web?.meals > 0 && (web.a === i || web.b === i))))),
    ),
  );
  check(validRenewal(b, rules));
  check(validRegeneration(b, rules, postnatalOrigin));
  check(b.springs.every((s) => s instanceof Spring && points.has(s.p1) && points.has(s.p2)));
  let supported;
  for (const edge of b.springs) {
    if (edge.fray !== undefined) check(b.id >= 0 && Number.isFinite(edge.fray) && edge.fray >= 0 && edge.fray <= 1);
    if (edge.closingSite === undefined) continue;
    const site = closingSiteForTip(b,edge.p2);
    supported ??= new Set();
    check((rules === undefined || rules >= CLOSING_REACH_RULES) &&
      site && site.id === edge.closingSite && edge.p1 !== edge.p2 &&
      validClosingLength(edge.restLength, site.closingReach, bodyScale) &&
      !edge.detached && edge.isRigid === false && !edge.contractility && !edge.muscleTension &&
      Number.isFinite(edge.stiffness) && edge.stiffness >= 120 && edge.stiffness <= 270 &&
      Number.isFinite(edge.dampingFactor) && edge.dampingFactor > 0 &&
      b.maturation?.active?.point !== edge.p2 && b.springs.filter(s=>s.p2===edge.p2).length <= 2 &&
      !supported.has(edge.p2) && !b.springs.some(s=>s!==edge &&
        (s.p1===edge.p1 && s.p2===edge.p2 || s.p1===edge.p2 && s.p2===edge.p1)));
    supported.add(edge.p2);
  }
  if (b.bends != null) check(validBends(b, points));
  check(!b.brain.brainNode || points.has(b.brain.brainNode));
  check(!b.primaryEyePoint || points.has(b.primaryEyePoint));
  // After checking live links, include pending buds in the identity
  // check. Two tissue sites cannot point at the same mutable stock.
  if (recycling) check(points.size === b.massPoints.length);
  for (const { point } of b.maturation?.pending ?? []) {
    check(validShell(point, rules, undefined, true) && validUnexposedPoint(point));
    if (recycling) {
      check(!points.has(point));
      points.add(point);
    }
  }
  // This birth note addresses the inherited plan. The corresponding
  // living point may have been lost, or its index reused by a later bud.
  const note = b.planChange;
  if (note?.brace !== undefined) check(note.brace && validBrace(b));
  if (note?.fusion !== undefined) check(note.fusion === true && note.division === undefined);
  if (note?.division !== undefined) {
    const site = note.division;
    check(Number.isSafeInteger(site) && site >= 2 && Array.isArray(b.blueprintPoints) &&
      site === b.blueprintPoints.length - 1 && Array.isArray(b.blueprintSprings));
    let first = -1, degree = 0;
    for (const edge of b.blueprintSprings) {
      if (edge?.p1Index !== site && edge?.p2Index !== site) continue;
      const other = edge.p1Index === site ? edge.p2Index : edge.p1Index;
      check(Number.isSafeInteger(other) && other >= 0 && other < site && other !== first);
      first = other;
      degree++;
    }
    check(degree === 2);
  }
  const nd = b.brain.brainNode?.neuronData;
  restoreLatePolicy(b, state, rules);
  check(validCommands(b, rules) && validGripHistory(nd, rules) && validNeuralSupply(nd, rules));
  check(validForecast(b, rules));
  if (nd?.temporal !== undefined) {
    check(nd.policyLayout?.inputs?.length === nd.inputVectorSize &&
      nd.policyLayout?.outputs?.length === nd.outputVectorSize);
    nd.temporal = restoreTemporal(nd.policyLayout, nd.temporal, false, rules);
    check(nd.temporal.gene.anticipation === b.temporalGene?.anticipation);
    if (nd.temporal.admission) check(b.id < 0 && b.absoluteAgeTicks === 0 && (rules === undefined || rules >= 91));
    if (nd.temporal.admission || (b.id < 0 && rules >= 91)) check(validAdmission(nd));
  }
  if (nd?.eligibility != null) {
    check(Array.isArray(nd.eligibility) && validCredit(nd));
    nd.eligibility = Float64Array.from(nd.eligibility);
  }
  if (nd?.returnPower != null) check(Number.isFinite(nd.returnPower) && nd.returnPower >= 0);
  return b;
}

function writeParticles(particles, scratch) {
  check(
    Array.isArray(particles) && particles.length <= 2048 && particles.every((p) => p instanceof Particle),
  );
  return encode(particles, PARTICLES, scratch);
}
export function encodeParticles(particles) {
  return writeParticles(particles);
}

export function decodeParticles(bytes, state) {
  const particles = decode(bytes, state, PARTICLES);
  check(
    Array.isArray(particles) &&
      particles.length <= 2048 &&
      particles.every((p) => p instanceof Particle && p.pos instanceof Vec2 && p.vel instanceof Vec2),
  );
  return particles;
}

// Donor records keep shared immutable trait vectors. Preserve aliases so
// embryos fertilized after a restart have the same graph as a continuous run.
const GAMETE = 3;
function writeGamete(gamete, scratch) {
  return encode(gamete, GAMETE, scratch);
}
export function encodeGamete(gamete) {
  return writeGamete(gamete);
}
export function decodeGamete(bytes, rules) {
  const donor = decode(bytes, {}, GAMETE, rules);
  check(Number.isSafeInteger(donor?.record?.id) && Array.isArray(donor.genome?.blueprintPoints));
  check(donor.genome.blueprintPoints.length <= bodyCellLimit(rules));
  checkTemporalPlan(donor.genome.temporalGene, rules);
  check(validFrame(donor.genome, rules) && validFlexion(donor.genome, rules));
  check(validRestAxis(donor.genome.restAxis, rules));
  check(validProvisions(donor.genome, rules, true));
  check(validRenewal(donor.genome, rules, true));
  check(validSurfacePlan(donor.genome, rules) && validMembrane(donor.genome, rules, true));
  check(validReceptorPlan(donor.genome, rules, donor.genes));
  check(validUnexposedPlan(donor.genome, rules, donor.genes));
  return donor;
}

// Single-consumer writer. Its next call may overwrite the previous result.
// Used only where a synchronous iterator copies each record into a block.
export function sequentialWriter() {
  const scratch = {};
  return {
    encodeBody: (b, observations) => writeBody(b, scratch, observations),
    encodeParticles: (p) => writeParticles(p, scratch),
    encodeGamete: (g) => writeGamete(g, scratch),
  };
}
