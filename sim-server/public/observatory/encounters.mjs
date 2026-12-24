// A passive camera follows one new sighting at a time. No ID is put on food
// or cells. Watch the same object after it leaves sight, and stop at payment,
// exhaustion, expiry or a fixed number of feeding passes, whichever comes first.
import { NodeType as N } from '../full-sim/js/classes/constants.js';
import { feedingRadius } from '../full-sim/js/classes/mouthFringe.mjs';
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';

export const WATCH_TICKS = 120;
export const KEEP_TICKS = 360;

// Loose food only. Keep measurements and recorded contact disks consistent
// with the feeding pass, including saved worlds with sensory-only fringes.
export function mouthRadius(w,body,mouth) {
  return feedingRadius(mouth.radius,body.surfaceGenes?.fringe,w.rules);
}

export function recentEncounter(row,tick) {
  const e=row?.encounter;
  return e && e.end<=tick && tick-e.end<KEEP_TICKS ? e : undefined;
}

function nearest(s,body,grain) {
  let gap=Infinity, near=-1;
  for (let i=0;i<body.massPoints.length;i++) {
    const p=body.massPoints[i];
    if (p.nodeType!==N.EATER || p.detached) continue;
    const dx=wrapDelta(p.pos.x-grain.pos.x,s.width), dy=wrapDelta(p.pos.y-grain.pos.y,s.height);
    const d=Math.hypot(dx,dy)-mouthRadius(s,body,p)-grain.radius;
    if (d<gap) { near=i; gap=d; }
  }
  if (near>=0) return {near,gap};
}

function shapeOf(b) {
  const points=b.massPoints, links=[];
  const ids=new Map(points.map((p,i)=>[p,i]));
  for (const joint of b.springs) {
    const a=ids.get(joint.p1), z=ids.get(joint.p2);
    if (!joint.detached && a!==undefined && z!==undefined) links.push(a,z);
  }
  return {roles:points.map(p=>p.nodeType),links};
}

// Store poses in the periodic image of the mouth at first sight. A local
// coordinate is rounded to .001 for the drawing, never for contact or gap.
// Giving every frame its own layout index also handles growth and shedding.
function pose(s,t,at,nearest) {
  const {body,grain,x,y,clip}=t, points=body.massPoints;
  if (!t.layout || t.layout.length!==points.length ||
      points.some((p,i)=>p!==t.layout[i] || p.nodeType!==clip.shapes.at(-1).roles[i]) ||
      body.springs.length!==t.links || body.springs.some((j,i)=>j!==t.joints[i] || !!j.detached!==t.broken[i])) {
    t.layout=points.slice();
    t.links=body.springs.length;
    t.joints=body.springs.slice();
    t.broken=body.springs.map(j=>!!j.detached);
    clip.shapes.push(shapeOf(body));
  }
  const disk=(a,p,r=p.radius)=>a.push(Math.round(wrapDelta(p.pos.x-x,s.width)*1000),
    Math.round(wrapDelta(p.pos.y-y,s.height)*1000),Math.round(r*1000));
  const cells=[], food=[];
  for (const p of points) disk(cells,p,p.nodeType===N.EATER ? mouthRadius(s,body,p) : p.radius);
  disk(food,grain);
  return {at,mesh:clip.shapes.length-1,mouth:points.indexOf(t.mouth),eye:points.indexOf(t.eye),
    near:nearest.near,gap:nearest.gap,food,cells};
}

