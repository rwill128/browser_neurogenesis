import { geometryReader } from './geometryObservers.mjs';
import { BODY_MAP_RULES } from '../full-sim/js/classes/bodyMap.mjs';

// These impulses have already cleared the water and fixed-cell checks.
// Keep them outside the solver and snapshots. A writer can share a grid
// with a live view, and a seek must never inherit the current world's data.
const sessions = new WeakMap();
const windowTicks = 60;

function observe(session) {
  return (body, point, x, y, angular, cx, cy, inverseMass, inverseInertia) => {
    const tick = session.state.deref()?.simulationStep;
    if (!(tick > session.start)) return;
    let r = session.animals.get(body);
    if (!r) {
      r = { first:tick, tick, vx:0, vy:0, count:0, pushes:[], squared:new Float64Array(windowTicks) };
      session.animals.set(body,r);
    } else if (tick !== r.tick) {
      // Do no work at all during a pause in propulsion.
      for (let t=Math.max(r.tick+1,tick-windowTicks+1); t<tick; ++t) r.squared[t%windowTicks]=0;
      r.tick=tick;
      r.vx=r.vy=r.count=0;
    }
    const p = r.pushes[r.count] ??= {};
    ++r.count;
    // A later shed can renumber cells. Keep the physical point private.
    p.source=point;
    p.rawX=x;
    p.rawY=y;
    p.cell=body.massPoints.indexOf(point)+1;
    p.x=x*inverseMass;
    p.y=y*inverseMass;
    p.turn=angular*inverseInertia;
    r.vx+=p.x;
    r.vy+=p.y;
    r.squared[tick%windowTicks]=r.vx*r.vx+r.vy*r.vy;
  };
}

export function startRecoilHistory(world) {
  const grid = world.state?.spatialGrid;
  if (!grid || !(world.rules >= BODY_MAP_RULES)) return false;
  const current = sessions.get(grid);
  if (current && grid.observeRecoil === current.observer) return true;
  if ('observeRecoil' in grid) return false;
  const session = { state:new WeakRef(world.state), start:world.tick, animals:new WeakMap() };
  session.observer = observe(session);
  Object.defineProperty(grid,'observeRecoil',{value:geometryReader(session.observer), configurable:true});
  sessions.set(grid,session);
  return true;
}

export function stopRecoilHistory(world) {
  const grid=world.state?.spatialGrid, session=sessions.get(grid);
  if (session && grid.observeRecoil===session.observer) delete grid.observeRecoil;
  sessions.delete(grid);
}

export function inspectRecoil(body) {
  const grid=body.spatialGrid, session=sessions.get(grid), r=session?.animals.get(body);
  if (!r || grid.observeRecoil !== session.observer) return;
  const tick=session.state.deref()?.simulationStep;
  if (!(tick>=r.tick)) return;
  const speeds=[], pushes=[];
  for (let t=Math.max(r.first,tick-windowTicks+1); t<=tick; ++t)
    speeds.push(t>r.tick ? 0 : Math.sqrt(r.squared[t%windowTicks]));
  if (r.tick===tick) for (let i=0; i<r.count; ++i) {
    const {cell,x,y,turn}=r.pushes[i];
    pushes.push({cell,x,y,turn});
  }
  return { tick, pushes, speeds };
}

// Sum magnitudes of accepted impulses from this one physical cell.
// Zero requires an observed motor pass. A newly opened view has no sample.
export function motorImpulse(body,point,tick){
  const grid=body.spatialGrid, session=sessions.get(grid);
  if(!session || grid.observeRecoil!==session.observer || tick<=session.start ||
     session.state.deref()?.simulationStep!==tick)return;
  const r=session.animals.get(body);
  let value=0;
  if(r?.tick===tick)for(let i=0;i<r.count;i++){
    const p=r.pushes[i];
    if(p.source===point)value+=Math.hypot(p.rawX,p.rawY);
  }
  return value;
}
