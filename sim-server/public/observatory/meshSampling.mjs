// Predict one free mesh trajectory alongside the coasting pass. The world
// retains ownership of the living cells and commits only if their mechanical
// inputs still agree at the body's turn. No result survives the current tick.
import config from '../full-sim/js/config.js';
import { Vec2 } from '../full-sim/js/utils.js';
import { MassPoint } from '../full-sim/js/classes/MassPoint.js';
import { Spring } from '../full-sim/js/classes/Spring.js';
import { SoftBody } from '../full-sim/js/classes/SoftBody.js';
import { applyLinkDrag } from '../full-sim/js/engine/linkDrag.mjs';
import { FLEXION_RULES } from '../full-sim/js/engine/flexion.mjs';
import { depositShell } from '../full-sim/js/classes/livingSurface.mjs';

const parameters = [
  'EVOLUTION_RULES', 'IS_WORLD_WRAPPING', 'FORCE_ALL_SPRINGS_RIGID',
  'INTRA_BODY_REPULSION_ENABLED', 'INTRA_BODY_REPULSION_STRENGTH',
  'INTRA_BODY_REPULSION_RADIUS_FACTOR', 'INTRA_BODY_REPULSION_SKIP_CONNECTED',
  'PHYSICS_MOTION_GUARD_ENABLED', 'PHYSICS_NONFINITE_FORCE_ZERO',
  'PHYSICS_MAX_ACCELERATION_MAGNITUDE', 'PHYSICS_MAX_IMPLICIT_VELOCITY_PER_STEP',
  'RIGID_CONSTRAINT_PROJECTION_ENABLED', 'RIGID_CONSTRAINT_PROJECTION_ITERATIONS',
  'RIGID_CONSTRAINT_MAX_RELATIVE_ERROR', 'MAX_PIXELS_PER_FRAME_DISPLACEMENT',
];
// One record per candidate: spring and joint counts, wake count, rigid
// correction totals and final solver scratch. Each point supplies its radius
// and inverse mass, and receives four coordinates. Each link can emit one wake.
const HEADER = 7, POINT = 7, EDGE = 8, BEND = 7, WAKE = 5;
const shared = n => new Float64Array(new SharedArrayBuffer(8 * n));

export class MeshBatch {
  plans = new WeakMap();
  next = 0;
  used = 0;
  begin(population, settings) {
    // The mechanical plan is immutable after a bud has matured. Pack it
    // once, release dead owners weakly and compact when holes exceed a
    // third of the arena. No historical mesh references travel to workers.
    if (this.next > Math.max(16384, this.used * 1.5)) {
      this.plans = new WeakMap();
      this.next = 0;
    }
    this.used = this.count = 0;
    this.settings = settings;
    if (!this.offsets || this.offsets.length < population.length)
      this.offsets = new Int32Array(new SharedArrayBuffer(4 * (population.length + 256)));
  }

  pack(body, slot) {
    this.offsets[slot] = -1;
    const points = body.massPoints, n = points.length;
    if (n < 2 || n > 10 || !body.springs?.length || body.numSwimmerNodes || body.numJetNodes ||
        body.numEmitterNodes || body.muscles?.[0]?.muscleTension > 0) return;
    if (body.maturation?.active) {
      this.plans.delete(body);
      return;
    }
    const edges = body.springs, joints = body.bends, m = edges.length, l = joints?.length ?? 0;
    const plan = this.plans.get(body);
    if (plan && plan.points === points && plan.edges === edges && plan.joints === joints &&
        plan.n === n && plan.m === m && plan.l === l) {
      this.data[plan.start+2] = -1;
      this.offsets[slot] = plan.start;
      this.used += plan.size;
      this.count++;
      return;
    }
    if (body._integrateSprings !== SoftBody.prototype._integrateSprings) return;
    const start = this.next, end = start + HEADER + POINT * n + (EDGE + WAKE) * m + BEND * l;
    if (!this.data || end > this.data.length) {
      const bigger = shared(Math.max(16384, 2 * end));
      if (this.data) bigger.set(this.data);
      this.data = bigger;
    }
    const d = this.data;
    d[start] = m;
    d[start+1] = l;
    d[start+2] = -1;
    let j = start + HEADER;
    for (const p of points) {
      if (p.isFixed || p.detached || !(p.invMass > 0)) return;
      d[j] = p.radius;
      d[j+1] = p.invMass;
      d[j+6] = 0;
      j += POINT;
    }
    for (const s of edges) {
      if (s.detached || s.fray || s.muscleTension > 0 || s.girth === undefined) return;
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
      const degree = 256 + +s.isRigid;
      d[start+HEADER+POINT*a+6] += degree;
      d[start+HEADER+POINT*b+6] += degree;
      j += EDGE;
    }
    for (let i = 0; i < l; i++) {
      const bend = joints[i];
      if (bend.flexor) return;
      const a = points.indexOf(bend.a), b = points.indexOf(bend.b), c = points.indexOf(bend.c);
      if (a < 0 || b < 0 || c < 0) return;
      d[j] = a;
      d[j+1] = b;
      d[j+2] = c;
      d[j+3] = bend.cos;
      d[j+4] = bend.sin;
      d[j+5] = bend.k;
      d[j+6] = bend.count;
      j += BEND;
    }
    this.offsets[slot] = start;
    this.plans.set(body, { points, edges, joints, n, m, l, start, size:end-start });
    this.used += end - start;
    this.next = end;
    this.count++;
  }

