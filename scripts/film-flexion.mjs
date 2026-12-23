// Render physical poses from three independent water solves in the same
// fixed coordinate frame. The background is a stationary reference grid.
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createBasin} from '../sim-server/public/observatory/world.mjs';
import {decodeBody} from '../sim-server/public/observatory/specimens.mjs';
import {FluidField} from '../sim-server/public/full-sim/js/classes/FluidField.js';
import {assay} from './flexion-assay.mjs';
import {startChrome} from './webgpu-world.mjs';

async function render(w,{init,frames}) {
  if(init) {
    const {makeRenderer}=await import('./observatory/renderer.mjs');
    const {decodeBody}=await import('./observatory/specimens.mjs');
    const surface=document.createElement('canvas'),sheet=document.createElement('canvas');
    surface.width=920;surface.height=218;sheet.width=1280;sheet.height=896;
    const renderer=makeRenderer(surface);
    const body=decodeBody(Uint8Array.from(atob(init.data),c=>c.charCodeAt(0)),w.state,w.rules);
    const scene=Object.assign(Object.create(w),{population:[body],rocks:[],ripples:[],drift:{motes:[],particles:[]}});
    const ctx=sheet.getContext('2d');
    w.film={surface,sheet,ctx,renderer,body,scene,id:init.id,gen:init.gen,span:init.span};
    return;
  }
  const {surface,sheet,ctx,renderer,body,scene,id,gen,span}=w.film;
  const text=(x,y,s,words,color='#eaf3ff',weight=500)=>{
    ctx.font=weight+' '+s+'px system-ui';ctx.fillStyle=color;ctx.fillText(words,x,y);
  };
  const fill=(x,y,width,height,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,width,height)};
  const origin=764, scale=410;
  const labels=['Inherited timing','In unison','Reversed offset'];
  const colors=['#76ecd1','#bac9de','#ffbe7f'];
  const out=[];
  for(const frame of frames) {
    fill(0,0,sheet.width,sheet.height,'#08121f');
    text(32,43,26,'Spinal muscles in still water','#f2f8ff',700);
    text(32,77,19,'Organism #'+id+'   /   Generation '+gen+'   /   Jets and swimmer cells off','#a7bece');
    text(1119,54,28,frame.time.toFixed(2)+' s','#d1edfa',600);
    for (let i=0;i<3;i++) {
      const {positions,movement}=frame.lanes[i], y=108+i*232, color=colors[i];
      const view={x:w.width*.5,y:w.height*.5,w:surface.width,h:surface.height,z:scale/span};
      for (const [n,p] of body.massPoints.entries()) {
        p.pos.x=view.x+(origin-324-surface.width/2)/view.z+positions[n*2];
        p.pos.y=view.y+positions[n*2+1];
        p.prevPos.x=p.pos.x;p.prevPos.y=p.pos.y;
      }
      renderer.draw(scene,view,0);
      ctx.drawImage(surface,324,y);
      for(let k=-4;k<=4;k++) {
        const x=Math.round(origin+k*scale/4);
        fill(x,y,1,218,k===0?'#f6fbff8c':'#b2dbed28');
      }
      fill(28,y,292,218,'#101f30');
      fill(28,y,4,218,color);
      text(52,y+60,23,labels[i],color,650);
      const label=(movement>.0005?'+':movement<-.0005?'−':'')+Math.abs(movement).toFixed(3);
      text(51,y+119,39,label,'#f2f7ff',600);
      text(53,y+153,17,'body lengths','#b5c9d9');
      const at=origin+movement*scale;
      fill(Math.min(origin,at),y+198,Math.abs(origin-at),3,color);
      ctx.beginPath();ctx.arc(at,y+199,6,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();
    }
    text(30,861,18,'The dot follows the center of mass along the starting axis. Each grid interval is a quarter body length.','#b4c9dc');
    out.push(sheet.toDataURL('image/png').split(',')[1]);
  }
  return out;
}

const [dir,id,file]=process.argv.slice(2);
const {opts}=JSON.parse(await readFile(join(dir,'census.json'),'utf8'));
const bytes=new Uint8Array(await readFile(join(dir,id+'.body')));
const w=await createBasin({...opts,gpu:false});
const frames=[],init={id,data:Buffer.from(bytes).toString('base64')};
try {
  const {diffusion,viscosity,dt,scaleX,scaleY}=w.fluid;
  for (const control of ['live','sync','reverse']) {
    const b=decodeBody(bytes,w.state,w.rules);
    init.gen=b.generation;
    const axis=b.blueprintPoints.filter(p=>p.segmentSite && !(p.segmentSite&7)).sort((a,b)=>a.segmentSite-b.segmentSite);
    const point=q=>b.massPoints.find(p=>p.policyOrigin===q.policyLocus).pos;
    const a=point(axis[0]),z=point(axis.at(-1));
    const span=init.span=Math.hypot(a.x-z.x,a.y-z.y);
    const cos=(a.x-z.x)/span,sin=(a.y-z.y)/span;
    let x,y;
    const field=new FluidField(64,diffusion,viscosity,dt,scaleX,scaleY);
    const result=assay(b,{control,field,sample(t,body){
      if (t<179 || (t-179)%3) return;
      const index=(t-179)/3;
      const frame=frames[index]??={time:index/20,lanes:[]};
      let cx=0,cy=0,m=0;
      for(const p of body.massPoints){cx+=p.pos.x*p.mass;cy+=p.pos.y*p.mass;m+=p.mass}
      cx/=m;cy/=m;
      x??=cx;y??=cy;
      const positions=body.massPoints.flatMap(p=>[(p.pos.x-x)*cos+(p.pos.y-y)*sin,(p.pos.y-y)*cos-(p.pos.x-x)*sin]);
      frame.lanes.push({positions,movement:((cx-x)*cos+(cy-y)*sin)/span});
    }});
    console.log(control,result.forward);
  }
} finally {w.dispose()}
const gpu=await startChrome(opts,{intervene:render});
try {
  await gpu.intervene({init});
  const proc=spawn(process.env.FFMPEG??'ffmpeg',['-loglevel','error','-y','-f','image2pipe','-framerate','20','-i','-','-an',
    '-vcodec','libx264','-pix_fmt','yuv420p','-crf','16','-movflags','+faststart',file],{stdio:['pipe','ignore','inherit']});
  const exit=once(proc,'close');
  try {
    for(let i=0;i<frames.length;i+=4) {
      const batch=await gpu.intervene({frames:frames.slice(i,i+4)});
      for(const image of batch){
        const png=Buffer.from(image,'base64');
        if(i===frames.length-1)await writeFile(file+'.png',png);
        if (!proc.stdin.write(png)) await once(proc.stdin,'drain');
      }
    }
  } finally {proc.stdin.end()}
  if ((await exit)[0]!==0) throw Error('Encoding failed');
} finally {await gpu.dispose()}
