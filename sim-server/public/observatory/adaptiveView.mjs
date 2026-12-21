// Both rhythm systems use direct senses and inherited commands. The
// original network's history and reward tools do not describe either.
export const usesRhythm = controller => controller === 'genetic' || controller === 'adaptive';

const percent = v => v > 0 && v < .001 ? '&lt;0.1%' : (100 * v).toFixed(1) + '%';
const signed = (v, digits) => {
  const s = v.toFixed(digits);
  return +s === 0 ? '0' : (+s > 0 ? '+' : '') + s;
};

// The maximum is a trait. The actual effect includes exploratory commands.
// A body can retain this history after losing its last neural cell.
export function modulationPanel(m, reading, bar, brainOff = false) {
  if (!m || ![m.neurons, m.samples, m.updates].every(n => Number.isSafeInteger(n) && n >= 0) ||
      ![m.reliance, m.plasticity, m.retention, m.influence].every(n => Number.isFinite(n) && n >= 0 && n <= 1) ||
      ![m.drive, m.turn].every(Number.isFinite)) return '';
  const label = m.neurons === 1 ? '1 neuron' : m.neurons.toLocaleString() + ' neurons';
  const state = !m.enabled ? 'The inherited brain switch is off. Movement follows the rhythm and its direct sensory responses.'
    : !m.reliance ? 'The inherited limit is zero. The rhythm controls movement on its own.'
    : !m.neurons ? 'The brain switch is on, but this body has no living neurons. The rhythm can still drive movement.'
    : brainOff ? 'All neurons are low on reserves. The inherited rhythm can still drive movement while they recover.'
    : 'Living neurons adjust the inherited rhythm. Genes limit how much they can change effort and steering.';
  const sampled = m.active && Number.isSafeInteger(m.last) && m.last >= 0;
  return `<section class="block brain-influence">
    <div class="sectionhead"><h2>Brain influence</h2><small>${label}</small></div>
    <p>${state}</p>
    ${reading('Inherited limit', percent(m.reliance))}
    ${bar(m.reliance * 100, '#b4a2f6')}
    ${m.samples ? reading('Mean adjustment', percent(m.influence)) + bar(m.influence * 100, '#66dabf') +
      `<small>Across ${m.samples.toLocaleString()} neural decisions, including exploration. Both bars use the full adjustment range.</small>` : ''}
    ${brainOff ? '' : sampled ? reading('Last drive adjustment', signed(m.drive, 3)) +
      reading('Last turn adjustment', signed(m.turn * 180 / Math.PI, 1) + '°') :
      m.active ? '<p>Waiting for a fresh motor command.</p>' : ''}
    ${reading('Plasticity', percent(m.plasticity))}
    ${reading('Learning updates', m.updates.toLocaleString())}
    ${reading('Retention for offspring', percent(m.retention))}
    ${reading('Received learned changes', m.inherited ? 'Yes' : 'No')}
  </section>`;
}
