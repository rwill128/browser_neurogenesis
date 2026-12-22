import { POINT } from './displayGeometry.mjs';
import { nearestImage } from '../full-sim/js/engine/topology.mjs';
import { chart, images } from './viewImages.mjs';
import { PULSE_TICKS } from './surfacePulses.mjs';
import { TRACE_WASH, washDyeColor } from './washDye.mjs';

export const STING_COLOR='#ff76bb', WASH_COLOR='#5bf4ff', PUNCTURE_COLOR='#ffefcb';
const edge='#061625', tau=2*Math.PI;

// Both the camera and the recorder describe these in cleaner-first order.
export function cleanerWoundLabels(hit){
  return hit.thorn ? ['Cleaner pierced','Pierced its cleaner'] : ['Cleaner bitten','Bit its cleaner'];
}

// Read three packed coordinates without constructing the entire recorded
// body. A site index always refers to this frame, even in a fading mark.
export function disk(body,index){
  if(body.source?.points){
    const points=body.source.points, k=body.pointOffset+index*POINT;
    return {x:points[k],y:points[k+1],r:points[k+2]};
  }
  const p=body.massPoints[index];
  return {x:p.pos.x,y:p.pos.y,r:p.radius};
}

export function involvesPair(r,pair){
  if(pair.trioIds)return r.a!==r.b && pair.trioIds.includes(r.a) && pair.trioIds.includes(r.b);
  return r.a===pair.a && r.b===pair.b || r.a===pair.b && r.b===pair.a;
}

// A continuous wash replaces the previous observation every tick. Use the
// start of this series for motion, and the last stroke for color and decay.
// Each mark is a cue, not a simulated particle. No per-frame state survives
// a seek. The open side of the rim leaves the grip arrow unobstructed.
function washedDrops(ctx,body,r,size,k,age,strength,weight){
  const elapsed=r.tick-r.series.start;
  let dye;
  if(r.wash.dyeBefore>r.wash.dyeAfter){
    const type=body.source?.points ? body.source.points[body.pointOffset+r.j*POINT+3]>>2 :
      body.massPoints[r.j].nodeType;
    dye=washDyeColor(type);
  }
  // Keep one fine fleck even on a trace, and both colors in a mixed
  // venom/dye wash. Each additional trail fades in continuously.
  const trails=Math.max(dye && r.venomRemoved>0 ? 2 : 1,4*strength);
  const width=k*weight;
  for(let i=0;i<trails;i++){
    const delayed=elapsed-i*4;
    if(delayed<0)break;
    // A break in payment stops emission immediately. Existing marks
    // finish their outward motion without another trip around the clock.
    const t=(delayed%17+age)/17;
    if(t>=1)continue;
    const side=i%2 ? -1 : 1;
    const angle=side*((i===1||i===2?2.25:1.12)+.45*t);
    const radius=size+5*k+Math.min(29,10+.65*size)*t*width;
    const color=r.venomRemoved>0 && (!dye||i%2===0)?STING_COLOR:dye??'#e2ffff';
    ctx.save();
    ctx.rotate(angle);
    ctx.globalAlpha*=(1-t*t*t)*Math.min(1,trails-i);
    ctx.lineCap='round';
    // A rounded leading edge and short wake make the direction visible
    // even when the browser skips several simulated ticks per frame.
    const tail=(1+6*t)*width, bend=side*tail*.55;
    ctx.beginPath();ctx.moveTo(radius-tail,-bend);ctx.lineTo(radius,0);
    ctx.strokeStyle=edge;ctx.lineWidth=(6.6-2*t)*width;ctx.stroke();
    ctx.strokeStyle=color;ctx.lineWidth=(3.6-2*t)*width;ctx.stroke();
    ctx.beginPath();ctx.arc(radius,0,(2.9-1.1*t)*width,0,tau);
    ctx.fillStyle=color;ctx.fill();
    ctx.restore();
  }
}

