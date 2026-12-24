import { NodeType } from '../full-sim/js/classes/constants.js';
import { SURFACE_THORN_RULES, isThorn, isSurfaceThorn } from '../full-sim/js/classes/weaponGenes.mjs';
import { pointRole } from './displayGeometry.mjs';
import { recordedThorn } from './weaponState.mjs';
import { disk, involvesPair } from './surfaceDraw.mjs';
import { chart, images } from './viewImages.mjs';

const duration=20, histories=new WeakMap();

// A spark requires actual pressure. Keep just the latest impact per fang.
// Measure from the defending socket in its local image of the world. The
// two bodies can already be on opposite sides of a seam when drawn.
export function startInterceptions(w){
  const grid=w.state?.spatialGrid;
  if(!grid || !(w.rules>=SURFACE_THORN_RULES) || grid.observeInterception || histories.has(w))return;
  const hits=new Map();
  function trim(){
    for(const [p,h] of hits){
      if(h.tick>w.tick-duration)break;
      hits.delete(p);
    }
  }
  function mark(a,p,b,q,tooth,load){
    if(!(load?.impulse>0))return;
    trim();
    const {station,guard}=tooth.item;
    const dx=(station*guard.ux-guard.tip*load.nx)/q.radius;
    const dy=(station*guard.uy-guard.tip*load.ny)/q.radius;
    hits.delete(p);
    hits.set(p,{a:a.id,b:b.id,tick:w.tick,q,dx,dy});
  }
  Object.defineProperty(grid,'observeInterception',{value:mark,configurable:true,writable:true});
  histories.set(w,{hits,trim});
}

export function snapshotInterceptions(w){
  const h=histories.get(w);
  if(!h)return;
  h.trim();
  let rows;
  for(const [p,{q,a,b,tick,dx,dy}] of h.hits){
    if(p.detached || q.detached)continue;
    const i=w.living.get(a)?.massPoints.indexOf(p),j=w.living.get(b)?.massPoints.indexOf(q);
    if(i>=0 && j>=0)(rows??=[]).push({a,i,b,j,tick,dx,dy});
  }
  return rows;
}

function thorn(b,i,rules){
  if(b.source?.points)return recordedThorn(b.weaponState,i);
  const p=b.massPoints[i];
  return isThorn(p) || isSurfaceThorn(p,rules);
}

export function readInterceptions(rows,w,count){
  if(rows===undefined)return;
  const invalid=()=>{throw Error('Invalid fang interception.')};
  if(!(w.rules>=SURFACE_THORN_RULES) || !Array.isArray(rows) || !rows.length || rows.length>count)invalid();
  const seen=new Set();
  let last=w.tick-duration;
  for(const r of rows){
    if(!r || !Number.isSafeInteger(r.a) || !Number.isSafeInteger(r.b) || r.a===r.b ||
       !Number.isSafeInteger(r.tick) || r.tick<0 || r.tick<last || r.tick<=w.tick-duration ||
       r.tick>w.tick || !Number.isFinite(r.dx) || !Number.isFinite(r.dy))invalid();
    const a=w.living.get(r.a), b=w.living.get(r.b), role=pointRole(b,r.j);
    if(pointRole(a,r.i)!==NodeType.PREDATOR || thorn(a,r.i,w.rules) ||
       role===undefined || !thorn(b,r.j,w.rules) ||
       Math.hypot(r.dx,r.dy)>(role===NodeType.PREDATOR?2.2:1.75)+1e-6)invalid();
    const key=r.a+'/'+r.i;
    if(seen.has(key))invalid();
    seen.add(key);
    last=r.tick;
  }
  return rows;
}

// Short ivory rays mark the crossing itself, distinct from the blue
// coating chips, red puncture and inward food trail.
export function drawInterceptions(ctx,w,v,rows,pair,selected,reduced=false){
  const frame=chart(w,v);
  let painted=false;
  for(const h of rows){
    if(pair ? !involvesPair(h,pair) : selected!=null && selected!==h.a && selected!==h.b)continue;
    const age=(w.tick-h.tick)/duration;
    if(age<0 || age>=1)continue;
    const p=disk(w.living.get(h.b),h.j);
    const x=p.x+h.dx*p.r, y=p.y+h.dy*p.r, k=Math.max(.52,Math.min(1.5,p.r*v.z/10));
    const pad=18*k/v.z;
    images(frame,x-pad,y-pad,x+pad,y+pad,(dx,dy)=>{
      ctx.save();
      ctx.translate(v.w/2+(x+dx-v.x)*v.z,v.h/2+(y+dy-v.y)*v.z);
      ctx.rotate(Math.atan2(h.dy,h.dx));
      ctx.globalAlpha=1-age*age;
      const travel=reduced ? .25 : age;
      ctx.lineCap='round';
      ctx.beginPath();
      for(let i=0;i<6;i++){
        const angle=(i+.5)*Math.PI/3, c=Math.cos(angle)*k, s=Math.sin(angle)*k;
        const start=1+8*travel,end=start+(i%3===1?10:5)*(1-.6*travel);
        ctx.moveTo(c*start,s*start);ctx.lineTo(c*end,s*end);
      }
      ctx.strokeStyle='#21142f';ctx.lineWidth=4.2*k;ctx.stroke();
      ctx.strokeStyle='#fff4c3';ctx.lineWidth=2.3*k;ctx.stroke();
      ctx.restore();
      painted=true;
    });
  }
  return painted;
}
