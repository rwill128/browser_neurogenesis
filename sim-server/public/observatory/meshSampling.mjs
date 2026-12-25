// Each stable body has a resident mesh. In a supported world the same
// worker also pays for the body's tissues and actuators before integrating.
// Shared coordinates are the recovery image if a plan changes or runs late.
import { createOwner, prepareOwner, installOwners, fundOwner, settleOwner, budgetKeys } from './bodyOwners.mjs';
import { packSteering, steeringKeys } from './ownerSteering.mjs';
import { FIRST, NODE_END, LINK_END, MEAL_WORDS, searchMeals } from './workerMeals.mjs';
import config from '../full-sim/js/config.js';
import { Vec2 } from '../full-sim/js/utils.js';
import { MassPoint } from '../full-sim/js/classes/MassPoint.js';
import { Spring } from '../full-sim/js/classes/Spring.js';
import { SoftBody, residentTopology } from '../full-sim/js/classes/SoftBody.js';
import { NodeType as N } from '../full-sim/js/classes/constants.js';
import { motorCapacity } from '../full-sim/js/classes/propulsion.mjs';
import { motorFlow, setMotorFlow } from '../full-sim/js/classes/motorFlow.mjs';
import { WAKE as DISCHARGE, noteFeeding } from '../full-sim/js/classes/firstMeals.mjs';
import { TRIAL } from '../full-sim/js/classes/trialControl.mjs';
import { debitMuscleWork, reservedWork } from '../full-sim/js/classes/muscles.mjs';
import { circulate } from '../full-sim/js/engine/circulation.mjs';
import { depositShell } from '../full-sim/js/classes/livingSurface.mjs';
import { advanceWounds, tearRatio } from '../full-sim/js/engine/fracture.mjs';
import { withRandomSource } from '../full-sim/js/engine/randomScope.mjs';
import { RATE_HEADER, RATE_STRIDE, CACHED_RESISTANCE, initializeRate,
  openRates, packRate, sampleRates, validRates } from '../full-sim/js/engine/metabolicRates.mjs';

const parameters = [
  'EVOLUTION_RULES', 'IS_WORLD_WRAPPING', 'FORCE_ALL_SPRINGS_RIGID',
  'INTRA_BODY_REPULSION_ENABLED', 'INTRA_BODY_REPULSION_STRENGTH',
  'INTRA_BODY_REPULSION_RADIUS_FACTOR', 'INTRA_BODY_REPULSION_SKIP_CONNECTED',
  'PHYSICS_MOTION_GUARD_ENABLED', 'PHYSICS_NONFINITE_FORCE_ZERO',
  'PHYSICS_MAX_ACCELERATION_MAGNITUDE', 'PHYSICS_MAX_IMPLICIT_VELOCITY_PER_STEP',
  'RIGID_CONSTRAINT_PROJECTION_ENABLED', 'RIGID_CONSTRAINT_PROJECTION_ITERATIONS',
  'RIGID_CONSTRAINT_MAX_RELATIVE_ERROR', 'MAX_PIXELS_PER_FRAME_DISPLACEMENT',
  'EDGE_LENGTH_HARD_CAP_ENABLED', 'EDGE_LENGTH_HARD_CAP_FACTOR',
  'BODY_REPULSION_RADIUS_FACTOR', 'MAX_SPRING_STRETCH_FACTOR',
  'MAX_SPAN_PER_POINT_FACTOR', 'SPRING_OVERSTRETCH_KILL_ENABLED',
  'CONTRACTILE_SPRINGS', 'DYES_ENABLED', 'DYE_ECOLOGY_ENABLED', 'MAX_SWIMMER_OUTPUT_MAGNITUDE',
  'MAX_JET_OUTPUT_MAGNITUDE', 'JET_NODE_ENERGY_COST', 'SWIMMER_NODE_ENERGY_COST',
  'SWIMMER_TO_FLUID_IMPULSE_COMPONENT_CAP', 'JET_TO_FLUID_IMPULSE_COMPONENT_CAP',
];
// Header: edges, bends, link wake count, two projection totals, scratch x/y,
// motor impulse cap, swimmer exhaust, cache hit, clean input, last solve,
// starting and final common stock and joint work, swept bounds and
// stability, contact extent, center x/y and three meal offsets.
// Point: radius, inverse mass, current/previous pose, degree, mass, movement,
// type, drive magnitude, angle, capacity, effort, jet cutoff and exhaust x/y,
// followed by the recoil actually applied to the body, foot power and
// the net external force carried into this turn.
// Each flexing hinge also gets a sign, effort and two pivot balances.
// The last three header slots describe a growing bud and any tensile
// damage. The last edge slot carries the fraction remaining after repair.
const BUD = 27, PROGRESS = 28, DAMAGE = 29;
export const HEADER = 30, POINT = 22, EDGE = 11, BEND = 11, WAKE = 5;
const shared = n => new Float64Array(new SharedArrayBuffer(8 * n));
const motor = p => p.nodeType === N.JET || p.nodeType === N.SWIMMER;
// The opening pass handles EARLY bodies. The second job consumes PENDING
// commands. Only the worker publishes READY, after the last write. LOCAL
// leaves a wounded or otherwise ineligible body to the world in turn.
const EARLY = 0, PENDING = 1, READY = 2, LOCAL = 3, FUNDING = 4, FUNDED = 5;
let generation = 0;

// Only publication of a complete solve grants cross-lane read access.
// A cancelled proposal may still be writing privately in its own lane.
export function solvedMesh(mesh,slot) {
  const start = mesh.offsets[slot];
  if (start < 0) return false;
  const state = Atomics.load(mesh.status,slot);
  return (state === EARLY || state === READY || state === FUNDED) && mesh.data[start+2] >= 0;
}

// A closed grip can reach land during a later mechanical substep.
const foot = p => p.canBeGrabber && p.isGrabbing && !p.reefContact?.gripped ? p.localPower ?? 1 : 0;

function hingeInputs(body, d, plan) {
  const { start, flexors } = plan;
  if (flexors) {
    d[start+12] = body.creatureEnergy;
    d[start+13] = body.energyCostFromMuscleWork ?? 0;
    for (const {bend,at} of flexors) {
      d[at+8] = bend.flexor.effort;
      d[at+9] = bend.c.localReserve;
    }
  }
}

