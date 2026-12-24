import { impactPressure } from '../classes/organSenses.mjs';
import { gripSignal } from './clasps.mjs';
export { gripSignal };
// Only resident worker copies carry a sample. Live grips refer to other
// bodies and cannot follow an isolated muscle or fang onto a worker.
export const sampledTouch = Symbol();

// Read the last completed physical step. The collision solver already
// apportions a strut's load to its endpoints, and clears each reading
// after that animal moves. A resting touch differs from empty space.
// Take the strongest cue so a grip pulling on a cell cannot count twice.
export function touchSignal(p) {
  if (p[sampledTouch] !== undefined) return p[sampledTouch];
  const grip = gripSignal(p), load = p.impactLoad;
  if (load === undefined && !p.reefContact) return grip;
  const pressure = Math.max(impactPressure(load ?? 0), p.reefContact?.pressure ?? 0);
  return Math.max(grip, .25 + .75 * pressure);
}
