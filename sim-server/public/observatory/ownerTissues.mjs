import { NodeType as N } from '../full-sim/js/classes/constants.js';
import { reservedWork } from '../full-sim/js/classes/muscles.mjs';
import { setLocalPower } from '../full-sim/js/classes/tissuePower.mjs';
import { sampledTouch, touchSignal } from '../full-sim/js/engine/touch.mjs';

// These slots travel with the mesh job. Inputs become outputs in place.
// No worker object (including a pending muscle reservation) aliases live
// tissue. A missed job is discarded and the next one can start independently.
const HEADER = 8, CELL = 16, MUSCLE = 3, BEND = 3;
// The first byte carries the controller's actuation flags. Output bits
// let the host skip writes to untouched reserves and optional counters.
const GRAB = 256, ROCK = 512, POWER = 1024, RECLAIM = 2048, RENEW = 4096;
const RESIDENT = 1, TACTILE = 2, DEPTH = 4;
const gripped = Object.freeze({ gripped: true });
const optional = x => Number.isNaN(x) ? undefined : x;
const flexing = j => !!j.flexor;
const venomous = s => s.barb > 0 && s.venom > 0;

export function tissueSize(body) {
  let n = HEADER + CELL * body.massPoints.length + MUSCLE * (body.muscles?.length ?? 0);
  for (const p of body.massPoints) if (p.nodeType === N.PREDATOR) n += 3;
  for (const s of body.springs) if (venomous(s)) n++;
  if (body.bends) for (const j of body.bends) if (j.flexor) n += BEND;
  return n;
}

export function eligibleTissues(body) {
  return body.massPoints.length > 0 && (!body.muscles || body.muscles.length <= body.springs.length);
}

// The controller already ran. The metabolic charge depends on network
// dimensions, so no weights or live recurrent state need to cross threads.
function dimensions(nd) {
  if (!nd) return;
  const t = nd.temporal;
  return {
    isBrain: nd.isBrain, hiddenLayerSize: nd.hiddenLayerSize,
    inputVectorSize: nd.inputVectorSize, outputVectorSize: nd.outputVectorSize,
    retinalWidth: nd.retinalWidth, bodyMapWidth: nd.bodyMapWidth, motionStart: nd.motionStart,
    commandFeedback: { length: nd.commandFeedback?.length ?? 0 },
    temporal: t && { weights: { length: t.weights.length }, slots: { length: t.slots.length },
      products: { length: t.products?.length ?? 0 } },
  };
}

export function seedTissues(body) {
  return {
    cells: body.massPoints.map(p => ({
      tissueRole: p.nodeType, canBeGrabber: p.canBeGrabber, renewalBias: p.renewalBias,
      maxAgeTicks: p.maxAgeTicks, predatorRadiusGene: p.predatorRadiusGene,
      thorn: p.thorn, fangBias: p.fangBias, fangReach: p.fangReach,
      touchTurn: p.touchTurn, touchGain: p.touchGain,
      fangSwing: p.fangSwing, maxEffectiveJetVelocity: p.maxEffectiveJetVelocity,
      dyeAffinity: p.dyeAffinity, policyOrigin: p.policyOrigin, materialProof: p.materialProof,
      eyeTargetType: p.eyeTargetType, neuronData: dimensions(p.neuronData),
    })),
    links: body.springs.map(s => ({
      conductivity: s.conductivity, armor: s.armor, barb: s.barb, photo: s.photo,
      mouth: s.mouth, venom: s.venom, contractility: s.contractility,
    })),
    muscles: body.muscles?.map(s => body.springs.indexOf(s)),
    hinges: body.bends?.map(j => j.flexor && {
      section: j.flexor.section, gene: j.flexor.gene, sign: j.flexor.sign,
    }),
  };
}

export function initTissues(body, seed) {
  seed.cells.forEach((p, i) => Object.assign(body.massPoints[i], p));
  seed.links.forEach((s, i) => Object.assign(body.springs[i], s));
  body.muscles = seed.muscles?.map(i => body.springs[i]) ?? null;
  seed.hinges?.forEach((f, i) => {
    if (f) Object.assign(body.bends[i].flexor, f);
  });
}

function writeDepth(body, d, at) {
  const s = body.depthSense;
  d[at+1] = s?.age ?? NaN;
  if (!s) return;
  d[at+2] = s.baseline;
  d[at+3] = s.mean;
  d[at+4] = s.trend;
  d[at+5] = s.x;
  d[at+6] = s.y;
}

function readDepth(body, d, at) {
  if (Number.isNaN(d[at+1])) return;
  const s = body.depthSense ??= {};
  s.age = d[at+1];
  s.baseline = d[at+2];
  s.mean = d[at+3];
  s.trend = d[at+4];
  s.x = d[at+5];
  s.y = d[at+6];
}

