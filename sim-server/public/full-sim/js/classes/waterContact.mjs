import { MovementType } from './constants.js';

// Passive coupling needs the last completed velocity bank. Motors still
// discharge into the next bank, in the normal order, on the world thread.
export const PARALLEL_WATER_RULES = 181;

export function waterSettings(config, field, dt) {
  return {
    dt,
    sx: Math.max(1e-6, Number(field.scaleX) || 1),
    sy: Math.max(1e-6, Number(field.scaleY) || 1),
    softDrag: Math.max(0, Number(config.BODY_FLUID_DRAG_COEFF_SOFT) || .5),
    rigidDrag: Math.max(0, Number(config.BODY_FLUID_DRAG_COEFF_RIGID) || 1),
    softFeed: Math.max(0, Number(config.BODY_TO_FLUID_FEEDBACK_SOFT) || .02),
    rigidFeed: Math.max(0, Number(config.BODY_TO_FLUID_FEEDBACK_RIGID) || .06),
    neutral: Math.max(0, Number(config.BODY_FLUID_CARRY_NEUTRAL_FACTOR) || .18),
    boost: Math.max(0, Number(config.BODY_FLUID_CARRY_RIGID_BOOST) || .35),
    speed: Math.max(5, Number(config.BODY_FLUID_COUPLING_MAX_REL_SPEED) || 120),
    cap: Number.isFinite(Number(config.BODY_FLUID_IMPULSE_COMPONENT_CAP))
      ? Math.max(.05, Number(config.BODY_FLUID_IMPULSE_COMPONENT_CAP)) : Math.max(.05, Number(field.maxVelComponent) || 10),
    epsilon: Math.max(0, Number(config.BODY_FLUID_MIN_IMPULSE_EPSILON) || 1e-4),
    vectorCap: config.BODY_FLUID_CAP_VECTOR_MAGNITUDE === true,
    carryCap: Number(config.BODY_FLUID_CARRY_MAX_DISPLACEMENT_PER_STEP),
    swimmerFeedback: Math.max(0, Number(config.SWIMMER_TO_FLUID_FEEDBACK) || .25),
  };
}

export const rigidShare = p => p.linkCount > 0 ? Math.min(1, p.rigidLinkCount / p.linkCount) : 0;

// The same mass frame is used by passive coasting and active recoil. It
// excludes fixed cells. Keep translation and rotation separate from flex.
export class BodyMotion {
  reset() {
    this.mass = this.cx = this.cy = this.dx = this.dy = this.inertia = this.turn = 0;
  }
  add(m, x, y, px, py) {
    this.mass += m;
    this.cx += m * x;
    this.cy += m * y;
    this.dx += m * (x - px);
    this.dy += m * (y - py);
  }
  center() {
    this.cx /= this.mass || 1;
    this.cy /= this.mass || 1;
    this.inverseMass = this.mass > 0 ? 1 / this.mass : 0;
    this.dx *= this.inverseMass;
    this.dy *= this.inverseMass;
  }
  rotate(m, x, y, px, py) {
    const rx = x - this.cx, ry = y - this.cy;
    this.inertia += m * (rx * rx + ry * ry);
    if (px !== undefined) this.turn += m * (rx * (y - py - this.dy) - ry * (x - px - this.dx));
  }
  finish() {
    this.inverseInertia = this.inertia > 1e-12 ? 1 / this.inertia : 0;
    this.turn *= this.inverseInertia;
  }
  coast(p, displacement, retained) {
    this.coastAt(p.pos.x, p.pos.y, displacement, retained);
  }
  coastAt(x, y, displacement, retained) {
    displacement.x += retained * (this.dx - this.turn * (y - this.cy));
    displacement.y += retained * (this.dy + this.turn * (x - this.cx));
  }
}

function clip(value, cap) {
  return Number.isFinite(value) ? Math.max(-cap, Math.min(cap, value)) : 0;
}

// Motors and passive feedback obey identical component and vector caps.
export function clipWake(out, x, y, cap, settings) {
  let a = clip(x, cap), b = clip(y, cap);
  let magnitude = Math.hypot(a, b);
  if (settings.vectorCap && magnitude > cap && magnitude > 1e-12) {
    const scale = cap / magnitude;
    a *= scale;
    b *= scale;
    magnitude = Math.hypot(a, b);
  }
  if (Math.abs(a) + Math.abs(b) < settings.epsilon) a = b = magnitude = 0;
  out.wx = a;
  out.wy = b;
  return magnitude;
}

