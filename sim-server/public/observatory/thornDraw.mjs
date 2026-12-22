import { disk, involvesPair, PUNCTURE_COLOR } from './surfaceDraw.mjs';
import { chart, images } from './viewImages.mjs';
import { HIT_TICKS } from './thornHits.mjs';

const edge='#051423', blue='#82d5ff', coral='#ff745d';

// The cut stays on the original contact side after recoil. Three short
// strokes spread over the far edge without pointing toward a meal.
function selfImpact(ctx,hit,r,t,k,reduced){
  const travel=reduced ? .4 : 1-(1-t)**4;
  const weight=Math.min(1,Math.sqrt(hit.loss/12));
  const radius=r+k*(3+travel*3);
  const width=(2.2+weight)*k;
  ctx.globalAlpha=1-t*t;
  ctx.lineJoin='round';ctx.lineCap='round';
  ctx.rotate(hit.angle);
  ctx.beginPath();
  ctx.arc(0,0,radius,.46,2*Math.PI-.46);
  ctx.lineWidth=width+3*k;ctx.strokeStyle=edge;ctx.stroke();
  ctx.lineWidth=width;ctx.strokeStyle='#ff465f';ctx.stroke();
  for(let i=-1;i<=1;i++){
    ctx.save();ctx.rotate(Math.PI+i*.45);
    const start=radius+(4+travel*6)*k;
    ctx.beginPath();ctx.moveTo(start,0);
    ctx.lineTo(start+(i?5:9)*k*(1-.6*travel),0);
    ctx.lineWidth=5*k;ctx.strokeStyle=edge;ctx.stroke();
    ctx.lineWidth=2.6*k;ctx.strokeStyle='#ff8890';ctx.stroke();
    ctx.restore();
  }
  ctx.beginPath();
  ctx.moveTo(radius,-3*k);ctx.lineTo(r-2*k,0);ctx.lineTo(radius,3*k);
  ctx.lineWidth=5*k;ctx.strokeStyle=edge;ctx.stroke();
  ctx.lineWidth=2.4*k;ctx.strokeStyle='#fff0db';ctx.stroke();
}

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

// A fang self-hit carries just one body ID. Thorns already report both
// endpoints. Keep either kind of self-injury out of two-animal replays.
export function drawThornHits(ctx,world,v,rows,pair,selectedId,reduced=false){
  return drawWounds(ctx,world,v,rows,pair,selectedId,reduced,false);
}

export function drawSelfHits(ctx,world,v,rows,selectedId,reduced=false){
  return drawWounds(ctx,world,v,rows,null,selectedId,reduced,true);
}

function drawWounds(ctx,world,v,rows,pair,selectedId,reduced,fang){
  const frame=chart(world,v);
  let painted=false;
  for(const hit of rows){
    const target=fang?hit.a:hit.b;
    if(pair ? !involvesPair(hit,pair) : selectedId!=null && selectedId!==hit.a && selectedId!==target)continue;
    const t=(world.tick-hit.tick)/HIT_TICKS;
    if(t<0 || t>=1)continue;
    const p=disk(world.living.get(target),hit.j);
    const r=Math.max(3,p.r*v.z);
    const k=Math.min(1.24,Math.max(.48,r/14))*(pair || selectedId!=null ? 1.12 : 1);
    const pad=(r+35*k)/v.z;
    images(frame,p.x-pad,p.y-pad,p.x+pad,p.y+pad,(dx,dy)=>{
      ctx.save();
      ctx.translate(v.w/2+(p.x+dx-v.x)*v.z,v.h/2+(p.y+dy-v.y)*v.z);
      if(hit.loss>0 && hit.a===target)selfImpact(ctx,hit,r,t,k,reduced);
      else impact(ctx,hit,r,t,k,reduced);
      ctx.restore();
      painted=true;
    });
  }
  return painted;
}
