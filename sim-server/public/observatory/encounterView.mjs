import { NodeType as N } from '../full-sim/js/classes/constants.js';
import { CHANGE_RULES } from '../full-sim/js/classes/traceAdaptation.mjs';
import { KEEP_TICKS, WATCH_TICKS } from './encounters.mjs';
import { foodDetail } from './foodHistory.mjs';
import { icon } from './icons.mjs';
import { nodeNames,tissueColor } from './tissues.mjs';

const fmt=n=>n.toLocaleString('en-US');
const index=(n,size)=>Number.isSafeInteger(n) && n>=0 && n<size;
const bounded=(a,n)=>Array.isArray(a) && a.length<=n;
const sequence=(a,n)=>bounded(a,n) && a.every((v,i)=>Number.isSafeInteger(v) && v>0 && v<=n && (!i || v>a[i-1]));
const rolesOK=s=>bounded(s?.roles,256) && s.roles.length && s.roles.every(r=>index(r,nodeNames.length)) &&
  bounded(s.links,4096) && s.links.length%2===0 && s.links.every(j=>index(j,s.roles.length));
const diskOK=(v,i)=>Number.isSafeInteger(v) && (i%3===2 ? v>=0 && v<1e6 : Math.abs(v)<1e9);
const kGold='#ffd27e', kMint='#69efc0', kBlue='#83d9ff';

// Recorded inspector data may be incomplete, older, or supplied by a file.
// Never resolve a historical cell number against today's anatomy.
export function validEncounter(e,id,tick) {
  if (!e || !index(id,Number.MAX_SAFE_INTEGER) || e.id!==id || ![tick,e.start,e.end].every(Number.isSafeInteger) ||
      e.start<1 || e.end<e.start || e.end>tick || tick-e.end>=KEEP_TICKS || typeof e.remains!=='boolean' ||
      !['ate','taken','gone','elapsed'].includes(e.reason)) return false;
  const n=e.end-e.start+1;
  if (n>WATCH_TICKS || !bounded(e.shapes,32) || !e.shapes.every(rolesOK) ||
      !bounded(e.frames, WATCH_TICKS+1) || e.frames.length<2 || e.frames[0]?.at!==0 ||
      !sequence(e.views,n) || !sequence(e.pushes,n)) return false;
  let best=Infinity,at=-1,contact;
  for (const f of e.frames) {
    if (!f || !index(f.at,n+1) || f.at<=at || !index(f.mesh,e.shapes.length)) return false;
    const s=e.shapes[f.mesh];
    if (!index(f.near,s.roles.length) || s.roles[f.near]!==N.EATER ||
        !(f.mouth===-1 || (index(f.mouth,s.roles.length) && s.roles[f.mouth]===N.EATER)) ||
        !(f.eye===-1 || (index(f.eye,s.roles.length) && s.roles[f.eye]===N.EYE)) ||
        !Number.isFinite(f.gap) || !bounded(f.food,3) || f.food.length!==3 || !f.food.every(diskOK) ||
        !bounded(f.cells,768) || f.cells.length!==3*s.roles.length || !f.cells.every(diskOK)) return false;
    const d=f.near*3, [x,y,r]=f.food;
    if (Math.abs(Math.hypot(f.cells[d]-x,f.cells[d+1]-y)-f.cells[d+2]-r-1000*f.gap)>2.5) return false;
    if (f.at===e.contact) contact=f;
    best=Math.min(best,f.gap);
    at=f.at;
  }
  const first=e.frames[0],last=e.frames.at(-1);
  if (!(first.gap>0) || first.eye<0 || first.near!==first.mouth || e.views[0]!==1 ||
      e.frames.find(f=>f.at===e.closest)?.gap!==best) return false;
  const mouth=(f,i)=>index(i,f.cells.length/3) && e.shapes[f.mesh].roles[i]===N.EATER &&
    Math.hypot(f.cells[3*i]-f.food[0],f.cells[3*i+1]-f.food[1])<=f.cells[3*i+2]+f.food[2]+2.5;
  if (e.contact!==undefined && (!contact || !mouth(contact,e.touchedBy))) return false;
  if (e.contact===undefined && (e.touchedBy!==undefined || best< -1e-8)) return false;
  if (e.reason!=='ate' && (e.amount!==undefined || e.paidTo!==undefined)) return false;
  if (e.reason!=='taken' && e.other!==undefined) return false;
  if (e.reason==='ate') return !!contact && last.at===n && mouth(last,e.paidTo) &&
    Number.isFinite(e.amount) && e.amount>0;
  if (e.reason==='taken') return index(e.other,Number.MAX_SAFE_INTEGER) && e.other!==id;
  return e.reason==='gone' || n===WATCH_TICKS && last.at===n;
}