// The live view and the pair recorder share a clock. A freshly deposited
// bolus moves inward. A wash carries material away from the recipient.
// After contact we only mark the recipient, never join separated cells.
export function drawPulses(ctx,world,v,rows,pair,selectedId,reduced=false){
  let painted=false;
  const frame=chart(world,v);
  for(const r of rows){
    if(pair ? !involvesPair(r,pair) : selectedId!=null && selectedId!==r.a && selectedId!==r.b)continue;
    const age=world.tick-r.tick;
    if(age<0)continue;
    // Mark the wounded cell separately. Either animal can move after
    // contact, including across the seam, before the next display frame.
    if(r.bite && r.bite.tick<=world.tick && r.bite.tick>world.tick-PULSE_TICKS){
      const p=disk(world.living.get(r.a),r.i),pad=p.r+(r.bite.thorn?30:18)/v.z;
      const t=(world.tick-r.bite.tick)/PULSE_TICKS;
      images(frame,p.x-pad,p.y-pad,p.x+pad,p.y+pad,(dx,dy)=>{
        ctx.save();
        ctx.translate(v.w/2+(p.x+dx-v.x)*v.z,v.h/2+(p.y+dy-v.y)*v.z);
        const rad=Math.max(4,p.r*v.z)+(reduced?4:2+5*t);
        ctx.globalAlpha=1-t*t;
        ctx.lineJoin='round';
        ctx.beginPath();
        // Ivory diamonds identify a puncture even without venom. Keep the
        // centre of the cleaner visible, including under reduced motion.
        const scale=pair || selectedId!=null ? 1.45 : 1;
        if(r.bite.thorn)ctx.rotate(Math.PI/4);
        for(let i=0;i<4;i++){
          if(r.bite.thorn){
            ctx.moveTo(rad,0);ctx.lineTo(rad+5*scale,-3*scale);ctx.lineTo(rad+10*scale,0);
            ctx.lineTo(rad+5*scale,3*scale);ctx.closePath();
          }else{
            ctx.moveTo(rad+5,-4);ctx.lineTo(rad,0);ctx.lineTo(rad+5,4);
          }
          ctx.rotate(Math.PI/2);
        }
        ctx.strokeStyle=edge;ctx.lineWidth=r.bite.thorn?3:5;ctx.stroke();
        if(r.bite.thorn){
          ctx.fillStyle=PUNCTURE_COLOR;ctx.fill();
        }else{
          ctx.strokeStyle='#ff6966';ctx.lineWidth=2.6;ctx.stroke();
        }
        ctx.restore();
        painted=true;
      });
    }
    if(age>=PULSE_TICKS)continue;
    // The latest stroke's drop in load, independent of cost, duration
    // and remaining activity. Half intensity at twice the trace threshold.
    const strength=r.sting ? 1 : r.clean/(r.clean+2*TRACE_WASH);
    const weight=.45+.55*strength;
    const q=disk(world.living.get(r.b),r.j);
    const closeWash=!reduced && r.wash && r.series && (!!pair || selectedId!=null) && q.r*v.z>=9;
    const pad=1.55*q.r+(closeWash?34:r.lift?19:9)/v.z;
    images(frame,q.x-pad,q.y-pad,q.x+pad,q.y+pad,(dx,dy)=>{
      const x=v.w/2+(q.x+dx-v.x)*v.z, y=v.h/2+(q.y+dy-v.y)*v.z;
      const p=disk(world.living.get(r.a),r.i);
      const u=(nearestImage(p.x,q.x,world.width)-q.x)*v.z;
      const w=(nearestImage(p.y,q.y,world.height)-q.y)*v.z;
      const tint=r.sting?STING_COLOR:WASH_COLOR;
      const t=age/PULSE_TICKS, a=Math.atan2(w,u);
      const size=Math.max(3,q.r*v.z);
      const bold=!!pair || selectedId!=null;
      const k=Math.min(1,Math.max(.48,size/16))*(bold?1.13:1);
      const opacity=1-t*t;
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(a);
      ctx.globalAlpha=opacity*(bold?1:.88);
      ctx.lineCap='round';
      ctx.lineJoin='round';
      const line=(color,width)=>{
        ctx.strokeStyle=edge;ctx.lineWidth=width+2*k;ctx.stroke();
        ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
      };
      const distance=Math.hypot(u,w);
      if(!age && distance>0){
        // Leave the axis clear for energy. Reversing the two cells puts
        // simultaneous washes on opposite sides of the same grip.
        const center=r.sting ? Math.PI : Math.PI-.8;
        const half=r.sting ? .65 : .4*weight;
        ctx.beginPath();
        ctx.arc(distance,0,p.r*v.z+1.5*k,center-half,center+half);
        line(tint,2.3*k*weight);
        const contact=distance*q.r/(q.r+p.r);
        if(distance>10){
          const offset=r.sting ? 0 : Math.min(13*k,.55*distance);
          const width=k*weight;
          ctx.beginPath();
          ctx.moveTo(contact+4*width,offset-3*width);
          ctx.lineTo(contact-width,offset);ctx.lineTo(contact+4*width,offset+3*width);
          line('#fff',1.6*width);
        }
      }
      const phase=reduced ? .3 : t;
      const ring=r.sting ? size*(1.1-.27*phase)+2*k : size+(.11*size+6*k)*phase+2*k;
      // A steady white inner arc is the receiving tissue's measured
      // activity just after the last wash. It never follows later changes.
      if(r.series && bold && size>=10){
        ctx.save();
        ctx.rotate(-a-Math.PI/2);
        const radius=size-2*k;
        ctx.beginPath();ctx.arc(0,0,radius,0,tau);
        ctx.lineWidth=3.6*k;ctx.strokeStyle=edge;ctx.stroke();
        if(r.series.after>0){
          ctx.beginPath();ctx.arc(0,0,radius,0,tau*r.series.after);
          ctx.lineWidth=1.85*k;ctx.strokeStyle='#fff';ctx.stroke();
        }
        ctx.restore();
      }
      const count=r.sting?3:4;
      // One broken gold ring expands on the crossing's own clock. Further
      // strokes can renew the cyan wash without restarting this cue.
      if(r.lift){
        const elapsed=(world.tick-r.lift)/PULSE_TICKS;
        if(elapsed>=0 && elapsed<1){
          ctx.save();
          ctx.globalAlpha*=1-elapsed*elapsed;
          const travel=reduced ? .45 : Math.sqrt(elapsed);
          const radius=size+(7+8*travel)*k;
          const arc=.4-.28*travel;
          for(let j=0;j<4;j++){
            ctx.rotate(tau/4);
            ctx.beginPath();
            ctx.arc(0,0,radius,-arc,arc);
            line('#ffdb83',2.8*k);
          }
          ctx.restore();
        }
      }
      // Keep the centre of the tissue and its action visible.
      const halfArc=.28*weight;
      for(let j=0;j<count;j++){
        ctx.rotate(tau/count);
        ctx.beginPath();ctx.arc(0,0,ring,(.5-halfArc)*tau/count,(.5+halfArc)*tau/count);
        line(tint,2.45*k*weight);
        if(size<6 || reduced || closeWash)continue;
        ctx.rotate(Math.PI/count);
        if(r.sting){
          const tip=Math.max(size*.34,ring-6*k);
          ctx.beginPath();
          ctx.moveTo(tip+3*k,-2.5*k);ctx.lineTo(tip,0);ctx.lineTo(tip+3*k,2.5*k);
          line(tint,1.6*k);
        }else{
          const tip=ring+(1.8+3*phase)*k;
          ctx.beginPath();ctx.arc(tip,0,2.2*k*weight,0,tau);
          ctx.fillStyle=r.venomRemoved>0?STING_COLOR:'#e2ffff';ctx.fill();
          line(tint,.85*k*weight);
        }
        ctx.rotate(-Math.PI/count);
      }
      if(closeWash)washedDrops(ctx,world.living.get(r.b),r,size,k,age,strength,weight);
      ctx.restore();
      painted=true;
    });
  }
  return painted;
}
