import { groundAt } from '../engine/land.mjs';
import config from '../config.js';
import { TOUCH_RULES, expressedTouch, noteTouch } from './touchResponse.mjs';
import { sigmoid } from '../utils.js';
import { NodeType as N } from './constants.js';
import { NODE_EVALUATED, GRIP_EVALUATED, GRIP_SWITCHED, GRIP_THRESHOLD, gripClosed } from './gripLatch.mjs';
import { combineEyes, localSight } from './eyeMotion.mjs';
import { MOTOR_GAIN_RULES } from './motorGains.mjs';
import { localEffort, localFangTarget } from './localMotor.mjs';
import { FANG_CONTROL_RULES, FANG_BIAS_RULES, fangTarget } from './fangControl.mjs';
import { localPower } from './tissuePower.mjs';
import { circuitSupply } from './neuralPower.mjs';
import { modulate, interruptModulation } from './modulation.mjs';
import { bodyHeading } from './organSenses.mjs';

const TAU = 2 * Math.PI;
const signed = value => 2 * value - 1;

// The inspector uses the same units as the motors. Faster rhythms have
// shorter periods, with the same fractional change per step in pace.
export function motionPhenotype(gene) {
  return {
    period: Math.round(256 * 2 ** (-4 * gene.pace)),
    phase: TAU * gene.phase,
    drive: signed(gene.drive),
    pulse: gene.pulse,
    lag: Math.PI * signed(gene.lag),
    bearing: Math.PI * signed(gene.bearing),
    sweep: Math.PI * gene.sweep,
    touch: signed(gene.touch),
    sight: signed(gene.sight),
    steer: Math.PI * signed(gene.steer),
    tint: TAU * gene.tint,
  };
}

// A heritable organ address keeps its place in the rhythm when another
// cell dies or a limb grows. Cache only the deterministic coordinate.
const sites = new WeakMap();
function site(point) {
  const key = point.policyOrigin;
  if (!key) return 0;
  const cached = sites.get(point);
  if (cached?.key === key) return cached.value;
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  const value = Math.imul(hash, 0x9e3779b9) / 2147483648;
  sites.set(point, { key, value });
  return value;
}

// The inspector can recover the same inherited offset without a new
// simulation field, sampling the actuator or advancing its cooldown.
export function motorOffset(point, gene) {
  return Math.PI * signed(gene.lag) * site(point);
}

function touching(p, tick, fluid, ground) {
  // An open pad can feel the ground before choosing whether to close.
  return p.reefContact || p.feedingContact || p.impactLoad !== undefined ||
    (p.canBeGrabber && (ground ?? groundAt(fluid, p.pos.x, p.pos.y)) > 0) ||
    (p.shellHit !== undefined && tick >= p.shellHit && tick - p.shellHit <= 1);
}

// Look ahead without consuming a clock. Only sample the recurrent
// controller if a motor can use the result on this physical step.
function ready(p, channel) {
  const n = p.actuationCooldownByChannel?.[channel];
  return !Number.isFinite(n) || n <= 0;
}
function canDrive(p) {
  const type = p.nodeType;
  return type === N.SWIMMER || type === N.JET || type === N.EMITTER || type === N.ATTRACTOR || type === N.REPULSOR ||
    (type === N.PREDATOR && !p.thorn && config.EVOLUTION_RULES >= FANG_CONTROL_RULES);
}

// A clock advances once, even when its command is held. Collect these
// decisions while preparing the point instead of looking ahead and then
// revisiting every channel to advance it during the controller pass.
export function scheduleMotor(body, p, plan) {
  if (p.nodeType === N.NEURON && !p.detached) {
    plan.neurons++;
    if (localPower(p) < 1) plan.impaired = true;
  }
  if (canDrive(p) && body._shouldEvaluatePointActuation(p, 'node')) {
    plan.fresh = true;
    if (p.nodeType === N.SWIMMER || p.nodeType === N.JET) plan.turning = true;
  }
  if (p.canBeGrabber && body._shouldEvaluatePointActuation(p, 'grabber')) plan.fresh = true;
}

