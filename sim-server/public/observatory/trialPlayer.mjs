// This function also travels with downloaded HTML replays. Keep all
// bindings local or pass them in the fixed presentation data. It reads
// poses and receipts only. It cannot resume or mutate a world.
export default function playTrial(root,r,signal,{N,icons,treatment}) {
  const wrapDelta=(d,span)=>d-Math.floor((d+span*.5)/span)*span;
  const palette=['#fc806e','#ffd16d','#a5df76','#c5a6fb','#f197dc','#7ce6cb','#87cafa','#4adebf','#e6a675','#cbb5ff'];
  const colors=['#6fe4ca','#f7b97c'];
  const fmt=(x,d=1)=>x==null?'—':x.toLocaleString('en-US',{maximumFractionDigits:d});
  const full=n=>fmt(n,0);
  const when=(arm,i)=>arm.frames[Math.min(i,arm.frames.length-1)];
  const change=(r,k)=>r.arms[1].frames.at(-1)[k]-r.arms[0].frames.at(-1)[k];

  // Reconstruct one recorded pose. Both cameras follow the individual at
  // the same fixed scale. A surrounding dot represents one real loose disk.
  function draw(canvas,r,index,t,span) {
    const arm=r.arms[index], row=when(arm,t), c=canvas.getContext('2d');
    c.setTransform(2,0,0,2,0,0);
    const width=canvas.width/2, height=canvas.height/2;
    const bg=c.createRadialGradient(width/2,height/2,0,width/2,height/2,width*.57);
    bg.addColorStop(0,'#102e3a'); bg.addColorStop(1,'#061322');
    c.fillStyle=bg; c.fillRect(0,0,width,height);
    if (!row.pose) {
      c.fillStyle='#f5c0b7'; c.textAlign='center'; c.font='600 15px system-ui';
      c.fillText('Died at +'+full(arm.death-r.start),width/2,height/2+4);
      return;
    }
    const {x,y,cells,links,food}=row.pose, k=height/(2*span), tint=colors[index];
    const disk=(x,y,r,fill,edge,line=1)=>{
      c.beginPath(); c.arc(x,y,r,0,2*Math.PI); c.fillStyle=fill; c.fill();
      if (edge) {c.strokeStyle=edge; c.lineWidth=line; c.stroke();}
    };
    c.save();
    c.translate(width/2,height/2);
    // The faint lattice stays fixed in the world while the camera follows.
    c.fillStyle='#89cae333';
    for (let u=-Math.ceil(width/(20*k))*10;u<width/(2*k)+10;u+=10)
      for (let v=-Math.ceil(span/10)*10;v<span+10;v+=10)
        c.fillRect((u-x%10)*k,(v-y%10)*k,1.15,1.15);
    c.lineJoin=c.lineCap='round';
    c.beginPath();
    for (let i=0;i<=t;i++) {
      const a=arm.frames[i].pose;
      c.lineTo(wrapDelta(a.x-x,r.width)*k,wrapDelta(a.y-y,r.height)*k);
    }
    c.setLineDash([2,3]); c.lineWidth=1.4; c.strokeStyle=tint+'ba'; c.stroke(); c.setLineDash([]);
    for (let i=0;i<food.length;i+=4) {
      const fill=food[i+3]?'#dc9272':'#ffda83';
      const u=k*food[i],v=k*food[i+1],size=Math.max(.65,k*food[i+2]);
      disk(u,v,size+2,fill+'20');
      disk(u,v,size,fill+'d9',fill,.6);
    }
    c.beginPath();
    for (let i=0;i<links.length;i+=2) {
      const a=links[i]*4,b=links[i+1]*4;
      c.moveTo(k*cells[a],k*cells[a+1]); c.lineTo(k*cells[b],k*cells[b+1]);
    }
    c.strokeStyle='#87e3e234'; c.lineWidth=5; c.stroke();
    c.strokeStyle='#a3d9df'; c.lineWidth=1.35; c.stroke();
    for (let i=0;i<cells.length;i+=4) {
      const u=cells[i]*k,v=cells[i+1]*k,size=cells[i+2]*k,type=cells[i+3],color=palette[type]??'#9bbace';
      disk(u,v,size+1.9,color+'26');
      disk(u,v,size,'#0a1e2d',color,1.25);
      if (type!==N.EATER) disk(u,v,size*.70,color+'c9');
      if (type===N.EYE) disk(u,v,size*.38,'#102537','#c4ecff',.65);
      if (type===N.EATER) disk(u,v,size*.47,'#c392421f',color,.65);
      if (type===N.PREDATOR) disk(u,v,size*.29,'#ffdfb2');
      if (type===N.NEURON) disk(u,v,size*.33,'#f7edff');
    }
    for (let i=Math.max(0,t-9);i<=t;i++) {
      const a=arm.frames[i],age=t-i;
      c.globalAlpha=1-age/10;
      for (let j=0;j<a.paid.length;j+=3) {
        disk(k*wrapDelta(a.paid[j]-x,r.width),k*wrapDelta(a.paid[j+1]-y,r.height),
          6+age*1.5,'#ffca732e','#ffeab1',1.8);
      }
    }
    c.restore();
    const units=k>6?5:10;
    c.fillStyle='#94afc3'; c.font='11px system-ui'; c.textAlign='left';
    c.fillRect(13,height-14,k*units,1.25); c.fillText(units+' u',15+k*units,height-11);
    if (row.eye) {
      const muted=arm.mode==='vision' && row.changed>arm.frames[t-1].changed;
      c.fillStyle=muted?'#f4b880':'#a3dbff';
      c.fillText(muted?'READING MUTED':'FOOD IN VIEW',12,18);
    }
    if (row.wake) {c.textAlign='right'; c.fillStyle='#92e8e1'; c.fillText('PUSH',width-12,height-11);}
  }

  function chart(r,end) {
    const high=Math.max(1,...r.arms.map(a=>a.frames.at(-1).loose));
    return '<svg viewBox="0 0 720 65" preserveAspectRatio="none" role="img" aria-label="Cumulative loose food energy in the two copies">'+
      r.arms.map((a,i)=>{
        const pts=a.frames.map((f,j)=>'H'+(720*j/end).toFixed(3)+'V'+(59-53*f.loose/high).toFixed(3)).join('');
        return '<path d="M0 59'+pts+'" fill="none" stroke="'+colors[i]+'" stroke-width="2.2" '+
          (i?'stroke-dasharray="6 3"':'')+' vector-effect="non-scaling-stroke"/>';
      }).join('')+'<line id="trialMark" y1="0" y2="65" stroke="#f6f9ff" stroke-width="1.2"/></svg>';
  }

  function playback() {
    const other=r.arms[1], titles=['Ordinary',treatment[2]];
    const end=Math.max(...r.arms.map(a=>a.frames.length-1));
    const span=Math.max(19,...r.arms.flatMap(a=>a.frames.map(f=>(f.pose?.reach??0)*1.42)));
    const meal=t=>r.arms.some(a=>a.frames[t]?.ate);
    const offset=change(r,'loose');
    const note=!other.changed ? 'No '+treatment[3]+' in this interval.' :
      full(other.changed)+' '+treatment[3]+'. <button type="button" id="trialFirst">First intervention at +'+full(other.first-r.start)+'</button>';
    const summary=Math.abs(offset)<.005?'Less than 0.01 difference in loose food energy.':
      'The second copy took '+fmt(Math.abs(offset),2)+(offset>0?' more':' less')+' energy from loose food.';
    root.innerHTML=`<div class="trial-pair">${titles.map((title,i)=>`
      <section style="--arm:${colors[i]}">
        <h3><i></i>${title}</h3><canvas width="760" height="406" aria-label="${title} recorded body and nearby food"></canvas>
        <div class="trial-earn"><span>Loose food</span><strong></strong></div>
        <div class="trial-event"></div>
      </section>`).join('')}</div>
      <div class="trial-chart"><div>Loose food energy <span id="trialAt"></span></div>${chart(r,end)}</div>
      <div class="trial-play">
        <button id="trialPlay" type="button">${icons.play} Play</button>
        <button id="trialPrev" type="button" aria-label="Previous feeding tick">‹</button>
        <input id="trialTime" type="range" min="0" max="${end}" value="${end}" aria-label="Ticks after starting point">
        <button id="trialNext" type="button" aria-label="Next feeding tick">›</button>
      </div>
      <p class="trial-result"><b>After ${end} ticks</b> · ${summary} ${note}</p>
      <div class="trial-ledger"></div>
      <details><summary>What this test measures</summary>
      <p>${treatment[1]} Both copies use the same starting world, solver and random draws for corresponding motors. Only the selected animal receives the intervention. Its actions can change the world around it. One comparison cannot establish a strategy.</p>
      <p>Each view follows the body at the same scale. Gold rings mark mouths and red disks mark fangs. Yellow dots show plankton and copper dots show remains. A flash marks a transfer from a loose particle. “Food in view” refers to the optical sample before movement. It can be a different particle from the one eaten. The dotted line traces the center. Up to 160 nearby food disks appear. Neighbors, currents, rocks and seeds still interact in the full simulation outside this drawing.</p>
      <p>The graph counts energy from plankton and remains. Other intake includes light, seeds and prey. Particles eaten counts each disk with a positive transfer once, including partial meals. Each feeding tick counts once, even if several mouths fed. Upkeep includes movement. Reproduction, investment and losses also affect reserves. A copy stops at death.</p></details>`;
    const el=s=>root.querySelector(s), slider=el('#trialTime'), marker=el('#trialMark'), play=el('#trialPlay');
    const sections=[...root.querySelectorAll('.trial-pair section')];
    const seek=(n,dir)=>{
      for (let j=n+dir;j>=0 && j<=end;j+=dir) if (meal(j)) return j;
    };
    const rows=[
      ['Particles eaten',f=>full(f.particles)], ['Contact ticks',f=>full(f.encounters)],
      ['Reserve',f=>fmt(f.reserve)], ['Feeding ticks',f=>full(f.meals)],
      ['Other intake',f=>fmt(f.light+f.seeds+f.prey)],['Upkeep',f=>fmt(f.upkeep)],
      ['Ticks with thrust',f=>full(f.pushes)], ['Path length',f=>fmt(f.path)],
      ['Movement cost',f=>fmt(f.movement)], ['Offspring',f=>full(f.births)],
    ];
    el('.trial-ledger').innerHTML=rows.map(([label])=>'<div><span>'+label+'</span><b></b><b></b></div>').join('');
    const values=[...root.querySelectorAll('.trial-ledger b')];
    let anim;
    function update(t) {
      slider.value=t;
      slider.setAttribute('aria-valuetext','Tick '+(r.start+t));
      el('#trialAt').textContent='Tick '+full(r.start+t)+'   ·   +'+full(t);
      marker.setAttribute('x1',720*t/end);marker.setAttribute('x2',720*t/end);
      el('#trialPrev').disabled=!seek(t,-1);el('#trialNext').disabled=!seek(t,1);
      sections.forEach((section,i)=>{
        const f=when(r.arms[i],t);
        draw(section.querySelector('canvas'),r,i,t,span);
        section.querySelector('strong').textContent=fmt(f.loose,2);
        const paid=f.paid.reduce((n,x,j)=>j%3===2?n+x:n,0);
        section.querySelector('.trial-event').textContent=!f.pose?'Died at +'+(r.arms[i].death-r.start):
          f.ate?'Ate  +'+fmt(paid,2):f.touch?'Touch without intake':t?'No food contact':'Same starting world';
        rows.forEach(([,get],j)=>values[2*j+i].textContent=get(f));
      });
    }
    function stop() {
      cancelAnimationFrame(anim); anim=null; play.innerHTML=icons.play+' Play';
    }
    play.onclick=()=>{
      if (anim) return stop();
      const from=+slider.value===end?0:+slider.value, origin=performance.now();
      play.innerHTML=icons.pause+' Pause';
      const go=now=>{
        const t=Math.min(end,from+Math.max(0,Math.floor((now-origin)*.03)));
        update(t);
        if (t===end) stop(); else anim=requestAnimationFrame(go);
      };
      anim=requestAnimationFrame(go);
    };
    signal.addEventListener('abort',stop,{once:true});
    slider.oninput=()=>{stop();update(+slider.value);};
    if (other.changed) el('#trialFirst').onclick=()=>{stop();update(other.first-r.start);};
    for (const [selector,dir] of [['#trialPrev',-1],['#trialNext',1]])
      el(selector).onclick=()=>{stop();update(seek(+slider.value,dir));};
    update(end);
  }
  playback();
}