function commands(body,d,plan) {
  const { start } = plan;
  hingeInputs(body,d,plan);
  d[start+7] = body.motorImpulseMagnitudeCap ?? 1;
  let j = start + HEADER;
  if (body.numSwimmerNodes || body.numJetNodes || plan.feet) {
    for (const p of body.massPoints) {
      if (plan.feet) d[j+19] = foot(p);
      // Dry traction and aquatic exhaust are mutually exclusive. Reuse
      // the same two command slots without scheduling any fluid wake.
      if (p.nodeType === N.FOOT) {
        d[j+10] = p.footActuation.magnitude;
        d[j+11] = p.footActuation.angle;
      }
      if (motor(p)) {
        const jet = p.nodeType === N.JET;
        d[j+10] = jet ? p.jetData.currentMagnitude : p.swimmerActuation?.magnitude ?? 0;
        d[j+11] = (jet ? p.jetData.currentAngle : p.swimmerActuation?.angle) || 0;
        d[j+12] = motorCapacity(body,p);
        d[j+13] = p.currentExertionLevel || 0;
        d[j+14] = jet ? p.maxEffectiveJetVelocity : 0;
      }
      j += POINT;
    }
  } else j += body.massPoints.length * POINT;
  if (body.muscles) for (const s of body.springs) {
    d[j+8] = s.muscleTension || 0;
    j += EDGE;
  }
}

export class MeshBatch {
  plans = new WeakMap();
  owners = [];
  generation = ++generation;
  step = 0;
  next = 0;
  used = 0;

  begin(population, settings, stage = false, own = false) {
    // A plan built while staging was off has no space for a budget.
    // Reset on re-entry so surviving animals can acquire an owner.
    if ((own && this.own === false) || this.next > Math.max(16384, this.used * 1.5)) {
      this.plans = new WeakMap();
      this.generation = ++generation;
      this.next = 0;
    }
    this.own = own;
    this.step++;
    this.stage = stage;
    this.owners.length = population.length;
    this.used = this.count = this.pending = 0;
    this.settings = settings;
    if (!this.offsets || this.offsets.length < population.length) {
      const size = 4 * (population.length + 256);
      this.offsets = new Int32Array(new SharedArrayBuffer(size));
      this.status = new Int32Array(new SharedArrayBuffer(size));
    }
  }

  pack(body, slot, field) {
    this.status[slot] = EARLY;
    this.offsets[slot] = -1;
    this.owners[slot] = null;
    const points = body.massPoints, n = points.length;
    if (n < 2 || !body.springs?.length) return;
    const bud = body.maturation?.active;
    if (bud && !(this.own && this.stage && body.motionGene && bud.rods?.length)) {
      this.plans.delete(body);
      return;
    }
    const edges = body.springs, joints = body.bends, m = edges.length, l = joints?.length ?? 0;
    let plan = this.plans.get(body);
    if (!plan || plan.points !== points || plan.edges !== edges || plan.joints !== joints ||
        plan.n !== n || plan.m !== m || plan.l !== l || plan.bud !== bud) {
      plan = this.create(body,points,edges,joints,n,m,l);
      if (!plan) return;
    }
    if (plan.flexors && !(this.stage && body.motionGene)) return;
    const d = this.data, start = plan.start;
    if (bud) {
      // Growth changes one cell and its attached rods after integration.
      // Reuse the rest of the arena until the next topology change.
      const i = plan.tip, p = points[i], k = start + HEADER + i*POINT;
      if (p !== bud.point || !(p.invMass > 0) || !(bud.seconds > 0)) return;
      d[k] = p.radius;
      d[k+1] = p.invMass;
      d[k+7] = p.mass;
      d[start+PROGRESS] = bud.elapsed / bud.seconds;
      for (let a = start + HEADER + POINT*n, i=0; i<m; i++, a+=EDGE)
        d[a+5] = edges[i].restLength;
    }
    plan.slot = slot;
    plan.remote = plan.geometryAccepted = plan.integrated = plan.proposed = plan.accepted = plan.due = false;
    plan.verified=0;
    let clean = d[start+11] === this.step - 1;
    let free=true;
    const pricing = openRates(d, plan, body, field, this.settings);
    let r = plan.rates + RATE_HEADER;
    plan.carried = 0;
    for (let i=0,j=start+HEADER; i<n; i++,j+=POINT) {
      const p = points[i];
      if (p.isFixed || p.detached || p.radius !== d[j] || p.invMass !== d[j+1] ||
          p.mass !== d[j+7] || p.movementType !== d[j+8] || (p.nodeType ?? -1) !== d[j+9]) {
        this.plans.delete(body);
        return;
      }
      const linksMatch = p.linkCount * 256 + p.rigidLinkCount === d[j+6];
      if (clean && (!linksMatch || p.pos.x !== d[j+2] || p.pos.y !== d[j+3] ||
          p.prevPos.x !== d[j+4] || p.prevPos.y !== d[j+5])) clean = false;
      // A corrected pose gets copied in full by packWater. Only changes
      // that can occur after that copy need another check at publication.
      if (free && (!linksMatch || p.planted !== undefined || (p.canBeGrabber && !p.reefGripOnly) ||
          (p.fouling>0 && motor(p)))) free=false;
      // Neighbor forces can survive the end of the previous turn. Even
      // when the pose stayed resident, the worker needs the new load.
      d[j+20] = p.force.x;
      d[j+21] = p.force.y;
      if (pricing) {
        if (packRate(d, r, p, field.land, this.settings.EVOLUTION_RULES)) plan.carried++;
        r += RATE_STRIDE;
      }
    }
    plan.free=free;
    d[start+DAMAGE] = 0;
    d[start+10] = +clean;
    d[start+2] = -1;
    this.offsets[slot] = start;
    this.owners[slot] = plan;
    if (plan.active || (this.own && plan.owner)) {
      if (this.stage) {
        this.status[slot] = PENDING;
        this.pending++;
      } else commands(body,d,plan);
    }
    this.used += plan.size;
    this.count++;
    return clean;
  }

