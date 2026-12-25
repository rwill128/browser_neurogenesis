import { SEGMENT_RULES } from '../full-sim/js/engine/segmentPlan.mjs';

const write = (node, value) => {
  if (node.textContent !== value) node.textContent = value;
};

export function mountPlanFloor($, currentWorld) {
  const section = $('planFloor'), summary = $('floorSummary');
  const toggle = $('floorEnabled'), input = $('floorMinimum');
  const counts = { segmented: $('floorSegmented'), radial: $('floorRadial'),
    bilateral: $('floorBilateral'), free: $('floorFree') };
  // Keep the user's edit visible if a frame from before the command arrives.
  // Never carry it into a replacement world or mask another viewer indefinitely.
  let pending;
  function commit() {
    const world = currentWorld();
    if (section.hidden || toggle.disabled || !world?.setPlanFloor) return;
    const n = input.valueAsNumber;
    const minimum = Number.isFinite(n) ? Math.min(+input.max, Math.max(+input.min, Math.round(n))) :
      pending?.minimum ?? world.planFloor.minimum;
    const enabled = toggle.checked;
    input.value = minimum;
    const previous = pending ?? world.planFloor;
    if (enabled === previous.enabled && minimum === previous.minimum) return;
    pending = { setter: world.setPlanFloor, enabled, minimum, until: performance.now() + 1500 };
    world.setPlanFloor(enabled, minimum);
    paint();
  }
  toggle.onchange = input.onchange = commit;
  input.onkeydown = e => {
    if (e.key === 'Enter') input.blur();
  };

  function paint(disconnected = false) {
    const world = currentWorld(), floor = world?.planFloor;
    if (pending && (world?.setPlanFloor !== pending.setter || disconnected || performance.now() >= pending.until ||
        (floor?.enabled === pending.enabled && floor.minimum === pending.minimum))) pending = undefined;
    section.hidden = !floor || world.rules < SEGMENT_RULES || !world.setPlanFloor;
    summary.hidden = !floor || (!(pending ?? floor).enabled && !floor.introduced);
    if (!floor) return;
    const { enabled, minimum } = pending ?? floor;
    const introduced = floor.introduced.toLocaleString();
    if (!summary.hidden) {
      summary.disabled = section.hidden;
      summary.classList.toggle('enabled', enabled);
      write($('floorStatus'), enabled ? 'Floor ' + minimum + ' per plan' : 'Floor off');
      write($('floorTotal'), introduced + ' introduced');
    }
    if (section.hidden) return;
    toggle.disabled = input.disabled = disconnected;
    toggle.checked = enabled;
    write($('floorState'), enabled ? 'On' : 'Off');
    if (!input.matches(':focus') && input.valueAsNumber !== minimum) input.value = minimum;
    write($('floorIntroduced'), introduced);
    $('floorWorm').disabled = !floor.counts.segmented;
    for (const key in counts) {
      const count = floor.counts[key];
      const included = !world.planKinds || world.planKinds.includes(key);
      write(counts[key], included ? count.toLocaleString() : 'Off');
      counts[key].classList.toggle('excluded', !included);
      counts[key].classList.toggle('below', included && enabled && count < minimum);
    }
  }
  return paint;
}
