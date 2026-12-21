import { CLASP_RULES } from '../full-sim/js/classes/claspGenes.mjs';
import { nearestImage } from '../full-sim/js/engine/topology.mjs';

// Follow the two original individuals through every contact. Sum positive
// and negative transfers separately, including ticks between movie frames.
export function gripMeter(world,a,b) {
  if (!(world.rules>=CLASP_RULES) || a===b) throw Error('Choose two organisms in a world with living grips.');
  let first=true, last, sent=0, received=0;
  function observe() {
    if (first && (!world.living.has(a) || !world.living.has(b))) throw Error('Both animals must be alive at the start.');
    if (!first && last+1!==world.tick) throw Error('Missing grip observation');
    first=false;
    last=world.tick;
    const links=[];
    let out=0, back=0;
    for (const r of world.clasps??[]) {
      const direct=r.a===a && r.b===b;
      if (!direct && !(r.a===b && r.b===a)) continue;
      const flow=direct?r.flow:-r.flow;
      if (flow>0) out+=flow;
      else back-=flow;
      links.push({...r});
    }
    sent+=out; received+=back;
    return {a,b,links,out,back,sent,received};
  }
  let prior;
  function center() {
    const p=world.living.get(a)?.getAveragePosition(),q=world.living.get(b)?.getAveragePosition();
    if(!p || !q)return prior;
    const x=prior?nearestImage(p.x,prior.x,world.width):p.x;
    const y=prior?nearestImage(p.y,prior.y,world.height):p.y;
    return prior={x:(x+nearestImage(q.x,x,world.width))/2,y:(y+nearestImage(q.y,y,world.height))/2};
  }
  return {observe,center};
}

export function gripFilm(source,world,a,b) {
  const meter=gripMeter(world,a,b);
  const film=document.createElement('canvas');
  const w=film.width=source.width,h=film.height=source.height;
  const ctx=film.getContext('2d'),scale=Math.min(w/960,h/600);
  const gold='#ffcd7e', mint='#76f3ce', ink='rgba(6,15,29,.92)';
  let side,vertical;
  function rect(x,y,width,height,r=10) {
    ctx.fillStyle=ink;
    ctx.beginPath();ctx.roundRect(x,y,width,height,r);ctx.fill();
  }
  function text(str,x,y,color,size=16){
    ctx.fillStyle=color;
    ctx.font='600 '+size+'px system-ui';
    ctx.fillText(str,x,y);
  }
  function draw(view,row){
    ctx.drawImage(source,0,0);
    ctx.save();
    ctx.translate(w/2,h/2);ctx.scale(scale,scale);
    ctx.textAlign='center';ctx.textBaseline='middle';
    const pos=p=>[(nearestImage(p.x,view.x,world.width)-view.x)*view.z/scale,
      (nearestImage(p.y,view.y,world.height)-view.y)*view.z/scale];
    // Label the outside of each body. Keep the two contact faces visible.
    function tag(id,color,s){
      const body=world.living.get(id);
      if(!body)return;
      const [x,y]=pos(body.getAveragePosition());
      if(Math.abs(x)>w/scale/2||Math.abs(y)>h/scale/2)return;
      if(side===undefined) {
        side=x>=0?1:-1;
        vertical=y>=0?1:-1;
      }
      const tx=s*side*Math.min(385,Math.max(232,Math.abs(x)+125));
      const ty=s*vertical*Math.min(174,Math.abs(y)+82);
      // Use an actual cell as the pin, even on a crescent whose centre
      // of mass falls in the water or on a third creature.
      let px=x,py=y,best=Infinity;
      for(const cell of body.massPoints){
        if(cell.detached)continue;
        const [u,v]=pos(cell.pos),d=(x-u)**2+(y-v)**2;
        if(d<best){best=d;px=u;py=v}
      }
      const cleaning=row.links.some(r=>(id===r.a?r.scrubB:r.scrubA)>0);
      const label='#'+id+(cleaning?'  ·  Cleaning':'');
      ctx.font='600 17px system-ui';
      const width=ctx.measureText(label).width+28;
      ctx.strokeStyle=color;ctx.lineWidth=1.4;
      ctx.beginPath();ctx.moveTo(tx,ty);ctx.lineTo(px,py);ctx.stroke();
      ctx.beginPath();ctx.arc(px,py,3.5,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
      rect(tx-width/2,ty-16,width,32,9);
      text(label,tx,ty,color,17);
    }
    tag(a,gold,1);tag(b,mint,-1);
    const n=row.links.length;
    const header='Tick '+world.tick.toLocaleString('en-US')+'   ·   '+(n?n+' grip'+(n===1?'':'s'):'No grip');
    const top=28-h/(2*scale),bottom=h/(2*scale)-54;
    rect(-114,top-16,228,32);
    text(header,0,top,'#e9f2ff',15);
    rect(-292,bottom-35,584,74,15);
    const units=v=>v>0 && v<.01?'<0.01':v.toFixed(2);
    text('Energy passed since the first frame',0,bottom-15,'#bfcee1',14);
    text('#'+a+'   →   #'+b+'     '+units(row.sent),-138,bottom+10,gold,18);
    text('#'+b+'   →   #'+a+'     '+units(row.received),138,bottom+10,mint,18);
    const total=row.sent+row.received;
    if(total>0) {
      const k=530*row.sent/total;
      ctx.fillStyle=gold;ctx.fillRect(-265,bottom+28,k,3);
      ctx.fillStyle=mint;ctx.fillRect(-265+k,bottom+28,530-k,3);
    }
    ctx.restore();
    return film;
  }
  return {...meter,draw};
}
