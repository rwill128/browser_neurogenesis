import { SITE_PAYMENT_RULES } from '../full-sim/js/classes/provisions.mjs';

// Keep small, nonzero payments visible. In particular, compare the actual
// balance to the cost before rounding either amount for display.
const energy = n => n > 0 && n < .01 ? '&lt;0.01' : Number(n.toFixed(2)).toString();
const share = n => n > 0 && n < .001 ? '&lt;0.1%' : Number((100 * n).toFixed(1)) + '%';

export function provisionPanel(data, reading, metric, bar, rules) {
  if (!data) return '';
  const { fraction, held, capacity, particles, seeds, prey, spent, births, fromParent, needed } = data;
  if (![fraction, held, capacity, particles, seeds, prey, spent, fromParent, needed].every(n => Number.isFinite(n) && n >= 0)
      || fraction > .25 || !capacity || Math.max(held, needed, fromParent) > capacity
      || !Number.isSafeInteger(births) || births < 0) return '';

  const local = rules >= SITE_PAYMENT_RULES;
  const cost = needed === 0 ? (local ? 'None here' : 'No supplement') : energy(needed) +
    (held >= needed ? ' · covered' : ' · ' + energy(needed - held) + ' short');
  return `<section class="block">
    <div class="sectionhead"><h2>Birth provisions</h2><small>${energy(held)} / ${energy(capacity)} held</small></div>
    ${bar(100 * (held / capacity), '#e5c582')}
    ${reading(local ? 'Parent minimum' : 'Per direct child', cost)}
    ${reading('Inherited share of meals', share(fraction))}
    <p>Stored food can cover a nutrient shortage at this animal’s center.
      ${local ? 'A poorer birth site may require more. Each direct child must have enough from water and storage combined. ' : ''}Light cannot fill the store.
      Maturity, energy and space still matter.</p>
    ${particles || seeds || prey ? `<small>Energy set aside over this lifetime</small>
      <div class="metrics" style="margin-top:6px">
        ${metric('Particles', energy(particles))}${metric('Seeds', energy(seeds))}${metric('Prey', energy(prey))}
      </div>` : ''}
    ${births ? reading('Spent on ' + births.toLocaleString('en-US') + (births === 1 ? ' child' : ' children'), energy(spent)) : ''}
    ${fromParent ? reading('Parent spent at this birth', energy(fromParent)) + '<p>Newborns start with an empty store.</p>' : ''}
  </section>`;
}
