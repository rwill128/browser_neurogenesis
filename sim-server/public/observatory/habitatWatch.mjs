import { HABITAT_RULES } from '../full-sim/js/classes/motionGene.mjs';
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { usesRhythm } from './adaptiveView.mjs';

export const supportsHabitat = w => w.rules >= HABITAT_RULES && usesRhythm(w.controller);
export const habitatChoices = [
  ['brighter','Steering toward more light'],
  ['dimmer','Steering toward less light'],
  ['drier','Steering toward drier ground'],
  ['wetter','Steering toward water'],
  ['deeper','Steering toward deeper water'],
  ['shallower','Steering toward shallower water'],
];
export const habitatKeys = new Map(habitatChoices.map(([key],i) => [key,1<<i]));

const recent = (w,tick) => Number.isSafeInteger(tick) && tick>=0 && tick<=w.tick && w.tick-tick<=12;
const sessions = new WeakMap();
const copy = (p,r) => {
  if (!p) return null;
  r ??= {};
  r.value=p.value;
  r.x=p.x;
  r.y=p.y;
  return r;
};
const direction = (p,target) => !p || !(p.x || p.y) ? 0 : target>p.value ? 1 : target<p.value ? 2 : 0;

// Capture each actual request before it gets mixed with food, neighbors
// and the rhythm. The genome alone says nothing about the current turn.
// Reuse the last sample on held ticks without reading the map again.
export function startHabitatWatch(w) {
  const grid=w.state?.spatialGrid;
  if (!grid || typeof w.step!=='function' || !supportsHabitat(w)) return;
  const existing=sessions.get(grid);
  if (existing) return existing;
  if (grid.watchHabitat) return;
  const rows=new WeakMap();
  function sample(b,cue) {
    if (!cue) { rows.delete(b); return; }
    let r=rows.get(b);
    if (!r) { r={}; rows.set(b,r); }
    r.tick=grid.surfaceTick;
    r.x=cue.x;
    r.y=cue.y;
    r.weight=cue.weight;
    r.sun=copy(cue.sun,r.sun);
    r.land=copy(cue.land,r.land);
    r.water=copy(cue.water,r.water);
    const g=b.motionGene;
    r.bits=direction(r.sun,g.sunTarget) | direction(r.land,g.landTarget)<<2 | direction(r.water,g.waterTarget)<<4;
  }
  Object.defineProperty(grid,'watchHabitat',{value:sample,configurable:true});
  sessions.set(grid,rows);
  return rows;
}

const unit = v => Number.isFinite(v) && v>=0 && v<=1;
const vector = (p,max) => Number.isFinite(p.x) && Number.isFinite(p.y) && p.x*p.x+p.y*p.y<=max*max+1e-9;
const valid = p => p===null || (p && unit(p.value) && vector(p,1));
export function readHabitat(w,r) {
  if (!r || !supportsHabitat(w) || !recent(w,r.tick) || !unit(r.weight) || !vector(r,r.weight) ||
      !valid(r.sun) || !valid(r.land) || !valid(r.water)) return null;
  const x=(r.sun?.x ?? 0)+(r.land?.x ?? 0)+(r.water?.x ?? 0);
  const y=(r.sun?.y ?? 0)+(r.land?.y ?? 0)+(r.water?.y ?? 0);
  return Math.abs(x-r.x)<1e-9 && Math.abs(y-r.y)<1e-9 && Math.abs(Math.hypot(x,y)-r.weight)<1e-9 ? r : null;
}

export function habitatDetail(w,b) {
  if (!b || !supportsHabitat(w) || w.living.get(b.id)!==b) return;
  if (w.buffers) return w.selectedId===b.id ? readHabitat(w,w.habitatCue) ?? undefined : undefined;
  const r=readHabitat(w,startHabitatWatch(w)?.get(b));
  if (!r) return;
  return {tick:r.tick,x:r.x,y:r.y,weight:r.weight,sun:copy(r.sun),land:copy(r.land),water:copy(r.water)};
}

export function habitatActivity(w,b,rows) {
  if (w.buffers) return b.habitatActivity ?? 0;
  const r=(rows ?? startHabitatWatch(w))?.get(b);
  return r && recent(w,r.tick) ? r.bits : 0;
}

// Two bits per field. A command cannot ask for both higher and lower
// light in the same decision. The worker sends only bodies with a turn.
export function validHabitatBits(bits) {
  return Number.isInteger(bits) && bits>0 && bits<64 && !(bits & (bits>>1) & 0x15);
}

// Anchor a double chevron beyond the body's outline in the direction of
// the combined request, clear of cell-level arrows on the mouth and fang.
export function habitatMark(w,v,b) {
  if (v.z<1) return;
  const r=habitatDetail(w,b);
  if (!r || !(r.x || r.y)) return;
  const c=b.getAveragePosition(), strength=Math.hypot(r.x,r.y);
  const ux=r.x/strength, uy=r.y/strength;
  let edge=0;
  for (const p of b.massPoints) {
    if (p.detached) continue;
    const dx=wrapDelta(p.pos.x-c.x,w.width), dy=wrapDelta(p.pos.y-c.y,w.height);
    edge=Math.max(edge,ux*dx+uy*dy+p.radius);
  }
  const radius=edge*v.z+17+strength*16;
  return {x:v.w/2+v.z*wrapDelta(c.x-v.x,w.width)+radius*ux,
    y:v.h/2+v.z*wrapDelta(c.y-v.y,w.height)+radius*uy,angle:Math.atan2(uy,ux)};
}

export function drawHabitat(ctx,p) {
  ctx.save();
  ctx.translate(p.x,p.y);
  ctx.rotate(p.angle);
  ctx.beginPath();
  for (const x of [-8,0]) {
    ctx.moveTo(x,-6);
    ctx.lineTo(x+8,0);
    ctx.lineTo(x,6);
    ctx.lineTo(x-2,3);
    ctx.lineTo(x+2,0);
    ctx.lineTo(x-2,-3);
    ctx.closePath();
  }
  ctx.lineJoin='round';
  ctx.lineWidth=3;
  ctx.strokeStyle='#0a1526';
  ctx.stroke();
  ctx.fillStyle='#ffb366';
  ctx.fill();
  ctx.restore();
}
