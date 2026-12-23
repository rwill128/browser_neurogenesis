// Compare the eight blue-sensitive tips of #108. Three private WebGPU
// worlds share all initial conditions except the tips' live expression.
import { startChrome } from './webgpu-world.mjs';
import {writeFile, mkdir} from 'node:fs/promises';
async function frame(w, {sign,tick}) {
  const {affinityAt,setAffinity}=await import('./full-sim/js/classes/dyeAffinity.mjs');
  const b=w.living.get(108);
  if (!w.film) {
    const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
    const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
    if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Worker setup failed');
    const {makeRenderer}=await import('./observatory/renderer.mjs');
    const c=document.createElement('canvas'), pane=document.createElement('canvas');
    c.width=544;c.height=1060;
    pane.width=528; pane.height=444;
    const points=b.massPoints.filter(p=>affinityAt(p.dyeAffinity,4));
    if (points.length!==8) throw Error('Expected eight tips');
    for(const p of points) p.dyeAffinity=setAffinity(p.dyeAffinity,4,sign*affinityAt(p.dyeAffinity,4));
    w.film={c,pane,renderer:makeRenderer(pane),points};
  }
  const {c,pane,renderer,points}=w.film;
  while(w.tick<tick) { w.step(); await w.fluid.settled(); }
  if (points.some(p=>p.detached || !b.massPoints.includes(p)) || !w.living.has(b.id)) throw Error('Lost a tip');
  const ctx=c.getContext('2d'), center=b.getAveragePosition();
  const view={x:center.x,y:center.y,z:9.5,w:pane.width,h:pane.height};
  ctx.fillStyle='#0b1523';ctx.fillRect(0,0,c.width,c.height);
  const label=(x,y,size,color,text,weight=500)=>{
    ctx.fillStyle=color;ctx.font=weight+' '+size+'px system-ui';ctx.fillText(text,x,y);
  };
  label(22,35,18,'#94aabe',sign===1?'As born   /   Tidelands #108':'Replay   /   Tidelands #108');
  label(22,76,30,sign===1?'#7cedd5':'#f3f7ff',sign===1?'Draw blue in':sign===0?'No response to blue':'Push blue away',650);
  label(387,72,19,'#94aabe','Tick '+w.tick);
  renderer.draw(w,view,5,null,null,null,0,true);
  ctx.drawImage(pane,8,98);
  const f=w.fluid;
  const blue=(x,y)=>{
    const i=f.IX(x,y);
    return Math.max(0,f.densityB[i]-Math.max(f.densityR[i],f.densityG[i]));
  };
  const values=points.map(p=>blue(Math.floor(p.pos.x/f.scaleX),Math.floor(p.pos.y/f.scaleY)));
  const mean=values.reduce((s,x)=>s+x)/values.length;
  label(22,583,21,'#cad9e7','Blue at tips    '+mean.toFixed(1),550);
  const grad=ctx.createLinearGradient(334,0,464,0);
  const ramp=['#040919','#183580','#2467dd','#37cbed','#e8ffff'];
  ramp.forEach((c,i)=>grad.addColorStop(i/(ramp.length-1),c));
  ctx.fillStyle=grad;ctx.fillRect(334,569,130,12);
  label(311,582,18,'#94aabe','0');label(473,582,18,'#94aabe','100+');
  const [sx,sy]=[f.scaleX*view.z,f.scaleY*view.z];
  ctx.save();
  ctx.beginPath();ctx.rect(8,605,pane.width,pane.height);ctx.clip();
  const x0=8+pane.width/2-view.x*view.z, y0=605+pane.height/2-view.y*view.z;
  // Display the actual solver cells at the same magnification as the body.
  for(let x=Math.floor((8-x0)/sx);x<=(536-x0)/sx;x++) for(let y=Math.floor((605-y0)/sy);y<=(1049-y0)/sy;y++){
    const t=Math.min(3.99999,blue(x,y)/25), k=Math.floor(t);
    const rgb=[1,3,5].map(j=>Math.round((1-t+k)*parseInt(ramp[k].slice(j,j+2),16)+(t-k)*parseInt(ramp[k+1].slice(j,j+2),16)));
    ctx.fillStyle='rgb('+rgb.join(',')+')';
    ctx.fillRect(Math.floor(x0+x*sx),Math.floor(y0+y*sy),Math.ceil(sx)+1,Math.ceil(sy)+1);
  }
  for(const p of points){
    const x=x0+p.pos.x*view.z,y=y0+p.pos.y*view.z;
    ctx.beginPath();ctx.arc(x,y,5,0,2*Math.PI);
    ctx.strokeStyle='#081a37';ctx.lineWidth=4;ctx.stroke();
    ctx.strokeStyle='#eafcff';ctx.lineWidth=2;ctx.stroke();
  }
  ctx.restore();
  return {sign,tick,mean,png:c.toDataURL().split(',')[1]};
}
const out=process.argv[2];
if (!out) throw Error('Supply a directory for the three frame sequences.');
await mkdir(out,{recursive:true});
for (const sign of [1,0,-1]) {
  const w=await startChrome({scale:4,habitat:'tidelands',seed:1321,rules:184,controller:'adaptive'},{intervene:frame});
  const data=[];
  try {
    for (let tick=0;tick<240;tick+=2) {
      const {png,...sample}=await w.intervene({tick,sign});
      data.push(sample);
      await writeFile(out+'/'+(1-sign)+'-'+String(tick/2).padStart(3,'0')+'.png',Buffer.from(png,'base64'));
    }
    console.log(data.at(-1));
    await writeFile(out+'/'+(1-sign)+'.json',JSON.stringify(data));
  } finally {await w.dispose();}
}