function observed(w,b) {
  if (!b || !(w.rules>=CHANGE_RULES) || !w.living.has(b.id)) return;
  const e=(w.buffers ? w.selectedId===b.id && w.foodHistory : foodDetail(w,b))?.encounter;
  if (validEncounter(e,b.id,w.tick)) return e;
}
const result=e=>e.reason==='ate' ? '+'+(e.amount<.005?'&lt;0.01':e.amount.toFixed(2))+' energy' :
  e.reason==='taken' ? 'Taken by #'+e.other : e.contact ? 'Touch only' : e.reason==='gone' ? 'Expired' : 'No contact';

export function encounterButton(w,body) {
  const e=observed(w,body);
  return e ? `<button id="watchGrain" type="button" aria-haspopup="dialog">${icon('play')}Particle replay<b>${result(e)}</b></button>` : '';
}

function description(e) {
  const first=e.frames[0].mouth+1;
  const end=e.reason==='ate' ? 'Mouth '+(e.paidTo+1)+' took the first payment at tick '+fmt(e.end)+'.' :
    e.reason==='taken' ? 'Organism #'+e.other+' finished the particle at tick '+fmt(e.end)+'.' :
    e.reason==='gone' ? 'The particle expired at tick '+fmt(e.end)+'.' :
    'No energy came from this particle in '+WATCH_TICKS+' ticks.';
  const touch=e.contact && (e.reason!=='ate' || e.contact<e.end-e.start+1)
    ? ' Mouth '+(e.touchedBy+1)+' touched it at tick '+fmt(e.start+e.contact-1)+' without an immediate payment.' : '';
  return 'Mouth '+first+' was closest at first sight.'+touch+' '+end;
}

const dot=(x,y,r,fill,stroke='none',width=1)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
const segment=(a,b,color,width,other='')=>`<path d="M${a[0]} ${a[1]}L${b[0]} ${b[1]}" fill="none" stroke="${color}" stroke-width="${width}" ${other}/>`;
const disk=(f,i)=>f.cells.slice(i*3,i*3+3);
const when=(e,f)=>e.start+Math.max(0,f.at-1);
const gapLabel=g=>g<=0?'Touch':g<.005?'&lt;0.01':g.toFixed(2);

// One label, placed on the side with the most open space. The number is
// the cell's position at that pose, even if another cell has since grown.
function mouthTag(pts,index,food,paid) {
  const [x,y,r]=pts[index], width=87;
  const candidates=[];
  for (const dx of [-1,1]) for (const dy of [-1,1]) {
    const a=Math.max(4,Math.min(596-width,x+dx*(r+19)-(dx<0?width:0)));
    const b=Math.max(5,Math.min(263,y+dy*(r+21)-12));
    const score=[...pts,food].reduce((q,[u,v,s])=>q+Math.max(0,22+s-
      Math.hypot(Math.max(0,a-u,u-a-width),Math.max(0,b-v,v-b-24))),0);
    candidates.push({a,b,score});
  }
  const {a,b}=candidates.sort((a,b)=>a.score-b.score)[0], color=paid?'#fff':kGold;
  return segment([x,y],[a+width/2,b+12],color,1.2)+
    `<rect x="${a}" y="${b}" width="${width}" height="24" rx="5" fill="#0a1a29" stroke="${color}" stroke-opacity=".6"/>
    <text x="${a+width/2}" y="${b+16.5}" text-anchor="middle" font-size="14" fill="${color}">Mouth ${index+1}</text>`;
}

// One fixed camera. Frames are actual feeding poses, never interpolated.
// A background ruler and the two trails share the same world scale.
function camera(e) {
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for (const frame of e.frames) for (const a of [frame.cells,frame.food]) {
    for (let i=0;i<a.length;i+=3) {
      const x=a[i], y=a[i+1], r=a[i+2];
      left=Math.min(left,x-r); right=Math.max(right,x+r);
      top=Math.min(top,y-r); bottom=Math.max(bottom,y+r);
    }
  }
  const k=Math.min(544/Math.max(10000,right-left),262/Math.max(10000,bottom-top));
  return {map:([x,y,r])=>[300+(x-(left+right)/2)*k,155+(y-(top+bottom)/2)*k,r*k],unit:k*1000};
}

