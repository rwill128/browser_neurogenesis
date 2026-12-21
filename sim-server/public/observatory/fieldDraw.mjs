import { nearestImage } from '../full-sim/js/engine/topology.mjs';
import { chart, images } from './viewImages.mjs';
import { disk, involvesPair } from './surfaceDraw.mjs';
import { fieldTone } from './fieldView.mjs';

// Anchor a force to the current tissue but retain its measured direction.
// The bodies can move, bend or collide again between integration and paint.
function arrow(ctx,x,y,r,dx,dy,size,color,strong){
  const start=strong?Math.min(r*.65,8):r*.5;
  const tip=start+size;
  const head=Math.min(6,size*.44);
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(Math.atan2(dy,dx));
  // Parallel offsets keep two inward arrows readable on touching cells.
  ctx.translate(0,strong?4:1.6);
  ctx.beginPath();
  ctx.moveTo(start,0);ctx.lineTo(tip,0);
  ctx.lineTo(tip-head,head*.72);ctx.moveTo(tip,0);ctx.lineTo(tip-head,-head*.72);
  ctx.strokeStyle='#020d1d';ctx.lineWidth=strong?5.2:3.5;ctx.stroke();
  ctx.strokeStyle=color;ctx.lineWidth=strong?2.8:1.7;ctx.stroke();
  ctx.restore();
}

export function drawFields(ctx,w,v,pair,id,reduced=false,rows=w.fieldForces){
  if(!rows?.length)return false;
  const frame=chart(w,v), strong=pair || id!=null;
  if(!strong && v.z<3.25)return false;
  let painted=false;
  for(const r of rows){
    if(pair ? !involvesPair(r,pair) : id!=null && r.a!==id && r.b!==id)continue;
    const p=disk(w.living.get(r.a),r.i),q=disk(w.living.get(r.b),r.j);
    const dx=nearestImage(q.x,p.x,w.width)-p.x,dy=nearestImage(q.y,p.y,w.height)-p.y;
    const pad=Math.max(p.r,q.r)+32/v.z;
    const strength=Math.min(1,Math.hypot(r.x,r.y)/5);
    const color=fieldTone(r.pull);
    images(frame,p.x+Math.min(0,dx)-pad,p.y+Math.min(0,dy)-pad,
      p.x+Math.max(0,dx)+pad,p.y+Math.max(0,dy)+pad,(sx,sy)=>{
        const x=v.w/2+(p.x+sx-v.x)*v.z,y=v.h/2+(p.y+sy-v.y)*v.z;
        const u=x+dx*v.z,t=y+dy*v.z;
        ctx.save();
        ctx.lineCap='round';ctx.lineJoin='round';
        const phase=reduced?0:(w.tick%32)/32;
        ctx.strokeStyle=color;
        if(strong){
          const aim=Math.atan2(dy,dx);
          const radius=Math.min(r.reach*v.z,Math.hypot(v.w,v.h)*2);
          ctx.globalAlpha=.64;ctx.lineWidth=1.4;
          ctx.setLineDash([1.25,5]);ctx.beginPath();
          ctx.arc(x,y,radius,aim-1.25,aim+1.25);ctx.stroke();
          ctx.setLineDash([]);
        }
        const a=p.r*v.z,b=q.r*v.z;
        const d=Math.hypot(u-x,t-y);
        const gain=Math.sqrt(strength);
        const size=strong?10+13*gain:5+7*gain;
        ctx.globalAlpha=strong ? .84+.16*gain : .35+.45*gain;
        ctx.lineWidth=strong?2.5:1.45;
        ctx.beginPath();ctx.arc(x,y,a+2,0,2*Math.PI);ctx.stroke();
        if(d>a+b+6){
          const off=Math.min(6,d*.09);
          const mx=(x+u)/2-(t-y)*off/d,my=(y+t)/2+(u-x)*off/d;
          ctx.beginPath();ctx.moveTo(x+(u-x)*a/d,y+(t-y)*a/d);
          ctx.quadraticCurveTo(mx,my,u-(u-x)*b/d,t-(t-y)*b/d);
          ctx.lineWidth=strong?1.8:1.1;
          ctx.setLineDash([4,4]);ctx.lineDashOffset=phase*(r.pull?16:-16);ctx.stroke();
          ctx.setLineDash([]);
        }
        if(!(r.fixed&1))arrow(ctx,x,y,a,r.x,r.y,size,color,strong);
        if(!(r.fixed&2))arrow(ctx,u,t,b,-r.x,-r.y,size,color,strong);
        ctx.restore();
        painted=true;
      });
  }
  return painted;
}