// The caller allows carry only after an accepted, immediately preceding
// solve on the same lane and plan. Growth, missed deadlines, or local
// fallback cause a full refresh. Commands, contact, shell, circulating
// stock and all damage can change outside the worker on *every* tick.
export function packTissues(body, d, at, resident = false) {
  const age = body.absoluteAgeTicks;
  const carry = resident && d[at] + 1 === age;
  const tactile = body.numPredatorNodes !== 0 || !!body.muscles;
  const depth = body.bends?.some(flexing);
  d[at] = age;
  d[at+7] = (carry ? RESIDENT : 0) | (tactile ? TACTILE : 0) | (depth ? DEPTH : 0);
  if (depth) writeDepth(body, d, at);
  at += HEADER;
  for (const p of body.massPoints) {
    d[at] = p.localReserve ?? NaN;
    d[at+1] = p.localPower ?? 1;
    d[at+2] = p.reclaim ?? NaN;
    if (!carry) {
      d[at+3] = p.renewedTicks ?? NaN;
      d[at+4] = p.renewalStep ?? NaN;
      // Body and cell clocks advance together for the life of this mesh.
      d[at+5] = age - p.ageTicks;
    }
    d[at+6] = p.senescenceScale ?? 1;
    d[at+7] = p.shell ?? 0;
    d[at+8] = p.dyeLoad ?? 0;
    d[at+9] = p.fouling ?? NaN;
    d[at+10] = p.reactionArmor ?? NaN;
    d[at+11] = p.__actuationEvaluatedThisTick |
      (p.isGrabbing ? (p.reefContact?.gripped ? ROCK | GRAB : GRAB) : 0);
    d[at+12] = p.currentExertionLevel ?? 0;
    if (tactile) d[at+13] = touchSignal(p);
    // Only one tissue role can occupy a cell. Share its two command slots.
    switch (p.nodeType) {
      case N.SWIMMER:
        d[at+14] = p.swimmerActuation?.magnitude ?? 0;
        d[at+15] = p.swimmerActuation?.angle ?? 0;
        break;
      case N.JET:
        d[at+14] = p.jetData.currentMagnitude;
        d[at+15] = p.jetData.currentAngle;
        break;
      case N.FOOT:
        d[at+15] = p.footActuation.angle;
        break;
      case N.PREDATOR:
        if (!carry) {
          d[at+14] = p.fangExtension ?? NaN;
          d[at+15] = p.fangBend ?? NaN;
        }
        d[at+16] = p.edgeWear ?? NaN;
        d[at+17] = p.rootStrain ?? NaN;
        d[at+18] = p.toxinLoad ?? NaN;
        at += 3;
        break;
      case N.PHOTOSYNTHETIC:
        d[at+14] = p.nectar ?? NaN;
        break;
    }
    at += CELL;
  }
  for (const s of body.springs) if (venomous(s)) d[at++] = s.venomStock ?? NaN;
  if (body.muscles) for (const s of body.muscles) {
    if (!carry) d[at] = s.activation;
    d[at+1] = s.excitation;
    d[at+2] = s.dyeLoad ?? 0;
    at += MUSCLE;
  }
  if (body.bends) for (const { flexor: f } of body.bends) {
    if (!f) continue;
    if (!carry) { d[at] = f.phase; d[at+1] = f.effort; }
    at += BEND;
  }
  return at;
}

export function readTissues(body, d, at) {
  const mode = d[at+7], age = d[at];
  const carry = (mode & RESIDENT) && body.absoluteAgeTicks + 1 === age;
  body.absoluteAgeTicks = age;
  if (!(mode & DEPTH) || Number.isNaN(d[at+1])) body.depthSense = undefined;
  else readDepth(body, d, at);
  at += HEADER;
  for (const p of body.massPoints) {
    p.nodeType = p.tissueRole;
    p.localReserve = optional(d[at]);
    p.localPower = d[at+1];
    p.reclaim = optional(d[at+2]);
    if (carry) p.ageTicks++;
    else {
      p.renewedTicks = optional(d[at+3]);
      p.renewalStep = optional(d[at+4]);
      p.ageTicks = age - d[at+5];
    }
    p.senescenceScale = d[at+6];
    p.shell = d[at+7];
    p.dyeLoad = d[at+8];
    p.fouling = optional(d[at+9]);
    p.reactionArmor = optional(d[at+10]);
    const flags = d[at+11];
    p.__actuationEvaluatedThisTick = flags & 255;
    p.currentExertionLevel = d[at+12];
    p.isGrabbing = !!(flags & GRAB);
    p.reefContact = flags & ROCK ? gripped : undefined;
    p[sampledTouch] = mode & TACTILE ? d[at+13] : 0;
    switch (p.nodeType) {
      case N.SWIMMER:
        p.swimmerActuation.magnitude = d[at+14];
        p.swimmerActuation.angle = d[at+15];
        break;
      case N.JET:
        p.jetData.currentMagnitude = d[at+14];
        p.jetData.currentAngle = d[at+15];
        break;
      case N.FOOT:
        p.footActuation.angle = d[at+15];
        break;
      case N.PREDATOR:
        if (!carry) {
          p.fangExtension = optional(d[at+14]);
          p.fangBend = optional(d[at+15]);
        }
        p.edgeWear = optional(d[at+16]);
        p.rootStrain = optional(d[at+17]);
        p.toxinLoad = optional(d[at+18]);
        at += 3;
        break;
      case N.PHOTOSYNTHETIC:
        p.nectar = optional(d[at+14]);
        break;
    }
    at += CELL;
  }
  for (const s of body.springs) if (venomous(s)) s.venomStock = optional(d[at++]);
  if (body.muscles) for (const s of body.muscles) {
    if (!carry) s.activation = d[at];
    s.excitation = d[at+1];
    s.dyeLoad = d[at+2];
    s[reservedWork] = 0;
    at += MUSCLE;
  }
  if (body.bends) for (const { flexor: f } of body.bends) {
    if (!f) continue;
    if (!carry) { f.phase = d[at]; f.effort = d[at+1]; }
    at += BEND;
  }
  return at;
}

