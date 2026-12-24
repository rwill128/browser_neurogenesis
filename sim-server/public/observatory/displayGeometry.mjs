import { readAffinity } from './affinityPacket.mjs';
import { readLink } from './linkPacket.mjs';
import { readArmorPoint } from './claspState.mjs';
import { readWeaponPoint } from './weaponState.mjs';
import { readFangState } from './fangState.mjs';
import { PERIODIC_RULES } from '../full-sim/js/engine/topology.mjs';
import { readImpact, readFrameSite, readSegmentSite, readPivot } from './impactView.mjs';
import { readFangStrength } from './fangGeometry.mjs';
import { readShell } from './surfaceView.mjs';
import { readFoodMotion } from './foodMotion.mjs';
import { readRemnant } from './remnantView.mjs';
import { setMotorFlow, forgetMotorFlow } from '../full-sim/js/classes/motorFlow.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { FOOT_RULES } from '../full-sim/js/engine/land.mjs';

export const POINT = 6,
  MOTE = 7,
  FOOD = 4;

// Read the type without unpacking every point on the body.
export function pointRole(b,i){
  if(!b || !Number.isSafeInteger(i) || i<0 || i>=(b.cellCount??b.massPoints.length))return;
  return b.source?.points ? b.source.points[b.pointOffset+i*POINT+3]>>2 : b.massPoints[i].nodeType;
}

// A float32 stores each 24-bit integer exactly. Split one scalar between
// effort and actual traction. Reserve zero for no push, even at the shore
// where muscular effort can produce an arbitrarily small positive force.
// The selected inspector and the simulation checkpoint retain full precision.
const quantize = x => x > 0 ? Math.max(1, Math.round(x * 4095)) : 0;
export function packFoot(p) {
  return 4096 * quantize(p.currentExertionLevel) + quantize(p.footActuation.magnitude);
}

export function validFoot(angle, packed) {
  return Number.isFinite(angle) && Number.isInteger(packed) && packed >= 0 && packed < 0x1000000;
}

// The recording finder can inspect traction without materializing a mesh.
export function footPush(body, i) {
  if (pointRole(body, i) !== NodeType.FOOT) return 0;
  return body.source?.points
    ? (body.source.points[body.pointOffset + i * POINT + 5] & 4095) / 4095
    : body.massPoints[i].footActuation?.magnitude ?? 0;
}

// An inspector entry carries the original doubles. Check it against the
// displayed frame, including idle pads. Prior costs can outlive the last foot.
export function checkFootDetail(view, body, detail) {
  const { feet, footCost } = detail ?? {};
  const history = feet !== undefined || footCost !== undefined;
  const unit = n => Number.isFinite(n) && n >= 0 && n <= 1;
  const invalid = () => { throw Error('Invalid foot detail.'); };
  if (history && (!body || !(view.rules >= FOOT_RULES) || !Array.isArray(feet) ||
      !Number.isFinite(footCost) || footCost < 0 || (!feet.length && !footCost))) invalid();
  if (!body || !(view.rules >= FOOT_RULES)) return;
  let j = 0;
  const points = body.source?.points;
  for (let i = 0, n = body.cellCount ?? body.massPoints.length; i < n; i++) {
    if (pointRole(body, i) !== NodeType.FOOT) continue;
    const row = feet?.[j++];
    if (row?.index !== i || row.foot !== true || typeof row.key !== 'string' || !/^motor-[\w.%~-]+$/.test(row.key) ||
        (row.offset !== undefined && !(Number.isFinite(row.offset) && Math.abs(row.offset) <= Math.PI)) ||
        (row.touch !== undefined && !(Number.isFinite(row.touch) && Math.abs(row.touch) <= 1)) ||
        (row.depth !== undefined && !unit(row.depth)) ||
        !Number.isFinite(row.angle) || !unit(row.effort) || !unit(row.magnitude)) invalid();
    const k = body.pointOffset + i * POINT;
    const p = points ? null : body.massPoints[i];
    const angle = points ? points[k + 4] : p.footActuation.angle;
    const packed = points ? points[k + 5] : packFoot(p);
    if (Math.fround(row.angle) !== angle || packed !== quantize(row.effort) * 4096 + quantize(row.magnitude)) invalid();
  }
  if (j !== (feet?.length ?? 0)) invalid();
}

