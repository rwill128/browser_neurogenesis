import { NECTAR_RULES } from '../full-sim/js/engine/nectar.mjs';
import { usesRhythm } from './adaptiveView.mjs';
import { ATE, SAMPLED, SIGNAL, OVERLAP, WAKE, TOUCH, SECOND, atTick, matchedMeals, mealTotals,
  seconds, inspectMeals, validMeals } from './firstMeals.mjs';
import { icon } from './icons.mjs';

export function mealButton(log) {
  if (!log?.own?.totals.length) return '';
  return `<button type="button" class="sense-link" aria-haspopup="dialog" id="firstMeals" aria-controls="mealDialog">
    <span>First meals</span><b>${matchedMeals(log) ? 'Compare a parent' : seconds(log.own)*SECOND+' ticks'}</b>${icon('right')}</button>`;
}

export function openMeals(w,b) {
  const log = w.buffers ? w.selectedId===b.id && w.development?.firstMeals : inspectMeals(b);
  if (!log || !validMeals(log,w.rules,w.tick,b.absoluteAgeTicks,b.parentBodyId,b.pollenParentId,true) ||
      !seconds(log.own)) return false;
  const stage=document.getElementById('mealStage'), dialog=document.getElementById('mealDialog');
  showHistory(stage,log,{own:b.id,parent:b.parentBodyId,donor:b.pollenParentId},usesRhythm(w.controller),w.rules >= NECTAR_RULES);
  dialog.showModal();
  return true;
}

const count = n => n.toLocaleString('en-US');
const energy = n => !n ? '0' : n<.005 ? '&lt;0.01' :
  n.toLocaleString('en-US',{maximumFractionDigits:n<10 ? 2 : 1});
const pct = n => (100*n).toFixed(1)+'%';
const label = {own:'Selected',parent:'Parent',donor:'Pollen donor'};
const rows = [
  ['Mouth signal',SIGNAL,'signal','#6cdbc8'],
  ['Motor wake',WAKE,'wake','#9cb6ff'],
  ['Touch',TOUCH,'touch','#ff9d89'],
  ['Ate',ATE,'ate','#ffd377'],
];

// Run-length paths avoid hundreds of SVG nodes on a continuously firing jet.
function ticks(s, mask, age) {
  let path='', start=-1;
  for (let t=0;t<=age;t++) {
    if (t<age && (atTick(s,t)&mask)) {
      if (start<0) start=t;
    } else if (start>=0) {
      path+='M'+start+' 1h'+(t-start)+'v9H'+start+'Z';
      start=-1;
    }
  }
  return path;
}

function timeline(s, r, age, id, role, genetic) {
  const tracks = rows.map(([name,mask,key,color])=>{
    if (genetic && mask===SIGNAL) return '';
    const value = mask===SIGNAL && !r.sampled ? '—' : r[key];
    const path = ticks(s,mask,age);
    const samples = mask===SIGNAL ? ticks(s,SAMPLED,age) : '';
    return `<div class="meal-track"><span>${name}</span>
      <svg viewBox="0 0 ${age} 11" preserveAspectRatio="none" aria-hidden="true">
        ${samples ? '<path d="'+samples+'" fill="#22524f"/>' : ''}
        ${path ? '<path d="'+path+'" fill="'+color+'" stroke="'+color+'" stroke-width=".65" vector-effect="non-scaling-stroke"/>' : ''}
      </svg><b>${value}</b></div>`;
  }).join('');
  return `<section class="meal-life">
    <div class="meal-name"><strong>${role} #${id}</strong><span>Born t${count(s.born)} · ${pct(s.depth)} depth</span></div>
    <div class="meal-grid" style="--span:${100*SECOND/age}%">${tracks}
      <div class="meal-hit"><i></i></div></div>
    <div class="meal-instant"></div>
  </section>`;
}

function figure(entries, n, genetic, nectar) {
  const age=n*SECOND;
  const lives=entries.map(([s,id,role])=>({s,id,role,r:mealTotals(s,n)}));
  const metric=(name,get)=>`<tr><th scope="row">${name}</th>${lives.map(({s,r})=>'<td>'+get(s,r)+'</td>').join('')}</tr>`;
  return `<div class="meal-ages"><span>Age in ticks</span><div><b>0</b><b>${age/2}</b><b>${age}</b></div><span>Total</span></div>
    ${lives.map(({s,id,r,role})=>timeline(s,r,age,id,role,genetic)).join('')}
    <div class="meal-key">Totals count ticks, even when several mouths fed.${genetic ? '' : ' The dark teal band marks ticks when a brain sampled a mouth.'}</div>
    <table class="meal-compare">
      <thead><tr><th scope="col">First ${age} ticks</th>${lives.map(({id})=>'<th scope="col">#'+id+'</th>').join('')}</tr></thead>
      <tbody>
        ${metric('Mouths at birth',s=>s.mouths)}
        ${genetic ? '' : metric('Mouth sampled · ticks',(_,r)=>r.sampled)}
        ${genetic ? '' : metric('Food overlapping at sensing · ticks',(_,r)=>r.sampled ? r.overlap : '—')}
        ${metric(nectar ? 'Loose food &amp; nectar' : 'Loose food',(_,r)=>energy(r.loose))}
        ${metric('Other intake',(_,r)=>energy(r.other))}
        ${metric('Upkeep',(_,r)=>energy(r.upkeep))}
        ${metric('Reserve at birth',s=>energy(s.reserve))}
        ${metric('Reserve at age '+age,(_,r)=>energy(r.left))}
        ${metric('Distance traveled',(_,r)=>energy(r.distance))}
      </tbody>
    </table>`;
}