export function drawEncounter(e,i) {
  const f=e.frames[i], s=e.shapes[f.mesh], {map,unit}=camera(e);
  const pts=s.roles.map((_,j)=>map(disk(f,j))), food=map(f.food);
  const scale=[.1,.5,1,2,5,10,20,50,100,250,500,1000].filter(n=>n*unit<=64).at(-1)??.1;
  let svg=`<g class="grain-ruler"><path d="M17 287v6h${unit*scale}v-6" stroke="#789daf" fill="none"/><text x="${26+unit*scale}" y="296" fill="#aac1d2" font-size="12">${scale} units</text></g>`;
  const path=(points,color)=>`<polyline stroke="${color}" points="${points.map(p=>p[0]+','+p[1]).join(' ')}" fill="none" stroke-width="2" stroke-linecap="round" opacity=".83"/>`;
  const prior=e.frames.slice(0,i+1);
  for(const [sites,c] of [[prior.map(t=>map(t.food)),kMint],[prior.filter(t=>t.mouth>=0).map(t=>map(disk(t,t.mouth))),kGold]]) {
    if(sites.length>1) svg+=path(sites,c)+dot(...sites[0].slice(0,2),3,'#0d222b',c,1.5);
  }
  for(let j=0;j<s.links.length;j+=2) {
    const a=pts[s.links[j]],b=pts[s.links[j+1]];
    svg+=segment(a,b,'#355160',Math.max(1.7,Math.min(a[2],b[2])*.7))+segment(a,b,'#94b6be',1.2);
  }
  // Only show a sight line at the sampled first sight. Other eyes can
  // subsequently supply the same image, including after the first eye dies.
  if (f.at===0) svg+=segment(pts[f.eye],food,kBlue,1.25,'stroke-dasharray="3 5"');
  for(const [j,role] of s.roles.entries()) {
    const [x,y,r]=pts[j], c=tissueColor(role), size=Math.max(1.5,r);
    svg+=`<g><title>${nodeNames[role]} · ${j+1}</title>`+dot(x,y,size+3,c+'16')+
      dot(x,y,size,'#122330',c,1.5)+dot(x,y,size*.79,c+'4d');
    if (role===N.EATER) svg+=dot(x,y,size*.56,'#081320',kGold,1.5);
    else if(role===N.EYE) svg+=dot(x,y,size*.54,'#04131e')+dot(x-size*.19,y-size*.19,size*.16,'#d3fcff');
    else svg+=dot(x-.21*size,y-.23*size,size*.32,c+'c5');
    svg+='</g>';
  }
  if(f.mouth>=0) {
    const [x,y,r]=pts[f.mouth];
    svg+=dot(x,y,r+4,'none',kGold,1.4);
  }
  const [u,v,r]=food;
  svg+=dot(u,v,r+9,'#5bffb918')+dot(u,v,r+4,'none',kMint,1.7)+dot(u,v,Math.max(1.8,r),kMint,'#ddffec',1);
  if(i===e.frames.length-1 && e.reason==='ate') {
    const [x,y,r]=pts[e.paidTo];
    svg+=dot(x,y,r+9,'none','#ffffffab',1.6);
    svg+=mouthTag(pts,e.paidTo,food,true);
  } else if (!i) {
    svg+=mouthTag(pts,f.mouth,food,false);
  } else if(f.at===e.contact) {
    svg+=mouthTag(pts,e.touchedBy,food,true);
  }
  return svg;
}

// Filled marks show when any eye saw the same particle and when at least
// one jet or swimmer sampled a new nonzero command. Held strokes are absent.
function strip(e,name,list,color) {
  const n=e.end-e.start+1;
  return `<div class="grain-strip"><span>${name}</span><svg viewBox="0 0 ${n} 1" preserveAspectRatio="none" aria-hidden="true">
    <path d="${list.map(i=>'M'+(i-1)+' .5h1').join('')}" stroke="${color}" stroke-width="1"/>
    <rect data-now x="0" width="${n/160}" height="1" fill="white"/>
  </svg><b>${list.length}</b></div>`;
}

