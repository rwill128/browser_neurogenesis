import {TRIAL} from '../full-sim/js/classes/trialControl.mjs';
import {NodeType as N} from '../full-sim/js/classes/constants.js';
import {wrapDelta} from '../full-sim/js/engine/topology.mjs';

// For paired local recordings only. Mark the same two individuals in
// both copies, even if a different target later gets the eye's attention.
export function sightFilm(source,w,ids,muted){
  if(w.rules<191||!['genetic','adaptive'].includes(w.controller))
    throw Error('Local sight requires rhythms and rules 191 or later');
  const canvas=document.createElement('canvas');
  const ctx=canvas.getContext('2d');
  const width=canvas.width=source.width,height=canvas.height=source.height;
  const colors=['#7cf7d9','#ffd582'],trails=[[],[]];
  const scale=Math.min(width/870,height/640);
  const px=(p,v)=>[width/2+wrapDelta(p.x-v.x,w.width)*v.z,height/2+wrapDelta(p.y-v.y,w.height)*v.z];
  function prepare(){
    const subject=w.living.get(ids[0]);
    if(muted&&subject&&!subject[TRIAL])subject[TRIAL]={muteTissueRay:true};
  }
  function label(text,x,y,color,size,align='center'){
    ctx.font='600 '+size*scale+'px system-ui';
    ctx.textAlign=align;
    ctx.textBaseline='middle';
    const length=ctx.measureText(text).width;
    const left=align==='center'?x-length/2:align==='left'?x:x-length;
    ctx.fillStyle='rgba(5,14,27,.92)';
    ctx.beginPath();
    ctx.roundRect(left-10*scale,y-(size/2+8)*scale,length+20*scale,(size+16)*scale,7*scale);
    ctx.fill();
    ctx.fillStyle=color;
    ctx.fillText(text,x,y);
  }
  function draw(v){
    ctx.drawImage(source,0,0);
    const pair=ids.map(id=>w.living.get(id));
    if(!pair.every(Boolean))throw Error('Sight film needs both animals alive at tick '+w.tick);
    const centers=pair.map(b=>b.getAveragePosition());
    let gap=Infinity;
    for(const p of pair[0].massPoints)if(!p.detached&&p.nodeType===N.PREDATOR&&!p.thorn)
      for(const q of pair[1].massPoints)if(!q.detached)gap=Math.min(gap,
        Math.hypot(wrapDelta(p.pos.x-q.pos.x,w.width),wrapDelta(p.pos.y-q.pos.y,w.height))-p.radius-q.radius);
    for(const [i,b] of pair.entries()){
      const [x,y]=px(centers[i],v);
      const track=trails[i];
      const prev=track.at(-1);
      if(prev&&Math.hypot(x-prev[0],y-prev[1])>width/2)track.length=0;
      track.push([x,y]);
      if(track.length>110)track.shift();
      ctx.save();
      ctx.lineWidth=2.5*scale;
      ctx.strokeStyle=colors[i];
      ctx.globalAlpha=.7;
      ctx.setLineDash([5*scale,5*scale]);
      ctx.beginPath();
      for(const point of track)ctx.lineTo(...point);
      ctx.stroke();
      ctx.restore();
      let edge=y;
      for(const p of b.massPoints)if(!p.detached){
        const py=px(p.pos,v)[1];
        edge=i?Math.max(edge,py+v.z*p.radius):Math.min(edge,py-v.z*p.radius);
      }
      const anchor=Math.max(82*scale,Math.min(height-26*scale,edge+(i?26:-26)*scale));
      label('#'+b.id,x,anchor,colors[i],19);
    }
    label('#'+ids[0]+(muted?' · Local eye response off':' · Local eye response on'),28*scale,36*scale,colors[0],24,'left');
    label('Tick '+w.tick,width-28*scale,36*scale,'#dae9f9',20,'right');
    label(Number.isFinite(gap)?'Nearest fang cell   '+gap.toFixed(1)+' units':'No feeding fang',
      28*scale,height-34*scale,'#eef6ff',20,'left');
    return {centers:centers.map(({x,y})=>[x,y]),gap:Number.isFinite(gap)?gap:null};
  }
  return {prepare,draw,canvas};
}
