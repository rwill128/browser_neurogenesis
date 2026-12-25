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
import { intercept, turnPlan, turnStroke } from './pursuit.mjs';
import { gripDraw, drawExcitation } from './gripDraw.mjs';
import { measureSelfMotion } from './selfMotion.mjs';
import { bodyHeading } from './organSenses.mjs';

import { motorDepth, memoryTicks, senseDepth, sideDepth } from './depthSense.mjs';
import { aimJaw } from './preyJaw.mjs';
import { HELD_JAW_RULES } from './jawGenes.mjs';
import { preyCourse, shareCourses } from './preyCourse.mjs';
import { foodCourse } from './foodCourse.mjs';
import { MAX_SPACING_GAP, spacingCourse } from './spacingCourse.mjs';
import { habitatCourse } from './habitatCourse.mjs';
export { motorDepth };

const TAU = 2 * Math.PI;
const signed = value => 2 * value - 1;

// The inspector uses the same units as the motors. Faster rhythms have
// shorter periods, with the same fractional change per step in pace.
export function motionPhenotype(gene) {
  // Decode in one object. Each optional set of traits used to allocate a
  // temporary object and copy it into the result on every motor command.
  const g = {
    period: Math.round(256 * 2 ** (-4 * gene.pace)),
    phase: TAU * gene.phase,
    drive: signed(gene.drive),
    pulse: gene.pulse,
    lag: Math.PI * signed(gene.lag),
    bearing: Math.PI * signed(gene.bearing),
    // A small change near zero can fine-tune a straight stroke. Full
    // sweeps and counter-thrust remain available at the other extreme.
    sweep: Math.PI * gene.sweep * (gene.jetOffset === undefined ? 1 : gene.sweep),
  };
  if (gene.jetOffset !== undefined) {
    g.jetOffset = Math.PI * signed(gene.jetOffset);
    g.motionGain = 2 * signed(gene.motionGain);
  }
  if (gene.depthDrive !== undefined) g.depthDrive = signed(gene.depthDrive);
  if (gene.depthMemory !== undefined) {
    g.trendDrive = signed(gene.trendDrive);
    g.trendTurn = Math.PI * signed(gene.trendTurn);
    g.gradientDrive = signed(gene.gradientDrive);
    g.gradientTurn = 2 * signed(gene.gradientTurn);
    g.depthMemory = memoryTicks(gene.depthMemory);
  }
  if (gene.foodSense !== undefined) {
    g.foodSense = !!gene.foodSense;
    g.foodApproach = signed(gene.foodApproach);
    g.foodCross = signed(gene.foodCross);
    g.foodLead = 30 * signed(gene.foodLead);
  }
  if (gene.preySense !== undefined) {
    g.preySense = !!gene.preySense;
    g.preyApproach = signed(gene.preyApproach);
    g.preyCross = signed(gene.preyCross);
    g.preyLead = 30 * signed(gene.preyLead);
  }
  if (gene.spacingSense !== undefined) {
    g.spacingSense = !!gene.spacingSense;
    g.spacingSimilar = !!gene.spacingSimilar;
    g.spacingGap = MAX_SPACING_GAP * gene.spacingGap;
    g.spacingWeight = gene.spacingWeight;
  }
  if (gene.sunSense !== undefined) {
    g.sunSense = !!gene.sunSense;
    g.sunTarget = gene.sunTarget;
    g.sunWeight = gene.sunWeight;
    g.landSense = !!gene.landSense;
    g.landTarget = gene.landTarget;
    g.landWeight = gene.landWeight;
    g.waterSense = !!gene.waterSense;
    g.waterTarget = gene.waterTarget;
    g.waterWeight = gene.waterWeight;
  }
  if (gene.mealBias !== undefined) {
    g.mealBias = signed(gene.mealBias);
    g.hungerBias = signed(gene.hungerBias);
    g.mealValue = signed(gene.mealValue);
    g.preyExposure = signed(gene.preyExposure);
  }
  if (gene.interceptGain !== undefined) {
    g.interceptGain = gene.interceptGain;
    g.pursuitTurn = gene.pursuitTurn;
    g.targetFidelity = gene.targetFidelity;
    g.gripDraw = signed(gene.gripDraw);
  }
  g.touch = signed(gene.touch);
  g.sight = signed(gene.sight);
  g.steer = Math.PI * signed(gene.steer);
  g.tint = TAU * gene.tint;
  return g;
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
    ((p.canBeGrabber || p.nodeType === N.FOOT) && (ground ?? groundAt(fluid, p.pos.x, p.pos.y)) > 0) ||
    (p.shellHit !== undefined && tick >= p.shellHit && tick - p.shellHit <= 1);
}