  job(stats) {
    stats.meshCandidates = (stats.meshCandidates ?? 0) + this.count;
    stats.meshBodies ??= 0;
    stats.meshPoints ??= 0;
    if (!this.count) return;
    const parametersForStep = {};
    for (const key of parameters) parametersForStep[key] = this.settings[key];
    return { offsets:this.offsets, data:this.data, parametersForStep };
  }
}

// Material constants, maturity and connectivity are frozen between the
// launch and the turn, except for cuts (which reduce the number of links).
// Check dynamic changes before emitting ANY wake or touching the live mesh.
export function commitMesh(batch, body, fluid, waterStride, dt) {
  const mesh = batch.mesh, start = mesh.offsets[batch.slot], d = mesh.data;
  if (start < 0 || d[start+2] < 0 || body.springs.length !== d[start] ||
      (body.bends?.length ?? 0) !== d[start+1]) return false;
  const v = batch.values, b = batch.meta, h = batch.offset;
  if (b[h+1] !== body.fluidEntrainment || b[h+2] !== body.fluidCurrentStrength ||
      b[h+3] !== (body.waterCoupling ?? 1) || dt !== batch.settings.dt) return false;
  const points = body.massPoints, n = points.length;
  let j = start + HEADER;
  for (let i = 0, k = batch.start; i < n; i++, j += POINT, k += waterStride) {
    const p = points[i];
    // Require the live joint counters to agree with the static incidence
    // before trusting the worker's drag. The first tick after growth or
    // surgery rebuilds those counters on the ordinary path.
    if (p.prevPos.x !== v[k+6] || p.prevPos.y !== v[k+7] || p.mass !== v[k+8] ||
        p.movementType !== v[k+10] || p.radius !== d[j] || p.invMass !== d[j+1] ||
        p.linkCount * 256 + p.rigidLinkCount !== d[j+6] || p.force.x !== 0 || p.force.y !== 0 ||
        p.isGrabbing || p.planted || p.detached) return false;
  }
  for (const s of body.springs) if (s.muscleTension > 0 || s.detached || s.fray) return false;
  depositShell(body, dt, body.spatialGrid?.surfaceTick, true, config.EVOLUTION_RULES);
  j += d[start] * EDGE + d[start+1] * BEND;
  for (let i = 0; i < d[start+2]; i++, j += WAKE)
    fluid.addVelocity(d[j], d[j+1], d[j+2], d[j+3], d[j+4]);
  j = start + HEADER;
  for (let i = 0, k = batch.start; i < n; i++, j += POINT, k += waterStride) {
    const p = points[i];
    if (v[k+15] || v[k+16]) fluid.addVelocity(v[k+2], v[k+3], v[k+15], v[k+16], v[k+4]);
    p.pos.x = d[j+2];
    p.pos.y = d[j+3];
    p.prevPos.x = d[j+4];
    p.prevPos.y = d[j+5];
    p.force.x = p.force.y = 0;
  }
  batch.publish(body);
  body.fluidCouplingSwimToFluidImpulse = 0;
  if (d[start+3]) {
    body.rigidConstraintProjectionCorrections += d[start+3];
    body.rigidConstraintProjectionMaxRelativeError =
      Math.max(body.rigidConstraintProjectionMaxRelativeError, d[start+4]);
  }
  if (!Number.isNaN(d[start+5])) {
    body._tempVec1.x = d[start+5];
    body._tempVec1.y = d[start+6];
  }
  batch.stats.meshBodies++;
  batch.stats.meshPoints += n;
  return true;
}

// Reuse real solver objects on the worker, keeping its inputs separate
// from all live objects. Clamp and instability cases take the serial path
// so guard telemetry and any diagnostics stay with their original owner.
function solver() {
  const body = SoftBody.forRestore();
  body._tempVec1 = new Vec2();
  body._markUnstable = () => { body.isUnstable = true; };
  const points = body.massPoints = [], edges = body.springs = [], bends = body.bends = [];
  const cells = [], links = [], joints = [];
  return { body, points, edges, bends, cells, links, joints };
}
let scratch;

