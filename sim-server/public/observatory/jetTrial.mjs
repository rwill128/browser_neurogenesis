// Loaded only by the private grip-thorn replay. All hooks are installed
// and removed by that study, including when a replay is interrupted.
import { NodeType as N } from '../full-sim/js/classes/constants.js';
import { motorFlow } from '../full-sim/js/classes/motorFlow.mjs';
import { JET_MIN_EFFORT, motorCapacity } from '../full-sim/js/classes/propulsion.mjs';
import { localPower, powerFraction } from '../full-sim/js/classes/tissuePower.mjs';
import { motionPhenotype, motorOffset } from '../full-sim/js/classes/geneticMotion.mjs';
import { inspectModulation } from '../full-sim/js/classes/modulation.mjs';
import { bodyHeading } from '../full-sim/js/classes/organSenses.mjs';
import { combineEyes } from '../full-sim/js/classes/eyeMotion.mjs';
import { NODE_EVALUATED } from '../full-sim/js/classes/gripLatch.mjs';
import { TRIAL } from '../full-sim/js/classes/trialControl.mjs';

// The same mobile mass and summation order as Propulsion. An intact
// body is stored in one continuous image even when it crosses a seam.
function center(points) {
  let x = 0, y = 0, m = 0;
  for (const p of points) if (!p.isFixed && p.invMass > 0) {
    x += p.mass * p.pos.x;
    y += p.mass * p.pos.y;
    m += p.mass;
  }
  if (!(m > 0)) throw Error('No mobile mass');
  return { x:x/m, y:y/m, m };
}

// Read the same signals after command selection. On a cooldown tick
// these are the available cues, not the inputs to the held command.
function command(body, jet, g, offset) {
  const age = body.absoluteAgeTicks, tick = body.spatialGrid.surfaceTick;
  const fresh = !!(jet.__actuationEvaluatedThisTick & NODE_EVALUATED);
  const m = inspectModulation(body);
  if (m?.active) throw Error('Cannot attribute a neurally modulated command to rhythm alone');
  const scan = body.numEyeNodes !== 0 ? combineEyes(body) : undefined;
  const angle = g.phase + Math.PI * 2 * (age % g.period) / g.period + offset;
  const touch = {
    pressure:jet.impactLoad !== undefined, reef:!!jet.reefContact, feeding:!!jet.feedingContact,
    shell:jet.shellHit !== undefined && tick >= jet.shellHit && tick - jet.shellHit <= 1,
  };
  const contact = Object.values(touch).some(Boolean);
  const rhythm = g.pulse * Math.sin(angle), sight = scan?.drive ?? 0, tactile = contact ? g.touch : 0;
  const heading = bodyHeading(body, body.restAxis === undefined ? body.getAveragePosition() : null, false);
  const aim = heading + g.bearing + g.sweep * Math.cos(angle);
  const orient = scan ? scan.y * Math.cos(aim) - scan.x * Math.sin(aim) : 0;
  const drive = g.drive + sight + rhythm + tactile, predicted = Math.max(0, Math.tanh(drive));
  if (fresh && !(Math.abs(predicted - jet.currentExertionLevel) < 1e-10 &&
      Math.abs(aim + orient - jet.jetData.currentAngle) < 1e-10))
    throw Error('Jet controller differs from the observed rhythmic drive');
  return {
    age, fresh, cooldown:jet.actuationCooldownByChannel?.node, contact, touch,
    eyes:body.massPoints.filter(q => q.nodeType === N.EYE).map(q => ({
      sees:q.seesTarget, dye:q.dyeSignal ?? 0, transmission:q.eyeTransmission,
    })),
    sight, tactile, rhythm, drive, predicted, aim, orient, neural:m?.active ?? false, samples:m?.samples ?? 0,
    command:jet.currentExertionLevel, magnitude:jet.jetData.currentMagnitude, angle:jet.jetData.currentAngle,
  };
}