function correction(body, phase, signal, direction, tick, scan, fluid, plan, cells) {
  const g = body.modulation.gene;
  if (!g.enabled || !g.reliance || plan?.neurons === 0) return;
  let impaired = false, fresh = plan?.fresh ?? false, turning = plan?.turning ?? false, touch = 0, light = 0;
  for (let i = 0; i < body.massPoints.length; i++) {
    const p = body.massPoints[i];
    if (!touch && touching(p, tick, fluid, cells?.ground(i))) touch = 1;
    if (p.nodeType === N.NEURON && localPower(p) < 1) impaired = true;
    if (p.nodeType === N.EYE) light = Math.max(light, (p.eyeIrradiance ?? 0) * localPower(p));
    if (plan) continue;
    if (p.canBeGrabber && ready(p, 'grabber')) fresh = true;
    if (canDrive(p) && ready(p, 'node')) {
      fresh = true;
      if (p.nodeType === N.SWIMMER || p.nodeType === N.JET) turning = true;
    }
  }
  const supply = impaired ? circuitSupply(body) : null;
  if (supply?.common === 0) return interruptModulation(body);
  if (!fresh && !body.muscles?.some(s => ready(s, 'edge'))) return;
  const bearing = signal ? direction - bodyHeading(body, body.restAxis === undefined ? body.getAveragePosition() : null, false) : 0;
  if (scan) scan.heading = bodyHeading(body, body.restAxis === undefined ? body.getAveragePosition() : null, false);
  return modulate(body, phase, signal, bearing, touch, light, turning, scan, supply);
}

