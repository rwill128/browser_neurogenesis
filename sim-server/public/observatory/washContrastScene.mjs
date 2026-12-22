import pairs from './washContrastData.mjs';

const mode=(a,b)=>a?(b?'natural':'onlyA'):(b?'onlyB':'neither');
const delta=n=>!n?'0':(n>0?'+':'−')+Math.abs(n).toFixed(Math.abs(n)<.001?4:3);
const tick=n=>n.toLocaleString('en-US');

// The second pair briefly diverged before filling their stores. Keep the scale
// fixed across all four replays of a pair, and always report the full endpoint.
const fields=[
  {min:-.4,max:.6,marks:[0,60,120,180,246]},
  {min:-.025,max:0,marks:[0,5,10,15,20,25,30]},
];

function chart(pair,run,axis){
  const {min,max,marks}=axis,end=marks.at(-1),n=pair.elapsed.indexOf(end)+1;
  const x=t=>100*t/end,y=z=>100*(max-z)/(max-min);
  const title=end===pair.elapsed.at(-1)?'Energy vs no washing':'Energy vs no washing · First 30 ticks';
  const lines=run.map(({energy},i)=>{
    const xy=pair.elapsed.slice(0,n).map((t,k)=>[x(t),y(energy[k])]);
    const path=xy.map(([a,b])=>a.toFixed(3)+','+b.toFixed(3)).join(' ');
    return `<g data-side="${i}"><svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" overflow="visible">
      <polyline points="${path}" fill="none" stroke="currentColor" stroke-width="2.3" vector-effect="non-scaling-stroke"/></svg>
      ${xy.map(([a,b])=>`<circle cx="${a}%" cy="${b}%" r="2.7" fill="currentColor"/>`).join('')}</g>`;
  });
  const label=z=>(z>0?'+':'')+String(z).replace('-','−');
  const axisY=[...new Set([max,0,min])].map(z=>`<span style="top:${y(z)}%"${z?'':' class="wc-zero"'}><b>${label(z)}</b></span>`).join('');
  const axisX=marks.map(t=>`<small style="left:${x(t)}%">${t===end?t+' ticks':t}</small>`).join('');
  const desc=run.map(({energy},i)=>{
    const low=Math.min(...energy.slice(0,n));
    return `#${pair.ids[i]} ${low<-.001&&low<energy[n-1]?'fell to '+delta(low)+', then ':''}${delta(energy[n-1])} after ${end} ticks`;
  }).join('. ');
  return `<div role="img" aria-label="${title}. ${desc}.">
    <strong>${title}</strong>
    <div class="wc-grid" aria-hidden="true">${axisY}${axisX}
      <svg overflow="visible" width="100%" height="100%">${lines.join('')}</svg>
    </div>
    </div>`;
}

function outcome(pair,key){
  if(key==='neither')return 'Both cleaners are off. This replay sets the zero line for each animal.';
  if(pair.seed===1340){
    if(key==='natural')return 'Both made more energy from light. Full stores limited how much they kept. Neither finished with extra energy.';
    const [payer,other]=key==='onlyA'?pair.ids:[...pair.ids].reverse();
    return `Paying to clean freed up space in #${payer}’s stores. #${other} made more energy from light, but had no room for the extra.`;
  }
  if(key==='onlyA')return '#5118 paid for every wash. Only #6184 received extra energy from light.';
  if(key==='onlyB')return '#6184 paid to wash #5118. That freed up space in its own stores, so it kept more energy from the same amount of light.';
  return 'Both washed 246 times. #6184 spent over six times as much as #5118 and finished behind its own baseline.';
}

function table(pair,rows){
  return `<table><thead><tr><th scope="col">After ${pair.elapsed.at(-1)} ticks</th>${pair.ids.map((id,i)=>`<th data-side="${i}" scope="col">#${id}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(([name,value])=>`<tr><th scope="row">${name}</th><td>${value(0)}</td><td>${value(1)}</td></tr>`).join('')}</tbody></table>`;
}

export function comparison(index,a,b){
  const pair=pairs[index],key=mode(a,b),run=pair.runs[key];
  const end=pair.from+pair.elapsed.at(-1),sent=run[1].otherSent;
  return {
    ids:pair.ids,plot:chart(pair,run,fields[index]),
    result:table(pair,[
      ['Washes given',i=>run[i].payments],
      ['Extra gross light',i=>delta(run[i].light)],
      ['Extra usable light',i=>delta(run[i].usable)],
      ['Spent washing',i=>delta(-run[i].cost)],
      ['Final vs no washing',i=>delta(run[i].energy.at(-1))],
    ])+`<p>${outcome(pair,key)}</p>`,
    source:`Archipelago ${pair.seed} · ${pair.scale}× · Ticks ${tick(pair.from)}–${tick(end)}. Dots mark recorded samples.`,
    note:pair.seed===1340?
      'In every replay, #4522’s thorn struck its offspring #7005 on a jet at tick 12,485. The child lost 94.6 energy. The parent gained none from the strike and lost the thorn 15 ticks later.':
      sent?`In this replay #${pair.ids[1]} sent ${Math.abs(sent).toFixed(3)} ${sent<0?'less':'more'} energy through grips with other animals.`:'',
  };
}

export function washContrastScene(dialog){
  const choose=dialog.querySelectorAll('.wc-pair button'),allow=dialog.querySelectorAll('.wc-cleaners button');
  let index,on;
  function show(){
    const {ids,plot,result,source,note}=comparison(index,...on);
    choose.forEach((button,i)=>button.setAttribute('aria-pressed',i===index));
    allow.forEach((button,i)=>{
      button.setAttribute('aria-pressed',on[i]);
      button.setAttribute('aria-label',`Allow #${ids[i]} to wash #${ids[1-i]}`);
      button.innerHTML=`<span class="wc-key"></span>#${ids[i]}<span class="wc-state">${on[i]?'On':'Off'}</span>`;
    });
    dialog.querySelector('#washThorn').hidden=index!==1;
    dialog.querySelector('.wc-plot').innerHTML=plot;
    dialog.querySelector('.wc-result').innerHTML=result;
    dialog.querySelector('[data-source]').textContent=source;
    dialog.querySelector('[data-note]').textContent=note;
  }
  choose.forEach((button,i)=>button.onclick=()=>{index=i;show()});
  allow.forEach((button,i)=>button.onclick=()=>{on[i]=!on[i];show()});
  return ()=>{
    index=0;
    on=[true,true];
    dialog.querySelector('details').open=false;
    show();
    dialog.querySelector('[data-trial]').hidden=false;
  };
}