// Ten per-body measurements followed by the three scratch vectors.
// Scratch is serialized in older saves, so preserve its last write too.
export const TOTALS = 16;
export function publishContact(body, t, j = 0) {
  body.fluidCouplingCarryDisplacement = t[j];
  body.fluidCouplingSoftCarryDisplacement = t[j+1];
  body.fluidCouplingRigidCarryDisplacement = t[j+2];
  body.fluidCouplingDragForce = t[j+3];
  body.fluidCouplingSoftDragForce = t[j+4];
  body.fluidCouplingRigidDragForce = t[j+5];
  body.fluidCouplingBodyToFluidImpulse = t[j+6];
  body.fluidCouplingSoftFeedbackImpulse = t[j+7];
  body.fluidCouplingRigidFeedbackImpulse = t[j+8];
  body.fluidCouplingSamples = t[j+9];
  if (t[j+9]) {
    if (Number.isFinite(t[j+10])) {
      body._tempVec1.x = t[j+10];
      body._tempVec1.y = t[j+11];
      body._tempVec2.x = t[j+12];
      body._tempVec2.y = t[j+13];
    }
    body._tempVec3.x = t[j+14];
    body._tempVec3.y = t[j+15];
  }
}

export class WaterContact {
  totals = new Float64Array(TOTALS);
  reset(settings, entrainment, strength, coupling, motion) {
    this.settings = settings;
    this.entrainment = entrainment;
    this.strength = strength;
    this.coupling = coupling;
    this.motion = motion;
    this.totals.fill(0);
    this.totals[10] = NaN;
  }
  sample(x, y, px, py, rigid, movement, wet, vx, vy) {
    const s = this.settings, t = this.totals, coupling = this.coupling;
    const gate = movement === MovementType.FLOATING ? 1 : movement === MovementType.NEUTRAL ? s.neutral : 0;
    if (gate > 0) {
      const e = this.entrainment * wet;
      const gain = gate * (1 + rigid * s.boost);
      this.x = (x - px) * (1 - e);
      this.y = (y - py) * (1 - e);
      let wx = vx * s.sx * s.dt * this.strength * e * gain;
      let wy = vy * s.sy * s.dt * this.strength * e * gain;
      let mag = Math.hypot(wx, wy);
      if (s.carryCap > 0 && mag > s.carryCap) {
        const scale = s.carryCap / Math.max(1e-12, mag);
        wx *= scale;
        wy *= scale;
        mag = Math.hypot(wx, wy);
      }
      if (this.motion && coupling < 1) {
        this.motion.coastAt(x, y, this, e * (1 - coupling));
        wx *= coupling;
        wy *= coupling;
        mag *= coupling;
      }
      t[10] = this.x + wx;
      t[11] = this.y + wy;
      t[12] = wx;
      t[13] = wy;
      px = x - t[10];
      py = y - t[11];
      t[0] += mag;
      t[1] += mag * (1 - rigid);
      t[2] += mag * rigid;
    }
    this.px = px;
    this.py = py;
    const dt = Math.max(s.dt, 1e-6);
    let rx = (x - px) / dt - vx * s.sx;
    let ry = (y - py) / dt - vy * s.sy;
    if (!Number.isFinite(rx) || !Number.isFinite(ry)) rx = ry = 0;
    const magnitudeSq = rx * rx + ry * ry;
    if (magnitudeSq > s.speed * s.speed) {
      const scale = s.speed / Math.sqrt(Math.max(1e-12, magnitudeSq));
      rx *= scale;
      ry *= scale;
    }
    const drag = (s.softDrag + (s.rigidDrag - s.softDrag) * rigid) * coupling * wet;
    const fx = -rx * drag, fy = -ry * drag;
    this.fx = t[14] = Number.isFinite(fx) ? fx : 0;
    this.fy = t[15] = Number.isFinite(fy) ? fy : 0;
    const d = Math.hypot(fx, fy);
    t[3] += d;
    t[4] += d * (1 - rigid);
    t[5] += d * rigid;
    const feed = (s.softFeed + (s.rigidFeed - s.softFeed) * rigid) * coupling * wet;
    const wake = clipWake(this, rx * feed / s.sx, ry * feed / s.sy, s.cap, s);
    t[6] += wake;
    t[7] += wake * (1 - rigid);
    t[8] += wake * rigid;
    t[9]++;
  }
}
