import { SITE_PAYMENT_RULES } from '../full-sim/js/classes/provisions.mjs';
import { DEEP_PASSAGE_RULES } from '../full-sim/js/engine/deepPassage.mjs';
import { OFFSPRING_SHARE } from './dimensions.mjs';

// Keep small, nonzero payments visible. In particular, compare the actual
// balance to the cost before rounding either amount for display.
const energy = n => n > 0 && n < .01 ? '&lt;0.01' : Number(n.toFixed(2)).toString();
const share = n => n > 0 && n < .001 ? '&lt;0.1%' : Number((100 * n).toFixed(1)) + '%';

function validQuote(data) {
  if (!data) return false;
  const { fraction, held, capacity, particles, seeds, prey, spent, births, fromParent, needed } = data;
  return [fraction, held, capacity, particles, seeds, prey, spent, fromParent, needed].every(n => Number.isFinite(n) && n >= 0)
      && fraction <= .25 && capacity > 0 && Math.max(held, needed, fromParent) <= capacity
      && Number.isSafeInteger(births) && births >= 0;
}

export function directBirthNote(body, development, reading, rules) {
  const { currentMaxEnergy: capacity, reproductionEnergyThreshold: threshold, creatureEnergy: held } = body;
  if (!Number.isFinite(threshold) || threshold < 0) return '';
  if (!(rules >= 159 && Number.isFinite(capacity) && capacity > 0 && Number.isFinite(held)))
    return '<p>Reproduction threshold · ' + Math.round(threshold) + ' energy</p>';

  // The threshold is tested once per brood. Only the grant is paid
  // per child. Show today's measurements without predicting a birth.
  const grant = capacity * OFFSPRING_SHARE;
  const minimum = Math.max(threshold, grant);
  const life = development?.experience, food = development?.provisions;
  const offshore = rules >= DEEP_PASSAGE_RULES && food?.offshore;
  const notes = [];
  if (threshold > capacity)
    notes.push(`The threshold exceeds current capacity by ${energy(threshold - capacity)}. Capacity changes with cell count.`);
  else if (held < minimum)
    notes.push(`The parent needs ${energy(minimum - held)} more energy.`);
  if (!offshore && validQuote(food) && food.held < food.needed)
    notes.push(`With local nutrients this low, it needs ${energy(food.needed - food.held)} more in stored food.`);
  if (life?.mature === false && Number.isFinite(life.elapsed) && Number.isFinite(life.maturity) && life.elapsed < life.maturity)
    notes.push('Still maturing.');
  return (offshore ? reading('Direct birth', 'Paused in deep water') : '') +
    reading('Direct birth threshold', energy(threshold)) +
    reading('Energy per child', energy(grant)) +
    `<p>The parent needs at least the larger amount. Each child receives ${share(OFFSPRING_SHARE)} of the parent’s current capacity.</p>` +
    (notes.length ? '<p>' + notes.join(' ') + '</p>' : '') +
    '<p>Placement and fertility still matter. Pollen follows separate rules.</p>';
}

export function provisionPanel(data, reading, metric, bar, rules) {
  if (!validQuote(data)) return '';
  const { fraction, held, capacity, particles, seeds, prey, spent, births, fromParent, needed } = data;

  const local = rules >= SITE_PAYMENT_RULES;
  const offshore = rules >= DEEP_PASSAGE_RULES && data.offshore;
  const cost = offshore ? 'Too deep' : needed === 0 ? (local ? 'None here' : 'No supplement') : energy(needed) +
    (held >= needed ? ' · covered' : ' · ' + energy(needed - held) + ' short');
  return `<section class="block">
    <div class="sectionhead"><h2>Birth provisions</h2><small>${energy(held)} / ${energy(capacity)} held</small></div>
    ${bar(100 * (held / capacity), '#e5c582')}
    ${reading(local ? 'Parent minimum' : 'Per direct child', cost)}
    ${reading('Inherited share of meals', share(fraction))}
    <p>${offshore ? 'For a direct birth, both the parent’s center and the birth site must be shallower than 82% depth. Stored food cannot change this.' :
      'Stored food can cover a nutrient shortage at this animal’s center.'}
      ${local && !offshore ? 'A poorer birth site may require more. Each direct child must have enough from water and storage combined. ' : ''}Light cannot fill the store.
      Maturity, energy and space still matter.</p>
    ${particles || seeds || prey ? `<small>Energy set aside over this lifetime</small>
      <div class="metrics" style="margin-top:6px">
        ${metric('Particles', energy(particles))}${metric('Seeds', energy(seeds))}${metric('Prey', energy(prey))}
      </div>` : ''}
    ${births ? reading('Spent on ' + births.toLocaleString('en-US') + (births === 1 ? ' child' : ' children'), energy(spent)) : ''}
    ${fromParent ? reading('Parent spent at this birth', energy(fromParent)) + '<p>Newborns start with an empty store.</p>' : ''}
  </section>`;
}
