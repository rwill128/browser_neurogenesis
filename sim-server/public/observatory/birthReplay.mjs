import { replayAsset } from './replayAsset.mjs';
import {decodeBirthPlate} from './birthPlate.mjs';

const colors=['#ffc772','#63f2cf','#85bafe','#dda4ff'];
const pct=x=>(100*x).toFixed(1)+'%';
const before='The parent supplies its older offspring. A separate cell on that offspring sends energy to the parent’s sibling, #9037.';
const after='The older offspring now supplies both relatives. The two transfers use different cells. No washing occurs during this recording.';

export function birthReading(plate,tick){
  const f=plate.frames[tick-plate.first];
  if(!f||f.tick!==tick)throw Error('Outside the recording');
  const route=(g,id,label,other)=>({
    from:g.flow>0?plate.ids[1]:id,to:g.flow>0?id:plate.ids[1],
    amount:Math.abs(g.flow).toFixed(4),left:label,right:other,
    leftFill:g.fromFill,rightFill:g.toFill,
  });
  return {f,parent:route(f.parent,plate.ids[0],'Swimmer 1','Mouth 11'),
    downstream:route(f.downstream,plate.ids[2],'Chloroplast 5','Swimmer 1'),
    caption:tick<plate.birth?before:tick>plate.birth?after:
      'The parent gives '+plate.payment.grant+' energy to its newborn. Its mouth falls below the swimmer’s reserve level. The flow reverses.'};
}

// A fixed view of just this family. All marker positions come from the
// current frame, even when scrubbing backwards across admission.
function draw(canvas,plate,f){
  const c=canvas.getContext('2d');
  c.setTransform(2,0,0,2,0,0);
  c.fillStyle='#071421';c.fillRect(0,0,420,420);
  c.lineCap='round';c.lineJoin='round';
  const points=f.xy.map(([x,y],i)=>{
    const cell=plate.cells[i],body=plate.ids.indexOf(cell.body);
    return {x:210+(x-9594)*6.32,y:210+(y-9934)*6.32,r:6.32*cell.radius,body,color:colors[body]};
  });
  function circle(p,r,fill,stroke,width=1){
    c.beginPath();c.arc(p.x,p.y,r,0,Math.PI*2);
    if(fill){c.fillStyle=fill;c.fill()}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke()}
  }
  function line(a,b,color,width){
    c.strokeStyle=color;c.lineWidth=width;
    c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();
  }
  for(const p of points){
    const light=c.createRadialGradient(p.x,p.y,0,p.x,p.y,p.r*3.3);
    light.addColorStop(0,p.color+'42');light.addColorStop(1,p.color+'00');
    circle(p,p.r*3.3,light);
  }
  for(const [i,j] of f.links)line(points[i],points[j],points[i].color+'95',2.6);
  for(const p of points){
    circle(p,p.r,'#0b1927',p.color,1.6);
    circle(p,p.r-1.2,p.color+'70');
    circle({x:p.x-.2*p.r,y:p.y-.2*p.r},p.r*.43,p.color);
  }
  for(const g of [f.parent,f.downstream]){
    const a=points[g.a],b=points[g.b];
    for(const [p,fill] of [[a,g.fromFill],[b,g.toFill]]){
      circle(p,p.r,'#06101a','#fff',1.6);
      circle(p,(p.r-2)*Math.sqrt(fill),p.color);
    }
    const [src,dst]=g.flow>0?[a,b]:[b,a];
    c.save();c.translate((a.x+b.x)/2,(a.y+b.y)/2);
    c.rotate(Math.atan2(dst.y-src.y,dst.x-src.x));
    c.beginPath();c.moveTo(-4,-5);c.lineTo(2,0);c.lineTo(-4,5);
    c.strokeStyle='#04121f';c.lineWidth=7;c.stroke();
    c.strokeStyle='#fff';c.lineWidth=3.1;c.stroke();c.restore();
  }
  // Place each label clear of the entire measured contour of that animal.
  const maxY=i=>Math.max(...points.filter(p=>p.body===i).map(p=>p.y+p.r));
  const minY=i=>Math.min(...points.filter(p=>p.body===i).map(p=>p.y-p.r));
  const tags=[[335,maxY(0)+24,'Parent'],[203,maxY(1)+33,'Offspring'],
    [68,Math.min(minY(1),minY(2))-24,'Sibling'],[312,33,'Newborn']];
  c.textAlign='center';c.textBaseline='middle';c.font='600 14px system-ui';
  for(const [i,[x,y,tag]] of tags.slice(0,f.energy.length).entries()){
    const text=tag+' #'+plate.ids[i];
    const w=c.measureText(text).width+16;
    c.fillStyle='#091421eb';c.beginPath();c.roundRect(x-w/2,y-14,w,28,8);c.fill();
    c.fillStyle=colors[i];c.fillText(text,x,y);
  }
}

