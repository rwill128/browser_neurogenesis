import { MEAL_HISTORY_RULES, SAMPLED, SIGNAL, OVERLAP, WAKE, TOUCH, ATE, SECOND, YOUTH }
  from '../full-sim/js/classes/firstMeals.mjs';
import { MOUTH_LINK_RULES } from '../full-sim/js/engine/linkTissue.mjs';
import { usesFilterWeb } from '../full-sim/js/classes/filterGenes.mjs';
import { motionCharge, otherCharge } from './energyTrail.mjs';
export { MEAL_HISTORY_RULES, SAMPLED, SIGNAL, OVERLAP, WAKE, TOUCH, ATE, SECOND, YOUTH };

// Five ticks per unsigned 30-bit word. Each row of totals ends on a full
// simulated second of age. No decimation and no dependence on display rate.
const width = 6;
export const atTick = (s, i) => (s.bits[Math.floor(i / 5)] >>> ((i % 5) * 6)) & 63;
export const seconds = s => s.totals.length / width;

function depth(w, b) {
  const f = w.fluid, p = b.observation.path;
  return w.state.depthField[f.IX(Math.floor(p.x / f.scaleX), Math.floor(p.y / f.scaleY))];
}

function excerpt(s, n) {
  return { born:s.born, mouths:s.mouths, depth:s.depth, reserve:s.reserve,
    bits:s.bits.slice(0,n*SECOND/5), totals:s.totals.slice(0,n*width) };
}

// A parent's row stops before admission even if its position was visited
// first this tick. Copy values only, never an ancestor chain or a live body.
export function beginMeals(w, b) {
  let mouths = b.numEaterNodes;
  if (w.rules >= MOUTH_LINK_RULES)
    for (const s of b.springs) if (s.mouth > 0 && !s.detached) mouths++;
  const own = { born:w.tick, mouths, depth:depth(w,b), reserve:b.creatureEnergy,
    bits:[], totals:[] };
  const log = {own,current:0};
  for (const key of ['parent','donor']) {
    const other = w.living.get(b.observation[key])?.observation.firstMeals?.own;
    if (!other) continue;
    const n = Math.min(seconds(other),Math.floor((w.tick-1-other.born)/SECOND));
    if (n > 0) log[key] = excerpt(other,n);
  }
  b.observation.firstMeals = log;
}

export function closeMealTick(w,b,age) {
  if (age > YOUTH) return;
  const log = b.observation.firstMeals, s = log.own;
  const shift = ((age-1) % 5) * 6;
  if (!shift) s.bits.push(log.current);
  else s.bits[s.bits.length-1] |= log.current << shift;
  log.current = age === YOUTH ? null : 0;
  if (age % SECOND) return;
  const seeds = b.observation.seedIntake ?? 0;
  const bill = b.energyCostFromBaseNodes + b.energyCostFromNeuronNodes +
    b.energyCostFromEyeNodes + motionCharge(b) + otherCharge(b);
  s.totals.push(Math.max(0,b.energyGainedFromEating-seeds),
    seeds+b.energyGainedFromPredation+b.energyGainedFromPhotosynthesis,
    bill, b.observation.path.length, b.creatureEnergy, depth(w,b));
}

// A recording may be held while the next step updates the live numbers.
export function inspectMeals(b) {
  const log = b.observation?.firstMeals;
  if (!log) return;
  const copy = {};
  for (const k of ['own','parent','donor']) if (log[k]) copy[k]=excerpt(log[k],seconds(log[k]));
  return copy;
}

const natural = x => Number.isSafeInteger(x) && x>=0;
const positive = x => Number.isFinite(x) && x>=0;
const validBits = filtered => Array.from({length:64},(_,v) =>
  (filtered || !(v&ATE) || !!(v&TOUCH)) && (!(v&OVERLAP) || !!(v&SIGNAL)) && (!(v&SIGNAL) || !!(v&SAMPLED)));
const directBits = validBits(false), filterBits = validBits(true);