// Look ahead without consuming a clock. Only sample the recurrent
// controller if a motor can use the result on this physical step.
function ready(p, channel) {
  const n = p.actuationCooldownByChannel?.[channel];
  return !Number.isFinite(n) || n <= 0;
}
export function canDrive(p) {
  const type = p.nodeType;
  return type === N.SWIMMER || type === N.JET || type === N.FOOT || type === N.EMITTER || type === N.ATTRACTOR || type === N.REPULSOR ||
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
  if (canDrive(p) && body._shouldEvaluatePointActuation(p, 'node', plan)) {
    plan.fresh = true;
    if (p.nodeType === N.SWIMMER || p.nodeType === N.JET || p.nodeType === N.FOOT) plan.turning = true;
  }
  if (p.canBeGrabber && body._shouldEvaluatePointActuation(p, 'grabber', plan)) plan.fresh = true;
}

function correction(body, phase, signal, direction, tick, scan, fluid, plan, cells) {
  const g = body.modulation.gene;
  if (!g.enabled || !g.reliance || plan?.neurons === 0) return;
  let impaired = false, fresh = plan?.fresh ?? false, turning = plan?.turning ?? false, touch = 0, light = 0;
  let depth = 0, receptors = 0;
  for (let i = 0; i < body.massPoints.length; i++) {
    const p = body.massPoints[i];
    if (!touch && touching(p, tick, fluid, cells?.ground(i))) touch = 1;
    if (p.nodeType === N.NEURON) {
      const power = localPower(p);
      if (power < 1) impaired = true;
      if (!p.detached && power > 0 && body.motionGene.depthDrive !== undefined) {
        depth += power * motorDepth(fluid, p, cells?.index(i));
        receptors += power;
      }
    }
    if (p.nodeType === N.EYE) light = Math.max(light, (p.eyeIrradiance ?? 0) * localPower(p));
    if (plan) continue;
    if (p.canBeGrabber && ready(p, 'grabber')) fresh = true;
    if (canDrive(p) && ready(p, 'node')) {
      fresh = true;
      if (p.nodeType === N.SWIMMER || p.nodeType === N.JET || p.nodeType === N.FOOT) turning = true;
    }
  }
  const supply = impaired ? circuitSupply(body) : null;
  if (supply?.common === 0) return interruptModulation(body);
  if (!fresh && !body.muscles?.some(s => ready(s, 'edge'))) return;
  const bearing = signal ? direction - bodyHeading(body, body.restAxis === undefined ? body.getAveragePosition() : null, false) : 0;
  if (scan) scan.heading = bodyHeading(body, body.restAxis === undefined ? body.getAveragePosition() : null, false);
  return modulate(body, phase, signal, bearing, touch, light, turning, scan, supply, receptors ? depth / receptors : 0);
}

// A signed response to the same recent motion available to the brain.
// Only the angle changes. At rest or exact cancellation keep the inherited
// aim. No compass, destination, or knowledge of the cause of motion.
export function motionBearing(aim, x, y) {
  if (!x && !y) return aim;
  x += Math.cos(aim);
  y += Math.sin(aim);
  return x*x + y*y < 1e-16 ? aim : Math.atan2(y,x);
}

