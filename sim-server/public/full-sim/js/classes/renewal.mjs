import { senescenceScale } from './senescence.mjs';

// Renewal slows wear in the cell that paid. Elapsed age, the expiry
// threshold, tissue identity and everything bound to that cell stay intact.
export const RENEWAL_RULES = 143;
export const LOCAL_RENEWAL_RULES = 167;

// A symmetric change around the inherited whole-body setting. Neither
// endpoint can be pushed beyond [0,1]. With no renewal machinery a
// positive bias remains latent. Tissue type and spring count play no role.
export function expressedRenewal(base, bias) {
  return base + Math.min(base, 1 - base) * bias;
}

// Before growth, the new living cells still match the plan in index order.
// Direct and pollen offspring draw on their own birth streams.
export function mutateRenewalBias(body, rate, draw) {
  if (!(rate > 0) || !body.blueprintPoints?.length) return;
  for (const [i, site] of body.blueprintPoints.entries()) {
    if (draw() >= rate / 3) continue;
    const delta = (2 * draw() - 1) * (draw() < .1 ? 2 : .48);
    site.renewalBias = Math.max(-1, Math.min(1, site.renewalBias + delta));
    body.massPoints[i].renewalBias = site.renewalBias;
  }
}

export const MATERIAL_RATE = .25;
export const WORK_RATE = .45;

// The last fifth is where organs lose strength. Build up maintenance
// during the preceding fifth, then keep at least 1/3 tick of wear per
// step even with a full store. No cell can maintain itself indefinitely.
export function renewalLimit(age, life, trait) {
  return (2 / 3) * trait * Math.min(1, Math.max(0, 5 * age / life - 3));
}

// Basal reuse is already committed. Debit only the uncommitted share of
// this cell's old stock. Collection at the end of the step cannot fund
// today's work. The caller adds the rate to the ordinary energy bill.
export function renewCell(p, trait, dt, reused, basal) {
  if (!(basal > 0 && dt > 0 && trait > 0 && p.reclaim > 0)) return 0;
  const spare = p.reclaim - dt * reused;
  if (!(spare > 0)) return 0;
  const step = Math.min(renewalLimit(p.ageTicks, p.maxAgeTicks, trait), spare / (MATERIAL_RATE * dt));
  const material = Math.min(spare, step * MATERIAL_RATE * dt);
  const before = p.renewedTicks ?? 0;
  const after = before + step;
  if (!(p.reclaim - material < p.reclaim && after > before)) return 0;
  p.reclaim -= material;
  p.renewedTicks = after;
  p.renewalStep = after - before;
  return basal * WORK_RATE * step * step;
}

// Maximum possible postponement after 'age' steps with unlimited stock.
// Each step bills at its opening age, so the last one used age - 1.
export function renewalCeiling(age, life, trait) {
  const first = Math.floor(.6 * life) + 1;
  if (age <= first) return 0;
  const end = Math.ceil(.8 * life);
  const n = Math.min(age, end) - first;
  const ramp = n * (5 * (2 * first + n - 1) / (2 * life) - 3);
  return (2 / 3) * trait * (ramp + Math.max(0, age - end));
}

export function withinRenewalBudget(age, life, trait, paid) {
  if (age <= Math.floor(.6 * life) + 1) return paid === 0;
  return paid <= renewalCeiling(age, life, trait) + 1e-8;
}

export function validRenewal(body, rules, gamete = false, retired) {
  const trait = body.surfaceGenes?.renewal;
  const spent = body.energyCostFromRenewal;
  if (trait === undefined) return !(rules >= RENEWAL_RULES) && spent === undefined &&
    (gamete || (retired ?? body.massPoints).every(p => p.renewedTicks === undefined && p.renewalStep === undefined));
  if (rules < RENEWAL_RULES || !Number.isFinite(trait) || trait < 0 || trait > 1) return false;
  if (gamete) return spent === undefined;
  if (spent !== undefined && (!(spent > 0 && spent <= body.energyCostFromBaseNodes) ||
      !Number.isFinite(spent) || body.id < 0 || !trait)) return false;
  for (const p of retired ?? body.massPoints) {
    const { ageTicks: age, maxAgeTicks: life, renewedTicks: paid, renewalStep: step } = p;
    // Aging increments once before shedding. A retained growth reference
    // can be frozen on exactly the tick that crossed its lifespan.
    if (!Number.isSafeInteger(age) || age < 0 || !Number.isSafeInteger(life) || life < 1 ||
        age - (paid ?? 0) >= life + (retired ? 1 : 0) || p.senescenceScale !== senescenceScale(age - (paid ?? 0), life)) return false;
    const local = rules === undefined ? p.renewalBias !== undefined : rules >= LOCAL_RENEWAL_RULES;
    if (local ? !(Number.isFinite(p.renewalBias) && Math.abs(p.renewalBias) <= 1) : p.renewalBias !== undefined) return false;
    if (paid === undefined && step === undefined) continue;
    const strength = local ? expressedRenewal(trait, p.renewalBias) : trait;
    if (local && !strength) return false;
    if (!spent || !(body.surfaceGenes.recycling > 0) ||
        !Number.isFinite(paid) || !Number.isFinite(step) || !(paid > 0 && step >= 0 && step <= paid) ||
        step > renewalLimit(age - 1, life, strength) + 1e-10) return false;
    // Motor inspection reconstructs strength before the latest payment.
    // Neither the opening balance nor the closing one may exceed its limit.
    if (!withinRenewalBudget(age - 1, life, strength, paid - step) ||
        !withinRenewalBudget(age, life, strength, paid)) return false;
  }
  return true;
}