function valid(s, ticks, path, bits) {
  if (!s || !natural(s.born) || !natural(s.mouths) || !positive(s.reserve) ||
      !positive(s.depth) || s.depth>1 || !Array.isArray(s.bits) || !Array.isArray(s.totals) ||
      s.bits.length!==Math.ceil(ticks/5) || s.totals.length!==Math.floor(ticks/SECOND)*width) return false;
  // When the reserve trail still contains this age we have a second
  // independent copy of every running counter except local depth.
  if (path && s.reserve!==path.energy?.[0]) return false;
  let ate=false;
  for (let i=0; i<s.bits.length; i++) {
    const x=s.bits[i], count=Math.min(5,ticks-i*5);
    if (!natural(x) || x >= 2**(6*count)) return false;
    for (let j=0;j<count;j++) {
      const flags=(x>>>(j*6))&63;
      if (!bits[flags]) return false;
      if (flags&ATE) ate=true;
    }
    const age=i*5+count;
    if (age%SECOND) continue;
    const k=(age/SECOND-1)*width;
    if (!ate && s.totals[k] > (s.totals[k-width]??0)+1e-8) return false;
    ate=false;
    if (path && age%path.stride===0) {
      const j=10*(age/path.stride), a=path.energy;
      if (s.totals[k]!==Math.max(0,a[j+2]-a[j+3]) ||
          s.totals[k+1]!==a[j+3]+a[j+4]+a[j+5] ||
          s.totals[k+2]!==a[j+6] || s.totals[k+3]!==a[j+9] || s.totals[k+4]!==a[j]) return false;
    }
  }
  for (let i=0; i<s.totals.length; i++) {
    const x=s.totals[i], col=i%width;
    if (!positive(x) || (col===5 && x>1) || (col<4 && i>=width && x+1e-8<s.totals[i-width])) return false;
  }
  return true;
}

export function validMeals(log, rules, tick, age, parent, donor, display=false, path, filtered=display) {
  if (!(rules >= MEAL_HISTORY_RULES)) return log===undefined;
  if (!log || !natural(age) || !natural(tick-age)) return false;
  const ticks=Math.min(YOUTH,age);
  // In older worlds, a mouth could digest plankton stored in a filter long after capture.
  // A living body has a cumulative filter receipt. Ancestor excerpts and
  // display histories carry only the six event flags and energy totals.
  const allowed = usesFilterWeb(rules) ? filterBits : directBits;
  if (log.current!==(display ? undefined : ticks===YOUTH ? null : 0) ||
      !valid(log.own,display ? ticks-ticks%SECOND : ticks,path,filtered ? allowed : directBits) ||
      log.own.born!==tick-age) return false;
  for (const key of ['parent','donor']) {
    const s=log[key];
    if (s===undefined) continue;
    if (!natural(key==='parent' ? parent : donor) || !s || !natural(s.born) ||
        s.born+SECOND>=log.own.born) return false;
    const available = Math.min(YOUTH,log.own.born-1-s.born);
    if (!valid(s,available-available%SECOND,undefined,allowed)) return false;
  }
  return true;
}

export function matchedMeals(log) {
  return !!log?.own?.totals.length && !!(log.parent || log.donor);
}

export function mealTotals(s,n) {
  const i=(n-1)*width, a=s.totals;
  const result={loose:a[i],other:a[i+1],upkeep:a[i+2],distance:a[i+3],left:a[i+4],depth:a[i+5],
    sampled:0,signal:0,overlap:0,wake:0,touch:0,ate:0};
  for (let j=0;j<n*SECOND;j++) {
    const v=atTick(s,j);
    if (v&SAMPLED) result.sampled++;
    if (v&SIGNAL) result.signal++;
    if (v&OVERLAP) result.overlap++;
    if (v&WAKE) result.wake++;
    if (v&TOUCH) result.touch++;
    if (v&ATE) result.ate++;
  }
  return result;
}
