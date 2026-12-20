// Match the exact cell on the immediately following sensory pass. The
// contact pose and the current position in the neural layout can differ.
import { testBiteCommand } from './biteCommands.mjs';
import { ORGAN_INPUTS, organLabels } from '../full-sim/js/classes/organSenses.mjs';
import { BEARING_RULES } from '../full-sim/js/classes/pressureBearing.mjs';

function sample(brain, input, i, rules) {
  const points = brain.softBody.massPoints, point = points[i];
  const start = input.length - (points.length-i)*ORGAN_INPUTS;
  const names = brain.brainNode?.neuronData?.policyLayout?.inputs;
  if (!names || start < 0 || names.length !== input.length || point.detached) return;
  const labels = organLabels(point, rules);
  const read = label => {
    const j = labels.indexOf(label);
    if (j < 0) return null;
    const name = names[start+j];
    if (!name?.startsWith('organ/'+point.policyOrigin+'/') || !name.endsWith('/'+label)) return;
    return input[start+j];
  };
  const s = { cell:i+1, touch:read('Contact'), pressure:read('Contact pressure'),
    forward:read('Pressure forward'), lateral:read('Pressure lateral'),
    uptake:read('Uptake'), change:read('Energy change') };
  return validSample(s) ? s : undefined;
}

const fraction = x => Number.isFinite(x) && x >= 0 && x <= 1;
function validSample(s) {
  return s && Number.isSafeInteger(s.cell) && s.cell > 0 && (s.touch === 0 || s.touch === 1) &&
    fraction(s.pressure) && (s.uptake === null || fraction(s.uptake)) &&
    Number.isFinite(s.change) && Math.abs(s.change) <= 1 &&
    ((s.forward === null && s.lateral === null) || (Number.isFinite(s.forward) && Number.isFinite(s.lateral) &&
      Math.hypot(s.forward,s.lateral) <= s.pressure + 1e-9));
}

export function validBiteInputs(c, rules, tick) {
  const a = c.fangInput, b = c.targetInput;
  if (a === undefined && b === undefined) return true;
  return rules >= BEARING_RULES && c.tick < tick && !!c.load &&
    (a === undefined || (validSample(a) && a.forward !== null && a.uptake !== null)) &&
    (b === undefined || validSample(b));
}

// Keep only numeric event offsets and tissue tags while waiting. An animal
// that loses a brain, dies or skips the next pass has no later substitute.
export function watchBiteInputs(session, rules) {
  if (!(rules >= BEARING_RULES)) return;
  const pending = new WeakMap();
  // Multiple contacted cells can affect one motor. Rotate the whole map
  // together so a motor that goes idle cannot pin its last pose for life.
  let thrust, sampledAt;
  function track(point, trial) {
    const tick = session.clock.deref().tick;
    if (tick !== sampledAt) {
      sampledAt = tick;
      thrust = new WeakMap();
    }
    let trials = thrust.get(point);
    if (!trials) thrust.set(point, trials = []);
    trials.push(trial);
  }
  return {
    recoil(point, x, y) {
      const trials = thrust?.get(point);
      if (trials && sampledAt === session.clock.deref()?.tick) {
        for (const trial of trials) { trial.x += x; trial.y += y; }
      }
    },
    wait(body, tag, tick, offset) {
      let p = pending.get(body);
      if (p?.tick !== tick) pending.set(body, p = { tick, rows:[] });
      p.rows.push(tag, offset);
    },
    inputs(brain, input) {
      const body = brain.softBody, p = pending.get(body);
      if (!p) return;
      pending.delete(body);
      if (session.clock.deref()?.tick !== p.tick+1) return;
      const slot = session.slots[p.tick % session.slots.length];
      if (slot?.tick !== p.tick) return;
      const points = body.massPoints, tests = new Map();
      for (let j=0; j<p.rows.length; j+=2) {
        const i = points.findIndex(q => session.tags.get(q) === p.rows[j]);
        if (i < 0) continue;
        const s = sample(brain, input, i, rules);
        if (!s) continue;
        const offset = p.rows[j+1], attacking = offset % 2 === 0;
        (slot.inputs ??= new Map()).set(offset,s);
        const key = 2*i + Number(attacking);
        if (!tests.has(key)) tests.set(key, { offsets:[], run:testBiteCommand(brain,input,s,attacking,track) });
        tests.get(key).offsets.push(offset);
      }
      if (tests.size) return () => {
        for (const {offsets,run} of tests.values()) {
          const result = run?.();
          if (result) for (const offset of offsets) (slot.tests ??= new Map()).set(offset,result);
        }
      };
    }
  };
}
