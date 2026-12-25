import { groundAt } from '../engine/land.mjs';
import { submerged } from '../engine/footing.mjs';
import { FRINGE_RULES, FRINGE_LABEL, FRINGE_SLOT, fringeSignal } from './mouthFringe.mjs';
import { CHANGE_RULES, CHANGE_LABEL, CHANGE_SLOT, adaptTrace, traceRate } from './traceAdaptation.mjs';
import { POLARITY_RULES, TRACE_RULES, TRACE_SLOT, TRACE_LABEL, traceAt, traceResponse } from './foodScent.mjs';
import { aimTraceSites, sampleTraceSite, traceSite } from './traceSites.mjs';
import { MEMBRANE_SENSE_RULES, MEMBRANE_LABEL, MEMBRANE_SLOT, membraneResponse } from './membraneSense.mjs';
import config from '../config.js';
import { MIN_RESPONSE as DETECTION_THRESHOLD, adaptPigment, receptorSignal } from './photoreceptor.mjs';
import { angularGain } from './eyeAperture.mjs';
import { localPower } from './tissuePower.mjs';
import { UPTAKE_RULES, UPTAKE_SLOT, feeder, uptakeSignal } from './uptake.mjs';
import { materialHeading } from './materialAxis.mjs';
import { SEED_SIGHT_RULES, seedPigment } from './seedPigment.mjs';
import { SURFACE_RULES } from './surfaceGenes.mjs';
import { NodeType } from './constants.js';
import { DEPTH_DRIVE_RULES } from './motionGene.mjs';
import { BEARING_RULES, PRESSURE_FORWARD, PRESSURE_LATERAL, readPressure } from './pressureBearing.mjs';

// Stable slot order for inherited neural input columns and the inspector.
export const ORGAN_LABELS = [
  'Local R', 'Local G', 'Local B', 'Target R', 'Target G', 'Target B',
  'Contact', 'Forward flow', 'Lateral flow', 'Contact pressure', 'Local light',
  'Eye forward', 'Eye lateral', 'Transmittance', 'Energy change', 'Eye proximity',
];
export const ORGAN_INPUTS = ORGAN_LABELS.length;
// Only eyes have a proximity measurement. Give its otherwise silent
// column on a feeding organ a separate name and material identity.
const feederLabels = ORGAN_LABELS.slice();
feederLabels[UPTAKE_SLOT] = 'Uptake';
function withPressure(labels) {
  const copy = labels.slice();
  copy[PRESSURE_FORWARD] = 'Pressure forward';
  copy[PRESSURE_LATERAL] = 'Pressure lateral';
  return copy;
}
const pressureLabels = withPressure(ORGAN_LABELS), feedingPressureLabels = withPressure(feederLabels);
const membraneLabels = pressureLabels.slice(), feedingMembraneLabels = feedingPressureLabels.slice();
membraneLabels[MEMBRANE_SLOT] = feedingMembraneLabels[MEMBRANE_SLOT] = MEMBRANE_LABEL;
const traceLabels = membraneLabels.slice(), feedingTraceLabels = feedingMembraneLabels.slice();
traceLabels[TRACE_SLOT] = feedingTraceLabels[TRACE_SLOT] = TRACE_LABEL;
const changeLabels = traceLabels.slice(), feedingChangeLabels = feedingTraceLabels.slice();
changeLabels[CHANGE_SLOT] = feedingChangeLabels[CHANGE_SLOT] = CHANGE_LABEL;
const fringeLabels = feedingChangeLabels.slice();
fringeLabels[FRINGE_SLOT] = FRINGE_LABEL;
// Jet and swimmer cells have neither a retina nor food uptake. Their
// previously unused proximity column now measures the local seabed.
export const MOTOR_DEPTH_LABEL = 'Local depth';
const motor = type => type === NodeType.JET || type === NodeType.SWIMMER || type === NodeType.FOOT;
const motorLabels = changeLabels.slice();
motorLabels[UPTAKE_SLOT] = MOTOR_DEPTH_LABEL;
export function organLabels(point, rules) {
  if (rules >= DEPTH_DRIVE_RULES && motor(point.nodeType)) return motorLabels;
  if (rules >= FRINGE_RULES && point.nodeType === NodeType.EATER) return fringeLabels;
  if (rules >= CHANGE_RULES && point.nodeType !== NodeType.EYE)
    return feeder(point.nodeType) ? feedingChangeLabels : changeLabels;
  if (rules >= TRACE_RULES && point.nodeType !== NodeType.EYE)
    return feeder(point.nodeType) ? feedingTraceLabels : traceLabels;
  if (rules >= MEMBRANE_SENSE_RULES && point.nodeType !== NodeType.EYE)
    return feeder(point.nodeType) ? feedingMembraneLabels : membraneLabels;
  if (rules >= BEARING_RULES && point.nodeType !== NodeType.EYE)
    return feeder(point.nodeType) ? feedingPressureLabels : pressureLabels;
  return rules >= UPTAKE_RULES && feeder(point.nodeType) ? feederLabels : ORGAN_LABELS;
}
// Normal speed change per tick, on the reef scale of 30 world units/s at 60 Hz.
export const impactPressure = load => Math.tanh(2 * load);
const clamp01 = value => Math.min(1, Math.max(0, value));
const EXTINCTION = 0.135; // inverse world units in fully saturated dye