  create(body,points,edges,joints,n,m,l) {
    if (body._integrateSprings !== SoftBody.prototype._integrateSprings ||
        (body.numJetNodes || body.numSwimmerNodes) && this.settings.DYE_ECOLOGY_ENABLED) return;
    let flexors, feet = false;
    const start = this.next, rates = start + HEADER + POINT * n + (EDGE + WAKE) * m + BEND * l;
    const tail = rates + RATE_HEADER + RATE_STRIDE * n;
    const owner = this.own && body.motionGene ? createOwner(body,tail) : undefined;
    const bud = body.maturation?.active;
    const tip = bud ? points.indexOf(bud.point) : -1;
    if (bud && (!owner || tip < 0)) return;
    const interactionPoints = points.filter(p=>p.nodeType===N.EATER || p.nodeType===N.PREDATOR ||
      p.nodeType===N.ATTRACTOR || p.nodeType===N.REPULSOR);
    const mouths = owner && (interactionPoints.some(p=>p.nodeType===N.EATER) || edges.some(s=>s.mouth>0));
    const first = owner?.end ?? tail;
    const end = first + (mouths ? MEAL_WORDS : 0);
    if (!this.data || end > this.data.length) {
      const bigger = shared(Math.max(16384, 2 * end));
      if (this.data) bigger.set(this.data);
      this.data = bigger;
    }
    const d = this.data;
    d[start+BUD] = tip;
    d[start+FIRST] = mouths ? first : 0;
    d[start] = m;
    d[start+1] = l;
    d[start+7] = 1;
    d[start+11] = -1;
    let j = start + HEADER, r = rates + RATE_HEADER;
    for (const p of points) {
      if (p.isFixed || p.detached || !(p.invMass > 0)) return;
      feet ||= !!p.canBeGrabber || p.nodeType === N.FOOT;
      d[j+19] = 0;
      d[j] = p.radius;
      d[j+1] = p.invMass;
      d[j+6] = 0;
      d[j+7] = p.mass;
      d[j+8] = p.movementType;
      d[j+9] = p.nodeType ?? -1;
      initializeRate(d, r, p);
      r += RATE_STRIDE;
      j += POINT;
    }
    for (const s of edges) {
      if (s.detached || (s.fray && !(this.stage && owner)) || s.girth === undefined) return;
      const a = points.indexOf(s.p1), b = points.indexOf(s.p2);
      if (a < 0 || b < 0) return;
      d[j] = a;
      d[j+1] = b;
      d[j+2] = +s.isRigid;
      d[j+3] = s.stiffness;
      d[j+4] = s.dampingFactor;
      d[j+5] = s.restLength;
      d[j+6] = s.girth;
      d[j+7] = s.flex;
      d[j+8] = 0;
      const degree = 256 + +s.isRigid;
      d[start+HEADER+POINT*a+6] += degree;
      d[start+HEADER+POINT*b+6] += degree;
      j += EDGE;
    }
    for (let i = 0; i < l; i++) {
      const bend = joints[i];
      const a = points.indexOf(bend.a), b = points.indexOf(bend.b), c = points.indexOf(bend.c);
      if (a < 0 || b < 0 || c < 0) return;
      d[j] = a;
      d[j+1] = b;
      d[j+2] = c;
      d[j+3] = bend.cos;
      d[j+4] = bend.sin;
      d[j+5] = bend.k;
      d[j+6] = bend.count;
      d[j+7] = bend.flexor?.sign ?? 0;
      if (bend.flexor) (flexors ??= []).push({bend,at:j});
      j += BEND;
    }
    const active = !!(feet || flexors || body.numSwimmerNodes || body.numJetNodes || body.muscles?.length);
    let graph;
    if (owner) {
      graph = new Uint32Array(3*m);
      for (let i=0,k=start+HEADER+POINT*n; i<m; i++,k+=EDGE) {
        const a=d[k], b=d[k+1];
        graph[3*i]=a;
        graph[3*i+1]=b;
        graph[3*i+2]=Math.max(d[start+HEADER+POINT*a+6]>>8,d[start+HEADER+POINT*b+6]>>8);
      }
    }
    const plan = { graph, bud, tip, interactionPoints, center:{x:0,y:0}, contacts:{}, meals:null,
      body, points, edges, joints, n, m, l, start, rates, owner, refreshRates:true, size:end-start, active, flexors, feet };
    this.plans.set(body, plan);
    this.next = end;
    return plan;
  }

  job(stats) {
    stats.meshCandidates = (stats.meshCandidates ?? 0) + this.count;
    stats.meshBodies ??= 0;
    stats.meshPoints ??= 0;
    stats.meshReused ??= 0;
    stats.meshResumed ??= 0;
    stats.meshResumedPoints ??= 0;
    stats.meshLate ??= 0;
    stats.meshFlexed ??= 0;
    if (!this.count) return;
    let parametersForStep = this.parameters;
    if (!parametersForStep || this.budgeted !== this.own ||
        this.keys.some(key=>!Object.is(parametersForStep[key],this.settings[key]))) {
      this.budgeted=this.own;
      this.keys=this.own ? [...new Set([...parameters,...budgetKeys,...steeringKeys])] : parameters;
      parametersForStep=this.parameters={};
      for (const key of this.keys) parametersForStep[key]=this.settings[key];
    }
    return { offsets:this.offsets, data:this.data, parametersForStep,
      generation:this.generation, step:this.step, status:this.status };
  }
}

// The host never rewrites water inputs for a clean mesh. Unpack on the
// reader's lane, including the short interval when a body changes lanes.
export function restoreWater(mesh, slot, v, first, end, stride) {
  const start = mesh.offsets[slot], d = mesh.data;
  if (start < 0 || !d[start+10]) return;
  for (let j=start+HEADER,k=first; k<end; j+=POINT,k+=stride) {
    v[k] = d[j+2];
    v[k+1] = d[j+3];
    v[k+6] = d[j+4];
    v[k+7] = d[j+5];
    v[k+8] = d[j+7];
    const degree = d[j+6];
    v[k+9] = degree >= 256 ? (degree & 255) / (degree >> 8) : 0;
    v[k+10] = d[j+8];
  }
}

function matchesPlan(body,plan) {
  return body === plan.body && body.massPoints === plan.points && body.springs === plan.edges &&
    body.bends === plan.joints && body.massPoints.length === plan.n && body.springs.length === plan.m &&
    (body.bends?.length ?? 0) === plan.l && body.maturation?.active === plan.bud;
}

export function metabolicRates(batch, body, dt) {
  const plan = batch.owners[batch.slot];
  if (!plan || !matchesPlan(body,plan) || batch.settings.dt !== dt) return;
  if (!validRates(batch.mesh.data, plan.rates, body, config)) {
    plan.refreshRates = true;
    return;
  }
  const stats = batch.stats;
  stats.carriedStock = (stats.carriedStock ?? 0) + plan.carried;
  stats.cachedResistance = (stats.cachedResistance ?? 0) + batch.mesh.data[plan.rates+CACHED_RESISTANCE];
  batch.rateStart = plan.rates + RATE_HEADER;
  return batch.mesh.data;
}

