// One decision immediately after a loaded contact. Each omission starts
// from the same trained network. Neither reaches the live controller.
import { NodeType as N } from '../full-sim/js/classes/constants.js';
import { FOOT_RULES } from '../full-sim/js/engine/land.mjs';
import { ORGAN_INPUTS } from '../full-sim/js/classes/organSenses.mjs';
import { BEARING_RULES, PRESSURE_FORWARD, PRESSURE_LATERAL } from '../full-sim/js/classes/pressureBearing.mjs';
import { UPTAKE_SLOT } from '../full-sim/js/classes/uptake.mjs';
import { compareThrust } from './foodBearing.mjs';
import { pressurePose } from './sensoryPose.mjs';

export function testBiteCommand(brain, input, s, attacking, track) {
  const body = brain.softBody, points = body.massPoints, nd = brain.brainNode.neuronData;
  if (!nd.weightsHH || !Number.isFinite(brain.heading) || s.forward === null ||
      !points.some(p => !p.detached && (p.nodeType === N.JET || p.nodeType === N.SWIMMER))) return;
  const start = input.length - (points.length - s.cell + 1) * ORGAN_INPUTS;
  const direction = Math.hypot(s.forward, s.lateral);
  const toward = brain.heading + Math.atan2(s.lateral, s.forward);
  let best;
  function omit(intake, ...columns) {
    const copy = input.slice();
    for (const c of columns) copy[start+c] = 0;
    return compareThrust(brain,copy,record => {
      if (best && best.shift >= record.shift) return;
      // A jet's direction is its exhaust. Display the requested push for both organs.
      const turn = record.jet ? Math.PI : 0;
      best = {
        source:s.cell, intake, signal:intake ? s.uptake : direction, toward:intake ? null : toward,
        cell:record.cell, jet:record.jet, motors:record.motors,
        actual:record.actual, angle:record.angle+turn,
        muted:record.reversed, mutedAngle:record.reversedAngle+turn,
        shift:record.shift, x:0, y:0
      };
    });
  }
  const pressure = direction && omit(false, PRESSURE_FORWARD, PRESSURE_LATERAL);
  const intake = attacking && s.uptake && omit(true, UPTAKE_SLOT);
  if (!pressure && !intake) return;
  return () => {
    if (pressure) pressure();
    if (intake) intake();
    if (!best) return; // Held, missing or differently sampled motors.
    best.pose = pressurePose(body,s.cell);
    track(points[best.cell-1],best);
    return best;
  };
}

// Retain a completed comparison through a succession of later bites. A
// second strike in the same step precedes the command it might seem to follow.
export function collectCommand(row, key, trial, tick, paid) {
  const old = row[key];
  if (trial && (!old || trial.shift >= old.shift)) {
    const {cells,links} = trial.pose;
    row[key] = { ...trial, pose:{cells:cells.slice(),links:links.slice()}, tick, paid, later:0, gain:0 };
  } else if (old && tick > old.tick) {
    old.later++;
    old.gain += paid;
  }
}

const fraction = n => Number.isFinite(n) && n >= 0 && n <= 1;
const positive = n => Number.isSafeInteger(n) && n > 0;
function validTrial(t, row, since, rules, tick, attacking) {
  if (t === undefined) return true; // Earlier recordings have no comparison.
  if (!t || !(rules >= BEARING_RULES) || !positive(t.tick) || t.tick <= since || t.tick >= tick ||
      t.tick > row.last || !Number.isSafeInteger(t.later) || t.later < 0 || t.later >= row.hits ||
      (t.later > 0) !== (row.last > t.tick) ||
      !Number.isFinite(t.paid) || t.paid < 0 || (!t.paid && !row.blocked) ||
      !Number.isFinite(t.gain) || t.gain < 0 || (t.gain > 0 && !t.later) ||
      t.paid+t.gain > row.gain + 1e-9*Math.max(1,row.gain) ||
      !positive(t.source) || !positive(t.cell) || !positive(t.motors) || typeof t.jet !== 'boolean' ||
      typeof t.intake !== 'boolean' || !(t.signal > 0 && t.signal <= 1+1e-9) ||
      !Number.isFinite(t.signal) || (t.intake ? !attacking || t.toward !== null : !Number.isFinite(t.toward)) ||
      !fraction(t.actual) || !fraction(t.muted) || t.shift < 0 ||
      ![t.angle,t.mutedAngle,t.shift,t.x,t.y,Math.hypot(t.x,t.y)].every(Number.isFinite)) return false;
  const diff = Math.hypot(t.actual*Math.cos(t.angle) - t.muted*Math.cos(t.mutedAngle),
    t.actual*Math.sin(t.angle) - t.muted*Math.sin(t.mutedAngle));
  if (Math.abs(diff-t.shift) > 1e-9) return false;
  const {cells,links} = t.pose ?? {};
  if (!Array.isArray(cells) || !Array.isArray(links) || cells.length%4 || links.length%2 ||
      Math.max(t.source,t.cell,t.motors) > cells.length/4 ||
      !links.every(i => Number.isSafeInteger(i) && i>=0 && i<cells.length/4)) return false;
  const j = (t.source-1)*4;
  if (cells[j] === N.EYE || (attacking && cells[j] !== N.PREDATOR) || cells[j+1] !== 0 || cells[j+2] !== 0 ||
      cells[(t.cell-1)*4] !== (t.jet ? N.JET : N.SWIMMER)) return false;
  const maxRole = rules >= FOOT_RULES ? N.FOOT : N.REPULSOR;
  for (let i=0; i<cells.length; i+=4) {
    if (!Number.isInteger(cells[i]) || cells[i]<0 || cells[i]>maxRole || !(cells[i+3]>0)) return false;
    for (let k=1; k<=3; k++) if (!Number.isFinite(cells[i+k]) || Math.abs(cells[i+k])>=1e7) return false;
  }
  return true;
}

export function validBiteCommands(row, since, rules, tick) {
  return validTrial(row.fangTest,row,since,rules,tick,true) &&
    validTrial(row.targetTest,row,since,rules,tick,false);
}

// The finder and inspector must point at the same comparison, including
// ties where two of the animal's cells were hit during a single tick.
export function bestBiteCommands(flow, rules, tick) {
  const results = new Map();
  for (const row of flow?.rows ?? []) {
    if (!validBiteCommands(row,flow.since,rules,tick)) continue;
    for (const test of [row.fangTest,row.targetTest]) {
      if (!test) continue;
      const id = test === row.fangTest ? row.a : row.b;
      const last = results.get(id)?.test;
      if (!last || test.shift > last.shift || (test.shift === last.shift && test.tick > last.tick))
        results.set(id,{row,test});
    }
  }
  return results;
}
