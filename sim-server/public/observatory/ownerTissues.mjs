import { NodeType as N } from '../full-sim/js/classes/constants.js';
import { reservedWork } from '../full-sim/js/classes/muscles.mjs';
import { setLocalPower } from '../full-sim/js/classes/tissuePower.mjs';
import { jawSample, setJawSample } from '../full-sim/js/classes/preyJaw.mjs';
import { sampledTouch, touchSignal } from '../full-sim/js/engine/touch.mjs';

// Three dense columns carry liquid reserves, recycled stock and power.
// The remaining space fits a shell, flags, a command, four impairment
// values and three clocks per cell. Only active cells need flags after an
// accepted turn. The worker reuses that stream for sparse corrections.
const HEADER = 8, CELL = 3, EXTRA = 10, FANG = 6;
export const stockColumn = (start,n) => start+HEADER+n;
const GRAB = 256, ROCK = 512, COMMAND = 1024, EFFECTS = 2048, INDEX = 4096;
const POWER = 1, RECLAIM = 2, RENEW = 4;
const RESIDENT = 1, ALL_SHELLS = 2, HELD_DRIVE = 0x80000000;
const installed = Symbol();
// A resident controller may activate sites that had no input record.
// Share the worker's existing reset list with the command reader.
export const pendingMotorResets = body => body[installed]?.active;
const gripped = Object.freeze({ gripped: true });
const optional = x => Number.isNaN(x) ? undefined : x;
const socket = p => p?.nodeType === N.PREDATOR && !p.thorn && p.touchTurn;

// Build these lists once per topology, in mesh order on both sides. The
// coordinator already checks array identities, roles and mesh shape before
// dispatch. Keep every set of offsets fixed even on a cold restart.
export function tissuePlan(body) {
  const points = body.massPoints, edges = body.springs, joints = body.bends;
  const leaves = [], strips = [], fangs = [], feet = [], jets = [], swimmers = [];
  const emitters = [], venom = [], flexors = [], contact = new Set();
  for (const p of points) {
    switch (p.tissueRole ?? p.nodeType) {
      case N.PHOTOSYNTHETIC: leaves.push(p); break;
      case N.PREDATOR: fangs.push(p); if (socket(p)) contact.add(p); break;
      case N.FOOT: feet.push(p); break;
      case N.JET: jets.push(p); break;
      case N.SWIMMER: swimmers.push(p); break;
      case N.EMITTER: emitters.push(p); break;
    }
  }
  // socketTouch reads the immediate neighbors, including passive cells.
  // tactileExcitation reads only the two ends with a nonzero touch gain.
  for (const s of edges) {
    if (s.photo > 0) strips.push(s);
    if (s.barb > 0 && s.venom > 0) venom.push(s);
    if (socket(s.p1)) contact.add(s.p2);
    if (socket(s.p2)) contact.add(s.p1);
  }
  if (body.muscles) for (const s of body.muscles) {
    if (s.p1.touchGain) contact.add(s.p1);
    if (s.p2.touchGain) contact.add(s.p2);
  }
  if (joints) for (const j of joints) if (j.flexor) flexors.push(j.flexor);
  const muscles = body.muscles ?? [];
  const roles = HEADER + (CELL + EXTRA) * points.length;
  const outputs = roles + contact.size + 2 * (swimmers.length + jets.length);
  const size = outputs + 2 * feet.length +
    FANG * fangs.length + leaves.length + venom.length + 3 * (muscles.length + flexors.length);
  return { points, edges, joints, n:points.length, m:edges.length, l:joints?.length ?? 0,
    muscles, nMuscles:muscles.length, roles, outputs, size, leaves, strips, fangs, feet, jets, swimmers,
    emitters, venom, flexors, touch:[...contact], active:[], impaired:[], acceptedAge:-1 };
}

// Used by standalone adapters. The live coordinator keeps the plan itself.
export const tissueSize = body => tissuePlan(body).size;