// Never commit half a prediction. Validate all inputs before settling
// mechanical work or publishing discharge observations and fluid wakes.
// A flexor's coating was already paid before its command was sent.
export function commitMesh(batch, body, fluid, stride, dt, dyeState) {
  const mesh = batch.mesh, slot = batch.slot, start = mesh.offsets[slot], d = mesh.data;
  if (start < 0) return false;
  const plan = batch.owners[slot];
  if (!matchesPlan(body,plan) || (plan.proposed && !plan.accepted)) return false;
  if (!plan.accepted && Atomics.load(mesh.status,slot) === PENDING) {
    batch.stats.meshLate++;
    return false;
  }
  if (d[start+2] < 0) return false;
  const v = batch.values, b = batch.meta, h = batch.offset;
  if (b[h+1] !== body.fluidEntrainment || b[h+2] !== body.fluidCurrentStrength ||
      b[h+3] !== (body.waterCoupling ?? 1) || dt !== batch.settings.dt) return false;
  const hasMotor = body.numSwimmerNodes || body.numJetNodes;
  if (hasMotor && ((body.motorImpulseMagnitudeCap ?? 1) !== d[start+7] || body[TRIAL]?.block)) return false;
  const points = body.massPoints, n = points.length;
  const firstEdge = start + HEADER + POINT*n;
  let j = start + HEADER;
  if (plan.accepted) {
    // A staged owner has the same mass, links and velocity
    // as at opening. A foreign field, pin, replay or live edit takes the
    // ordinary verification path. Only the host can mark a pose verified.
    if (plan.verified===mesh.step && plan.free && body.spatialGrid?.pendingBodies===batch) {
      batch.stats.verifiedSolves++;
    } else {
      // This draft paid for the same commands that were just committed.
      // Shape, role, mass and damage were checked before dispatch. The
      // ordered turn has already verified position in CellSamples.at.
      // An earlier field can still add a force. Pins and changed implicit
      // velocities also invalidate the entire solve before any live write.
      for (let i=0,k=batch.start; i<n; i++,j+=POINT,k+=stride) {
        const p=points[i];
        if (p.force.x !== d[j+20] || p.force.y !== d[j+21] ||
            p.prevPos.x !== v[k+6] || p.prevPos.y !== v[k+7] ||
            p.linkCount*256 + p.rigidLinkCount !== d[j+6] ||
            p.isFixed || p.planted !== undefined || p.detached ||
            (p.fouling > 0 && motor(p))) return false;
      }
    }
    j = firstEdge + EDGE*plan.m;
  } else {
    for (let i = 0, k = batch.start; i < n; i++, j += POINT, k += stride) {
      const p = points[i];
      if (p.pos.x !== v[k] || p.pos.y !== v[k+1] || p.prevPos.x !== v[k+6] || p.prevPos.y !== v[k+7] ||
          p.mass !== v[k+8] || p.movementType !== v[k+10] || p.radius !== d[j] || p.invMass !== d[j+1] ||
          p.linkCount * 256 + p.rigidLinkCount !== d[j+6] || p.force.x !== d[j+20] || p.force.y !== d[j+21] ||
          p.planted !== undefined || (p.isGrabbing && p.isFixed) || p.detached || (p.nodeType ?? -1) !== d[j+9]) return false;
      if (!Number.isFinite(d[j+2] + d[j+3] + d[j+4] + d[j+5])) return false;
      if (p.nodeType === N.FOOT &&
          (p.footActuation.magnitude !== d[j+10] || p.footActuation.angle !== d[j+11])) return false;
      // The worker uses one power value per point. Only a potential
      // landing with a distinct grip supply needs a separate local solve.
      if (fluid.land && (foot(p) !== d[j+19] ||
          (d[j+19] && motor(p) && d[j+12] !== d[j+19]))) return false;
      if (hasMotor && motor(p)) {
        const jet = p.nodeType === N.JET;
        if (p.fouling > 0 || motorCapacity(body,p) !== d[j+12] ||
            (p.currentExertionLevel || 0) !== d[j+13] ||
            (jet ? p.jetData.currentMagnitude : p.swimmerActuation?.magnitude ?? 0) !== d[j+10] ||
            ((jet ? p.jetData.currentAngle : p.swimmerActuation?.angle) || 0) !== d[j+11] ||
            (jet && p.maxEffectiveJetVelocity !== d[j+14])) return false;
      }
    }
    for (const s of body.springs) {
      if ((s.muscleTension || 0) !== d[j+8] || s.detached || s.fray) return false;
      j += EDGE;
    }
  }
  if (plan.flexors) {
    if (!Number.isFinite(d[start+14] + d[start+15]) ||
        body.creatureEnergy !== d[start+12] || (body.energyCostFromMuscleWork ?? 0) !== d[start+13]) return false;
    for (const {bend,at} of plan.flexors)
      if (!Number.isFinite(d[at+10]) || bend.flexor.effort !== d[at+8] || bend.c.localReserve !== d[at+9]) return false;
    body.creatureEnergy = d[start+14];
    if (d[start+15] !== d[start+13]) body.energyCostFromMuscleWork = d[start+15];
    for (const {bend,at} of plan.flexors) bend.c.localReserve = d[at+10];
    batch.stats.meshFlexed++;
  } else if (!plan.accepted) depositShell(body, dt, body.spatialGrid?.surfaceTick, true, config.EVOLUTION_RULES);
  // The worker holds both balances. If a field invalidated its pose
  // above, the live solver still has the pre-work muscle reservation.
  const post = plan.accepted && d[start+20] && plan.owner.settlement;
  const resolved = post && d[post] > 0;
  const paid = resolved && body.muscles && config.CONTRACTILE_SPRINGS;
  if (paid) {
    body.creatureEnergy=d[post];
    body.energyCostFromMuscleWork=d[post+1];
    for (const s of body.muscles) if (s.muscleTension>0) s[reservedWork]=0;
    batch.stats.muscleBills++;
  }
  j += plan.l * BEND;
  for (let i = 0; i < d[start+2]; i++, j += WAKE)
    fluid.addVelocity(d[j], d[j+1], d[j+2], d[j+3], d[j+4]);
  let emitterScale;
  j = start + HEADER;
  for (let i = 0, k = batch.start; i < n; i++, j += POINT, k += stride) {
    const p = points[i];
    if (p.nodeType === N.EMITTER)
      emitterScale = body._emitDye(p, fluid, v[k+2], v[k+3], dyeState, emitterScale);
    if (hasMotor && motor(p)) {
      const x = d[j+15], y = d[j+16];
      setMotorFlow(p,x,y);
      if (x || y) {
        fluid.addVelocity(v[k+2], v[k+3], x, y, v[k+4]);
        noteFeeding(body, DISCHARGE);
        if (batch.settings.swimmerFeedback > 0) {
          const rx=d[j+17], ry=d[j+18], cx=b[h+4], cy=b[h+5];
          const angular=(p.pos.x-cx)*ry-(p.pos.y-cy)*rx;
          body.spatialGrid?.observeRecoil?.(body,p,rx,ry,angular,cx,cy,b[h+8],b[h+9]);
          body.spatialGrid?.observeBiteFlow?.recoil?.(p,rx,ry);
        }
      }
    }
    if (v[k+15] || v[k+16]) fluid.addVelocity(v[k+2], v[k+3], v[k+15], v[k+16], v[k+4]);
    if (paid) p.localReserve=d[post+3+i];
    p.pos.x = d[j+2];
    p.pos.y = d[j+3];
    p.prevPos.x = d[j+4];
    p.prevPos.y = d[j+5];
    p.force.x = p.force.y = 0;
  }
  if (body.muscles) {
    j = firstEdge;
    for (const s of body.springs) {
      if (s.muscleTension > 0) s.lengthAtActivation = d[j+9];
      j += EDGE;
    }
  }
  batch.publish(body);
  body.fluidCouplingSwimToFluidImpulse = d[start+8];
  if (d[start+3]) {
    body.rigidConstraintProjectionCorrections += d[start+3];
    body.rigidConstraintProjectionMaxRelativeError =
      Math.max(body.rigidConstraintProjectionMaxRelativeError, d[start+4]);
  }
  if (!Number.isNaN(d[start+5])) {
    body._tempVec1.x = d[start+5];
    body._tempVec1.y = d[start+6];
  }
  const stats = batch.stats;
  if (plan.accepted) {
    stats.ownerSolved++;
    stats.ownerSolvedPoints += n;
    if (hasMotor) stats.ownerMotors++;
  }
  plan.integrated = true;
  // Only the unchanged, staged owner's pose has the length and span
  // checks from the same solve. Dynamic edits stay on the live path.
  if (plan.accepted && d[start+20]) {
    batch.checked = body;
    plan.geometryAccepted = true;
    plan.musclePaid = !!paid;
    plan.transport = resolved && plan.verified===mesh.step && !plan.bud ? post : 0;
    plan.center.x = d[start+22];
    plan.center.y = d[start+23];
    plan.meals = null;
    if (d[start+NODE_END]>=0 && !body.onParticleBite) {
      const meals = plan.meals = plan.contacts;
      meals.data = d;
      meals.particles = batch.foodParticles;
      meals.first = d[start+FIRST];
      meals.start = d[start+NODE_END];
      meals.end = d[start+LINK_END];
      stats.mealMeshes = (stats.mealMeshes ?? 0)+1;
      stats.mealSearches = (stats.mealSearches ?? 0) + Number(meals.first>0);
      stats.nodeCandidates = (stats.nodeCandidates ?? 0) + (meals.start-meals.first)/4;
      stats.linkCandidates = (stats.linkCandidates ?? 0) + (meals.end-meals.start)/4;
    }
    batch.committedGeometry = plan;
    stats.checkedMeshes = (stats.checkedMeshes ?? 0)+1;
  }
  stats.meshBodies++;
  stats.meshPoints += n;
  if (d[start+9]) stats.meshReused++;
  if (d[start+9] === 2) {
    stats.meshResumed++;
    stats.meshResumedPoints += n;
  }
  return true;
}

