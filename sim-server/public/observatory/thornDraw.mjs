import { disk, involvesPair, PUNCTURE_COLOR } from './surfaceDraw.mjs';
import { chart, images } from './viewImages.mjs';
import { HIT_TICKS } from './thornHits.mjs';

const edge='#051423', blue='#82d5ff', coral='#ff745d';

// A split blue rim sheds chips where the thorn struck. A puncture adds
// a red burst on the victim. Unlike a meal, nothing flies into the thorn.
function impact(ctx,hit,r,t,k,reduced){
  const travel=reduced ? .3 : 1-(1-t)**3;
  const harm=Math.min(1,Math.sqrt(hit.loss/100));
  const width=.5+Math.min(.85,2*(hit.before-hit.after));
  ctx.globalAlpha=1-t*t;
  ctx.lineJoin='round';ctx.lineCap='round';
  ctx.rotate(hit.angle);
  function outline(color,size){
    ctx.strokeStyle=edge;ctx.lineWidth=(size+3)*k;ctx.stroke();
    ctx.strokeStyle=color;ctx.lineWidth=size*k;ctx.stroke();
  }
  if(hit.before>hit.after){
    ctx.beginPath();
    const gap=.065+.22*travel, radius=r+(1.8+travel*3)*k;
    ctx.arc(0,0,radius,-width,-gap);ctx.moveTo(radius*Math.cos(gap),radius*Math.sin(gap));
    ctx.arc(0,0,radius,gap,width);
    outline(blue,3.1);
    for(const s of [-1,1]){
      ctx.save();
      ctx.rotate(s*(width+.18*travel));
      ctx.translate(r+(3+travel*9)*k,0);
      ctx.rotate(s*travel*1.7);
      ctx.beginPath();ctx.moveTo(0,-2*k);ctx.lineTo(2*k,0);ctx.lineTo(0,4*k);
      outline(blue,2);ctx.restore();
    }
  }
  if(!hit.loss)return;
  // The direction is the original contact normal. Keep the cell centre
  // visible as it loses power. Do not draw a line to a departing thorn.
  ctx.beginPath();ctx.arc(0,0,r+2*k,.52,2*Math.PI-.52);
  outline(coral,1.9+1.4*harm);
  for(const s of [-1,1]){
    ctx.save();ctx.rotate(s*.23);
    ctx.beginPath();ctx.moveTo(r+7*k,0);ctx.lineTo(r-k,0);
    outline(PUNCTURE_COLOR,2.4);ctx.restore();
  }
  for(let i=-2;i<=2;i++){
    const reach=i%2?14:21;
    const size=(1.8+harm*2.1)*k*(1-.38*travel);
    ctx.save();ctx.rotate(Math.PI+i*.59);
    ctx.translate(r+(4+reach*travel*(.55+.45*harm))*k,0);
    ctx.beginPath();ctx.ellipse(0,0,1.5*size,size,0,0,2*Math.PI);
    ctx.lineWidth=1.4*k;ctx.strokeStyle=edge;ctx.stroke();
    ctx.fillStyle=i&1?'#ffb677':coral;ctx.fill();
    ctx.restore();
  }
}

export function drawThornHits(ctx,world,v,rows,pair,selectedId,reduced=false){
  const frame=chart(world,v);
  let painted=false;
  for(const hit of rows){
    if(pair ? !involvesPair(hit,pair) : selectedId!=null && selectedId!==hit.a && selectedId!==hit.b)continue;
    const t=(world.tick-hit.tick)/HIT_TICKS;
    if(t<0 || t>=1)continue;
    const p=disk(world.living.get(hit.b),hit.j);
    const r=Math.max(3,p.r*v.z);
    const k=Math.min(1.24,Math.max(.48,r/14))*(pair || selectedId!=null ? 1.12 : 1);
    const pad=(r+35*k)/v.z;
    images(frame,p.x-pad,p.y-pad,p.x+pad,p.y+pad,(dx,dy)=>{
      ctx.save();
      ctx.translate(v.w/2+(p.x+dx-v.x)*v.z,v.h/2+(p.y+dy-v.y)*v.z);
      impact(ctx,hit,r,t,k,reduced);
      ctx.restore();
      painted=true;
    });
  }
  return painted;
}
