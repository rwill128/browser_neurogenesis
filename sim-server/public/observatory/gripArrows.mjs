import { nearestImage } from '../full-sim/js/engine/topology.mjs';
import { chart, images } from './viewImages.mjs';
import { disk, involvesPair } from './surfaceDraw.mjs';

// Tracked animals keep their colors when a gradient reverses. The arrow
// always takes the sender's color. The receiver keeps its own rim.
export const gripColors=['#ffcd7e','#76f3ce'];
export const trioColors=[...gripColors,'#d8bbff'];
const ink='#08111e', birthColor='#fff1a6';

// Use only the tracked meshes. Circles and actual springs keep other
// animals in the shade even when they pass between the highlighted limbs.
export function shadeGripSurroundings(ctx,world,v,pair,source){
  const colors=pair.trioIds ? trioColors : gripColors;
  const highlighted=pair.trioIds ? pair.trioIds.map(id=>world.living.get(id)) :
    [world.living.get(pair.a),world.living.get(pair.b)];
  if(highlighted.some(body=>!body))return false;
  ctx.save();
  ctx.fillStyle='rgba(1,8,23,.48)';
  ctx.fillRect(0,0,v.w,v.h);
  const x=p=>v.w/2+(nearestImage(p.pos.x,v.x,world.width)-v.x)*v.z;
  const y=p=>v.h/2+(nearestImage(p.pos.y,v.y,world.height)-v.y)*v.z;
  // A parent can reverse more than one grip at a birth. Outline each
  // newborn just once, without widening the camera or searching the world.
  const newborns = highlighted.length;
  for(const row of pair.links ?? []){
    if(!row.birthTurn)continue;
    for(const brood of [row.birthTurn.a,row.birthTurn.b]){
      if(!brood)continue;
      for(const id of brood){
        const child=world.living.get(id);
        if(child && !highlighted.includes(child))highlighted.push(child);
      }
    }
  }
  const lastBirth = highlighted.length;
  if(pair.children)for(const c of pair.children){
    const child=world.living.get(c.id);
    if(child && !highlighted.includes(child))highlighted.push(child);
  }
  for(const [index,body] of highlighted.entries()){
    ctx.save();
    ctx.beginPath();
    for(const p of body.massPoints){
      if(p.detached)continue;
      const radius=p.radius*v.z*1.19+2;
      ctx.moveTo(x(p)+radius,y(p));ctx.arc(x(p),y(p),radius,0,2*Math.PI);
    }
    for(const {p1,p2,detached} of body.springs){
      if(detached || p1.detached || p2.detached)continue;
      const u=x(p1), w=y(p1), s=x(p2), t=y(p2), dx=s-u, dy=t-w;
      const d=Math.hypot(dx,dy);
      if(!d || Math.abs(dx)>world.width*v.z/2 || Math.abs(dy)>world.height*v.z/2)continue;
      const k=(Math.min(p1.radius,p2.radius)*v.z*.85+2)/d;
      ctx.moveTo(u+dy*k,w-dx*k);ctx.lineTo(s+dy*k,t-dx*k);
      ctx.lineTo(s-dy*k,t+dx*k);ctx.lineTo(u-dy*k,w+dx*k);ctx.closePath();
    }
    // The circles and bridges wind the same way. Restoring their union
    // removes every interior seam, leaving only the outside half-stroke.
    // Keep descendants visible without assigning them either parent color.
    if(index<lastBirth){
      ctx.lineJoin='round';
      ctx.strokeStyle=ink;ctx.lineWidth=6;ctx.stroke();
      if(index>=newborns)ctx.setLineDash([5,4]);
      ctx.strokeStyle=colors[index] ?? birthColor;ctx.lineWidth=3;ctx.stroke();
    }
    ctx.clip();
    if(source)ctx.drawImage(source,0,0);
    else ctx.clearRect(0,0,v.w,v.h);
    ctx.restore();
  }
  ctx.restore();
  return true;
}