// Keep the real springs, mass points and joint references in this worker.
// The monotonic arena generation distinguishes compaction and world reloads.
// Workers receive new JS wrappers for the same shared buffers every tick.
const caches = new WeakMap();
const recoilRecorder = {
  observeRecoil(body,p,x,y) {
    p.rx=x;
    p.ry=y;
  },
};
function decode(d,start,n) {
  const body = SoftBody.forRestore();
  body._tempVec1 = new Vec2();
  // Keep observations local until the host accepts the whole solve.
  // A late solve must never produce a second push in the live inspector.
  body.spatialGrid = recoilRecorder;
  body._markUnstable = () => { body.isUnstable = true; };
  const points = body.massPoints = [], edges = body.springs = [], bends = body.bends = [];
  // Both the passive and funded copies belong to a single mesh plan.
  // Topology replacement decodes new copies, including on lane migration.
  const topology = body[residentTopology] = {
    rigid: [], maxWeight: 0, maxDegreePerMass: 0, dt: NaN, steps: 0,
  };
  body.numSwimmerNodes = body.numJetNodes = body.numEmitterNodes = 0;
  let j = start + HEADER;
  for (let i = 0; i < n; i++, j += POINT) {
    const p = Object.assign(MassPoint.forRestore(), {
      pos:new Vec2(), prevPos:new Vec2(), force:new Vec2(), isGrabbing:false, reefGripOnly:true, canBeGrabber:true,
      radius:d[j], invMass:d[j+1], mass:d[j+7], movementType:d[j+8],
      linkCount:d[j+6] >> 8, rigidLinkCount:d[j+6] & 255,
      // Emission stays with the host's paid reservoir.
      nodeType:d[j+9] === N.EMITTER ? -1 : d[j+9],
    });
    topology.maxDegreePerMass = Math.max(topology.maxDegreePerMass, p.linkCount * p.invMass);
    if (p.nodeType === N.FOOT) p.footActuation = {};
    if (p.nodeType === N.JET) { p.jetData = {}; body.numJetNodes++; }
    if (p.nodeType === N.SWIMMER) { p.swimmerActuation = {}; body.numSwimmerNodes++; }
    points.push(p);
  }
  for (let i=0; i<d[start]; i++,j+=EDGE) {
    const edge = Object.assign(Spring.forRestore(), {
      p1:points[d[j]], p2:points[d[j+1]], isRigid:!!d[j+2], stiffness:d[j+3],
      dampingFactor:d[j+4], restLength:d[j+5], girth:d[j+6], flex:d[j+7],
    });
    edges.push(edge);
    if (edge.isRigid) topology.rigid.push(edge);
    topology.maxWeight = Math.max(topology.maxWeight, edge.stiffness + 2 * edge.dampingFactor);
  }
  let flexors;
  for (let i=0; i<d[start+1]; i++,j+=BEND) {
    const bend = {a:points[d[j]],b:points[d[j+1]],c:points[d[j+2]],
      cos:d[j+3],sin:d[j+4],k:d[j+5],count:d[j+6]};
    if (d[j+7]) {
      bend.flexor = {sign:d[j+7], effort:0};
      (flexors ??= []).push({bend,at:j});
    }
    bends.push(bend);
  }
  return { body, flexors, cursor:j, step:-1 };
}

