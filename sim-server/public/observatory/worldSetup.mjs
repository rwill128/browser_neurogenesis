import { browserScales, dimensions } from './dimensions.mjs';

// Both viewers launch the same founding population. Set up the common
// controls once and restore them from the active world on each open.
export function bindWorldSetup() {
  const $ = id => document.getElementById(id);
  const sizes = $('newForm').elements.namedItem('bodyScale');
  const descriptions = {
    basin: 'Dense starting population. Broad sunlit water and gentle currents can support one large, crowded community.',
    archipelago: 'Rocky coves shelter some shoals. Deep channels separate feeding grounds.',
    tidelands: 'Shallow channels divide the islands. Feet push against land while currents carry food through the water.',
    twilight: 'Dim water favors organisms that can forage for food.',
    rapids: 'Strong currents carry organisms away from their feeding grounds.',
  };
  let spacing = 1;
  const ordinarySizeHint = $('worldSizeHint').textContent;
  function showSizeHint() {
    $('worldSizeHint').textContent = Number($('worldSize').value) >= 32
      ? 'Experimental. A 32× world starts with 11,264 organisms and can use several gigabytes of memory. Save your current world before starting.'
      : ordinarySizeHint;
  }
  $('worldSize').onchange = showSizeHint;
  function showSizes(selected) {
    const preset = $('preset').value;
    $('presetText').textContent = descriptions[preset];
    const scales = browserScales(preset);
    selected = Math.min(selected, scales.at(-1));
    $('worldSize').replaceChildren(...scales.map((n) => {
      const d = dimensions(n, undefined, preset);
      const text = n + '×  ·  ' + (d.width * spacing).toLocaleString() + ' × ' + (d.height * spacing).toLocaleString() +
        ' · ' + d.founders.toLocaleString() + ' organisms';
      return new Option(text, String(n), false, n === selected);
    }));
    showSizeHint();
  }
  const planInputs = [...$('bodyPlans').querySelectorAll('input[name="plan"]')];
  function selectedPlans() {
    return planInputs.filter(box => box.checked).map(box => box.value);
  }
  $('bodyPlans').onchange = () => {
    planInputs[0].setCustomValidity(selectedPlans().length ? '' : 'Choose at least one body plan.');
  };
  $('preset').onchange = () => showSizes(Number($('worldSize').value));
  $('shuffle').onclick = () => ($('seed').value = crypto.getRandomValues(new Uint32Array(1))[0]);

  function reset(world, mapSpacing = 1) {
    spacing = mapSpacing;
    $('seed').value = world.seed;
    $('preset').value = world.habitat;
    sizes.value = String(world.bodyScale ?? 1);
    for (const input of planInputs) input.checked = world.planKinds?.includes(input.value) ?? true;
    planInputs[0].setCustomValidity('');
    showSizes(world.scale);
  }
  function readPlans() {
    const kinds = selectedPlans();
    if (kinds.length) return kinds;
    planInputs[0].setCustomValidity('Choose at least one body plan.');
    planInputs[0].reportValidity();
    return null;
  }
  return { reset, readPlans, get bodyScale(){return Number(sizes.value);}, focusPlans: () => planInputs[0].focus() };
}