function bind(dialog,plate){
  const get=s=>dialog.querySelector(s), slider=get('input'), play=get('[data-play]');
  const canvas=get('canvas'),output=get('output'),caption=get('[data-caption]');
  const result=get('[data-result]'),compare=get('[data-arms]');
  const jumps=[...dialog.querySelectorAll('[data-jump]')];
  const times={prior:plate.birth-1,birth:plate.birth,last:plate.last};
  const number=t=>t.toLocaleString('en-US');
  const route=(selector,color)=>{
    const el=get(selector),title=el.querySelector('strong'),value=el.querySelector('span');
    const bars=el.querySelector('div'),labels=el.querySelector('small');
    const pair=(parent,tag)=>[colors[1],color].map(tone=>{
      const child=document.createElement(tag);child.style.color=tone;parent.append(child);return child;
    });
    const fills=pair(bars,'i'),tissue=pair(labels,'span');
    return r=>{
      // Hold tissue and ID columns still when the arrow changes direction.
      title.textContent=r.from===plate.ids[1]?'#'+r.from+' → #'+r.to:'#'+r.to+' ← #'+r.from;
      value.textContent=r.amount+' energy';
      fills[0].style.setProperty('--fill',pct(r.leftFill));
      fills[1].style.setProperty('--fill',pct(r.rightFill));
      tissue[0].textContent=r.left+' · '+pct(r.leftFill);
      tissue[1].textContent=r.right+' · '+pct(r.rightFill);
    };
  };
  const parent=route('[data-parent]',colors[0]),down=route('[data-downstream]',colors[2]);
  let timer,restart;
  function stop(){
    clearTimeout(timer);timer=undefined;restart=false;play.textContent='Play';
  }
  function show(t){
    const r=birthReading(plate,t);
    slider.value=t;output.textContent='Tick '+number(t);
    draw(canvas,plate,r.f);parent(r.parent);down(r.downstream);
    caption.textContent=r.caption;
    canvas.setAttribute('aria-label',r.f.energy.length+' animals. '+r.caption);
    for(const b of jumps)b.setAttribute('aria-pressed',times[b.dataset.jump]===t);
  }
  function pay(key){
    const a=plate.payment.arms[key];
    for(const b of compare.children)b.setAttribute('aria-pressed',key===b.dataset.arm);
    result.textContent='At tick '+number(plate.birth)+', the mouth is '+pct(a.toFill)+' full and the swimmer is '+
      pct(a.fromFill)+' full. The '+(a.flow>0?'mouth':'swimmer')+' receives '+Math.abs(a.flow).toFixed(4)+' energy.';
  }
  for(const key of ['late','lateGrant','half','lateOverhead','actual']){
    const b=document.createElement('button');
    b.type='button';b.dataset.arm=key;b.textContent=plate.payment.arms[key].paid.toFixed(2);
    b.onclick=()=>pay(key);compare.append(b);
  }
  slider.min=plate.first;slider.max=plate.last;
  slider.oninput=()=>{stop();show(+slider.value)};
  for(const b of jumps)b.onclick=()=>{stop();show(times[b.dataset.jump])};
  play.onclick=()=>{
    if(timer!==undefined)return stop();
    if(restart||+slider.value===plate.last)show(plate.first);
    restart=false;play.textContent='Pause';
    function next(){
      if(!dialog.open)return stop();
      show(+slider.value+1);
      if(+slider.value===plate.last)return stop();
      // Give the birth caption time to be read without skipping a tick.
      timer=setTimeout(next,+slider.value===plate.birth?2700:90);
    }
    timer=setTimeout(next,90);
  };
  dialog.addEventListener('close',stop);
  return ()=>{
    stop();restart=true;play.textContent='Replay';
    get('details').open=false;pay('actual');show(plate.birth);
  };
}

let reset,request;
export async function showBirth(dialog){
  const message=dialog.querySelector('[data-message]'), study=dialog.querySelector('[data-study]');
  const token=request={};
  try{
    if(!reset){
      const response=await fetch(replayAsset('birthPlate.json'));
      if(!response.ok)throw Error('Missing recording');
      const plate=decodeBirthPlate(await response.json());
      if(!dialog.open||token!==request)return;
      reset=bind(dialog,plate);
    }
    reset();message.hidden=true;study.hidden=false;
  }catch{
    if(token===request)message.textContent='Could not load the birth recording. Close and reopen it to retry.';
  }
}
