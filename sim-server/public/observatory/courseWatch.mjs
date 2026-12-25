import { rankedApproaches, approachChoices } from './approachChoices.mjs';
import { FOOD_SENSE_RULES } from '../full-sim/js/classes/motionGene.mjs';
import { FOOD_RANGE, SEED_COURSE_RULES } from '../full-sim/js/classes/foodCourse.mjs';
import { feedingActivity } from '../full-sim/js/classes/dyeChemistry.mjs';
import { feedingRadius } from '../full-sim/js/classes/mouthFringe.mjs';
import { MAX_PARTICLE_RADIUS } from '../full-sim/js/classes/Particle.js';
import { looseStock } from '../full-sim/js/classes/plankton.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { usesRhythm } from './adaptiveView.mjs';
import { SEED_RADIUS } from './seedTravel.mjs';

// The target belongs to a motor sample, not a ray or the nearest dot in
// the display. Keep no tissue or particle alive on behalf of the camera.
const sessions = new WeakMap();
const fresh = 12;
const enabled = w => w.rules >= FOOD_SENSE_RULES && usesRhythm(w.controller);
const sameWalk = (r,q) => q.walkKey === r.key && !(q.walkAge < r.age);

// Compaction can change a seed's slot. Follow the object through landing,
// then stop on the same records that retire it, without waking the embryo.
function live(w,b,r,q,m) {
  if (!q || !m || m.detached || m.nodeType !== NodeType.EATER || !feedingActivity(m)) return false;
  if (r.seed) return w.rules >= SEED_COURSE_RULES && q.kind === 'seed' && q.leaving !== b.id &&
    !q.consumed && !q.opening && q.ruptureDepth === undefined;
  return sameWalk(r,q) && looseStock(q)>0;
}

function observe(grid) {
  const rows = new WeakMap();
  function sample(b, mouth, target, vector, seed = false) {
    if (!target) { rows.delete(b); return; }
    let r = rows.get(b);
    const tick = grid.surfaceTick;
    if (!r || tick - r.tick > fresh || r.seed !== seed || r.target.deref() !== target ||
        (!seed && !sameWalk(r,target)) || r.mouth.deref() !== mouth) {
      const pos = seed ? target : target.pos;
      r = { mouth:new WeakRef(mouth), target:new WeakRef(target), seed, start:tick, key:target.walkKey,
        x:mouth.pos.x, y:mouth.pos.y, gx:pos.x, gy:pos.y };
      rows.set(b,r);
    }
    r.tick = tick;
    r.age = target.walkAge;
    r.ax = vector.x;
    r.ay = vector.y;
  }
  Object.defineProperty(grid,'watchCourse',{value:sample, configurable:true});
  sessions.set(grid,rows);
  return rows;
}

// Piggyback on the existing display census. A positive approach command
// alone isn't enough. The same mouth must be moving toward the original
// target bearing and the distance between the two must actually decrease.
export function coursePicker(w) {
  const grid = w.state?.spatialGrid;
  if (!grid || typeof w.step !== 'function' || !enabled(w)) return;
  const rows = sessions.get(grid) ?? (!grid.watchCourse && observe(grid));
  if (!rows) return;
  return rankedApproaches((b,add) => {
    const r = rows.get(b);
    if (!r || r.tick === r.start || w.tick-r.tick > fresh) return;
    const q = r.target.deref(), m = r.mouth.deref();
    if (!live(w,b,r,q,m)) return;
    const pos = r.seed ? q : q.pos;
    const x = wrapDelta(pos.x-m.pos.x,w.width), y = wrapDelta(pos.y-m.pos.y,w.height);
    const toward = x*r.ax + y*r.ay;
    if (!(toward > 0)) return;
    const d = Math.hypot(x,y);
    // Mouth fringes capture grains, but seed bites require direct contact.
    const reach = r.seed ? m.radius + SEED_RADIUS : feedingRadius(m.radius,b.surfaceGenes?.fringe,w.rules) + q.radius;
    if (d >= FOOD_RANGE || d <= reach) return;
    const dx = wrapDelta(r.gx-r.x,w.width), dy = wrapDelta(r.gy-r.y,w.height);
    const start = Math.hypot(dx,dy), closed = start-d;
    if (!(closed > .25)) return;
    const moved = (dx*wrapDelta(m.pos.x-r.x,w.width) + dy*wrapDelta(m.pos.y-r.y,w.height))/start;
    const score = Math.min(closed,moved) * toward/d;
    if (score > 0 && moved > .25 && b.massPoints.includes(m)) {
      add(score,{id:b.id, closed, distance:d, ...(r.seed && {seed:true})});
    }
  });
}

export const pursuitChoices = approachChoices('pursuit', coursePicker);