// The passive mesh and the funded copy can run on different turns. Each
// refreshes from the current opening, even after a missed or migrated job.
function refreshGrowth(body, d, start, tip) {
  const points = body.massPoints, point = points[tip];
  let k = start + HEADER + tip*POINT;
  point.radius = d[k];
  point.invMass = d[k+1];
  point.mass = d[k+7];
  // applyBends uses the fraction elapsed to ramp the new hinge's torque.
  const m = body.maturation ??= {active:{point, seconds:1}};
  m.active.elapsed = d[start+PROGRESS];
  k = start + HEADER + points.length*POINT;
  for (const s of body.springs) {
    s.restLength = d[k+5];
    k += EDGE;
  }
  const topology = body[residentTopology];
  topology.maxDegreePerMass = 0;
  for (const p of points)
    topology.maxDegreePerMass = Math.max(topology.maxDegreePerMass,p.linkCount*p.invMass);
  topology.dt = NaN;
}

const reserves = {};
// Compute transport on each worker's settled mesh before releasing the
// slot. A meal, birth, cut, collision or growth can invalidate transport
// independently of the already completed movement.
function finishOwner(state,d) {
  const {body,input}=state, at=input.settlement;
  if (config.CONTRACTILE_SPRINGS && body.muscles) debitMuscleWork(body);
  d[at]=body.creatureEnergy;
  if (!(body.creatureEnergy>0)) return;
  d[at+1]=body.energyCostFromMuscleWork;
  d[at+2]=body.currentMaxEnergy;
  let j=at+3;
  for (const p of body.massPoints) d[j++]=p.localReserve;
  circulate(body,reserves,true);
  for (const p of body.massPoints) d[j++]=p.localReserve;
}

export function transportFor(batch,body,slot) {
  const plan=batch.owners[slot];
  if (!plan?.geometryAccepted || !plan.transport || !matchesPlan(body,plan) || body.isUnstable) return;
  const at=plan.transport, d=batch.mesh.data, n=plan.n;
  if (body.creatureEnergy!==d[at] || body.currentMaxEnergy!==d[at+2]) return;
  // Validate all inputs before replacing any balance. In particular a
  // collision can move cells without changing their total energy.
  for (let i=0,k=plan.start+HEADER; i<n; i++,k+=POINT) {
    const p=plan.points[i];
    if (p.localReserve!==d[at+3+i] || p.pos.x!==d[k+2] || p.pos.y!==d[k+3] ||
        p.radius!==d[k] || p.detached) return;
  }
  for (let i=0;i<n;i++) plan.points[i].localReserve=d[at+3+n+i];
  batch.stats.transportBodies++;
  batch.stats.transportPoints+=n;
  return plan.graph;
}