export function sampleMeshes(field, job, waterStride, bodyStride) {
  const { mesh, settings, values:v, meta:b } = job;
  const { data:d, offsets, parametersForStep } = mesh;
  // The drift worker owns an independent engine config. Synchronous harnesses
  // run on the world thread with these same settings already installed.
  Object.assign(config, parametersForStep);
  const { body, points, edges, bends, cells, links, joints } = scratch ??= solver();
  const water = Object.create(field);
  water.Vx = job.Vx;
  water.Vy = job.Vy;
  let cursor, first;
  water.addVelocity = (x, y, u, v, index) => {
    d[cursor++] = x;
    d[cursor++] = y;
    d[cursor++] = u;
    d[cursor++] = v;
    d[cursor++] = index;
  };
  const terrain = water.land ? water : null;
  const samples = { ground: i => v[first + waterStride*i + 5] };
  for (let row = job.from; row < job.to; row += bodyStride) {
    const start = offsets[row/bodyStride];
    if (start < 0) continue;
    first = b[row];
    const n = points.length = (b[row + bodyStride] - first) / waterStride;
    const m = edges.length = d[start], l = bends.length = d[start+1];
    let j = start + HEADER, maxWeight = 0, maxDegree = 0;
    for (let i = 0, k = first; i < n; i++, k += waterStride, j += POINT) {
      const p = points[i] = cells[i] ??= Object.assign(MassPoint.forRestore(), {
        pos:new Vec2(), prevPos:new Vec2(), force:new Vec2(), isGrabbing:false,
      });
      p.pos.x = v[k];
      p.pos.y = v[k+1];
      p.prevPos.x = v[k+6];
      p.prevPos.y = v[k+7];
      p.force.x = p.force.y = p.linkCount = 0;
      p.movementType = v[k+10];
      p.mass = v[k+8];
      p.radius = d[j];
      p.invMass = d[j+1];
    }
    for (let i = 0; i < m; i++, j += EDGE) {
      const s = edges[i] = links[i] ??= Spring.forRestore();
      s.p1 = points[d[j]];
      s.p2 = points[d[j+1]];
      s.p1.linkCount++;
      s.p2.linkCount++;
      s.isRigid = !!d[j+2];
      s.stiffness = d[j+3];
      s.dampingFactor = d[j+4];
      s.restLength = d[j+5];
      s.girth = d[j+6];
      s.flex = d[j+7];
      maxWeight = Math.max(maxWeight, s.stiffness + 2 * s.dampingFactor);
    }
    for (let i = 0; i < l; i++, j += BEND) {
      const bend = bends[i] = joints[i] ??= {};
      bend.a = points[d[j]];
      bend.b = points[d[j+1]];
      bend.c = points[d[j+2]];
      bend.cos = d[j+3];
      bend.sin = d[j+4];
      bend.k = d[j+5];
      bend.count = d[j+6];
    }
    cursor = j;
    if (config.EVOLUTION_RULES >= FLEXION_RULES) applyLinkDrag(body, water, settings, b[row+3], true);
    const wakes = (cursor - j) / WAKE;
    for (let i = 0, k = first; i < n; i++, k += waterStride) {
      const p = points[i];
      maxDegree = Math.max(maxDegree, p.linkCount * p.invMass);
      if (terrain && (water.land[v[k+4]] === 1 || v[k+5] === 1)) continue;
      p.prevPos.x = v[k+11];
      p.prevPos.y = v[k+12];
      p.force.x += v[k+13];
      p.force.y += v[k+14];
    }
    body.isUnstable = false;
    body.motionGuardAccelerationClampEvents = body.motionGuardVelocityClampEvents = 0;
    body.motionGuardPositionResets = body.motionGuardNonFiniteForceResets = 0;
    body.rigidConstraintProjectionCorrections = body.rigidConstraintProjectionMaxRelativeError = 0;
    body._tempVec1.x = NaN;
    body._integrateSprings(settings.dt, terrain, samples, true, maxWeight, maxDegree);
    if (body.isUnstable || body.motionGuardAccelerationClampEvents || body.motionGuardVelocityClampEvents ||
        body.motionGuardPositionResets || body.motionGuardNonFiniteForceResets) continue;
    d[start+2] = wakes;
    d[start+3] = body.rigidConstraintProjectionCorrections;
    d[start+4] = body.rigidConstraintProjectionMaxRelativeError;
    d[start+5] = body._tempVec1.x;
    d[start+6] = body._tempVec1.y;
    j = start + HEADER;
    for (const p of points) {
      d[j+2] = p.pos.x;
      d[j+3] = p.pos.y;
      d[j+4] = p.prevPos.x;
      d[j+5] = p.prevPos.y;
      j += POINT;
    }
  }
}