// Called after the normal sensor pass. Only issue commands here. Cooldowns,
// tissue aging, fluid recoil, latch work and spring tension stay in SoftBody.
// The return value counts channels actually sampled on this tick.
export function applyGeneticMotion(body, dt, fluidField, plan, cells) {
  if (plan && !plan.fresh && !body.muscles?.length) {
    if (plan.impaired && body.modulation?.gene.enabled && body.modulation.gene.reliance &&
        circuitSupply(body)?.common === 0) interruptModulation(body);
    return 0;
  }
  const g = motionPhenotype(body.motionGene);
  const phase = g.phase + TAU * (body.absoluteAgeTicks % g.period) / g.period;
  const tick = body.spatialGrid?.surfaceTick;
  const localTouch = config.EVOLUTION_RULES >= TOUCH_RULES;
  let signal = 0, direction = 0;
  const local = config.EVOLUTION_RULES >= MOTOR_GAIN_RULES;
  const scan = body.eyeResponses && body.numEyeNodes !== 0
    ? combineEyes(body, local && !body.spatialGrid?.omitLocalSight) : undefined;
  // Rules 147 save files keep their strongest-eye controller.
  if (!body.eyeResponses && body.numEyeNodes !== 0) {
    for (const p of body.massPoints) {
      if (p.nodeType !== N.EYE || !p.seesTarget) continue;
      const strength = p.eyeTransmission * (1 - p.nearestTargetMagnitude);
      if (strength > signal) {
        signal = strength;
        direction = p.nearestTargetDirection;
      }
    }
  }
  const change = body.modulation && correction(body, phase, signal, direction, tick, scan, fluidField, plan, cells);
  const baseline = g.drive + (scan ? scan.drive : signal * g.sight) + (change?.drive ?? 0);
  let heading, center, count = 0;
  for (const p of body.massPoints) {
    const type = p.nodeType;
    const thrust = type === N.SWIMMER || type === N.JET;
    const issue = plan ? p.__actuationEvaluatedThisTick & NODE_EVALUATED : canDrive(p) && body._shouldEvaluatePointActuation(p, 'node');
    const grip = plan ? p.__actuationEvaluatedThisTick & GRIP_EVALUATED : p.canBeGrabber && body._shouldEvaluatePointActuation(p, 'grabber');
    if (!issue && !grip) continue;

    const angle = phase + g.lag * site(p);
    const contact = touching(p, tick, fluidField);
    const touch = contact ? (localTouch ? expressedTouch(g.touch, p.touchBias) : g.touch) : 0;
    const rhythm = baseline + g.pulse * Math.sin(angle);
    const drive = rhythm + touch;
    if (grip) {
      count++;
      const closed = !!p.isGrabbing;
      p.isGrabbing = localPower(p) > 0 && gripClosed(4 * drive, closed ? -GRIP_THRESHOLD : GRIP_THRESHOLD);
      if (closed !== p.isGrabbing) p.__actuationEvaluatedThisTick |= GRIP_SWITCHED;
    }
    if (!issue) continue;
    count++;
    if (type === N.PREDATOR) {
      // Each fang samples the signed eye vector on its own side of the
      // body. Both the receptor's steering weight and the inherited
      // sight gain can reverse this response. Drive includes the optional
      // learned correction, local contact and the organ's own phase.
      let radial = 0;
      if (scan) {
        center ??= body.getAveragePosition();
        const x = p.pos.x - center.x, y = p.pos.y - center.y;
        radial = (x * scan.x + y * scan.y) / (Math.PI * Math.max(p.radius, Math.hypot(x, y)));
      }
      // The constant locomotor command can silence every fang in a
      // sedentary line. Give the socket its own rest setting while leaving
      // the oscillator, local touch, sight and learned changes intact.
      const rest = config.EVOLUTION_RULES >= FANG_BIAS_RULES ? p.fangBias ?? 0 :
        body.spatialGrid?.trialFangBias?.(body,p);
      const motor = rest === undefined ? drive : drive - g.drive + rest;
      const command = motor + g.sight * radial;
      p.currentExertionLevel = local ? localFangTarget(body, p, config, command, localSight(scan,p))
        : fangTarget(body.surfaceGenes.retraction, command);
    } else if (thrust) {
      heading ??= bodyHeading(body, body.restAxis === undefined ? body.getAveragePosition() : null, true);
      // The angle is a swimmer stroke or a jet exhaust. The fluid solver
      // determines the sign and magnitude of the actual reaction.
      const aim = heading + g.bearing + g.sweep * Math.cos(angle);
      const deflection = scan ? scan.y * Math.cos(aim) - scan.x * Math.sin(aim)
        : signal * g.steer * Math.sin(direction - aim);
      const command = aim + deflection + (change?.turn ?? 0);
      const sight = localSight(scan,p);
      const effort = p.currentExertionLevel = sight ? localEffort(body,p,drive,sight) : Math.max(0,Math.tanh(drive));
      if (contact && localTouch) {
        noteTouch(p, tick, rhythm + sight, g.touch, touch, effort);
        body.spatialGrid?.observeMotorContact?.(body, p, rhythm + sight, g.touch, touch, effort);
      }
      if (type === N.SWIMMER) {
        p.swimmerActuation.angle = command;
        p.swimmerActuation.magnitude = effort * config.MAX_SWIMMER_OUTPUT_MAGNITUDE;
      } else {
        p.jetData.currentAngle = command;
        p.jetData.currentMagnitude = effort * config.MAX_JET_OUTPUT_MAGNITUDE;
      }
    } else {
      p.currentExertionLevel = sigmoid(4 * drive);
      if (type === N.EMITTER) {
        for (let i = 0; i < 3; i++) p.dyeColor[i] = 127.5 * (1 + Math.cos(g.tint - i * TAU / 3));
      }
    }
  }
  if (config.CONTRACTILE_SPRINGS && body.muscles) {
    for (const s of body.muscles) {
      s.__actuationEvaluatedThisTick = false;
      if (!body._shouldEvaluatePointActuation(s, 'edge')) continue;
      count++;
      const angle = phase + g.lag * (site(s.p1) + site(s.p2)) / 2;
      // Both ends can sense contact, but a muscle gets one touch input.
      const a = touching(s.p1, tick, fluidField), b = touching(s.p2, tick, fluidField);
      let touch = a || b ? g.touch : 0;
      if (localTouch && (a || b)) {
        const left = a ? expressedTouch(g.touch, s.p1.touchBias) : 0;
        const right = b ? expressedTouch(g.touch, s.p2.touchBias) : 0;
        touch = a && b ? (left + right) / 2 : a ? left : right;
      }
      const sight = scan?.rays ? (localSight(scan,s.p1) + localSight(scan,s.p2)) / 2 : 0;
      const drive = baseline + g.pulse * Math.sin(angle) + touch;
      s.excitation = sight ? localEffort(body,s,drive,sight) : Math.max(0,Math.tanh(drive));
    }
  }
  return count;
}
