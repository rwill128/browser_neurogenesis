import data from './thornReplayData.mjs';
const {arms,from,to,sites,edges,thorn,jet,clasp,factor}=data;
const at=(i,t)=>arms[i].poses[t-from];
const tick=t=>t.toLocaleString('en-US');
const initialCoat=arms[0].hits[12410].before;
const color=['#ffa276','#6ee8d6'];
const fixed=n=>+n.toFixed(4);
const line=(x,y,u,v,w,c)=>`<line x1="${x}" y1="${y}" x2="${u}" y2="${v}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
const ring=(x,y,r,c,w)=>`<circle cx="${x}" cy="${y}" r="${fixed(r)}" fill="none" stroke="${c}" stroke-width="${w}"/>`;
function paint(id){
  const gradients=color.map((c,i)=>`<radialGradient id="${id}-${i}" cx=".33" cy=".28" r=".8">
    <stop stop-color="${c}"/><stop offset=".5" stop-color="${i?'#209d99':'#d45a3d'}"/>
    <stop offset="1" stop-color="${i?'#114957':'#762e36'}"/></radialGradient>`);
  return `<defs>${gradients.join('')}
    <radialGradient id="${id}-glow"><stop stop-color="#fff8a3" stop-opacity=".85"/><stop offset="1" stop-color="#ffbd44" stop-opacity="0"/></radialGradient>
    </defs>`;
}

function geometry(i,t,zoom){
  const frame=at(i,t),id='tr'+i,hit=arms[i].hits[t];
  const x=k=>frame.points[k*2]/factor,y=k=>frame.points[k*2+1]/factor;
  const live=k=>frame.points[k*2]!==null;
  // The two panes use one camera, following the original jet in both.
  const ref=at(0,t).points,s=zoom ? .34 : 1;
  const left=fixed(ref[jet*2]/factor-(zoom?9.6:16));
  const top=zoom?fixed(ref[jet*2+1]/factor-4.7):-23;
  const marks=[],tags=[];
  for(const [a,b] of edges){
    if(!live(a)||!live(b))continue;
    const c=color[sites[a].owner];
    marks.push(line(x(a),y(a),x(b),y(b),.67,c+'3b'),line(x(a),y(a),x(b),y(b),.26,c+'ce'));
  }
  for(const [k,tx,ty] of frame.tips)
    marks.push(line(x(k),y(k),tx/factor,ty/factor,sites[k].tip*2,color[sites[k].owner]));
  for(let k=0;k<sites.length;k++){
    if(!live(k))continue;
    const {owner,r}=sites[k],focus=k===jet||k===thorn;
    // The jet's outer disk is anatomical. The inner disk area gives its
    // share of 100 energy units, with no change in the radius or pose.
    const fill=k===jet?Math.sqrt(frame.energy/100):1;
    if(k===jet)marks.push(`<circle cx="${x(k)}" cy="${y(k)}" r="${r}" fill="#091623"/>`);
    marks.push(`<circle cx="${x(k)}" cy="${y(k)}" r="${fixed(r*fill)}" fill="url(#${id}-${owner})"/>`,ring(x(k),y(k),r,color[owner],.14));
    if(focus)marks.push(ring(x(k),y(k),r+.4,k===jet?(hit?.loss?'#ff805f':'#adfff4'):'#ffe1c1',.15));
  }
  if(frame.grip){
    const [a,b]=clasp;
    marks.push(line(x(a),y(a),x(b),y(b),.26,'#fffacb'));
    for(const k of clasp)marks.push(ring(x(k),y(k),sites[k].r+.1,'#fffacb',.17));
  }
  function tag(label,k,c){
    const cy=fixed(100*(y(k)-top)/(38*s)),w=fixed(100*(x(k)-sites[k].r-left-.5)/(50*s)-3);
    tags.push(`<span style="top:${cy}%;width:${w}%;color:${c}">${label}</span>`);
  }
  tag('Jet',jet,'#adfff4');
  if(live(thorn))tag('Thorn',thorn,'#ffe1c1');
  if(frame.grip&&!zoom)tag('Grip',clasp[0],'#fffacb');
  if(hit){
    const [a,b]=hit.contact.map(n=>n/factor);
    marks.push(`<circle cx="${a}" cy="${b}" r="${2.1*s}" fill="url(#${id}-glow)"/>`,
      `<circle cx="${a}" cy="${b}" r="${.46*s}" fill="#fffceb"/>`);
  }
  return `<svg aria-hidden="true" viewBox="${left} ${top} ${50*s} ${38*s}">${paint(id)}${marks.join('')}</svg>${tags.join('')}`;
}

function history(arm){
  const last=arm.poses.length-1;
  let d='M0 '+fixed(100-arm.poses[0].energy);
  for(let j=1;j<=last;j++)d+='H'+fixed(100*j/last)+'V'+fixed(100-arm.poses[j].energy);
  return `<svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="${d}" fill="none" stroke="${color[1]}" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`;
}

export function describe(i,t){
  const hit=arms[i].hits[t],pose=at(i,t);
  if(hit)return {
    label:hit.loss?'Jet punctured':'Coating held',
    detail:`${hit.before.toFixed(3)} → ${hit.after.toFixed(3)}`,
    loss:hit.loss,
  };
  return {label:pose.grip?'Gripping':'No pair grip',detail:'No strike',loss:0};
}

export function caption(t){
  if(t<12366)return 'At the start, the child has yet to grip its parent.';
  if(t<12409)return 'The child grips its parent with a chloroplast. Its jet sits near the parent’s thorn.';
  if(t===12409)return 'Without the grip the thorn hits one tick sooner, leaving just 0.046 coating on the jet.';
  if(t<12447)return 'The first hit leaves 0.129 coating with the grip and only 0.046 without it.';
  if(t===12447)return 'The second hit leaves just 0.015 coating in the original. Without the grip the thorn breaks through and drains 94.6 energy from the jet.';
  if(t===12448||t===12486){
    const i=Number(t===12448),activity=Math.round(100*at(i,t).activity);
    return `One tick after the wound ${i?'without the grip':'in the original'}, the jet’s available power fell to ${activity}%. The recording does not measure thrust.`;
  }
  if(t<12485)return 'The jet lost energy without the grip. In the original it has yet to be punctured.';
  if(t<12500)return 'The third hit drains 94.6 energy in the original, 38 ticks after the wound in the other replay.';
  return 'The thorn expired at tick 12,500 in both replays. The jet remains connected to the child.';
}

export function thornScene(dialog){
  const get=s=>dialog.querySelector(s),range=get('#thornFrame'),play=get('[data-play]'),zoom=get('[data-zoom]');
  const jumps=dialog.querySelectorAll('[data-tick]'),views=dialog.querySelectorAll('[data-view]');
  views.forEach((v,i)=>{
    v.innerHTML=`<div class="tr-body"></div><div class="tr-record"><b></b><span></span></div>
      <div class="tr-coat" aria-hidden="true"></div>
      <div class="tr-energy"><span>Jet energy</span><strong></strong></div>
      <div class="tr-line">${history(arms[i])}<i></i></div>`;
  });
  range.min=from;
  range.max=to;
  let timer,t,close;
  function pause(){
    clearInterval(timer);
    timer=undefined;
    play.textContent='Play';
  }
  function draw(next){
    t=Math.max(from,Math.min(to,next));
    range.value=t;
    range.setAttribute('aria-valuetext','Tick '+tick(t));
    get('[data-clock]').textContent='Tick '+tick(t);
    get('[data-prev]').disabled=t===from;
    get('[data-next]').disabled=t===to;
    zoom.setAttribute('aria-pressed',close);
    jumps.forEach(b=>b.setAttribute('aria-pressed',Number(b.dataset.tick)===t));
    views.forEach((v,i)=>{
      const {label,detail,loss}=describe(i,t);
      const hit=arms[i].hits[t];
      v.querySelector('.tr-body').innerHTML=geometry(i,t,close);
      v.querySelector('.tr-record b').textContent=label;
      v.querySelector('.tr-record span').textContent=hit?'Coat '+detail:detail;
      v.querySelector('.tr-record').classList.toggle('tr-wound',loss>0);
      const bar=v.querySelector('.tr-coat');
      bar.style.setProperty('--before',(hit?100*hit.before/initialCoat:0)+'%');
      bar.style.setProperty('--after',(hit?100*hit.after/initialCoat:0)+'%');
      v.querySelector('strong').textContent=at(i,t).energy.toFixed(1);
      v.querySelector('i').style.setProperty('--at',(100-at(i,t).energy)+'%');
      v.querySelector('i').style.left=(100*(t-from)/(to-from))+'%';
    });
    const text=caption(t),p=get('[data-caption]');
    if(text!==p.textContent)p.textContent=text;
  }
  function seek(next){pause();draw(next)}
  range.oninput=()=>seek(Number(range.value));
  get('[data-prev]').onclick=()=>seek(t-1);
  get('[data-next]').onclick=()=>seek(t+1);
  jumps.forEach(b=>b.onclick=()=>{
    if(b.dataset.tick==='12366')close=false;
    seek(Number(b.dataset.tick));
  });
  zoom.onclick=()=>{close=!close;draw(t)};
  play.onclick=()=>{
    if(timer!==undefined)return pause();
    if(t===to)draw(from);
    play.textContent='Pause';
    timer=setInterval(()=>{
      if(!dialog.open)return pause();
      draw(t+1);
      if(t===to)pause();
    },95);
  };
  return {pause,reset(){
    get('details').open=false;
    close=matchMedia('(max-width: 550px)').matches;
    seek(12447);
    get('[data-pair]').hidden=false;
  }};
}