// Both lives always begin at birth. A parent is the snapshot available
// when this child was born, even when the parent has since died.
export function showHistory(stage, log, ids, genetic = false, nectar = false) {
  const relatives=['parent','donor'].filter(key=>log[key]);
  const options = relatives.length ? [...relatives,'own'] : [];
  const role = key => key==='parent' && ids.donor!=null ? 'Seed parent' : label[key];
  stage.innerHTML = `<div class="meal-header">
      <h2 id="firstTitle">First meals</h2>
      <p>${relatives.length ? 'Compare the same ages in two lives.' : 'Feeding and movement from birth.'}</p>
    </div>
    ${options.length ? '<div class="meal-relatives">'+options.map(key=>
      '<button type="button" data-kin="'+key+'">'+(key==='own'?'Only #'+ids.own:role(key)+' #'+ids[key])+'</button>').join('')+'</div>':''}
    <div class="meal-age">
      <label for="mealAge">From birth</label>
      <input id="mealAge" type="range" min="1" step="1">
      <output for="mealAge"></output>
    </div>
    <div class="meal-scrub">
      <button type="button" data-jump="-1" aria-label="Previous feeding tick">${icon('right')}</button>
      <label for="mealTick">Age <output for="mealTick"></output></label>
      <input id="mealTick" type="range" min="1" step="1" aria-label="Inspect one tick of age">
      <button type="button" data-jump="1" aria-label="Next feeding tick">${icon('right')}</button>
    </div>
    <div class="meal-figure"></div>
    <details><summary>How to read the tracks</summary>
      <p>Use the lower slider or tap the tracks to inspect one tick. The arrows jump to the previous or next feeding tick in either life.${genetic ? '' : ' A mouth signal means the brain received a positive reading at a mouth before movement. “Near” means the strongest reading came from the extended fringe. “Overlap” means a food disk already touched a mouth when the brain sampled it. A dash means no mouth was sampled.'} Motor wake marks a jet or swimmer pushing water. Drift, growth and body motion can all change the distance traveled.</p>
      <p>Touch marks a mouth contacting ${nectar ? 'plankton, remains or a sugar deposit' : 'plankton or remains'}. Eating marks energy entering a mouth. A filter can supply a meal later, without another touch.${genetic ? '' : ' Signals and payments can come from different particles or mouths. Their timing alone cannot establish pursuit.'} Light, seeds and prey count toward other intake. Growth, reproduction and losses also change the reserve.</p>
      <p>Every column starts at that animal’s birth. The display uses complete 60-tick seconds up to age 600. A parent’s record ends before the child’s birth, even if the parent lives longer. Parents absent at birth have no comparison.</p>
    </details>`;
  const range=stage.querySelector('#mealAge'), out=stage.querySelector('.meal-age output'), chart=stage.querySelector('.meal-figure');
  const buttons=stage.querySelectorAll('button[data-kin]');
  const cursor=stage.querySelector('#mealTick'), caption=stage.querySelector('.meal-scrub output');
  const prev=stage.querySelector('[data-jump="-1"]'), next=stage.querySelector('[data-jump="1"]');
  let entries;
  function jump(dir,from) {
    for (let i=from+dir;i>0 && i<=Number(cursor.max);i+=dir)
      if (entries.some(([s])=>atTick(s,i-1)&ATE)) return i;
  }
  function seek(age) {
    cursor.value=age;
    const t=Number(cursor.value);
    caption.textContent=t;
    cursor.setAttribute('aria-valuetext','Age '+t+' ticks');
    prev.disabled=!jump(-1,t);
    next.disabled=!jump(1,t);
    chart.style.setProperty('--cursor',100*(t-.5)/Number(cursor.max)+'%');
    chart.querySelectorAll('.meal-instant').forEach((node,i)=>{
      const s=entries[i][0], v=atTick(s,t-1);
      const cue=v&OVERLAP ? 'Overlap' : v&SIGNAL ? 'Near' : v&SAMPLED ? 'No signal' : 'Unsampled';
      const outcome=v&ATE ? 'Ate' : v&TOUCH ? 'Touch only' : 'No contact';
      node.innerHTML='<span>t'+count(s.born+t)+'</span>'+(genetic ? '' : '<span>'+cue+'</span>')+'<span>'+
        (v&WAKE?'Wake':'No wake')+'</span><b>' + outcome + '</b>';
    });
  }
  prev.onclick=()=>seek(jump(-1,Number(cursor.value)));
  next.onclick=()=>seek(jump(1,Number(cursor.value)));
  cursor.oninput=()=>seek(cursor.value);
  chart.onclick=e=>{
    const hit=e.target.closest('.meal-hit');
    if (!hit) return;
    const rect=hit.getBoundingClientRect();
    seek(1+Math.floor((e.clientX-rect.left)/rect.width*Number(cursor.max)));
  };
  const refresh=()=>{
    const n=Number(range.value);
    out.textContent=n*SECOND+' ticks';
    range.setAttribute('aria-valuetext',out.textContent);
    chart.innerHTML=figure(entries,n,genetic,nectar);
    cursor.max=n*SECOND;
    seek(jump(1,0)??1);
  };
  const choose=key=>{
    for (const btn of buttons) btn.setAttribute('aria-pressed',String(key===btn.dataset.kin));
    entries=[[log.own,ids.own,key==='own'?'Organism':'Offspring']];
    if (key!=='own') entries.push([log[key],ids[key],role(key)]);
    range.max=Math.min(...entries.map(([s])=>seconds(s)));
    range.value=range.max;
    range.disabled=range.max==='1';
    refresh();
  };
  for (const b of buttons) b.onclick=()=>choose(b.dataset.kin);
  range.oninput=refresh;
  choose(relatives[0]??'own');
}