export function sampleMeshes(field, job, stride, bodyStride) {
  const { mesh, settings, values:v, meta:b } = job;
  const { data:d, offsets, parametersForStep } = mesh;
  Object.assign(config, parametersForStep);
  let cache = caches.get(field);
  if (cache?.generation !== mesh.generation) {
    cache = { generation:mesh.generation, plans:new Map() };
    caches.set(field,cache);
  }
  const water = Object.create(field);
  if (job.owners) installOwners(cache.plans, job.owners, water, decode);
  water.Vx = job.Vx;
  water.Vy = job.Vy;
  let cursor, first, row, dragging;
  water.addVelocity = (x,y,u,v,index) => {
    if (!dragging) return;
    d[cursor++] = x; d[cursor++] = y;
    d[cursor++] = u; d[cursor++] = v;
    d[cursor++] = index;
  };
  // The ordinary propulsion solver reads the published water and computes
  // motor flow and recoil. Only link wakes need variable-length storage.
  const samples = {
    food:job.food,
    settings, matches() { return this; }, publish() {},
    stats:{},
    maintenance(body) {
      if (!validRates(d,this.rates,body,config)) return;
      this.rateStart=this.rates+RATE_HEADER;
      return d;
    },
    gridX:i=>v[first+stride*i+2], gridY:i=>v[first+stride*i+3],
    index:i=>v[first+stride*i+4], ground:i=>v[first+stride*i+5],
    motion(frame) {
      dragging = false;
      frame.cx=b[row+4]; frame.cy=b[row+5]; frame.dx=b[row+6]; frame.dy=b[row+7];
      frame.inverseMass=b[row+8]; frame.inverseInertia=b[row+9]; frame.turn=b[row+10];
    },
    apply(i,p) {
      const k=first+stride*i;
      p.prevPos.x=v[k+11]; p.prevPos.y=v[k+12];
      p.force.x+=v[k+13]; p.force.y+=v[k+14];
    }
  };
  // Publish the next body due to move first. The world consumes each
  // range in descending order and never waits on a late prediction.
  for (let ordinal=job.to/bodyStride-1; ordinal>=job.from/bodyStride; ordinal--) {
    const slot=job.order ? job.order[ordinal] : ordinal, start=offsets[slot];
    row = slot * bodyStride;
    const owned = job.motion && mesh.status[slot] === FUNDING;
    if (start < 0 || (job.motion && !owned && mesh.status[slot] !== PENDING)) continue;
    first=b[row];
    let state=cache.plans.get(start);
    const resident = !!state;
    if (!state) {
      state = decode(d,start,(b[row+bodyStride]-first)/stride);
      cache.plans.set(start,state);
    }
    if (owned) state = state.owner;
    const {body}=state;
    const points=body.massPoints;
    if (!job.motion) {
      sampleRates(state,d,state.cursor + WAKE * body.springs.length,points.length,field,v,first,stride,
        settings.dt,parametersForStep.DYES_ENABLED);
      if (mesh.status[slot] !== EARLY) continue;
    }
    if (d[start+BUD] >= 0) refreshGrowth(body,d,start,d[start+BUD]);
    if (d[start+DAMAGE] || state.damaged) {
      let at = start + HEADER + POINT*points.length;
      for (const s of body.springs) {
        s.fray = d[start+DAMAGE] ? d[at+10] : 0;
        at += EDGE;
      }
      state.damaged = !!d[start+DAMAGE];
    }
    const same = d[start+10] && state.step === mesh.step-1;
    d[start+9] = same ? 2 : resident && state.used ? 1 : 0;
    state.used = true;
    let j=start+HEADER;
    for (let i=0,k=first; i<points.length; i++,j+=POINT,k+=stride) {
      const p=points[i];
      if (!same) {
        p.pos.x=v[k]; p.pos.y=v[k+1];
        p.prevPos.x=v[k+6]; p.prevPos.y=v[k+7];
      }
      p.force.x=d[j+20];
      p.force.y=d[j+21];
      if (owned) continue;
      p.isGrabbing = d[j+19] > 0;
      if (p.isGrabbing) p.localPower=d[j+19];
      if (p.nodeType === N.FOOT) {
        p.footActuation.magnitude=d[j+10];
        p.footActuation.angle=d[j+11];
      }
      if (motor(p)) {
        p.localPower=d[j+12];
        p.currentExertionLevel=d[j+13];
        if (p.nodeType===N.JET) {
          p.jetData.currentMagnitude=d[j+10];
          p.jetData.currentAngle=d[j+11];
          p.maxEffectiveJetVelocity=d[j+14];
        } else {
          p.swimmerActuation.magnitude=d[j+10];
          p.swimmerActuation.angle=d[j+11];
        }
      }
    }
    if (!owned) for (const s of body.springs) {
      s.muscleTension=d[j+8];
      j+=EDGE;
    }
    if (!owned && state.flexors) {
      body.creatureEnergy = d[start+12];
      body.energyCostFromMuscleWork = d[start+13];
      for (const {bend,at} of state.flexors) {
        bend.flexor.effort = d[at+8];
        bend.c.localReserve = d[at+9];
      }
    }
    body.waterCoupling=b[row+3];
    body.motorImpulseMagnitudeCap=d[start+7];
    body.isUnstable=false;
    body.motionGuardAccelerationClampEvents=body.motionGuardVelocityClampEvents=0;
    body.motionGuardPositionResets=body.motionGuardNonFiniteForceResets=0;
    body.rigidConstraintProjectionCorrections=body.rigidConstraintProjectionMaxRelativeError=0;
    body._tempVec1.x=NaN;
    cursor=state.cursor;
    dragging=true;
    if (owned) {
      samples.rates=state.cursor + WAKE * body.springs.length;
      if (!fundOwner(state,d,water,samples,settings.dt)) {
        state.step = -1;
        Atomics.store(mesh.status,slot,LOCAL);
        continue;
      }
      // The paid stroke, potentially curtailed by low local reserves,
      // now drives this same worker's actual motion and spring solve.
      state.start = start;
      // Its tissue receipt already carries the paid motor, foot and
      // spring state. Only the pivot's pre-solve balance is still needed.
      hingeInputs(body,d,state);
    }
    body._performPhysicalUpdates(settings.dt,water,{},samples,true);
    if (!body.isUnstable && !body.motionGuardAccelerationClampEvents && !body.motionGuardVelocityClampEvents &&
        !body.motionGuardPositionResets && !body.motionGuardNonFiniteForceResets) {
      state.step=d[start+11]=mesh.step;
      d[start+2]=(cursor-state.cursor)/WAKE;
      d[start+3]=body.rigidConstraintProjectionCorrections;
      d[start+4]=body.rigidConstraintProjectionMaxRelativeError;
      d[start+5]=body._tempVec1.x;
      d[start+6]=body._tempVec1.y;
      d[start+8]=body.fluidCouplingSwimToFluidImpulse;
      if (state.flexors) {
        d[start+14] = body.creatureEnergy;
        d[start+15] = body.energyCostFromMuscleWork;
        for (const {bend,at} of state.flexors) d[at+10] = bend.c.localReserve;
      }
      j=start+HEADER;
      let left=Infinity, right=-Infinity, top=Infinity, bottom=-Infinity, k=first;
      let sumX=0, sumY=0, extent=0;
      for (const p of points) {
        if (!Number.isFinite(p.pos.x+p.pos.y+p.prevPos.x+p.prevPos.y)) {
          // Reject before publishing even if the integrator didn't flag
          // this pose. Invalidate both versions of the resident stamp.
          state.step=d[start+11]=-1;
          d[start+2]=-1;
          break;
        }
        const r=p.radius;
        sumX+=p.pos.x;
        sumY+=p.pos.y;
        extent=Math.max(extent,Math.max(Math.abs(p.pos.x-v[k]),Math.abs(p.pos.y-v[k+1])) +
          r*config.BODY_REPULSION_RADIUS_FACTOR);
        left=Math.min(left,Math.min(v[k],p.pos.x)-r);
        right=Math.max(right,Math.max(v[k],p.pos.x)+r);
        top=Math.min(top,Math.min(v[k+1],p.pos.y)-r);
        bottom=Math.max(bottom,Math.max(v[k+1],p.pos.y)+r);
        k+=stride;
        d[j+2]=p.pos.x; d[j+3]=p.pos.y;
        d[j+4]=p.prevPos.x; d[j+5]=p.prevPos.y;
        if (motor(p)) {
          const flow=motorFlow(p);
          d[j+15]=flow.x;
          d[j+16]=flow.y;
          d[j+17]=p.rx ?? 0;
          d[j+18]=p.ry ?? 0;
        }
        j+=POINT;
      }
      if (state.step === mesh.step) {
        d[start+16]=left; d[start+17]=right; d[start+18]=top; d[start+19]=bottom;
        // The swept span bounds the final span. A possible clamp still
        // runs in turn, after feeding and before growth, with live cells.
        const span=points.length*config.MAX_SPAN_PER_POINT_FACTOR;
        const kill=config.SPRING_OVERSTRETCH_KILL_ENABLED===true;
        const clamp=config.EDGE_LENGTH_HARD_CAP_ENABLED!==false;
        let stable=owned && (points.length<=2 || (right-left<=span && bottom-top<=span));
        const cap=Math.max(1.01,Number(config.EDGE_LENGTH_HARD_CAP_FACTOR)||1.01);
        for (const s of body.springs) {
          if (stable && (kill || clamp)) {
            const x=s.p1.pos.x-s.p2.pos.x, y=s.p1.pos.y-s.p2.pos.y;
            const length=Math.sqrt(x*x+y*y);
            if ((clamp && !(length<=Math.max(1e-9,s.restLength)*cap)) ||
                (kill && !(length<=s.restLength*config.MAX_SPRING_STRETCH_FACTOR))) stable=false;
          }
          if (s.muscleTension>0) d[j+9]=s.lengthAtActivation;
          j+=EDGE;
        }
        d[start+20]=+stable;
        if (stable) {
          d[start+21]=extent;
          d[start+22]=sumX/points.length;
          d[start+23]=sumY/points.length;
          searchMeals(body,job.food,d,start);
          finishOwner(state,d);
        }
      }
    } else state.step=-1;
    if (job.motion) {
      const complete = owned ? (state.step === mesh.step ? FUNDED : LOCAL) : READY;
      Atomics.store(mesh.status,slot,complete);
    }
  }
}