// The sensory and motor frames must agree. Only a neural observation may
// establish a replacement frame. Inspection is always a pure read.
export function bodyHeading(body, center = body.getAveragePosition(), observe = false) {
  if (body.restAxis !== undefined) return materialHeading(body, observe);
  // Historical worlds use the first sufficiently eccentric cell.
  for (const p of body.massPoints) {
    const dx = p.pos.x - center.x, dy = p.pos.y - center.y;
    if (dx * dx + dy * dy > Math.max(1e-8, (p.radius || 0) ** 2 * 0.25)) {
      return Math.atan2(dy, dx);
    }
  }
  return 0;
}

function fieldCell(fluid, pos) {
  if (!fluid?.IX || !(fluid.scaleX > 0 && fluid.scaleY > 0)) return -1;
  return fluid.IX(Math.floor(pos.x / fluid.scaleX), Math.floor(pos.y / fluid.scaleY));
}

/** Fraction of light reaching an eye along a finite world-space segment.
 * Rocks are opaque. Dye is piecewise constant on fluid cells, so traverse
 * the grid boundaries and integrate each crossed length, including the
 * partial cells at both endpoints. No fixed sampling stride or ray buffer. */
export function rayTransmittance(fluid, from, to, rocks = fluid?.reefs?.rocks) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const lengthSq = dx * dx + dy * dy;
  if (!Number.isFinite(lengthSq)) return 0;
  if (rocks) for (const rock of rocks) {
    const x = rock.x - from.x, y = rock.y - from.y;
    const t = lengthSq ? clamp01((x * dx + y * dy) / lengthSq) : 0;
    if ((x - t * dx) ** 2 + (y - t * dy) ** 2 <= rock.radius ** 2) return 0;
  }
  if (!lengthSq || !fluid?.IX || fluid.dyes === false || !fluid.densityR) return 1;
  const { scaleX: sx, scaleY: sy, densityR, densityG, densityB } = fluid;
  if (!(sx > 0 && sy > 0)) return 1;
  let col = Math.floor(from.x / sx), row = Math.floor(from.y / sy);
  const stepX = Math.sign(dx), stepY = Math.sign(dy);
  const dtX = dx ? sx / Math.abs(dx) : Infinity;
  const dtY = dy ? sy / Math.abs(dy) : Infinity;
  let nextX = dx ? ((col + (dx > 0 ? 1 : 0)) * sx - from.x) / dx : Infinity;
  let nextY = dy ? ((row + (dy > 0 ? 1 : 0)) * sy - from.y) / dy : Infinity;
  let t = 0, absorption = 0;
  while (t < 1) {
    const end = Math.min(1, nextX, nextY);
    const k = fluid.IX(col, row);
    const pigment = Math.max(0, densityR[k] || 0, densityG[k] || 0, densityB[k] || 0);
    absorption += pigment * (end - t);
    if (nextX <= end) { col += stepX; nextX += dtX; }
    if (nextY <= end) { row += stepY; nextY += dtY; }
    t = end;
  }
  return Math.exp(-EXTINCTION * Math.sqrt(lengthSq) * absorption / 255);
}