export function jetTrial(w, body, hook, { slot, arm = 'observe', steps = 10 }) {
  const grid = w.state.spatialGrid, points = body.massPoints.slice(), jet = points[slot];
  if (w.rules !== 166 || !['observe','gain','block'].includes(arm) ||
      !Number.isSafeInteger(steps) || steps < 1 || !Number.isSafeInteger(slot) ||
      !body.motionGene || !body.eyeResponses || jet?.nodeType !== N.JET || jet.isFixed ||
      !(jet.invMass > 0) || body.spatialGrid !== grid || TRIAL in body)
    throw Error('Expected a mobile rhythmic jet in an unmodified R166 fork');
  if (points.filter(p => p.nodeType === N.JET).length !== 1 || points.some(p => p.nodeType === N.SWIMMER))
    throw Error('A single jet is required to isolate payment and propulsion');
  const g = motionPhenotype(body.motionGene), offset = motorOffset(jet, body.motionGene);
  const rows = [], study = {
    arm, hit:null, steps, slot, origin:jet.policyOrigin, jetLimit:jet.maxEffectiveJetVelocity, g, offset,
    commandScale:w.fluid.config.MAX_JET_OUTPUT_MAGNITUDE, modulation:inspectModulation(body),
    rows, opening:center(points),
  };
  let row, rescale = 0;
  const inWindow = () => study.hit !== null && w.tick > study.hit && w.tick <= study.hit + steps;
  function wrap(obj, key, fn) {
    const old = obj[key];
    hook(key, function(...args) { return fn(old, this, args); }, obj);
  }

  // In R166 the only reads of this factor on a jet during billing
  // and physics are in motorCapacity. Divide by opening reserve power
  // there, keeping the normal funding cap and defensive work intact.
  if (arm === 'gain') wrap(body, '_getNodeSenescenceScale', (old, self, args) => {
    const scale = old.apply(self, args);
    if (!rescale || args[0] !== jet) return scale;
    row.reads++;
    return scale / rescale;
  });
  if (arm === 'block') {
    // Propulsion.prepare has already priced the stroke. Suppress only
    // this jet's input to water and the corresponding recoil.
    const block = (x, y) => { row.blocked = [x, y]; };
    hook(TRIAL, { get block() { return inWindow() ? block : undefined; }, blockPoints:new Set([jet]) }, body);
  }

  function checkMesh() {
    if (points.length !== body.massPoints.length || points.some((p,i) => body.massPoints[i] !== p))
      throw Error('Jet trial requires an unchanged living mesh');
  }
  wrap(body, '_updateEnergyBudget', (old, self, args) => {
    checkMesh();
    if (row?.tick === w.tick) throw Error('Duplicate jet cost');
    row = {
      tick:w.tick, dt:args[0], ...command(body, jet, g, offset),
      opening:center(points), reserve:jet.localReserve, power:localPower(jet), capacity:motorCapacity(body, jet),
      threshold:JET_MIN_EFFORT, impulse:null, patched:false,
    };
    if (arm === 'gain' && inWindow() && row.command > 0 && row.power < 1) {
      const fraction = powerFraction(row.reserve, body.currentMaxEnergy / points.length, true);
      if (!(row.power > 0) || jet.venomLoad > 0 || !(Math.abs(fraction - row.power) < 1e-10))
        throw Error('Cannot isolate positive reserve power on this stroke');
      rescale = row.power;
      row.reads = 0;
      row.patched = true;
    }
    const pre = body.energyCostFromJetNodes;
    const result = old.apply(self, args);
    row.cost = body.energyCostFromJetNodes - pre;
    row.afterBudget = jet.localReserve;
    row.capacityApplied = motorCapacity(body, jet);
    row.applyEffort = row.capacityApplied * row.command;
    row.qualified = row.applyEffort > JET_MIN_EFFORT;
    if (body.isUnstable) throw Error('Lost subject before propulsion');
    return result;
  });

  wrap(grid, 'observeRecoil', (old, self, args) => {
    const [b,p,x,y,turn,cx,cy,im,ii] = args;
    if (b === body && p === jet) {
      if (row?.tick !== w.tick || row.impulse) throw Error('Unexpected recoil');
      row.impulse = { x, y, turn, cx, cy, im, ii, dvx:x*im, dvy:y*im };
    }
    return old?.apply(self, args);
  });
  wrap(body, '_performPhysicalUpdates', (old, self, args) => {
    const result = old.apply(self, args), flow = motorFlow(jet);
    if (!flow || row?.tick !== w.tick) throw Error('Missing jet update');
    row.fluid = { x:flow.x, y:flow.y };
    row.integrated = center(points);
    // One cost read, one measurement and two physical reads (the
    // projection and the actual exhaust). Stop on engine drift.
    if (rescale && row.reads !== 4) throw Error('Unexpected jet capacity usage');
    rescale = 0;
    if (Boolean(flow.x || flow.y) !== !!row.impulse) throw Error('Wake and recoil disagree');
    return result;
  });

  return {
    // Called for a real thorn contact from the nominated opponent.
    // Match object identity, never just the inherited label.
    strike(target, paid) {
      if (target === jet && paid > 0 && study.hit === null) study.hit = w.tick;
    },
    sample() {
      if (row?.tick !== w.tick || !row.integrated || row.closing || w.living.get(body.id) !== body)
        throw Error('Lost jet observation');
      checkMesh();
      row.closing = center(body.massPoints);
      row.endReserve = jet.localReserve;
      rows.push(row);
    },
    summary() {
      if (study.hit === null) throw Error('No paid thorn wound on the selected jet');
      if (w.tick < study.hit + steps) throw Error('Incomplete post-wound window');
      return study;
    },
  };
}
