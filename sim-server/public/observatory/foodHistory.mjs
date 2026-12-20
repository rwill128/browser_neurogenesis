// Optional observation between complete display frames. The keys are actual
// animals, particles and mouth cells. No spatial re-query, IDs in neural
// channels, object references on the solver's cells or save-file dependency.
import { NodeType } from '../full-sim/js/classes/constants.js';
import { RECEPTOR_RULES } from '../full-sim/js/classes/receptorGenes.mjs';
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';

// A linked viewer may wrap the same world to omit water from a frame.
// Use the grid that actually receives observations as the session identity.
const sessions = new WeakMap();
const delta = (a,b,w) => [wrapDelta(b.x-a.x,w.width),wrapDelta(b.y-a.y,w.height)];
const gap = (a,b,w) => Math.hypot(wrapDelta(a.x-b.x,w.width),wrapDelta(a.y-b.y,w.height));

// Average over the two possible orders of endpoint displacement. A positive
// contribution closes the center gap. Neither contribution establishes intent.
export function approach(w, startMouth, startFood, mouth, food) {
  const initial = gap(startMouth, startFood, w), final = gap(mouth, food, w);
  const foodFirst = gap(startMouth, food, w), mouthFirst = gap(mouth, startFood, w);
  const foodClosure = ((initial - foodFirst) + (mouthFirst - final)) / 2;
  return { initial, final, foodClosure, mouthClosure: initial - final - foodClosure,
    mouthTravel: gap(startMouth, mouth, w), foodTravel: gap(startFood, food, w) };
}

function observation(session, b) {
  let r = session.animals.get(b);
  if (!r) {
    r = { particles: new WeakMap(), seen: 0, prior: 0, same: 0, unseen: 0 };
    session.animals.set(b,r);
  }
  return r;
}

function observer(session) {
  return {
    sight(b, eye, particle) {
      const tick = session.state.deref()?.simulationStep;
      if (!(tick > session.start)) return;
      const r = observation(session,b);
      if (r.particles.has(particle)) return;
      // Multiple eyes share one opportunity. Only a mouth already present
      // at first sight can have a measured displacement to the meal.
      const mouths = new WeakMap();
      for (const p of b.massPoints) if (p.nodeType === NodeType.EATER && !p.detached)
        mouths.set(p, { x: p.pos.x, y: p.pos.y });
      r.seen++;
      r.particles.set(particle, { tick, mouths, x: particle.pos.x, y: particle.pos.y,
        light: eye.eyeIrradiance, signal: eye.eyeTransmission });
    },
    bite(b, mouth, particle, amount) {
      const tick = session.state.deref()?.simulationStep;
      if (!(amount > 0) || !(tick > session.start)) return;
      const r = observation(session,b), first = r.particles.get(particle);
      if (first === null) return;
      // A partially eaten particle cannot become a new catch on a later
      // tick. Drop the old mouth positions as soon as a payment is recorded.
      r.particles.set(particle,null);
      if (!first) { r.unseen++; return; }
      if (first.tick === tick) { r.same++; return; }
      r.prior++;
      const origin = first.mouths.get(mouth);
      r.last = { sight: first.tick, bite: tick, light: first.light, signal: first.signal,
        detritus: particle.detritusEnergy !== undefined, amount };
      if (!origin) return;
      // Show displacement in one continuous image if the two final endpoints
      // agree with their shortest separation. Never draw a line across a join.
      const w = session, stats = approach(w,origin,first,mouth.pos,particle.pos);
      const [x,y] = delta(origin,first,w), [mx,my] = delta(origin,mouth.pos,w);
      const [dx,dy] = delta(first,particle.pos,w);
      if (Math.abs(Math.hypot(x+dx-mx,y+dy-my) - stats.final) < 1e-7) {
        r.last.motion = { x,y,mx,my,fx:x+dx,fy:y+dy, mouth:stats.mouthClosure, food:stats.foodClosure };
      }
    },
  };
}

export function startFoodHistory(world) {
  const grid = world.state?.spatialGrid;
  if (!grid || !(world.rules >= RECEPTOR_RULES)) return false;
  const current = sessions.get(grid);
  if (current && grid.observeFood === current.observer) return true;
  if ('observeFood' in grid) return false;
  // A linked frame can be a temporary shallow copy. The physical step counter
  // belongs to the shared state and advances before sight and feeding.
  const session = { state: new WeakRef(world.state), width:world.width, height:world.height,
    start:world.tick, animals:new WeakMap() };
  session.observer = observer(session);
  Object.defineProperty(grid,'observeFood',{ value:session.observer, configurable:true });
  sessions.set(grid,session);
  return true;
}

export function stopFoodHistory(world) {
  const grid = world.state?.spatialGrid, session = sessions.get(grid);
  if (session && grid?.observeFood === session.observer) delete grid.observeFood;
  sessions.delete(grid);
}

export function hasSeenMeal(world, body) {
  return sessions.get(world.state?.spatialGrid)?.animals.get(body)?.prior > 0;
}

export function foodDetail(world, body) {
  const session = sessions.get(world.state?.spatialGrid), r = session?.animals.get(body);
  if (!r) return;
  const { seen, prior, same, unseen, last } = r;
  return { since:Math.max(session.start, body.observation?.tick ?? 0), seen, prior, same, unseen,
    ...(last && { last:{...last, ...(last.motion && {motion:{...last.motion}})} }) };
}