export function encounterMarkup(e) {
  const frames=e.frames, last=frames.length-1, nearest=frames.findIndex(f=>f.at===e.closest);
  const stops=new Map([[0,'First sight'],[last,e.reason==='ate'?'Meal':'Last pose']]);
  if (nearest>0 && nearest<last) stops.set(nearest,'Closest');
  if (e.contact && e.contact!==e.closest && e.contact!==frames[last].at)
    stops.set(frames.findIndex(f=>f.at===e.contact),'Touch');
  const jump=(i,label)=>`<button type="button" data-grain-frame="${i}">${label}<b>t${fmt(when(e,frames[i]))}</b></button>`;
  return `<header><div><small>PARTICLE REPLAY &nbsp; / &nbsp; #${e.id}</small>
      <h2 id="grainTitle">${e.remains?'Drifting remains':'Drifting plankton'}</h2></div><strong>${result(e)}</strong></header>
    <div class="grain-scene">
      <div><span id="grainPhase"></span><span>Nearest gap &nbsp;<b id="grainGap"></b></span></div>
      <svg id="grainPose" viewBox="0 0 600 310" role="img" aria-label="Organism and food particle at the selected observation"></svg>
      <footer><span>Opening mouth</span><span>Particle</span><span>First sight line</span></footer>
    </div>
    <div class="grain-controls">
      <button type="button" id="grainPlay"></button>
      <input type="range" id="grainSeek" min="0" max="${last}" step="1" value="0" aria-label="Recorded pose">
      <output id="grainTime" for="grainSeek"></output>
    </div>
    <div class="grain-jump">${[...stops].sort(([a],[b])=>a-b).map(([i,label])=>jump(i,label)).join('')}</div>
    <div class="grain-signals">${strip(e,'In sight',e.views,kBlue)}${strip(e,'Fresh push',e.pushes,kGold)}</div>
    <p>${description(e)}</p>
    <small>Bars count every tick with a sighting or a new push command. Poses sample the body before uptake. The current can move both the animal and its food.</small>`;
}

export function openEncounter(world,b) {
  const e=observed(world,b);
  if (!e) return false;
  const dialog=document.getElementById('grainReplay'), stage=document.getElementById('grainStage');
  if (dialog.open) return false;
  stage.innerHTML=encounterMarkup(e);
  const part=id=>stage.querySelector('#grain'+id), seek=part('Seek'), play=part('Play');
  const last=e.frames.length-1;
  let i=0,timer;
  function show(at) {
    i=at;
    const f=e.frames[i], title=i===0?'First sight':e.reason==='ate' && i===last?'First payment':
      f.at===e.contact?'Contact':e.views.includes(f.at)?'In sight':'No sighting';
    seek.value=i;
    seek.setAttribute('aria-valuetext',title+', tick '+when(e,f));
    part('Pose').innerHTML=drawEncounter(e,i);
    part('Time').textContent='t'+fmt(when(e,f));
    part('Phase').textContent=title;
    part('Gap').innerHTML=gapLabel(f.gap);
    for (const m of stage.querySelectorAll('[data-now]')) m.setAttribute('x',Math.max(0,f.at-.65));
    for (const button of stage.querySelectorAll('[data-grain-frame]'))
      button.setAttribute('aria-pressed',Number(button.dataset.grainFrame)===i);
  }
  function stop() {
    clearTimeout(timer);
    timer=undefined;
    play.innerHTML=icon(i===last?'restart':'play')+(i===last?'Replay':'Play');
  }
  function advance(){
    if (i>=last || !dialog.open) return stop();
    play.innerHTML=icon('pause')+'Pause';
    timer=setTimeout(()=>{
      show(i+1);
      advance();
    },Math.max(95,Math.min(1150,(e.frames[i+1].at-e.frames[i].at)*45)));
  }
  play.onclick=()=>{
    if (timer!==undefined) return stop();
    if(i===last) show(0);
    advance();
  };
  seek.oninput=()=>{show(Number(seek.value));stop();};
  for(const btn of stage.querySelectorAll('[data-grain-frame]')) btn.onclick=()=>{show(Number(btn.dataset.grainFrame));stop();};
  dialog.addEventListener('close',()=>{stop();stage.replaceChildren();},{once:true});
  show(0);
  stop();
  dialog.showModal();
  dialog.scrollTop=0;
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches) advance();
  return true;
}
