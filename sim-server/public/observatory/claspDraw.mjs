import { nearestImage } from '../full-sim/js/engine/topology.mjs';
import { POINT } from './displayGeometry.mjs';
import { images } from './viewImages.mjs';

// Only the two connected cells are needed. Reading directly from a recording
// avoids populating either organism's persistent mesh just to draw a grip.
function endpoint(body,i,out) {
  const points=body.source?.points;
  if (points) {
    const k=body.pointOffset+i*POINT;
    out.x=points[k];
    out.y=points[k+1];
    out.r=points[k+2];
  } else {
    const p=body.massPoints[i];
    out.x=p.pos.x;
    out.y=p.pos.y;
    out.r=p.radius;
  }
}

// The cable runs from the sending cell to the receiving cell. With no
// exchange it has two identical ends and no pulse. Its phase advances with
// simulation age, so a paused frame or a backwards seek is reproducible.
export function showClasps(world,zoom,focus,draw) {
  if (!world.clasps?.length || zoom<.5) return;
  const a={},b={};
  for (const r of world.clasps) {
    const first=world.living.get(r.a),second=world.living.get(r.b);
    endpoint(first,r.i,a);
    endpoint(second,r.j,b);
    const dx=nearestImage(b.x,a.x,world.width)-a.x;
    const dy=nearestImage(b.y,a.y,world.height)-a.y;
    const length=Math.hypot(dx,dy);
    if (length*zoom < 2.5) continue;
    // End the stroke just inside the two discs, allowing for unequal radii.
    const inset=Math.min(.34,.4*length/(a.r+b.r));
    const lo=inset*a.r, hi=length-inset*b.r;
    const t=(lo+hi)/(2*length);
    const half=(hi-lo)*.5;
    const size=Math.min(half*.42,Math.max(1/zoom,.145*Math.min(a.r,b.r)));
    const reverse=r.flow < 0;
    draw(a.x+t*dx,a.y+t*dy,Math.atan2(dy,dx)+(reverse?Math.PI:0),
      half,size,focus && first!==focus && second!==focus ? .57 : 1,r.tension,
      r.flow ? ((r.age-1)%20)/19 : -1,
      (reverse?r.scrubB:r.scrubA)>0,(reverse?r.scrubA:r.scrubB)>0);
  }
}

export function canvasClasps(ctx,frame,world,zoom,focus) {
  showClasps(world,zoom,focus,(x,y,angle,half,size,alpha,tension,phase,cleanStart,cleanEnd)=>{
    const pad=half+4*size;
    images(frame,x-pad,y-pad,x+pad,y+pad,(u,v)=>{
      ctx.save();
      ctx.globalAlpha=alpha;
      ctx.translate(x+u,y+v);
      ctx.rotate(angle);
      ctx.scale(size,size);
      ctx.lineCap='round';
      ctx.lineJoin='round';
      const h=half/size;
      const tint=tension>.65 ? '#ff864b' : '#d9acff';
      ctx.beginPath();
      ctx.moveTo(-h,0);
      ctx.lineTo(h,0);
      ctx.strokeStyle='#0e0d24';
      ctx.lineWidth=3;
      ctx.stroke();
      ctx.strokeStyle=tint;
      ctx.lineWidth=1.55;
      ctx.stroke();
      for (const sign of [-1,1]) {
        ctx.fillStyle=phase<0 ? tint : sign<0 ? '#fac36a' : '#7ce9c8';
        ctx.beginPath();
        ctx.arc(sign*h,0,1.35,0,Math.PI*2);
        ctx.fill();
        ctx.strokeStyle='#0e0d24';
        ctx.lineWidth=.6;
        ctx.stroke();
        if (sign<0 ? cleanStart : cleanEnd) {
          ctx.beginPath();
          ctx.moveTo(sign*h-2,0);
          ctx.lineTo(sign*h+2,0);
          ctx.moveTo(sign*h,-2);
          ctx.lineTo(sign*h,2);
          ctx.strokeStyle='#4ff9ff';
          ctx.lineWidth=1.2;
          ctx.stroke();
        }
      }
      if (phase>=0) {
        const tip=(phase*2-1)*(h-1)+.75;
        ctx.beginPath();
        ctx.moveTo(tip-1.5,-1.3);
        ctx.lineTo(tip,0);
        ctx.lineTo(tip-1.5,1.3);
        ctx.strokeStyle='#201831';
        ctx.lineWidth=2;
        ctx.stroke();
        ctx.strokeStyle='#fffdef';
        ctx.lineWidth=1;
        ctx.stroke();
      }
      ctx.restore();
    });
  });
}

export function canvasArmor(ctx,p,z) {
  ctx.save();
  const gain = Math.sqrt(p.reactionArmor), span = .25 + .19*gain;
  ctx.globalAlpha*=.35+.65*gain;
  ctx.beginPath();
  for (let i=0;i<4;i++) {
    const a=i*Math.PI/2;
    const r=p.radius*(1.15-.10*gain);
    ctx.moveTo(p.pos.x+r*Math.cos(a-span),p.pos.y+r*Math.sin(a-span));
    ctx.arc(p.pos.x,p.pos.y,r,a-span,a+span);
  }
  ctx.lineWidth=Math.max(.098*p.radius,.8/z);
  ctx.strokeStyle='#ffb06a';
  ctx.stroke();
  ctx.restore();
}