export function drawGripRoutes(ctx,world,v,pair,reduced=false){
  const rows=pair.links ?? world.clasps;
  if(!rows?.length)return false;
  const frame=chart(world,v);
  const color=id=>pair.trioIds ? trioColors[pair.trioIds.indexOf(id)] : gripColors[Number(id!==pair.a)];
  let painted=false;
  for(const r of rows){
    if(!involvesPair(r,pair))continue;
    const first=world.living.get(r.a),second=world.living.get(r.b);
    if(!first || !second)continue;
    const p=disk(first,r.i),q=disk(second,r.j);
    const a=r.flow<0?q:p,b=r.flow<0?p:q;
    const tint=color(r.flow<0?r.b:r.a),other=color(r.flow<0?r.a:r.b);
    const dx=nearestImage(b.x,a.x,world.width)-a.x;
    const dy=nearestImage(b.y,a.y,world.height)-a.y;
    const length=Math.hypot(dx,dy)*v.z;
    if(length<5)continue;
    const pad=Math.max(a.r,b.r)+8/v.z;
    images(frame,a.x+Math.min(dx,0)-pad,a.y+Math.min(dy,0)-pad,
      a.x+Math.max(dx,0)+pad,a.y+Math.max(dy,0)+pad,(sx,sy)=>{
        const x=(a.x+sx-v.x)*v.z+v.w/2, y=(a.y+sy-v.y)*v.z+v.h/2;
        const power=Math.sqrt(Math.abs(r.flow)/(.08+Math.abs(r.flow)));
        const k=Math.min(1.35,length/24);
        ctx.save();
        ctx.translate(x,y);ctx.rotate(Math.atan2(dy,dx));
        ctx.lineJoin='round';ctx.lineCap='round';
        const stroke=(color,width)=>{
          ctx.strokeStyle=ink;ctx.lineWidth=width+2.6*k;ctx.stroke();
          ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
        };
        // Mark the outer side of each disk. Leave the interior open for
        // the organ and the inner side for the transfer itself.
        for(const [cx,radius,direction,color] of [[0,a.r,Math.PI,tint],[length,b.r,0,other]]){
          ctx.beginPath();ctx.arc(cx,0,radius*v.z+2.5*k,direction-1.85,direction+1.85);
          stroke(color,2.05*k);
        }
        if(r.flow){
          const lo=Math.min(.22*length,.45*a.r*v.z), hi=length-Math.min(.18*length,.38*b.r*v.z);
          const width=(2+3*power)*k, tip=(4.6+1.6*power)*k;
          ctx.beginPath();ctx.moveTo(lo,0);ctx.lineTo(hi,0);stroke(tint,width);
          ctx.beginPath();ctx.moveTo(hi-tip,-tip*.82);ctx.lineTo(hi,0);ctx.lineTo(hi-tip,tip*.82);
          stroke(tint,3*k);
          // A pair of pale brackets sits across the current arrow. Leave
          // the sender color and the point of the arrow unobstructed.
          if(r.birthTurn){
            const middle=(lo+hi)/2, half=Math.min(11*k,(hi-lo)*.41);
            const gap=(8+(reduced?0:3*Math.max(0,1-(world.tick-r.birthTurn.tick)/10)))*k;
            ctx.beginPath();
            for(const side of [-1,1]){
              const edge=side*gap, inner=edge-side*2.8*k;
              ctx.moveTo(middle-half,inner);ctx.lineTo(middle-half,edge);
              ctx.lineTo(middle+half,edge);ctx.lineTo(middle+half,inner);
            }
            stroke(birthColor,1.75*k);
          }
          // The bright parcel is only a timing cue. The arrow still
          // identifies the direction on pause and with reduced motion.
          if(!reduced){
            const phase=((r.age-1)%18)/17;
            ctx.fillStyle='#fff';
            ctx.beginPath();ctx.arc(lo+phase*(hi-lo-tip*.6),0,width*.43,0,2*Math.PI);ctx.fill();
          }
        }
        ctx.restore();
        painted=true;
      });
  }
  return painted;
}
