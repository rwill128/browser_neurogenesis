import { rankedApproaches, approachChoices } from './approachChoices.mjs';
import { PREY_SENSE_RULES } from '../full-sim/js/classes/motionGene.mjs';
import { PREY_RANGE } from '../full-sim/js/classes/preyCourse.mjs';
import { tissueActivity } from '../full-sim/js/classes/dyeChemistry.mjs';
import { NodeType as N } from '../full-sim/js/classes/constants.js';
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { usesRhythm } from './adaptiveView.mjs';

// Observe the exact two tissues used for a motor command. No second prey
// search. A shed tooth, dead target or switch to a different cell on the
// same animal ends this measurement.
const sessions = new WeakMap();
const fresh = 12;
const enabled = w => w.rules >= PREY_SENSE_RULES && usesRhythm(w.controller);
const feedingFang = p => p?.nodeType === N.PREDATOR && !p.thorn && !p.detached;

function observe(grid) {
  const rows = new WeakMap();
  function sample(body, fang, target, point, vector) {
    if (!point) { rows.delete(body); return; }
    let r = rows.get(body);
    const tick = grid.surfaceTick;
    if (!r || tick-r.tick > fresh || r.target !== target.id ||
        r.count !== body.massPoints.length || r.fang.deref() !== fang || r.point.deref() !== point) {
      const center = body.getAveragePosition();
      r = { fang:new WeakRef(fang), target:target.id, point:new WeakRef(point), start:tick,
        x:fang.pos.x, y:fang.pos.y, cx:center.x, cy:center.y, count:body.massPoints.length,
        dx:vector.dx, dy:vector.dy };
      rows.set(body,r);
    }
    r.tick = tick;
    r.ax = vector.x;
    r.ay = vector.y;
  }
  Object.defineProperty(grid,'watchPrey',{value:sample, configurable:true});
  sessions.set(grid,rows);
  return rows;
}

function targetCells(w,b,r) {
  if (!r || w.tick-r.tick > fresh || r.target === b.id) return;
  const fang = r.fang.deref(), point = r.point.deref(), target = w.living.get(r.target);
  if (!feedingFang(fang) || !tissueActivity(fang) || !point || point.detached || !target) return;
  const x = wrapDelta(point.pos.x-fang.pos.x,w.width);
  const y = wrapDelta(point.pos.y-fang.pos.y,w.height);
  const distance = Math.hypot(x,y);
  if (!(distance < PREY_RANGE)) return;
  const index = b.massPoints.indexOf(fang), cell = target.massPoints.indexOf(point);
  if (index >= 0 && cell >= 0) return {index, cell, x, y, distance, fang, point};
}

// A target drifting into a parked fang or a fang swinging on a stationary
// body can't qualify on its own. A current can still help both animals.
export function chasePicker(w) {
  const grid = w.state?.spatialGrid;
  if (!grid || typeof w.step !== 'function' || !enabled(w)) return;
  const rows = sessions.get(grid) ?? (!grid.watchPrey && observe(grid));
  if (!rows) return;
  return rankedApproaches((b,add) => {
    const r = rows.get(b);
    if (!r || r.tick === r.start || r.count !== b.massPoints.length) return;
    const cells = targetCells(w,b,r);
    if (!cells) return;
    const { x,y,distance,fang,point } = cells;
    const toward = x*r.ax + y*r.ay;
    if (!(toward > 0 && distance > fang.radius + point.radius)) return;
    const { dx,dy } = r;
    const start = Math.hypot(dx,dy), closed = start-distance;
    if (!(closed > .25)) return;
    const center = b.getAveragePosition();
    const progress = (p,u,v) => (dx*wrapDelta(p.x-u,w.width) + dy*wrapDelta(p.y-v,w.height))/start;
    const moved = Math.min(progress(center,r.cx,r.cy),progress(fang.pos,r.x,r.y));
    const score = Math.min(moved,closed) * toward / distance;
    if (moved > .25 && score > 0) {
      add(score,{id:b.id, target:r.target, closed, distance});
    }
  });
}

export const chaseChoices = approachChoices('chase', chasePicker);

export function chaseDetail(w,b) {
  const r = sessions.get(w.state?.spatialGrid)?.get(b);
  const cells = targetCells(w,b,r);
  if (cells) return {index:cells.index, target:r.target, cell:cells.cell, ax:r.ax, ay:r.ay};
}

export function readChase(w,p) {
  return enabled(w) && p && Number.isSafeInteger(p.id) && Number.isSafeInteger(p.target) &&
    p.id !== p.target && w.living.has(p.id) && w.living.has(p.target) &&
    p.closed > 0 && p.distance > 0 && Number.isFinite(p.closed) && Number.isFinite(p.distance) &&
    p.closed+p.distance <= PREY_RANGE + 1e-8 ? p : null;
}

export function showChase(button,w,choice) {
  if (!button) return;
  button.hidden = !enabled(w);
  const p = !button.hidden && (choice === undefined ? chaseChoices(w)[0] : choice);
  button.disabled = !p;
  if (p) {
    button.dataset.body = p.id;
    button.dataset.distance = p.distance;
  } else {
    delete button.dataset.body;
    delete button.dataset.distance;
  }
  button.querySelector('span').textContent = p ? '#' + p.id + ' → #' + p.target : '';
  button.querySelector('small').textContent = p ? p.closed.toFixed(1) + ' units closer' : 'Waiting for a chase';
}

// Resolve both indices in this frame. The vector is the last command,
// while the line and brackets follow the live cell as it moves.
export function chaseMark(w,v,b) {
  if (!enabled(w) || w.living.get(b.id) !== b) return;
  const row = w.buffers ? w.selectedId === b.id && w.preyCourse : chaseDetail(w,b);
  if (!row || ![row.index,row.target,row.cell].every(Number.isSafeInteger) || row.target === b.id ||
      ![row.ax,row.ay].every(Number.isFinite) || !(row.ax || row.ay) || Math.hypot(row.ax,row.ay) > 1+1e-9) return;
  const fang = b.massPoints[row.index], point = w.living.get(row.target)?.massPoints[row.cell];
  if (!feedingFang(fang) || !point || point.detached) return;
  const x = v.w/2 + v.z*wrapDelta(fang.pos.x-v.x,w.width);
  const y = v.h/2 + v.z*wrapDelta(fang.pos.y-v.y,w.height);
  const dx = v.z*wrapDelta(point.pos.x-fang.pos.x,w.width), dy = v.z*wrapDelta(point.pos.y-fang.pos.y,w.height);
  if (Math.hypot(dx,dy) > (PREY_RANGE+.01)*v.z) return;
  return {x,y,dx,dy, origin:fang.radius*v.z, target:point.radius*v.z, ax:row.ax, ay:row.ay, prey:true};
}