// Source shading and line-of-sight extinction are separate paths. Sample
// the same local irradiance for a receptor, a visible target and metabolism.
export function incidentLight(fluid, base, x, y, receiver) {
  const shade = fluid?.reefs?.light;
  const sky = shade ? shade.transmission(x, y) : 1;
  if (fluid?.climate) {
    if (receiver && fluid.canopy?.solar?.incident) {
      const predicted = fluid.canopy.solar.incident(receiver, x, y, base, sky, fluid.climate);
      if (predicted !== undefined) return predicted;
    }
    base *= fluid.climate.lightAt(x, y);
  }
  return base * (fluid?.canopy ? fluid.canopy.transmission(x, y, receiver, sky) : sky);
}

// Update once before searching, including in complete darkness. Every ray
// in the search, including retries and seeds, uses the same pigmentation.
export function adaptEye(eye, fluid, lightField, gain, dt) {
  const { x, y } = eye.pos;
  const light = fluid?.IX ? incidentLight(fluid, lightField?.[fieldCell(fluid, eye.pos)] ?? 0, x, y, eye) : 1;
  const ambient = clamp01(light * (config.globalLightMultiplier ?? 1));
  eye.pigmentReady = adaptPigment(eye.pigmentReady ?? 1, ambient, gain, dt);
}
export function exposeEye(eye, fluid, lightField, gain, dt) {
  adaptEye(eye, fluid, lightField, gain, dt);
  const { x, y } = eye.pos;
  eye.eyeIrradiance = 0;
  eye.eyeScanX = x;
  eye.eyeScanY = y;
}

/** Only replace the previous candidate when enough light reaches the eye.
 * The saved eyeTransmission slot is the received signal from rules 5 on.
 * rayTransmittance remains the optical contribution of the path alone. */
export function sightCandidate(eye, target, fluid, rocks, lightField, gain) {
  return sightPosition(eye, target.pos, fluid, rocks, lightField, gain, target);
}

export function sightPosition(eye, pos, fluid, rocks, lightField, gain, target) {
  const cell = fieldCell(fluid, pos);
  let signal = 1;
  if (config.EVOLUTION_RULES >= 5) {
    // Geometry-only probes without a fluid grid use uniform illumination.
    // A real grid must supply the light at the target, including local shade.
    const base = fluid?.IX ? lightField?.[cell] ?? 0 : 1;
    if (gain !== undefined) {
      const mult = config.globalLightMultiplier ?? 1;
      const capacity = clamp01(eye.senescenceScale ?? 1) * localPower(eye);
      // The candidate position is already in the eye's periodic image.
      // Target light stays measurable separately from optical collection.
      const aperture = eye.eyeAxisX || eye.eyeAxisY
        ? angularGain(eye.eyeAxisX, eye.eyeAxisY, pos.x-eye.pos.x, pos.y-eye.pos.y) : 1;
      // Reef and canopy transmission are in [0,1]. Even with no shadow,
      // the denominator in receptorSignal stays >= 1 at real gain.
      // Multiply in the original order so the bound also holds at ties.
      if (gain >= 1 && eye.pigmentReady * capacity * (gain * (Math.max(0, base * mult) * aperture)) < DETECTION_THRESHOLD)
        return false;
      const light = fluid?.IX ? incidentLight(fluid, base, pos.x, pos.y, target) : 1;
      const incident = Math.max(0, light * mult);
      // Reject only when a perfectly clear path would already be too dim.
      // Apply extinction before saturation, including for overbright water.
      if (!(receptorSignal(Math.min(1, incident * aperture), gain, eye.pigmentReady, capacity) >= DETECTION_THRESHOLD))
        return false;
      const raw = incident * rayTransmittance(fluid, eye.pos, pos, rocks);
      const response = receptorSignal(Math.min(1, raw * aperture), gain, eye.pigmentReady, capacity);
      if (!(response >= DETECTION_THRESHOLD)) return false;
      eye.eyeIrradiance = Math.min(1, raw);
      eye.eyeTransmission = response;
      eye.eyeDyeIndex = cell;
      return true;
    }
    const light = fluid?.IX ? incidentLight(fluid, base, pos.x, pos.y, target) : 1;
    signal = clamp01(light * (config.globalLightMultiplier ?? 1)) * clamp01(eye.senescenceScale ?? 1);
    if (!(signal >= DETECTION_THRESHOLD)) return false;
  }
  signal *= rayTransmittance(fluid, eye.pos, pos, rocks);
  if (signal < DETECTION_THRESHOLD) return false;
  eye.eyeTransmission = signal;
  eye.eyeDyeIndex = cell;
  return true;
}

