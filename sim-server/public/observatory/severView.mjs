import { LINK_RULES } from '../full-sim/js/engine/linkTissue.mjs';
import { HIT_TICKS } from './linkPacket.mjs';

// A torn brace can disappear between two display frames. Remember physical
// endpoints for one short recoil, outside the simulation and its saves.
const sessions = new WeakMap();
function prune(events,tick) {
  while (events.length && events[0].tick <= tick-HIT_TICKS) events.shift();
}
export function startSeverView(world) {
  if (!(world.rules >= LINK_RULES)) return;
  const events = [];
  sessions.set(world,events);
  function observe(body,{spring,removed}) {
    if (removed.size) return; // An actual lost branch has no second live endpoint.
    const {p1,p2} = spring;
    const length = Math.hypot(p1.pos.x-p2.pos.x, p1.pos.y-p2.pos.y);
    if (!(length > p1.radius+p2.radius)) return;
    prune(events,world.tick);
    events.push({tick:world.tick,id:body.id,p1,p2,length,t:spring.frayAt ?? .5});
  }
  Object.defineProperty(world.state.spatialGrid,'observeSeverDisplay',{value:observe,configurable:true});
}

export function snapshotSevers(world) {
  const events = sessions.get(world);
  if (!events?.length) return;
  prune(events,world.tick);
  let rows;
  for (const {id,p1,p2,tick,length,t} of events) {
    const b = world.living.get(id);
    if (!b || p1.detached || p2.detached) continue;
    const i=b.massPoints.indexOf(p1), j=b.massPoints.indexOf(p2);
    if (i<0 || j<0 || b.springs.some(s=>s.p1===p1 && s.p2===p2 || s.p2===p1 && s.p1===p2)) continue;
    (rows??=[]).push([id,i,j,tick,length,t]);
  }
  return rows;
}

export function readSevers(rows,w) {
  if (rows === undefined) return;
  if (!(w.rules>=LINK_RULES) || !Array.isArray(rows) || !rows.length ||
      rows.length > w.living.size*HIT_TICKS) throw Error('Invalid severed links.');
  const map=new Map();
  for (const row of rows) {
    if (!Array.isArray(row) || row.length!==6) throw Error('Invalid severed link.');
    const [id,i,j,tick,length,t]=row, b=w.living.get(id);
    const count=b && (b.cellCount ?? b.massPoints.length);
    if (!b || !Number.isInteger(i) || !Number.isInteger(j) || Math.min(i,j)<0 ||
        Math.max(i,j)>=count || i===j || !Number.isSafeInteger(tick) || tick<0 ||
        tick>w.tick || tick<=w.tick-HIT_TICKS || !(length>0 && Number.isFinite(length)) ||
        !(Number.isFinite(t) && t>=0 && t<=1)) throw Error('Invalid severed link.');
    let cuts=map.get(id);
    if (!cuts) map.set(id,cuts=[]);
    if (cuts.length && cuts.at(-1)[3]>=tick) throw Error('Duplicate severed link.');
    cuts.push(row);
  }
  return map;
}

export function recentSevers(w) {
  return w.buffers ? w.severedLinks : readSevers(snapshotSevers(w),w);
}

// Root each loose end in today's moving cell, but never grow a strand if
// the endpoints move apart. Keep a visible gap from the instant it tears.
const amber=[1,.58,.17], pale=[1,.93,.59];
export function showSevers(cuts,points,tick,z,alpha,quad,ctx) {
  for (const [,i,j,when,length,t] of cuts) {
    const p=points[i], q=points[j], a=p.pos, b=q.pos;
    const dx=b.x-a.x, dy=b.y-a.y, dist=Math.hypot(dx,dy);
    const gap=Math.min(dist,length)-p.radius-q.radius;
    if (!(gap>0)) continue;
    const ux=dx/dist, uy=dy/dist;
    const fade=1-(tick-when)/HIT_TICKS;
    const r=Math.max(1/z, .21*Math.min(p.radius,q.radius));
    const split=Math.max(.18,Math.min(.82,(t*length-p.radius)/(length-p.radius-q.radius)));
    for (const side of [1,-1]) {
      const root=side>0 ? p : q;
      const x=root.pos.x+side*ux*root.radius, y=root.pos.y+side*uy*root.radius;
      const span=gap*(side>0 ? split : 1-split)*.82*fade;
      for (const k of [-1,1,0]) {
        const h=(.92+.12*k)*span;
        const curl=k*(1.25+.9*(1-fade))*Math.min(r,span);
        const u=side*(ux*h-uy*curl), v=side*(uy*h+ux*curl);
        if (quad) quad(39,x+.5*u,y+.5*v,.5*Math.hypot(u,v),r+1/z,k?amber:pale,
          alpha*Math.sqrt(fade),Math.atan2(v,u),r);
        else {
          ctx.beginPath();
          ctx.moveTo(x,y);ctx.lineTo(x+u,y+v);
          ctx.lineWidth=r;
          ctx.strokeStyle=k?'#ff9430':'#ffee99';
          ctx.globalAlpha=alpha*Math.sqrt(fade);
          ctx.stroke();
        }
      }
    }
  }
  if (ctx) ctx.globalAlpha=alpha;
}