// Record only the selected animal's live target and its last requested
// steering contribution. No extra search or particle identity in saves.
export function courseDetail(w,b) {
  const r = sessions.get(w.state?.spatialGrid)?.get(b);
  if (!r || w.tick-r.tick > fresh) return;
  const q = r.target.deref(), m = r.mouth.deref();
  if (!live(w,b,r,q,m)) return;
  const {x,y} = r.seed ? q : q.pos;
  if (Math.hypot(wrapDelta(x-m.pos.x,w.width),wrapDelta(y-m.pos.y,w.height)) >= FOOD_RANGE) return;
  const index = b.massPoints.indexOf(m);
  if (index >= 0) return {index, x, y, radius:r.seed ? SEED_RADIUS : q.radius, ax:r.ax, ay:r.ay,
    ...(r.seed && {seed:true})};
}

const validTarget = (w,row) => row.seed === undefined || (row.seed === true && w.rules >= SEED_COURSE_RULES);
export function readPursuit(w,p) {
  return enabled(w) && p && validTarget(w,p) && Number.isSafeInteger(p.id) && w.living.has(p.id) &&
    Number.isFinite(p.closed) && p.closed>0 && Number.isFinite(p.distance) && p.distance>0 &&
    p.closed + p.distance <= FOOD_RANGE + 1e-8 ? p : null;
}

export function showPursuit(button,w,choice) {
  if (!button) return;
  button.hidden = !enabled(w);
  if (button.hidden) return;
  const p = choice === undefined ? pursuitChoices(w)[0] : choice;
  button.disabled = !p;
  if (p) {
    button.dataset.body = p.id;
    button.dataset.distance = p.distance;
  } else {
    delete button.dataset.body;
    delete button.dataset.distance;
  }
  button.querySelector('span').textContent = p ? '#' + p.id + (p.seed ? ' → Seed' : '') : '';
  button.querySelector('small').textContent = p ? p.closed.toFixed(1) + ' units closer' : 'Waiting for an approach';
}

export function courseMark(w,v,b) {
  if (!enabled(w) || !w.living.has(b.id)) return;
  const row = w.buffers ? w.selectedId===b.id && w.course : courseDetail(w,b);
  if (!row || !validTarget(w,row) || !Number.isSafeInteger(row.index)) return;
  const m = b.massPoints[row.index];
  if (!m || m.nodeType!==NodeType.EATER || ![row.x,row.y,row.radius,row.ax,row.ay].every(Number.isFinite) ||
      (row.seed ? row.radius!==SEED_RADIUS : !(row.radius>0 && row.radius<=MAX_PARTICLE_RADIUS)) ||
      Math.hypot(row.ax,row.ay)>1+1e-9) return;
  const x = v.w/2 + v.z*wrapDelta(m.pos.x-v.x,w.width);
  const y = v.h/2 + v.z*wrapDelta(m.pos.y-v.y,w.height);
  const dx = v.z*wrapDelta(row.x-m.pos.x,w.width), dy = v.z*wrapDelta(row.y-m.pos.y,w.height);
  return {x,y,dx,dy, origin:m.radius*v.z, target:row.radius*v.z, ax:row.ax, ay:row.ay};
}

export function drawCourse(ctx,p) {
  ctx.save();
  ctx.translate(p.x,p.y);
  ctx.lineCap='round';
  ctx.beginPath();
  ctx.moveTo(0,0);
  ctx.lineTo(p.dx,p.dy);
  ctx.setLineDash([1,6]);
  ctx.strokeStyle=p.prey ? '#ffa193d9' : '#ffe4aeac';
  ctx.lineWidth=1.6;
  ctx.stroke();
  ctx.setLineDash([]);
  function outline(color) {
    ctx.strokeStyle='#071625d9';
    ctx.lineWidth=4.5;
    ctx.stroke();
    ctx.strokeStyle=color;
    ctx.lineWidth=2;
    ctx.stroke();
  }
  ctx.beginPath();
  // The thin complete circles are optical sightings. Brackets belong to
  // a steering target even when the eyes see something else.
  for (let i=0;i<4;i++) {
    const a=i*Math.PI/2;
    const radius=p.target+7;
    ctx.moveTo(p.dx+radius*Math.cos(a+.22),p.dy+radius*Math.sin(a+.22));
    ctx.arc(p.dx,p.dy,radius,a+.22,a+Math.PI/2-.22);
  }
  outline(p.prey ? '#ff8e80' : '#ffcb71');
  const strength = Math.hypot(p.ax,p.ay);
  if (strength>0) {
    ctx.rotate(Math.atan2(p.ay,p.ax));
    const tip=p.origin+11+strength*18;
    ctx.beginPath();
    ctx.moveTo(p.origin+2,0);
    ctx.lineTo(tip,0);
    ctx.moveTo(tip-5,-4);
    ctx.lineTo(tip,0);
    ctx.lineTo(tip-5,4);
    outline(p.prey ? '#ff8e80' : '#78f0d2');
  }
  ctx.restore();
}