export function eligibleTissues(body, plan) {
  return body.massPoints.length > 0 && (!body.muscles || body.muscles.length <= body.springs.length) &&
    (!plan || (body.massPoints === plan.points && plan.points.length === plan.n &&
      body.springs === plan.edges && plan.edges.length === plan.m &&
      body.bends === plan.joints && (plan.joints?.length ?? 0) === plan.l &&
      (body.muscles?.length ?? 0) === plan.nMuscles && (!body.muscles || body.muscles === plan.muscles)));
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
  seed.cells.forEach((p, i) => {
    const q = Object.assign(body.massPoints[i], p);
    q.nodeType = p.tissueRole;
    q.senescenceScale = 1;
    q.dyeLoad = 0;
    q.fouling = q.reactionArmor = undefined;
  });
  seed.links.forEach((s, i) => Object.assign(body.springs[i], s));
  body.muscles = seed.muscles?.map(i => body.springs[i]) ?? null;
  seed.hinges?.forEach((f, i) => {
    if (f) Object.assign(body.bends[i].flexor, f);
  });
  body[installed] = tissuePlan(body);
  return body[installed];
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
export function packTissues(body, d, start, resident = false, plan = tissuePlan(body), dry = true, keepDrive = false) {
  if (start < 0 || start + plan.size > d.length) return -1;
  const age = body.absoluteAgeTicks;
  const carry = resident && d[start] + 1 === age;
  // A continuous genetic controller owns the held command as well as
  // its clock. Only touch, impairment and the live grip latch can change
  // between the previous solve and this decision. A single missed
  // publication or local command breaks that chain.
  const drive=carry && keepDrive;
  const allShells = dry || plan.flexors.length > 0 || plan.fullShell;
  const compact = carry && plan.acceptedAge === age-1;
  d[start] = age;
  if (plan.flexors.length) writeDepth(body, d, start);
  const n = plan.n, points = plan.points;
  const balance = start + HEADER, stock = balance+n, power = stock+n, shell = power+n;
  const commands = shell + (allShells ? n : 0);
  let extra = commands;
  for (let i = 0; i < n; i++) {
    const p = points[i];
    d[balance+i] = p.localReserve ?? NaN;
    d[stock+i] = p.reclaim ?? NaN;
    // The power column survives publication. The host still has the
    // final say after injuries, circulation or a newly issued command.
    const level = p.localPower ?? 1;
    if (!carry || d[power+i] !== level) d[power+i] = level;
    if (allShells) d[shell+i] = p.shell ?? 0;
    let flags = drive ? 0 : p.__actuationEvaluatedThisTick & 255;
    if (p.isGrabbing) flags |= p.reefContact?.gripped ? GRAB | ROCK : GRAB;
    if (!drive && p.currentExertionLevel) flags |= COMMAND;
    if (p.dyeLoad || p.fouling !== undefined || p.reactionArmor !== undefined ||
        (p.senescenceScale ?? 1) !== 1) flags |= EFFECTS;
    if (!flags && compact) continue;
    d[extra++] = i * INDEX + flags;
    if (flags & COMMAND) d[extra++] = p.currentExertionLevel;
    if (flags & EFFECTS) {
      d[extra++] = p.dyeLoad ?? 0;
      d[extra++] = p.fouling ?? NaN;
      d[extra++] = p.reactionArmor ?? NaN;
      d[extra++] = p.senescenceScale ?? 1;
    }
    if (!carry) {
      d[extra++] = p.ageTicks;
      d[extra++] = p.renewedTicks ?? NaN;
      d[extra++] = p.renewalStep ?? NaN;
    }
  }
  d[start+7] = 4 * (extra-commands) + (carry ? RESIDENT : 0) + (allShells ? ALL_SHELLS : 0) + (drive ? HELD_DRIVE : 0);
  // In open water only photosynthetic cells use shell thickness in
  // metabolism. Flexing bodies always settle shell maintenance remotely.
  if (!allShells) for (const p of plan.leaves) d[extra++] = p.shell ?? 0;
  let at = start + plan.roles;
  for (const p of plan.touch) d[at++] = touchSignal(p);
  if (drive) at=start+plan.outputs;
  else {
    for (const p of plan.swimmers) {
      d[at++] = p.swimmerActuation?.magnitude ?? 0;
      d[at++] = p.swimmerActuation?.angle ?? 0;
    }
    for (const p of plan.jets) {
      d[at++] = p.jetData.currentMagnitude;
      d[at++] = p.jetData.currentAngle;
    }
  }
  for (const p of plan.feet) {
    if (!drive) d[at+1] = p.footActuation.angle;
    at += 2;
  }
  for (const p of plan.fangs) {
    if (!carry) {
      d[at] = p.fangExtension ?? NaN;
      d[at+1] = p.fangBend ?? NaN;
    }
    d[at+2] = p.edgeWear ?? NaN;
    d[at+3] = p.rootStrain ?? NaN;
    d[at+4] = p.toxinLoad ?? NaN;
    d[at+5] = jawSample(body,p) ?? NaN;
    at += FANG;
  }
  for (const p of plan.leaves) d[at++] = p.nectar ?? NaN;
  for (const s of plan.venom) d[at++] = s.venomStock ?? NaN;
  for (const s of plan.muscles) {
    if (!carry) d[at] = s.activation;
    if (!drive) d[at+1] = s.excitation;
    d[at+2] = s.dyeLoad ?? 0;
    at += 3;
  }
  for (const f of plan.flexors) {
    if (!carry) { d[at] = f.phase; d[at+1] = f.effort; }
    at += 3;
  }
  return at;
}

export function readTissues(body, d, start, plan = body[installed] ?? tissuePlan(body)) {
  const mode = d[start+7], age = d[start], carry = mode & RESIDENT;
  const drive=mode & HELD_DRIVE;
  if (carry && body.absoluteAgeTicks + 1 !== age) return -1;
  body.absoluteAgeTicks = age;
  if (plan.flexors.length) {
    if (Number.isNaN(d[start+1])) body.depthSense = undefined;
    else readDepth(body, d, start);
  }
  // Clear just the exceptional cells from the previous proposal. This
  // includes rejected work, so a missed job cannot leave residual damage.
  const impaired = plan.impaired;
  for (let i = 0; i < impaired.length; i++) {
    const p = impaired[i];
    p.dyeLoad = 0;
    p.fouling = p.reactionArmor = undefined;
    p.senescenceScale = 1;
  }
  impaired.length = 0;
  const active = plan.active;
  for (let i = 0; i < active.length; i++) {
    const p = active[i];
    p.__actuationEvaluatedThisTick = 0;
    p.isGrabbing = false;
    p.reefContact = undefined;
    p.feedingContact = false;
  }
  active.length = 0;
  const n = plan.n, points = plan.points;
  const balance = start + HEADER, stock = balance+n, power = stock+n, shell = power+n;
  for (let i = 0; i < n; i++) {
    const p = points[i];
    if (!drive) p.currentExertionLevel=0;
    p.localReserve = optional(d[balance+i]);
    p.reclaim = optional(d[stock+i]);
    p.localPower = d[power+i];
    if (mode & ALL_SHELLS) p.shell = d[shell+i];
    if (carry) p.ageTicks++;
  }
  let extra = shell + (mode & ALL_SHELLS ? n : 0);
  const end = extra + ((mode & ~HELD_DRIVE) >>> 2);
  while (extra < end) {
    const tag = d[extra++], flags = tag & (INDEX-1), p = points[tag >>> 12];
    p.__actuationEvaluatedThisTick = flags & 255;
    p.isGrabbing = !!(flags & GRAB);
    p.reefContact = flags & ROCK ? gripped : undefined;
    if (flags & COMMAND) p.currentExertionLevel = d[extra++];
    if (flags & (EFFECTS-1)) active.push(p);
    if (flags & EFFECTS) {
      p.dyeLoad = d[extra++];
      p.fouling = optional(d[extra++]);
      p.reactionArmor = optional(d[extra++]);
      p.senescenceScale = d[extra++];
      impaired.push(p);
    }
    if (!carry) {
      p.ageTicks = d[extra++];
      p.renewedTicks = optional(d[extra++]);
      p.renewalStep = optional(d[extra++]);
    }
  }
  if (!(mode & ALL_SHELLS)) for (const p of plan.leaves) p.shell = d[extra++];
  let at = start + plan.roles;
  for (const p of plan.emitters) p.nodeType = N.EMITTER;
  for (const p of plan.touch) p[sampledTouch] = d[at++];
  if (drive) at=start+plan.outputs;
  else {
    for (const p of plan.swimmers) {
      p.swimmerActuation.magnitude = d[at++];
      p.swimmerActuation.angle = d[at++];
    }
    for (const p of plan.jets) {
      p.jetData.currentMagnitude = d[at++];
      p.jetData.currentAngle = d[at++];
    }
  }
  for (const p of plan.feet) {
    if (!drive) p.footActuation.angle = d[at+1];
    at += 2;
  }
  for (const p of plan.fangs) {
    if (!carry) {
      p.fangExtension = optional(d[at]);
      p.fangBend = optional(d[at+1]);
    }
    p.edgeWear = optional(d[at+2]);
    p.rootStrain = optional(d[at+3]);
    p.toxinLoad = optional(d[at+4]);
    setJawSample(body,p,d[at+5]);
    at += FANG;
  }
  for (const p of plan.leaves) p.nectar = optional(d[at++]);
  for (const s of plan.venom) s.venomStock = optional(d[at++]);
  for (const s of plan.muscles) {
    if (!carry) s.activation = d[at];
    if (!drive) s.excitation = d[at+1];
    s.dyeLoad = d[at+2];
    s[reservedWork] = 0;
    at += 3;
  }
  for (const f of plan.flexors) {
    if (!carry) { f.phase = d[at]; f.effort = d[at+1]; }
    at += 3;
  }
  return at;
}

// A shell receipt already includes each final reserve. In that case skip
// writing and applying an intermediate reserve that would be overwritten.
export function writeTissues(body, d, start, plan = body[installed] ?? tissuePlan(body), shell = false) {
  if (plan.flexors.length) writeDepth(body, d, start);
  const n = plan.n, points = plan.points;
  const balance = start + HEADER, stock = balance+n, power = stock+n;
  let extra = power+n;
  for (let i = 0; i < n; i++) {
    const p = points[i];
    if (!Number.isFinite(p.localReserve + p.localPower)) return -1;
    if (!shell) d[balance+i] = p.localReserve;
    let changed = 0;
    if (p.localPower !== d[power+i]) {
      changed |= POWER;
      d[power+i] = p.localPower;
    }
    if (p.reclaim !== undefined && p.reclaim !== d[stock+i]) {
      changed |= RECLAIM;
      d[stock+i] = p.reclaim;
    }
    if (p.renewedTicks !== undefined || p.renewalStep !== undefined) changed |= RENEW;
    if (!changed) continue;
    d[extra++] = i * 8 + changed;
    if (changed & RENEW) {
      d[extra++] = p.renewedTicks ?? NaN;
      d[extra++] = p.renewalStep ?? NaN;
    }
  }
  d[start+7] = 4 * (extra-power-n) + (d[start+7] & 3);
  // The host alone releases the paid dye during the physical step.
  for (const p of plan.emitters) p.nodeType = -1;
  let at = start + plan.outputs;
  for (const p of plan.feet) {
    d[at] = p.footActuation.magnitude;
    at += 2;
  }
  for (const p of plan.fangs) {
    d[at] = p.fangExtension ?? NaN;
    d[at+1] = p.fangBend ?? NaN;
    at += FANG;
  }
  for (const p of plan.leaves) d[at++] = p.nectar ?? NaN;
  for (const s of plan.venom) d[at++] = s.venomStock ?? NaN;
  for (const s of plan.muscles) {
    if (!Number.isFinite(s.activation + s.muscleTension + s[reservedWork])) return -1;
    d[at++] = s.activation;
    d[at++] = s.muscleTension;
    d[at++] = s[reservedWork];
  }
  for (const f of plan.flexors) {
    if (!Number.isFinite(f.phase + f.effort + f.drive)) return -1;
    d[at++] = f.phase;
    d[at++] = f.effort;
    d[at++] = f.drive;
  }
  return at;
}

export function commitTissues(body, d, start, plan = tissuePlan(body), shell = false) {
  if (plan.flexors.length) readDepth(body, d, start);
  const n = plan.n, points = plan.points;
  const balance = start + HEADER, stock = balance+n, power = stock+n;
  plan.acceptedAge = d[start];
  // No stride or per-cell flag test on the coordinator. A shell receipt
  // carries all final balances, so it can skip this entire dense pass.
  if (!shell) for (let i = 0; i < n; i++) points[i].localReserve = d[balance+i];
  let extra = power+n;
  const end = extra + (d[start+7] >>> 2);
  while (extra < end) {
    const tag = d[extra++], i = tag >>> 3, p = points[i];
    if (tag & POWER) setLocalPower(p, d[power+i]);
    if (tag & RECLAIM) p.reclaim = d[stock+i];
    if (tag & RENEW) {
      if (!Number.isNaN(d[extra])) p.renewedTicks = d[extra];
      if (!Number.isNaN(d[extra+1])) p.renewalStep = d[extra+1];
      extra += 2;
    }
  }
  let at = start + plan.outputs;
  for (const p of plan.feet) {
    p.footActuation.magnitude = d[at];
    at += 2;
  }
  for (const p of plan.fangs) {
    if (!Number.isNaN(d[at])) p.fangExtension = d[at];
    if (!Number.isNaN(d[at+1])) p.fangBend = d[at+1];
    at += FANG;
  }
  for (const p of plan.leaves) {
    if (!Number.isNaN(d[at])) p.nectar = d[at];
    at++;
  }
  for (const s of plan.venom) {
    if (!Number.isNaN(d[at])) s.venomStock = d[at];
    at++;
  }
  for (const s of plan.muscles) {
    s.activation = d[at++];
    s.muscleTension = d[at++];
    s[reservedWork] = d[at++];
  }
  for (const f of plan.flexors) {
    f.phase = d[at++];
    f.effort = d[at++];
    f.drive = d[at++];
  }
  return at;
}