const gripped = Object.freeze({ gripped: true });
const activeBrain = Object.freeze({ isBrain: true });

class BodySummary {
  constructor(id) {
    this.id = id;
    this.observation = { ancestors: [] };
    this.center = { x: 0, y: 0 };
    this.bounds = { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  }
  getAveragePosition() {
    return this.center;
  }
  getBoundingBox() {
    return this.bounds;
  }
}

export class BodyView extends BodySummary {
  constructor(id) {
    super(id);
    this.massPoints = [];
    this.springs = [];
  }
}

// Both the live pool and recorded shapes decode the same six floats.
export function readPoint(p, x, y, radius, flags, first, second, eyeBearings, motorVectors) {
  p.pos.x = x;
  p.pos.y = y;
  p.radius = radius;
  const type = flags >> 2;
  if (p.nodeType === NodeType.FOOT && type !== NodeType.FOOT) p.footActuation = undefined;
  if ((p.nodeType === 5 || p.nodeType === 7) && type !== p.nodeType) forgetMotorFlow(p);
  if (type === 6 || p.nodeType === 6) {
    // Float32 conversion can put the endpoints a fraction past ±π.
    const bearing = first - 4;
    p.seesTarget = type === 6 && eyeBearings && Math.abs(bearing) <= Math.PI + 1e-6;
    p.nearestTargetDirection = p.seesTarget ? Math.max(-Math.PI, Math.min(Math.PI, bearing)) : 0;
  }
  const feeding = type === 0 || type === 1;
  p.fedLastTick = feeding && first === 1;
  p.feedingContact = feeding && (first === 1 || first === 2) ? true : feeding && first === 3 ? false : undefined;
  if (type === 0 || p.nodeType === 0) p.fangStrength = type === 0 ? readFangStrength(second) : undefined;
  p.impactPressure = readImpact(flags);
  p.frameSite = readFrameSite(flags);
  p.segmentSite = readSegmentSite(flags);
  const pivot = readPivot(flags);
  if (pivot || p.shaftPivot) p.shaftPivot = pivot;
  p.nodeType = type;
  p.neuronData = flags & 2 ? activeBrain : null;
  p.reefContact = flags & 1 ? gripped : null;
  if (type === NodeType.FOOT) {
    const foot = p.footActuation ??= {};
    foot.angle = first;
    foot.magnitude = (second & 4095) / 4095;
    p.currentExertionLevel = (second >>> 12) / 4095;
  } else if (type === 5 || type === 7) {
    // A legacy angle and exertion cannot establish that a jet fired.
    if (motorVectors) setMotorFlow(p, first, second);
    else forgetMotorFlow(p);
    p.currentExertionLevel = undefined;
  } else p.currentExertionLevel = type === 0 && second < 0 ? 0 : second;
}

// A recording owns its immutable buffers until the last reference to that
// frame goes away. Store offsets in elements, never slices or a parent view.
// Only inspector access needs stable identities for cells and their links.
export class RecordedBody extends BodySummary {
  constructor(id, source, k, l) {
    super(id);
    this.source = source;
    this.pointOffset = k;
    this.linkOffset = l;
    this.cellCount = 0;
    this.springCount = 0;
    this.flowMask = 0;
    this.shape = null;
  }
  get massPoints() {
    return (this.shape ??= readShape(this, { massPoints: [], springs: [] })).massPoints;
  }
  get springs() {
    return (this.shape ??= readShape(this, { massPoints: [], springs: [] })).springs;
  }
}

// Both the live proxies and the borrowed recording shape can have shown a
// different cell last frame. Keep directional wear sparse in both pools.
export function readCoating(p, surface, rings, slot, tick, dyeLoad) {
  if (dyeLoad) p.dyeLoad = dyeLoad[slot] / 255;
  else if (p.dyeLoad !== undefined) p.dyeLoad = undefined;
  if (surface) readShell(p, surface, 2 * slot, tick);
  else if (p.shell !== undefined) p.shell = p.shellHit = undefined;
  const ring = rings?.get(slot);
  if (ring || p.ring) p.ring = ring;
}

// Frame-local edge offsets, never an index into the birth plan. In either
// pool the same slot may have shown a different or now missing connection.
export function readSpring(s, massPoints, links, l, fray, linkTissue, linkMarks, linkMouth) {
  s.p1 = massPoints[links[l]];
  s.p2 = massPoints[links[l + 1]];
  if (linkTissue || s.girth !== undefined) readLink(s, linkTissue, l / 2, linkMarks, linkMouth);
  const wear = fray?.[l / 2];
  if (wear || s.fray !== undefined) s.fray = wear ? wear / 255 : undefined;
}

function readShape(body, shape, cells = shape.massPoints, edges = shape.springs) {
  const { points, links, eyeBearings, motorVectors, surface, rings, dyeLoad, fray, linkTissue, linkMarks, linkMouth, tick } = body.source;
  const { massPoints, springs } = shape;
  let k = body.pointOffset, fangCursor = 2, weaponCursor = 1, armorCursor = 1;
  for (let i = 0; i < body.cellCount; i++, k += POINT) {
    const p = (cells[i] ??= { pos: {} });
    readPoint(
      p,
      points[k],
      points[k + 1],
      points[k + 2],
      points[k + 3],
      points[k + 4],
      points[k + 5],
      eyeBearings,
      motorVectors,
    );
    if (body.source.planted || p.planted) p.planted = !!body.source.planted?.has(k / POINT);
    readCoating(p, surface, rings, k / POINT, tick, dyeLoad);
    readAffinity(p, body.source.affinities, k / POINT);
    if (body.fangState || p.fangExtension !== undefined)
      fangCursor = readFangState(p,i,body.fangState,fangCursor);
    if (body.armorState || p.reactionArmor !== undefined)
      armorCursor = readArmorPoint(p,i,body.armorState,armorCursor);
    if (body.weaponState || p.fangAngle !== undefined)
      weaponCursor = readWeaponPoint(p,i,body.weaponState,weaponCursor);
    massPoints[i] = p;
  }
  massPoints.length = body.cellCount;
  for (let i = 0; i < body.springCount; i++) {
    const s = (edges[i] ??= {});
    readSpring(s, massPoints, links, body.linkOffset + i*2, fray, linkTissue, linkMarks, linkMouth);
    springs[i] = s;
  }
  springs.length = body.springCount;
  return shape;
}

// A renderer consumes one visible body at a time. Borrow a single shape,
// with pools sized by the largest animal seen, including when zoomed out.
// Never publish these temporary references to the inspector or a caller.
export function makeShapeReader() {
  const scratch = { massPoints: [], springs: [] },
    cells = [],
    edges = [];
  return (body) =>
    body instanceof RecordedBody ? (body.shape ?? readShape(body, scratch, cells, edges)) : body;
}

function readMote(m, a, j) {
  m.x = a[j];
  m.y = a[j + 1];
  m.vx = a[j + 2];
  m.vy = a[j + 3];
  m.life = a[j + 4];
  const kind = a[j + 5];
  m.kind = kind ? 'seed' : 'pollen';
  m.coat = kind >= 2 && kind <= 3 ? kind - 2 : undefined;
  m.landed = !!a[j + 6];
}

function readFood(p, a, j, foodMotion, foodStock, remnants) {
  p.pos.x = a[j];
  p.pos.y = a[j + 1];
  p.size = a[j + 2];
  p.life = a[j + 3];
  if (foodStock) p.foodStock = foodStock.getFloat32(4 * (j / FOOD), true);
  else if (p.foodStock !== undefined) delete p.foodStock;
  if (foodMotion) readFoodMotion(p, foodMotion, 2 * (j / FOOD));
  else if (p.vel !== undefined) {
    // A reused particle from an earlier frame can outlive its motion plane.
    delete p.vel;
    delete p.remains;
  }
  readRemnant(p, remnants, j / FOOD);
}

function readMotes(motes, a) {
  for (let j = 0, i = 0; j < a.length; j += MOTE) readMote((motes[i++] ??= {}), a, j);
  motes.length = a.length / MOTE;
  return motes;
}

function readParticles(particles, a, foodMotion, foodStock, remnants) {
  for (let j = 0, i = 0; j < a.length; j += FOOD) readFood((particles[i++] ??= { pos: {} }), a, j, foodMotion, foodStock, remnants);
  particles.length = a.length / FOOD;
  return particles;
}

// Resolve the current packet at access time. A worker can reclaim the
// previous buffers immediately after publication. If an inspector asks for
// full arrays, keep its existing references up to date on subsequent frames.
function streamDrift(view) {
  const drift = {};
  Object.defineProperty(view.dispersal, 'motes', {
    get: () => (drift.seeds ??= readMotes([], drift.motes)),
  });
  Object.defineProperty(view.state, 'particles', {
    get: () => (drift.food ??= readParticles([], drift.particles, drift.foodMotion, drift.foodStock, drift.remnants)),
  });
  return drift;
}

export function readDrift(view, { motes, particles, foodMotion, foodStock }, stream, remnants) {
  if (!stream) {
    readMotes(view.dispersal.motes, motes);
    readParticles(view.state.particles, particles, foodMotion, foodStock, remnants);
    return;
  }
  const drift = (view.drift ??= streamDrift(view));
  drift.motes = motes;
  drift.particles = particles;
  drift.foodMotion = foodMotion;
  drift.foodStock = foodStock;
  drift.remnants = remnants;
  if (drift.seeds) readMotes(drift.seeds, motes);
  if (drift.food) readParticles(drift.food, particles, foodMotion, foodStock, remnants);
}

// Visit in file order. Check visibility before decoding the rest of each
// record. Most of a large world's drift is off screen under magnification.
// The streaming path reuses each object, including pos and vel. Consumers
// retaining a sample beyond the callback must copy the nested vectors.
export function visitDrift(view, mote, particle, x = 0, y = 0, hw = Infinity, hh = Infinity) {
  const periodic = view.rules >= PERIODIC_RULES;
  const farX = periodic ? view.width - hw : Infinity, farY = periodic ? view.height - hh : Infinity;
  function outside(u, v) {
    const dx = Math.abs(u - x), dy = Math.abs(v - y);
    return (dx > hw && dx < farX) || (dy > hh && dy < farY);
  }
  if (view.drift) {
    const { motes, particles, foodMotion, foodStock, remnants } = view.drift;
    const m = {},
      p = { pos: {} };
    for (let j = 0; j < motes.length; j += MOTE) {
      if (outside(motes[j], motes[j + 1])) continue;
      readMote(m, motes, j);
      mote(m);
    }
    if (!particle) return;
    for (let j = 0; j < particles.length; j += FOOD) {
      if (outside(particles[j], particles[j + 1])) continue;
      readFood(p, particles, j, foodMotion, foodStock, remnants);
      particle(p);
    }
  } else {
    for (const m of view.dispersal.motes) {
      if (outside(m.x, m.y)) continue;
      mote(m);
    }
    if (!particle) return;
    for (const p of view.state.particles) {
      if (outside(p.pos.x, p.pos.y)) continue;
      particle(p);
    }
  }
}