export function encounterWatch(session) {
  const active=new Map(), watching=new WeakMap();
  function start(row,body,eye,grain,tick,first) {
    if (active.has(body) || first.contact || !(grain.life>0) || grain.isEaten ||
        !(first.gap>0) || !body.springs || !body.massPoints.includes(eye)) return;
    const entry=nearest(session,body,grain);
    if (!entry || !(entry.gap>0)) return;
    const mouth=body.massPoints[entry.near];
    const clip={id:body.id,start:tick,remains:grain.detritusEnergy!==undefined,
      shapes:[],frames:[],views:[],pushes:[]};
    const t={row,body,eye,mouth,grain,clip,x:mouth.pos.x,y:mouth.pos.y,last:0,lastView:tick,
      // Limit total pose data for large meshes without skipping physics.
      stride:Math.max(3,Math.ceil(body.massPoints.length*WATCH_TICKS/720))};
    t.best=t.frame=pose(session,t,0,entry);
    clip.frames.push(t.frame);
    active.set(body,t);
    let list=watching.get(grain);
    if (!list) watching.set(grain,list=new Set());
    list.add(t);
  }
  function sight(body,grain,tick) {
    // An animal at capacity can continue to see the object after first
    // contact. The ordinary pre-contact meter has already stopped there.
    const t=active.get(body);
    if (t?.grain===grain) t.lastView=tick;
  }

  // Same phase as the actual eating test, before any mouth takes a share.
  // A replacement mouth may touch and collect even if it was absent at sight.
  function feeding(body) {
    const t=active.get(body);
    if (!t || t.grain.isEaten || !(t.grain.life>0)) return;
    const {clip,grain,row}=t, tick=session.state.deref().simulationStep;
    const at=tick-clip.start+1, n=nearest(session,body,grain);
    if (!n || t.last!==at-1) { t.lost=true; return; }
    t.last=at;
    if (t.lastView===tick) clip.views.push(at);
    if (row.meter.strokeTick===tick) clip.pushes.push(at);
    const closer=n.gap<t.best.gap;
    // Even a grain drifting away can disappear before the first stride.
    // Retain the first feeding pose so short losses have a real endpoint.
    if (at===1 || at%t.stride===0 || closer || n.gap<=1e-7 || at===WATCH_TICKS) {
      t.frame=pose(session,t,at,n);
      if (closer) t.best=t.frame;
      if (at%t.stride===0) clip.frames.push(t.frame);
    }
  }

  function contact(body,mouth,grain) {
    const t=active.get(body);
    if (!t || t.grain!==grain) return;
    if (!t.touch) {
      t.touch=t.frame;
      t.clip.contact=t.last;
      t.clip.touchedBy=body.massPoints.indexOf(mouth);
    }
  }
  function bite(body,mouth,grain,amount) {
    const list=watching.get(grain);
    if (!list) return;
    for (const t of list) {
      if (body===t.body) {
        if (!t.clip.amount) {
          t.clip.amount=amount;
          t.clip.paidTo=body.massPoints.indexOf(mouth);
        }
      } else if (!t.clip.amount && grain.isEaten) t.clip.other=body.id;
    }
  }
  function finish(world) {
    for (const [body,t] of active) {
      const {clip,grain}=t, at=world.tick-clip.start+1;
      const reason=clip.amount ? 'ate' : clip.other!==undefined ? 'taken' :
        grain.isEaten || !(grain.life>0) ? 'gone' : at>=WATCH_TICKS ? 'elapsed' : '';
      const lost=t.lost || world.living.get(body.id)!==body || (!reason && t.last!==at);
      if (!lost && !reason) continue;
      watching.get(grain).delete(t);
      active.delete(body);
      if (lost) continue;
      // A neighbor can finish the grain before this animal's feeding pass.
      // There is no later joint pose. Never invent one at the eater's site.
      if (!t.last || (clip.contact && t.touch.at!==clip.contact)) continue;
      clip.reason=reason;
      clip.end=world.tick;
      for (const f of [t.best,t.touch,t.frame]) if (f && !clip.frames.includes(f)) clip.frames.push(f);
      clip.frames.sort((a,b)=>a.at-b.at);
      if (clip.frames.length<2 || clip.shapes.length>32) continue;
      clip.closest=t.best.at;
      t.row.encounter=clip;
    }
  }
  return {start,sight,feeding,contact,bite,finish};
}
