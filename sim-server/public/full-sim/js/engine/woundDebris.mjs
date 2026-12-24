import { mulberry32 } from './random.mjs';
import { withRandomSource } from './randomScope.mjs';

// A wound can leave a finite piece of edible material in the water.
// Dissolve sub-grain fragments instead of minting a full-sized particle on
// every tiny scrape. The rest of the loss dissipates, including if full.
export const DEBRIS_SHARE = .4;
export const MIN_FRAGMENT = .25;

export function shedWound(state, scatter, body, point, victim, target, load, lost) {
  const energy = lost * DEBRIS_SHARE;
  if (!(energy >= MIN_FRAGMENT && Number.isFinite(energy)) || !scatter ||
      state.spatialGrid.omitDebris?.(body, victim, point, target)) return;
  const dx = load.nx * target.radius, dy = load.ny * target.radius;
  // The impulse normal points from the puncturing tip into the target.
  // A fragment starts on that face and inherits local tissue motion.
  const film = {
    pos: {x: target.pos.x-dx, y: target.pos.y-dy},
    prevPos: {x: target.prevPos.x-dx, y: target.prevPos.y-dy},
  };
  if (!Number.isFinite(film.pos.x+film.pos.y+film.prevPos.x+film.prevPos.y)) return;
  const seed = Math.imul(body.id+1,1664525) ^ Math.imul(victim.id+1,1013904223) ^
    Math.imul(body.massPoints.indexOf(point)+1, 0x5bd1e995) ^ state.simulationStep;
  const n = state.particles.length;
  withRandomSource(mulberry32(seed),()=>scatter(film,energy));
  const parcel = state.particles[n];
  state.spatialGrid.observeWoundDebris?.(body,point,victim,target,lost,parcel,load);
  return parcel;
}
