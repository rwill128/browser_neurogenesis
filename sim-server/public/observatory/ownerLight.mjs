import { applyShadow } from '../full-sim/js/engine/canopy.mjs';
import { reefTransmission } from './reefLight.mjs';

// One opening snapshot, borrowed until the owner returns its work.
// Competition and climate are already complete. Read the resource plane
// itself because germination can have changed it since canopy assembly.
export function lightFrame(fluid) {
  const lightField = fluid.lightField;
  if (typeof SharedArrayBuffer !== 'function' || !(lightField?.buffer instanceof SharedArrayBuffer)) return null;
  const frame = fluid.canopy?.solar?.snapshot?.(fluid.climate);
  if (!frame) return null;
  const reef = fluid.reefs?.light;
  if (reef && !reef.sharedIndex) return null;
  frame.reef = reef?.sharedIndex();
  frame.lightField = lightField;
  return frame;
}

export function collectorSlot(fluid, receiver) {
  return fluid.canopy?.solar?.locate?.(receiver) ?? -1;
}

// Harvest paths use the actual collector allocations. Motor decisions
// sample ambient light using the lane's own deterministic climate clock.
// A moved or missing leaf must invalidate the entire proposed update.
// A closed strip has no slot and legitimately receives no light.
export function applyLight(water, frame) {
  const { reef, lightField, input, output, count, tick } = frame;
  const canopy = water.canopy = { invalid:false, solar:{ collect, incident }, transmission:reject };
  water.lightField = lightField;
  const clock = water.climate;
  if (typeof clock?.advance === 'function' && Number.isSafeInteger(tick)) {
    if (clock.tick !== tick) clock.advance(tick);
  } else water.climate = { tick, lightAt:reject };
  water.reefs = reef ? { light:{ transmission:(x,y) => reefTransmission(reef,x,y) } } : undefined;

  function reject() {
    canopy.invalid = true;
    return 0;
  }
  function collect(source) {
    const i = source.collectorSlot;
    if (i === -1) return 0;
    return i >= 0 && i < count ? output[3*i] : reject();
  }
  function incident(source, x, y, base, sky) {
    const i = source.collectorSlot, k = 3*i;
    if (!(i >= 0 && i < count) || input[k] !== x || input[k+1] !== y || !(output[k+2] >= 0))
      return reject();
    return base * output[k+2] * applyShadow(sky, output[k+1]);
  }
}
