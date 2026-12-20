// Learn a separate baseline for delayed returns from partial mouth
// readings. The current tick already has its own energy forecast.
import { NodeType } from './constants.js';
import { FRINGE_SLOT } from './mouthFringe.mjs';

export const OUTLOOK_RULES = 136;
export const HORIZON = 12;

// The previous input row follows material identity through growth. A
// newly added column is silent until its first sample. Compare the same
// mouths on both ticks, including exact ties. No particle identity enters.
export function priorFringe(points, input, prior, stride, signal) {
  if (!prior || !(signal > 0 && signal < 1)) return signal;
  let total = 0, n = 0, at = input.length - points.length*stride + FRINGE_SLOT;
  for (const p of points) {
    if (p.nodeType === NodeType.EATER && input[at] === signal) {
      total += prior[at];
      n++;
    }
    at += stride;
  }
  return n ? total/n : signal;
}

const initial = () => ({ level:0, change:0, single:0, count:0, queue:[], lastCredit:0 });
const bound = x => Math.max(-128, Math.min(128,x));
const trend = (h,p) => Math.tanh(8*(h-p));

// The one-input fit is a private comparison trained on identical returns.
// Neither fit knows the future direction, identity or fate of a particle.
export function issueOutlook(e, prior, weight) {
  const o = e.outlook ??= initial(), signal = e.fringe.pending;
  // A brain with zero outputs can issue again without settling.
  if (!(signal > 0 && signal < 1)) {
    if (o.pending) delete o.pending;
    return;
  }
  const x = signal * Math.min(1, e.room / 32);
  const predicted = bound(x * (o.level + trend(signal,prior)*o.change));
  o.pending = { at:e.count+1, signal, prior, x, single:x*o.single, predicted, credit:weight*predicted };
}

// The next twelve settlements, excluding the reward on the sampled
// tick itself. Outstanding returns span training batches. Only completed
// observations can update either fit, always after scoring the frozen pair.
export function settleOutlook(e, excess, decay) {
  const o = e.outlook, q = o.queue;
  for (const r of q) r.observed += excess * decay ** (e.count-r.at);
  if (q.length && e.count-q[0].at === HORIZON) {
    const r = o.recent = q.shift();
    o.count++;
    const x = r.x, y = x*trend(r.signal,r.prior);
    // Evaluate against the current estimator for overlapping histories.
    // Training on stale residuals could overshoot after a run of contacts.
    const error = bound(r.observed - o.level*x - o.change*y);
    const rate = .3 / (1+x*x+y*y);
    o.level = bound(o.level + rate*x*error);
    o.change = bound(o.change + rate*y*error);
    o.single = bound(o.single + .3*x*bound(r.observed - o.single*x)/(1+x*x));
  }
  o.lastCredit = o.pending?.credit ?? 0;
  if (o.pending) {
    q.push({ ...o.pending, observed:0 });
    delete o.pending;
  }
}

// A discontinuity in sensory history cannot count as elapsed experience.
export function clearOutlook(o) {
  o.queue.length = 0;
  o.lastCredit = 0;
  delete o.pending;
}

const coefficient = v => Number.isFinite(v) && Math.abs(v) <= 128;
const close = (a,b) => Math.abs(a-b) <= 1e-12;
export function validOutlook(e, weight, pending) {
  const o = e.outlook;
  if (!o || ![o.level,o.change,o.single,o.lastCredit].every(coefficient) ||
      !Number.isSafeInteger(o.count) || o.count < 0 || o.count > Math.max(0,e.count-HORIZON) ||
      !Array.isArray(o.queue) || o.queue.length > HORIZON) return false;
  const valid = r => r && Number.isSafeInteger(r.at) && r.at > 0 &&
    Number.isFinite(r.signal) && r.signal > 0 && r.signal < 1 && Number.isFinite(r.prior) &&
    r.prior >= 0 && r.prior <= 1 && Number.isFinite(r.x) && r.x >= 0 && r.x <= r.signal &&
    coefficient(r.single) && coefficient(r.predicted) && r.credit === weight*r.predicted;
  const r = o.pending, h = e.fringe.pending;
  if (pending && h > 0 && h < 1) {
    if (!valid(r) || r.at !== e.count+1 || r.signal !== h || r.observed !== undefined ||
        r.x !== h*Math.min(1,e.room/32) || r.single !== r.x*o.single ||
        !close(r.predicted,bound(r.x*(o.level + trend(h,r.prior)*o.change)))) return false;
  } else if (r !== undefined) return false;
  let last = e.count-HORIZON;
  for (const a of o.queue) {
    if (!valid(a) || a.at <= last || a.at > e.count || !Number.isFinite(a.observed) ||
        (a.at === e.count && (a.observed !== 0 || a.signal !== e.fringe.signal))) return false;
    last = a.at;
  }
  if (o.lastCredit !== (last === e.count ? o.queue.at(-1).credit : 0)) return false;
  if (!o.count) return o.recent === undefined && !o.level && !o.change && !o.single;
  return !!valid(o.recent) && Number.isFinite(o.recent.observed) &&
    o.recent.at >= o.count && o.recent.at <= e.count-HORIZON;
}
