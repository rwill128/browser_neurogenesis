// Count opportunities between brain samples and the first physical touch.
// The meter belongs to the observer. No identity or outcome enters the body.
// All motor counts are in ticks. A choice of zero effort is still a choice.
import { thrustEffort } from '../full-sim/js/classes/commandFeedback.mjs';

// Match the magnitude port only. A direction sample or latch on the same
// cell cannot start a second motor tick.
export function motorSuffix(port) {
  if (port.endsWith('/JET/0')) return '/JET/0';
  if (port.endsWith('/SWIMMER/0')) return '/SWIMMER/0';
  if (port.endsWith('/FOOT/0')) return '/FOOT/0';
}

// Older observations carry only the jet flag. Cell numbers are historical.
export function mealMotor(a) {
  if (typeof a.jet !== 'boolean' || (a.foot !== undefined && (a.foot !== true || a.jet))) return;
  return a.foot ? 'Foot' : a.jet ? 'Jet' : 'Swimmer';
}

export const phases = ['advance','arrival','late','blind'];

export function newMeter() {
  return { choices:0, strokes:0, choiceTick:-1, strokeTick:-1,
    advance:0, arrival:0, late:0, blind:0, energy:[0,0,0,0] };
}

export function countThrust(meter, nd, tick, drive = 1) {
  const ports = nd?.policyLayout?.outputs;
  if (!ports) return;
  for (const a of nd.currentFrameActionDetails) {
    const name = ports[a.outputIndex];
    if (!motorSuffix(name)) continue;
    if (meter.choiceTick !== tick) {
      meter.choices++;
      meter.choiceTick = tick;
    }
    if (drive * thrustEffort(nd,a.sampledAction) > 0) {
      if (meter.strokeTick !== tick) meter.strokes++;
      meter.strokeTick = tick;
      break;
    }
  }
}

// Once encountered, another mouth or a different eye cannot restart the
// clock. Words like "first" refer only to time since observation began.
export function seeAgain(entry, tick) {
  if (!entry.contact && entry.lastView !== tick) {
    entry.views++;
    entry.lastView = tick;
  }
}

export function touch(entry, meter, tick, mouth) {
  if (entry.contact) return;
  const earlier = entry.tick < tick;
  entry.contact = { tick, mouth,
    views:earlier ? entry.views - (entry.lastView === tick) : 0,
    choices:earlier ? meter.choices - entry.choices - (meter.choiceTick === tick) : 0,
    strokes:earlier ? meter.strokes - entry.strokes - (meter.strokeTick === tick) : 0 };
}

// A disk can be shared and paid out over several ticks. Keep the group of
// the first receipt for this body. No replay matching via a position or ID.
export function pay(meter, entry, tick, amount) {
  let group = entry;
  if (typeof entry !== 'number') {
    const t = entry.contact;
    group = !entry.tick ? 3 : entry.tick < t.tick ? 0 : entry.tick === t.tick ? 1 : 2;
    meter[phases[group]]++;
    meter.last = { sight:entry.tick ?? null, contact:t.tick, bite:tick, eye:entry.eye ?? null,
      mouth:t.mouth, ...(t.link && {link:true}), gap:entry.gap ?? null, views:t.views, choices:t.choices, strokes:t.strokes,
      detritus:entry.detritus };
  }
  meter.energy[group] += amount;
  return group;
}

export function mealWindow(meter, bearing) {
  if (meter.last && !meter.incomplete) {
    const {advance,arrival,late,blind,energy,last} = meter;
    return {advance,arrival,late,blind,energy:energy.slice(),last:{ ...last, bearing }};
  }
}