// Mix motor requests before the existing power, contact and energy
// limits. At rest there is no preferred direction to overcome. Equal
// opposing requests cancel. A jet still pushes opposite its exhaust.
export function mixThrust(angle, effort, x, y) {
  x += effort * Math.cos(angle);
  y += effort * Math.sin(angle);
  const squared = x*x + y*y;
  return squared < 1e-24 ? {angle, effort:0} :
    {angle:Math.atan2(y,x), effort:Math.min(1, Math.sqrt(squared))};
}

// Each contribution is already weighted. Shrink *both* the remaining
// directed request and the share still available to the underlying rhythm.
export function mixPreference(course, cue) {
  if (!cue?.weight) return course;
  const rest = 1 - cue.weight;
  return {x:cue.x + rest*(course?.x ?? 0), y:cue.y + rest*(course?.y ?? 0),
    keep:rest*(course?.keep ?? 1)};
}

const velocity = new Float64Array(3);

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
  let prey, course, turn, heading, center, sense, count = 0, biasX = 0, biasY = 0, sweep = g.sweep;
  // The clock pass already knows which sites can issue a command. A site
  // with both a latch and a motor occupies a single slot in anatomy order.
  const due = plan?.due;
  const limit = due ? plan.count : body.massPoints.length;
  for (let slot = 0; slot < limit; slot++) {
    const i = due ? due[slot] : slot;
    const p = body.massPoints[i];
    const type = p.nodeType;
    const thrust = type === N.SWIMMER || type === N.JET || type === N.FOOT;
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
      // Only this socket's decision can replace its aim. A fresh decision
      // without a usable target returns it to its ordinary linkage.
      if (config.EVOLUTION_RULES >= HELD_JAW_RULES) p.jawCommand = undefined;
      if (g.preySense) {
        if (prey === undefined) prey = preyCourse(body, g, config, cells);
        if (prey?.fang === p && !prey.omitJaw)
          p.currentExertionLevel = aimJaw(body,p,prey.dx,prey.dy,g.preyApproach,p.currentExertionLevel);
      }
    } else if (thrust) {
      if (heading === undefined) {
        const seeking = g.preySense && body.numPredatorNodes;
        if (seeking && prey === undefined) prey = preyCourse(body, g, config, cells);
        const thrustCue = prey?.omitThrust ? null : prey;
        const spacing = g.spacingSense ? spacingCourse(body, g, config, cells) : null;
        let habitat;
        if (g.sunSense || g.landSense || g.waterSense) {
          center ??= body.getAveragePosition();
          habitat = habitatCourse(body,g,fluidField,config,center);
          body.spatialGrid?.watchHabitat?.(body,habitat);
        }
        const available = 1 - (habitat?.weight ?? 0);
        const rest = available * (spacing ? 1 - spacing.weight : 1);
        const tracking = thrustCue && g.interceptGain !== undefined && rest > 0;
        if (tracking) {
          measureSelfMotion(body,velocity);
          intercept(body,g,thrustCue,velocity,config.EVOLUTION_RULES);
          thrustCue.motorScale = rest;
        }
        if (g.foodSense) course = foodCourse(body, g, dt, config, thrustCue, rest);
        if (seeking) course = shareCourses(body, course, thrustCue, rest, g);
        else if (g.mealBias !== undefined) body.spatialGrid?.watchAppetite?.(body,null);
        course = mixPreference(mixPreference(course, spacing), habitat);
        if (tracking) turn = turnPlan(body,g,thrustCue,velocity,center ??= body.getAveragePosition(),config);
        if (g.spacingSense) body.spatialGrid?.watchSpacing?.(body, spacing && available < 1 ?
          {...spacing,x:spacing.x*available,y:spacing.y*available} : spacing);
        heading = bodyHeading(body, body.restAxis === undefined ? (center ??= body.getAveragePosition()) : null, true);
        if (g.motionGain) {
          if (!tracking && !cells?.translation?.(body.massPoints, velocity)) measureSelfMotion(body, velocity);
          // World units per tick. Fade smoothly through a standstill.
          const scale = g.motionGain / Math.sqrt(.05 ** 2 + velocity[0] ** 2 + velocity[1] ** 2);
          biasX = velocity[0] * scale;
          biasY = velocity[1] * scale;
        }
      }
      if (!sense && g.depthMemory) {
        sense = senseDepth(body, fluidField, cells, g.depthMemory);
        if (sense) {
          // Mix with the inherited heading and momentum before applying
          // eye and neural corrections. Either bias can cancel the other.
          biasX += g.gradientTurn * sense.x;
          biasY += g.gradientTurn * sense.y;
          sweep += g.trendTurn * sense.trend;
          center ??= body.getAveragePosition();
        }
      }
      const aim = motionBearing(heading + g.bearing + sweep * Math.cos(angle), biasX, biasY);
      const deflection = scan ? scan.y * Math.cos(aim) - scan.x * Math.sin(aim)
        : signal * g.steer * Math.sin(direction - aim);
      let command = aim + deflection;
      const sight = localSight(scan,p);
      // This is an input to drive, before the rectifier. Weak pulses
      // can disappear entirely, and a local touch can still raise one.
      let depth = g.depthDrive ? g.depthDrive * motorDepth(fluidField, p, cells?.index(i)) : 0;
      if (sense) depth += g.trendDrive * sense.trend +
        g.gradientDrive * sideDepth(sense, center, p.pos.x, p.pos.y);
      const motor = drive + depth;
      let effort = sight ? localEffort(body,p,motor,sight) : Math.max(0,Math.tanh(motor));
      // Like the local sight comparison, measure touch on the rhythm
      // itself, before adding a separate vector from the eyes.
      if (contact && localTouch) {
        noteTouch(p, tick, rhythm + depth + sight, g.touch, touch, effort);
        body.spatialGrid?.observeMotorContact?.(body, p, rhythm + depth + sight, g.touch, touch, effort);
      }
      if (scan?.thrustX !== undefined) {
        const request = mixThrust(command, effort, scan.thrustX, scan.thrustY);
        command = request.angle;
        effort = request.effort;
      }
      if (course) {
        // Share one bounded stroke between the ongoing rhythm and target
        // tracking. The learned turn and physical nozzle offset still apply.
        const vector = turn ? turnStroke(turn,course,p) : course;
        const request = mixThrust(command, effort * course.keep, vector.x, vector.y);
        command = request.angle;
        effort = request.effort;
      }
      command += change?.turn ?? 0;
      p.currentExertionLevel = effort;
      if (type === N.FOOT) {
        p.footActuation.angle = command;
      } else if (type === N.SWIMMER) {
        p.swimmerActuation.angle = command;
        p.swimmerActuation.magnitude = effort * config.MAX_SWIMMER_OUTPUT_MAGNITUDE;
      } else {
        // Older rhythms name the exhaust. New rhythms name physical
        // thrust for both organs, then rotate the jet by its own offset.
        p.jetData.currentAngle = g.jetOffset === undefined ? command : command + g.jetOffset + Math.PI;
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
    const draw = g.gripDraw && gripDraw(body,g,prey);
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
      let depth = g.depthDrive ? g.depthDrive * .5 *
        (motorDepth(fluidField, s.p1) + motorDepth(fluidField, s.p2)) : 0;
      if (g.depthMemory) {
        sense ??= senseDepth(body, fluidField, cells, g.depthMemory);
        if (sense) {
          center ??= body.getAveragePosition();
          depth += g.trendDrive * sense.trend + g.gradientDrive * sideDepth(sense, center,
            (s.p1.pos.x + s.p2.pos.x) / 2, (s.p1.pos.y + s.p2.pos.y) / 2);
        }
      }
      const drive = baseline + g.pulse * Math.sin(angle) + touch + depth;
      s.excitation = sight ? localEffort(body,s,drive,sight) : Math.max(0,Math.tanh(drive));
      if (draw) s.excitation = drawExcitation(draw,s,s.excitation);
    }
  }
  return count;
}
