import { TRACE_RULES, traceUpkeep } from '../full-sim/js/classes/foodScent.mjs';
import { membraneUpkeep } from '../full-sim/js/classes/membrane.mjs';
import { PLANKTON_RULES } from '../full-sim/js/classes/plankton.mjs';

const fraction = x => Number.isFinite(x) && x >= 0 && x <= 1;
const percent = x => x > 0 && x < .005 ? '&lt;1%' : x < 1 && x >= .995 ? '&gt;99%' : Math.round(x * 100) + '%';

// Separate tracks keep all three readings visible even when the membrane
// is already tuned to the surrounding water. All share the map's depth scale.
function depthScale({ optimum, tuned, depth }) {
  const row = (label, value, y, color) => `<g transform="translate(0 ${y})">
    <text y="4" fill="#b5c3d4">${label}</text>
    <path d="M98 0H225" stroke="#30475c" stroke-width="3" stroke-linecap="round"/>
    <circle cx="${98 + value * 127}" r="4.5" fill="${color}" stroke="#0e1622" stroke-width="1.5"/>
    <text x="271" y="4" fill="#eef3fc" text-anchor="end" font-family="var(--mono)">${percent(value)}</text>
  </g>`;
  return `<svg viewBox="0 0 272 80" width="100%" style="display:block;margin-top:9px" font-size="13"
    role="img" aria-label="Inherited best depth ${percent(optimum)}, current best depth ${percent(tuned)}, mean depth under cells ${percent(depth)}">
    <g fill="#96a6ba" font-size="11"><text x="98" y="10">Shallow</text><text x="225" y="10" text-anchor="end">Deep</text></g>
    ${row('Inherited best', optimum, 25, '#c0b3f9')}
    ${row('Current best', tuned, 47, '#7ce9c8')}
    ${row('Mean depth', depth, 69, '#9ecfff')}
  </svg>`;
}

export function membranePanel(data, reading, metric, rules) {
  if (!data) return '';
  const { optimum, tuned, depth, conductance, breadth, plasticity, affinity } = data;
  if (![optimum, tuned, depth, conductance, breadth, plasticity, affinity].every(fraction)) return '';
  const trace = rules >= TRACE_RULES;
  if (trace ? !fraction(data.chemoreception) : data.chemoreception !== undefined) return '';
  // Conductance is measured cell by cell. At a shelf edge it need not
  // match the conductance inferred from the animal's mean depth.
  return `<section class="block">
    <div class="sectionhead"><h2>Cell membranes</h2><small>Depth response</small></div>
    ${depthScale(data)}
    ${reading('Mean conductance', percent(conductance) + ' of peak')}
    <div class="metrics" style="margin-top:12px">
      ${metric('Breadth', percent(breadth))}${metric('Plasticity', percent(plasticity))}${metric('Affinity', percent(affinity))}
    </div>
    ${trace ? reading('Food trace receptors', percent(data.chemoreception) + ' density') : ''}
    <p>Depth under each cell stands in for pressure. ${trace ? 'Depth tolerance, acclimation and food trace receptors' : 'Tolerance and the ability to acclimate'} add
      ${percent(membraneUpkeep(data))} to base cell upkeep.
      ${trace ? 'Receptors account for ' + percent(traceUpkeep(data.chemoreception)) + ' of base upkeep, even in clear water.' : ''}
      ${rules >= PLANKTON_RULES
        ? 'High affinity lowers upkeep in nutrient-poor water and raises it in rich water. It can help digest dilute food, up to the energy it carries, but limits uptake from rich meals.'
        : 'Higher affinity improves uptake in nutrient-poor water and reduces it in rich water.'}</p>
  </section>`;
}
