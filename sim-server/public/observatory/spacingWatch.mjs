import { SPACING_RULES } from '../full-sim/js/classes/motionGene.mjs';
import { MAX_SPACING_GAP, SPACING_RANGE } from '../full-sim/js/classes/spacingCourse.mjs';
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { usesRhythm } from './adaptiveView.mjs';

const sessions = new WeakMap();
export const supportsSpacing = w => w.rules >= SPACING_RULES && usesRhythm(w.controller);
const fresh = (w,tick) => Number.isSafeInteger(tick) && tick >= 0 && tick <= w.tick && w.tick-tick <= 12;

// Observe the cells chosen by the last motor command. Do not repeat the
// search at display time, or retain a neighbor after it dies or splits.
export function startSpacingWatch(w) {
  const grid = w.state?.spatialGrid;
  if (!grid || typeof w.step !== 'function' || !supportsSpacing(w)) return;
  const active = sessions.get(grid);
  if (active) return active;
  if (grid.watchSpacing) return;
  const rows = new WeakMap();
  function sample(body,cue) {
    if (!cue) { rows.delete(body); return; }
    let row = rows.get(body);
    if (!row || row.point.deref() !== cue.point || row.other.deref() !== cue.other) {
      row = {point:new WeakRef(cue.point), other:new WeakRef(cue.other)};
      rows.set(body,row);
    }
    row.tick = grid.surfaceTick;
    row.target = cue.owner.id;
    row.gap = cue.gap;
    row.preferred = cue.preferred;
    row.weight = cue.weight;
    row.similar = cue.similar;
    row.ax = cue.x;
    row.ay = cue.y;
  }
  Object.defineProperty(grid,'watchSpacing',{value:sample,configurable:true});
  sessions.set(grid,rows);
  return rows;
}

const validIndex = (b,i) => b && Number.isSafeInteger(i) && i>=0 && i<(b.cellCount ?? b.massPoints.length);

// Validate references without unpacking a neighbor's recorded geometry.
export function readSpacing(w,b,r) {
  if (!r || !b || !supportsSpacing(w) || !fresh(w,r.tick) || !Number.isSafeInteger(r.target) ||
      r.target === b.id || !validIndex(b,r.index) || !validIndex(w.living.get(r.target),r.cell) ||
      typeof r.similar !== 'boolean' || ![r.gap,r.preferred,r.weight,r.ax,r.ay].every(Number.isFinite) ||
      r.gap < 0 || r.gap > SPACING_RANGE || r.preferred < 0 || r.preferred > MAX_SPACING_GAP ||
      !(r.weight > 0 && r.weight <= 1) || Math.hypot(r.ax,r.ay) > r.weight+1e-9) return null;
  return r;
}

export function spacingDetail(w,b) {
  if (!b || !supportsSpacing(w) || w.living.get(b.id) !== b) return;
  if (w.buffers) return w.selectedId === b.id ? readSpacing(w,b,w.spacing) ?? undefined : undefined;
  const r = startSpacingWatch(w)?.get(b);
  if (!r || !fresh(w,r.tick)) return;
  const point = r.point.deref(), other = r.other.deref(), neighbor = w.living.get(r.target);
  if (!neighbor || !point || !other || point.detached || other.detached) return;
  const index = b.massPoints.indexOf(point), cell = neighbor.massPoints.indexOf(other);
  if (index < 0 || cell < 0) return;
  const { tick, target, gap, preferred, weight, similar, ax, ay } = r;
  return {tick,index,target,cell,gap,preferred,weight,similar,ax,ay};
}

export const spacingChoices = [
  ['spacingNear','Steering closer to a neighbor'],
  ['spacingFar','Steering away from a neighbor'],
  ['spacingLike','Responding to similar tissue'],
  ['spacingUnlike','Responding to different tissue'],
];

// Send only the sign and group for the finder. Only the selected body
// needs a neighbor identity, a pair of cells and the requested vector.
export function spacingActivity(w,b) {
  if (w.buffers) return b.spacingActivity ?? 0;
  const r = spacingDetail(w,b);
  if (!r || !(r.ax || r.ay)) return 0;
  return (r.similar ? 1 : 2) * Math.sign(r.gap - r.preferred);
}

export function spacingMark(w,v,b) {
  if (v.z < 1) return;
  const row = spacingDetail(w,b);
  if (!row) return;
  const a = b.massPoints[row.index], p = w.living.get(row.target)?.massPoints[row.cell];
  if (!a || !p || a.detached || p.detached) return;
  const dx = wrapDelta(p.pos.x-a.pos.x,w.width), dy = wrapDelta(p.pos.y-a.pos.y,w.height);
  const distance = Math.hypot(dx,dy);
  if (!(distance > 0 && distance <= SPACING_RANGE+a.radius+p.radius+.01)) return;
  return { x:v.w/2 + v.z*wrapDelta(a.pos.x-v.x,w.width),
    y:v.h/2 + v.z*wrapDelta(a.pos.y-v.y,w.height), dx:dx*v.z, dy:dy*v.z,
    origin:a.radius*v.z, target:p.radius*v.z, ax:row.ax, ay:row.ay };
}

// Short facing arcs mark the live pair. Offset the command arrow from
// the line of centers so food and prey bearings stay visible alongside it.
export function drawSpacing(ctx,p) {
  ctx.save();
  ctx.translate(p.x,p.y);
  const angle = Math.atan2(p.dy,p.dx);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const [x,y,r,bearing] of [[0,0,p.origin+5,angle],[p.dx,p.dy,p.target+4,angle+Math.PI]]) {
    const arc = Math.min(.87,9/r);
    ctx.moveTo(x+r*Math.cos(bearing-arc),y+r*Math.sin(bearing-arc));
    ctx.arc(x,y,r,bearing-arc,bearing+arc);
  }
  const power = Math.hypot(p.ax,p.ay);
  if (power > .001) {
    ctx.rotate(Math.atan2(p.ay,p.ax));
    const start = p.origin+8, end = start+8+17*power;
    ctx.moveTo(start,-8);
    ctx.lineTo(end,-8);
    ctx.moveTo(end-4,-12);
    ctx.lineTo(end,-8);
    ctx.lineTo(end-4,-4);
  }
  ctx.strokeStyle = '#100e26d9';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = '#d6afff';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}
