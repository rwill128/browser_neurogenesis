import { LIFE_RULES } from '../full-sim/js/engine/germline.mjs';

// Keep the solver's order of operations and early exits. The hot path
// checks fractional clocks directly. Only the inspector rounds up to ticks.
export const receiverClock = (cooldown, allocation) => cooldown * (.48 + .49 * allocation);
export const receiverEnergy = (capacity, allocation) => capacity * (.54 + .32 * allocation);
export const seedGrant = (capacity, allocation, share) => (share * (1.1 - .35 * allocation)) * capacity;
export const seedCharge = (grant, overhead) => grant * (1 + overhead);

const fraction = n => Number.isFinite(n) && n >= 0 && n <= 1;
const energy = n => Number.isFinite(n) && n >= 0 && n <= Number.MAX_SAFE_INTEGER;
const ticks = n => Number.isSafeInteger(n) && n >= 0;

// The selected body already carries precise reserves and the experience
// clock. Never read the viewer's own reproduction settings for a recording.
function valid(body, life, p) {
  return !!p && typeof p === 'object' && !Array.isArray(p) && Object.keys(p).length === 4 &&
    fraction(p.allocation) && typeof p.enabled === 'boolean' && fraction(p.share) && p.share > 0 &&
    fraction(p.overhead) && ticks(life?.age) && life.age === body?.absoluteAgeTicks &&
    ticks(life.elapsed) && life.elapsed <= life.age && ticks(life.maturity) && life.maturity > 1 &&
    energy(body.creatureEnergy) && energy(body.currentMaxEnergy) && body.currentMaxEnergy > 0;
}

export function inspectPollen(body, life, config) {
  const p = { allocation: body.dispersalGenes?.allocation, enabled: config.canCreaturesReproduceGlobally,
    share: config.OFFSPRING_INITIAL_ENERGY_SHARE, overhead: config.REPRODUCTION_ADDITIONAL_COST_FACTOR };
  if (valid(body, life, p)) return p;
}

export function checkPollenDetail(view, body, data) {
  if (data?.pollen === undefined) return; // Optional in earlier inspector packets and films.
  if (!(view.rules >= LIFE_RULES && data.seed && valid(body, data.experience, data.pollen) &&
      data.experience.age <= view.tick)) throw Error('Invalid pollen reception detail.');
}

const amount = n => n > 0 && n < .01 ? '&lt;0.01' : n.toFixed(2);
const exact = n => '<span title="' + n + '">' + amount(n) + '</span>';
const count = n => n.toLocaleString('en-US');

export function pollenPanel(body, data, rules, reading) {
  if (!(rules >= LIFE_RULES) || !data?.pollen) return '';
  const { pollen: p, experience: life } = data;
  if (!valid(body, life, p)) return '';
  const capacity = body.currentMaxEnergy, held = body.creatureEnergy;
  const minimum = receiverEnergy(capacity, p.allocation);
  // Direct reproduction needs elapsed > cooldown. Pollen uses elapsed >= its own limit.
  const wait = Math.ceil(receiverClock(life.maturity - 1, p.allocation));
  const cost = seedCharge(seedGrant(capacity, p.allocation, p.share), p.overhead);
  const needs = [];
  if (held < minimum) needs.push(amount(minimum - held) + ' more energy');
  const left = wait - life.elapsed;
  if (left > 0) needs.push(count(left) + (left === 1 ? ' more tick' : ' more ticks'));
  const status = !p.enabled ? 'Reproduction is off for this world.' :
    p.allocation === 1 ? 'This organism cannot accept pollen.' :
    needs.length ? 'Needs ' + needs.join(' and ') + '.' :
    held <= cost ? 'Forming a seed requires more than the seed cost in reserve.' :
    'Energy and timing requirements met.';
  return `<section class="block">
    <div class="sectionhead"><h2>Receiving pollen</h2><small>Now / minimum</small></div>
    ${reading('Energy', exact(held) + ' / ' + exact(minimum))}
    ${reading('<span title="Ticks since birth, last direct birth or seed formation">Cycle ticks</span>', count(life.elapsed) + ' / ' + count(wait))}
    ${reading('Cost per seed', exact(cost))}
    <p>${status}${p.enabled && p.allocation < 1 ?
      ' Compatible pollen must reach a cell. The parent pays only when a viable seed forms.' : ''}</p>
  </section>`;
}