function surface(pigment, dye, signal) {
  return (pigment + (1 - pigment) * clamp01((dye || 0) / 255)) * signal;
}

/** Sample the mixed dye at this point and at its visible target. The field
 * has no emitter identity. Contact and pressure come from the last completed
 * reef and body contacts, energy change from the last completed action. */
export function sampleOrganSenses(body, point, fluid, lightField, out = [], offset = 0, heading = bodyHeading(body)) {
  sampleBodySenses(body, fluid, lightField, out, offset, heading, point);
  return out;
}

/** The controller requests a whole body. Standalone inspection can use the
 * same path for one point. Only a controller decision advances adaptation. */
export function sampleBodySenses(body, fluid, lightField, out, offset, heading, single = null, observe = false) {
  const cos = Math.cos(heading), sin = Math.sin(heading);
  // Preserve the signed zeros from 0 * cos(0 - heading) and 0 * sin(0 - heading).
  const blankForward = 0 * cos, blankLateral = 0 * (0 - sin);
  const sx = fluid?.scaleX || 1, sy = fluid?.scaleY || 1;
  const scale = (sx + sy) * 0.5;
  const energy = body.creatureEnergy ?? 0;
  const previous = body.brain?.brainNode?.neuronData?.previousEnergyForReward ?? energy;
  const change = Math.tanh((energy - previous) / Math.max(1, (body.currentMaxEnergy || 0) * 0.01));
  const light = config.globalLightMultiplier ?? 1;
  const pigments = fluid?.dyes === false ? undefined : fluid;
  const red = pigments?.densityR, green = pigments?.densityG, blue = pigments?.densityB;
  const count = single ? 1 : body.massPoints.length;
  const directional = config.EVOLUTION_RULES >= BEARING_RULES;
  const density = config.EVOLUTION_RULES >= TRACE_RULES && fluid?.foodTrace && body.surfaceGenes?.chemoreception;
  const polar = config.EVOLUTION_RULES >= POLARITY_RULES && fluid?.foodTrace && body.surfaceGenes?.tracePolarity !== undefined;
  if (polar) aimTraceSites(body,single);
  const adapting = polar && config.EVOLUTION_RULES >= CHANGE_RULES && body.surfaceGenes.traceMemory !== undefined;
  const rate = adapting ? traceRate(body.surfaceGenes.traceMemory) : 0;
  const membrane = config.EVOLUTION_RULES >= MEMBRANE_SENSE_RULES && fluid?.depthField && body.nutrientField && body.surfaceGenes;
  const surfaceTick = config.EVOLUTION_RULES >= SURFACE_RULES ? body.spatialGrid?.surfaceTick : undefined;
  for (let i = 0; i < count; i++, offset += ORGAN_INPUTS) {
    const point = single ?? body.massPoints[i];
    const power = localPower(point);
    const local = fieldCell(fluid, point.pos);
    // Convert both grid components to world units before rotation.
    const wet = submerged(fluid, point, local);
    const vx = (fluid?.Vx?.[local] || 0) * sx * wet;
    const vy = (fluid?.Vy?.[local] || 0) * sy * wet;
    out[offset] = (red?.[local] || 0) / 255 * power;
    out[offset + 1] = (green?.[local] || 0) / 255 * power;
    out[offset + 2] = (blue?.[local] || 0) / 255 * power;
    // A full organ still feels contact. Reserve change remains a separate input.
    const feeding = config.EVOLUTION_RULES >= 66 ? point.feedingContact : config.EVOLUTION_RULES >= 61 && point.fedLastTick;
    const load = config.EVOLUTION_RULES >= 70 ? point.impactLoad : undefined;
    // A tooth can reach the coating before the solid cores collide. Hold
    // the local touch through the following step whichever animal ran first.
    const touched = point.shellHit !== undefined && surfaceTick >= point.shellHit && surfaceTick - point.shellHit <= 1;
    const floor = (point.canBeGrabber || point.nodeType === NodeType.FOOT) && groundAt(fluid, point.pos.x, point.pos.y) > 0;
    out[offset + 6] = point.reefContact || feeding || load !== undefined || touched || floor ? 1 : 0;
    out[offset + 7] = Math.tanh((vx * cos + vy * sin) / scale);
    out[offset + 8] = Math.tanh((vy * cos - vx * sin) / scale);
    const reef = point.reefContact?.pressure ?? 0;
    const pressure = load === undefined ? 0 : impactPressure(load);
    out[offset + 9] = load === undefined ? reef : Math.max(reef, pressure);
    out[offset + 10] = clamp01(incidentLight(fluid, lightField?.[local] || 0, point.pos.x, point.pos.y, point) * light) * power;
    out[offset + 14] = change;

    const target = point.eyeDyeIndex ?? -1;
    const direction = point.nearestTargetDirection || 0;
    const transmission = point.seesTarget ? point.eyeTransmission ?? 0 : 0;
    if (directional && point.nodeType !== NodeType.EYE) {
      out[offset + MEMBRANE_SLOT] = membrane && local >= 0
        ? membraneResponse(membrane, body.tunedDepth, fluid.depthField[local], body.nutrientField[local]) * power
        : 0;
      // Compare raw occupancies before applying the cell's power to each
      // output. Changing supply alone must not look like entering food.
      const response = polar ? sampleTraceSite(point,fluid,density,body.surfaceGenes.tracePolarity) : density
        ? traceResponse(traceAt(fluid, point.pos.x, point.pos.y), density, point.shell ?? 0) : 0;
      out[offset + TRACE_SLOT] = response * power;
      out[offset + CHANGE_SLOT] = adapting
        ? adaptTrace(point, traceSite(point), response, rate, observe, power) : 0;
      if (pressure || reef) readPressure(point,out,offset+PRESSURE_FORWARD,cos,sin,pressure,reef);
      else {
        out[offset + PRESSURE_FORWARD] = blankForward;
        out[offset + PRESSURE_LATERAL] = blankLateral;
      }
    } else if (!point.seesTarget && target < 0 && direction === 0) {
      out[offset + 3] = out[offset + 4] = out[offset + 5] = 0;
      out[offset + 11] = blankForward;
      out[offset + 12] = blankLateral;
    } else {
      const bearing = direction - heading;
      if (point.eyeSeedCoat >= 0 && config.EVOLUTION_RULES >= SEED_SIGHT_RULES) {
        // A colored surface in dyed water. Dye at the target veils its
        // pigment. The entire signal is attenuated along the return path.
        seedPigment(point.eyeSeedCoat, out, offset + 3);
        out[offset + 3] = surface(out[offset + 3], red?.[target], transmission);
        out[offset + 4] = surface(out[offset + 4], green?.[target], transmission);
        out[offset + 5] = surface(out[offset + 5], blue?.[target], transmission);
      } else {
        out[offset + 3] = (red?.[target] || 0) * transmission / 255;
        out[offset + 4] = (green?.[target] || 0) * transmission / 255;
        out[offset + 5] = (blue?.[target] || 0) * transmission / 255;
      }
      out[offset + 11] = transmission * Math.cos(bearing);
      out[offset + 12] = transmission * Math.sin(bearing);
    }
    out[offset + FRINGE_SLOT] = config.EVOLUTION_RULES >= FRINGE_RULES && point.nodeType === NodeType.EATER
      ? (power ? fringeSignal(point, body.surfaceGenes?.fringe, body.spatialGrid, config) * power : 0) : transmission;
    if (config.EVOLUTION_RULES >= DEPTH_DRIVE_RULES && motor(point.nodeType))
      out[offset + UPTAKE_SLOT] = (fluid?.depthField?.[local] ?? 0) * power;
    else out[offset + UPTAKE_SLOT] = config.EVOLUTION_RULES >= UPTAKE_RULES && feeder(point.nodeType)
      ? uptakeSignal(point.intakeLastTick ?? 0) : transmission * (1 - (point.nearestTargetMagnitude || 0));
  }
  return offset;
}