// Repair spends only this organism's reserves. Preflight every damaged
// link before doing any work: even a single tear needs the ordered pass
// to release tissue, change topology and consume its random draws.
function stageRepairs(body, plan, d, dt) {
  for (const edge of body.springs) if (edge.detached || tearRatio(edge) >= 1) return false;
  advanceWounds(body,dt);
  let k = plan.start + HEADER + POINT*plan.n;
  for (const edge of body.springs) {
    d[k+10] = edge.fray ?? 0;
    k += EDGE;
  }
  d[plan.start+DAMAGE] = 1;
  return true;
}

// Decide and pay once against the shared sensory snapshot. Keep food,
// growth, reproduction and the actual deposition of every wake in that turn.
export function stageMotion(job,stride,batch,prepared,population,field,dt,draws,tick,owners) {
  const { status, data } = job.mesh;
  let queued=0;
  for (let ordinal=job.to/stride-1; ordinal>=job.from/stride; --ordinal) {
    const i = job.order ? job.order[ordinal] : ordinal;
    if (status[i] !== PENDING) continue;
    const b=population[i], plan=batch.owners[i];
    if (!matchesPlan(b,plan) || b.isUnstable || b[TRIAL] || b.updateSelf!==SoftBody.prototype.updateSelf) {
      status[i] = LOCAL;
      continue;
    }
    const repair = b.springs.some(s=>s.fray>0 || s.coat<s.armor || s.detached);
    if (repair && !(owners && plan.owner && batch.verifyOnce && b.motionGene &&
        b._prepareMotion === SoftBody.prototype._prepareMotion &&
        b._prepareCommands === SoftBody.prototype._prepareCommands)) {
      status[i] = LOCAL;
      continue;
    }
    // Neural decisions still run at the ordinary turn. Put their held
    // commands in the second pass too. Speculative strokes must not
    // delay water samples for every animal when all controllers are neural.
    if (!b.motionGene) {
      commands(b,data,plan);
      queued++;
      continue;
    }
    const cells=batch.at(i,b.massPoints);
    if (!cells) { status[i] = LOCAL; continue; }
    if (repair && !stageRepairs(b,plan,data,dt)) { status[i] = LOCAL; continue; }
    prepared[i]=plan;
    const owner=plan.owner;
    if (owners && owner && b._prepareMotion === SoftBody.prototype._prepareMotion) {
      // A controller that cannot draw randomness can stay with its mesh.
      // On a rejected or late proposal the live clocks are still untouched.
      plan.remote = !!(owner.steering && batch.verifyOnce && !b.onParticleBite &&
        b._finishMotion===SoftBody.prototype._finishMotion &&
        packSteering(b,owner.steering,cells,data,
          owner.lane===job.lane && owner.commandTick===tick-1,owners.light));
      if (!plan.remote) withRandomSource(draws.update(b.id,tick),()=>b._prepareCommands(dt,field,cells,true));
      if (!b.isUnstable && prepareOwner(plan,field,data,owners,job.lane,tick)) {
        data[plan.start+7] = b.motorImpulseMagnitudeCap ?? 1;
        status[i] = FUNDING;
        plan.proposed = plan.due = true;
        if (batch.verifyOnce && b._prepareCommands===SoftBody.prototype._prepareCommands &&
            b._finishMotion===SoftBody.prototype._finishMotion && !b.onParticleBite)
          plan.verified=job.mesh.step;
        plan.opening = b.creatureEnergy;
        queued++;
        continue;
      }
      if (plan.remote) {
        plan.remote=false;
        b._prepareCommands(dt,field,cells,true);
      }
      plan.dye=b._updateEnergyBudget(dt,field,b.nutrientField,b.lightField,cells);
    } else plan.dye=withRandomSource(draws.update(b.id,tick),()=>b._prepareMotion(dt,field,cells,true));
    if (b.isUnstable) { status[i] = LOCAL; continue; }
    // A flexor spends its pivot's reserve at every substep. Settle shell
    // maintenance first, exactly as in the serial path, even on fallback.
    if (plan.flexors) depositShell(b,dt,b.spatialGrid?.surfaceTick,true,config.EVOLUTION_RULES);
    commands(b,data,plan);
    queued++;
  }
  return queued;
}

// Settle just before the body's turn, while the other workers continue
// integrating their own animals. Never use a stale balance or pay twice.
export function settleTurn(batch,i,plan,field,dt,cells) {
  const { data, status } = batch.mesh, stats = batch.stats;
  const body=plan.body;
  plan.due = false;
  const result=Atomics.load(status,i);
  if (result === FUNDED && cells && body.creatureEnergy === plan.opening && matchesPlan(body,plan)) {
    settleOwner(plan,data,dt,stats);
    plan.accepted=true;
    stats.ownerBills++;
    if (plan.remote) {
      stats.commandBodies++;
      stats.commandPoints += plan.n;
    }
    if (plan.bud) stats.growingBills = (stats.growingBills ?? 0) + 1;
    if (data[plan.start+DAMAGE]) stats.repairBills = (stats.repairBills ?? 0) + 1;
    if (plan.owner.carried) stats.ownerCarried++;
    stats.ownerPoints += plan.n;
  } else {
    if (result === FUNDING) {
      // Skip a queued job if this body has already reached its turn.
      // An in-progress solve can finish privately. accepted stays false.
      Atomics.compareExchange(status,i,FUNDING,LOCAL);
      stats.ownerLate++;
    }
    else stats.ownerRejected++;
    if (plan.remote) {
      stats.commandMisses++;
      body._prepareCommands(dt,field,cells,true);
    }
    plan.dye=body._updateEnergyBudget(dt,field,body.nutrientField,body.lightField,cells);
  }
  if (plan.flexors && !plan.accepted && !body.isUnstable)
    depositShell(body,dt,body.spatialGrid?.surfaceTick,true,config.EVOLUTION_RULES);
}