export function writeTissues(body, d, at) {
  if (d[at+7] & DEPTH) writeDepth(body, d, at);
  at += HEADER;
  for (const p of body.massPoints) {
    if (!Number.isFinite(p.localReserve + p.localPower)) return -1;
    d[at] = p.localReserve;
    // Power only changes here on a rationed stroke, and the nutrient
    // exchange settles ordinary recycling later. Keep the common case
    // to one reserve write, with explicit bits for every exception.
    let changed = 0;
    if (p.localPower !== d[at+1]) {
      changed |= POWER;
      d[at+1] = p.localPower;
    }
    if (p.reclaim !== undefined && p.reclaim !== d[at+2]) {
      changed |= RECLAIM;
      d[at+2] = p.reclaim;
    }
    if (p.renewedTicks !== undefined || p.renewalStep !== undefined) {
      changed |= RENEW;
      d[at+3] = p.renewedTicks ?? NaN;
      d[at+4] = p.renewalStep ?? NaN;
    }
    d[at+11] = changed;
    switch (p.nodeType) {
      case N.EMITTER: p.nodeType = -1; break; // Host releases the paid dye.
      case N.FOOT: d[at+14] = p.footActuation.magnitude; break;
      case N.PHOTOSYNTHETIC: d[at+14] = p.nectar ?? NaN; break;
      case N.PREDATOR:
        d[at+14] = p.fangExtension ?? NaN;
        d[at+15] = p.fangBend ?? NaN;
        at += 3;
        break;
    }
    at += CELL;
  }
  for (const s of body.springs) if (venomous(s)) d[at++] = s.venomStock ?? NaN;
  if (body.muscles) for (const s of body.muscles) {
    if (!Number.isFinite(s.activation + s.muscleTension + s[reservedWork])) return -1;
    d[at++] = s.activation;
    d[at++] = s.muscleTension;
    d[at++] = s[reservedWork];
  }
  if (body.bends) for (const { flexor: f } of body.bends) {
    if (!f) continue;
    if (!Number.isFinite(f.phase + f.effort + f.drive)) return -1;
    d[at] = f.phase;
    d[at+1] = f.effort;
    d[at+2] = f.drive;
    at += BEND;
  }
  return at;
}

export function commitTissues(body, d, at) {
  if (d[at+7] & DEPTH) readDepth(body, d, at);
  at += HEADER;
  for (const p of body.massPoints) {
    if (!Number.isNaN(d[at])) p.localReserve = d[at];
    const changed = d[at+11];
    if (changed & POWER) setLocalPower(p, d[at+1]);
    if (changed & RECLAIM) p.reclaim = d[at+2];
    if (changed & RENEW) {
      if (!Number.isNaN(d[at+3])) p.renewedTicks = d[at+3];
      if (!Number.isNaN(d[at+4])) p.renewalStep = d[at+4];
    }
    switch (p.nodeType) {
      case N.FOOT: p.footActuation.magnitude = d[at+14]; break;
      case N.PHOTOSYNTHETIC:
        if (!Number.isNaN(d[at+14])) p.nectar = d[at+14];
        break;
      case N.PREDATOR:
        if (!Number.isNaN(d[at+14])) p.fangExtension = d[at+14];
        if (!Number.isNaN(d[at+15])) p.fangBend = d[at+15];
        at += 3;
        break;
    }
    at += CELL;
  }
  for (const s of body.springs) if (venomous(s)) {
    if (!Number.isNaN(d[at])) s.venomStock = d[at];
    at++;
  }
  if (body.muscles) for (const s of body.muscles) {
    s.activation = d[at++];
    s.muscleTension = d[at++];
    s[reservedWork] = d[at++];
  }
  if (body.bends) for (const { flexor: f } of body.bends) {
    if (!f) continue;
    f.phase = d[at];
    f.effort = d[at+1];
    f.drive = d[at+2];
    at += BEND;
  }
  return at;
}
