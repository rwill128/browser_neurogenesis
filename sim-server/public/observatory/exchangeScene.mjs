import data from './exchangeData.mjs';

const start=17369, end=17844;
const number=t=>t.toLocaleString('en-US');
const percent=n=>n.toFixed(1)+'%';
const delta=n=>n===0?'0':(n>0?'+':'−')+Math.abs(n).toFixed(Math.abs(n)<.005?4:2);
const traces={};
for(const [key,rows] of Object.entries(data)){
  let count=0,received=0,sent=0;
  traces[key]=rows.map(([a,b,f,paid,power,x,y],i)=>{
    if(paid)count++;
    const flow=f/1e10;
    received+=Math.max(-flow,0);
    sent+=Math.max(flow,0);
    return {tick:start+i,eye:a/1e4,leaf:b/1e4,flow,washing:!!paid,activity:power/1e3,
      count,received,sent,eyeGain:x/1e4,leafGain:y/1e4};
  });
}

export function exchangeFrame(tick,wash=true,pores=true){
  if(!Number.isSafeInteger(tick)||tick<start||tick>end)throw Error('Outside recorded contact');
  const key=wash?(pores?'natural':'noFlow'):(pores?'noWash':'neither');
  const rows=traces[key],frame=rows[tick-start];
  const reverse=pores?rows.find(r=>r.tick>17473&&r.flow<0)?.tick:null;
  let note;
  if(tick===end){
    note={
      natural:'Both animals kept extra energy. With washing off, the eye’s owner kept even more and the chloroplast’s owner lost energy.',
      noWash:'The eye’s owner came out ahead while the chloroplast’s owner lost energy. The pores kept passing energy without a single wash.',
      noFlow:'The eye’s owner paid for washing. The chloroplast’s owner gained energy from light without sending any through this grip.',
      neither:'The cells still grip each other. Neither washes or passes energy. This replay sets the zero line for both animals.',
    }[key];
  }else if(tick<17473){
    note=pores?'The chloroplast is fuller. Energy flows to the eye. '+(wash?'The eye spends some of its own energy lifting dye off the chloroplast.':'The eye receives energy even with washing off.')
      :'The chloroplast is fuller. With transfer off, no energy crosses this grip.';
  }else if(!pores||tick<reverse){
    note='#4900 invested in a seed at tick 17,473. Its chloroplast went from full to 57% in one tick. '+
      (pores?'The eye is now fuller, so energy flows back.':'The eye and chloroplast can still refill from their own bodies.');
  }else{
    note='The chloroplast overtook the eye at tick '+number(reverse)+'. Energy flows toward the eye again. '+
      (wash?'The second period of washing begins at 17,787.':'Without washing, the reversal came 14 ticks later.');
  }
  return {...frame,key,reverse,note};
}

// The two symbols separate the attached cells to make direction visible.
// The moving bars and graph follow measurements at every recorded tick.
function diagram(){
  const petals=Array.from({length:6},(_,i)=>'<ellipse rx="6" ry="11" cy="-12" transform="rotate('+i*60+')" />').join('');
  const ring='<circle r="32" fill="#06141f" stroke="#253748" stroke-width="6"/>'+
    '<circle class="ex-store" transform="rotate(-90)" r="32" fill="none" stroke="currentColor" pathLength="100" stroke-width="5.5"/>';
  return '<svg class="ex-cells" viewBox="0 0 420 96" aria-hidden="true">'+
    '<g transform="translate(60 48)" color="#f8c47d">'+ring+
    '<ellipse rx="23" ry="18" fill="#f5b35d" opacity=".27"/><ellipse rx="20" ry="15" fill="#ffc578"/>'+
    '<circle cx="5" r="12" fill="#16253b"/><circle cx="9" cy="-5" r="4" fill="white"/></g>'+
    '<g transform="translate(360 48)" color="#7be9c9">'+ring+
    '<g fill="#64e9b3" stroke="#0c624e" stroke-width="1.8">'+petals+'</g><circle r="6" fill="#c7ffd2"/>'+
    '<circle class="ex-film" r="26" fill="#b493ec"/></g>'+
    '<g class="ex-wash"><path d="M111 33Q201 -1 306 33m-9 -10 10 10-14 3"/><text x="210" y="36"></text></g>'+
    '<g class="ex-energy"><path d="M111 65Q201 99 306 65m-9 10 10 -10-14 -3"/><text x="210" y="66"></text></g></svg>';
}

export function exchangeScene(dialog){
  const get=s=>dialog.querySelector(s);
  const slider=get('input'),play=get('[data-play]'),wash=get('[data-wash]'),pores=get('[data-pores]');
  const toggled=b=>b.getAttribute('aria-pressed')==='true';
  const toggle=(b,v)=>{b.setAttribute('aria-pressed',String(v)); b.querySelector('b').textContent=v?'On':'Off'};
  const label=(s,t)=>get(s).textContent=t;
  get('.ex-map').innerHTML=diagram();
  const rings=dialog.querySelectorAll('.ex-store');
  let handle,lastKey;
  function pause(){
    cancelAnimationFrame(handle);
    handle=undefined;
    play.textContent=Number(slider.value)===end?'Replay':'Play';
  }
  function show(tick){
    const r=exchangeFrame(tick,toggled(wash),toggled(pores));
    slider.value=tick;
    const text=number(tick);
    label('.ex-tick',text);
    slider.setAttribute('aria-valuetext','Tick '+text);
    for(const [index,share] of [r.eye,r.leaf].entries()){
      rings[index].setAttribute('stroke-dasharray',share+' 100');
      label(index?'.ex-b':'.ex-a',percent(share));
    }
    get('.ex-film').setAttribute('opacity',Math.min(1,(100-r.activity)/16));
    get('.ex-wash path').style.visibility=r.washing?'visible':'hidden';
    label('.ex-wash text',r.washing?'Washing dye':toggled(wash)?'Wash idle':'Washing off');
    get('.ex-energy path').style.visibility=r.flow?'visible':'hidden';
    get('.ex-energy path').setAttribute('transform',r.flow<0?'translate(420 0) scale(-1 1)':'');
    label('.ex-energy text',r.flow?'Energy to '+(r.flow>0?'#4900':'#4722'):'Transfer off');
    const direction=r.flow?(r.flow>0?'Toward #4900':'Toward #4722'):'No transfer';
    label('.ex-flow',r.flow?direction+' · '+Math.abs(r.flow).toPrecision(3):direction);
    label('.ex-activity',percent(r.activity));
    label('.ex-paid',r.sent.toFixed(3));
    label('.ex-received',r.received.toFixed(3));
    label('.ex-count',r.count);
    label('.ex-x',delta(r.eyeGain));
    label('.ex-y',delta(r.leafGain));
    label('.ex-caption',r.note);
    const reversal=get('[data-reverse]');
    reversal.disabled=!r.reverse;
    if(r.reverse)reversal.dataset.seek=r.reverse;
    if(lastKey!==r.key){
      const rows=traces[r.key];
      for(const [name,path] of [['eye','.ex-eye'],['leaf','.ex-leaf']]){
        get(path).setAttribute('points',rows.map((f,i)=>i+','+(100-f[name]).toFixed(3)).join(' '));
      }
      lastKey=r.key;
    }
    get('.ex-cursor').setAttribute('transform','translate('+(tick-start)+' 0)');
  }
  function jump(tick){show(tick);pause()}
  slider.oninput=()=>jump(Number(slider.value));
  for(const b of [wash,pores])b.onclick=()=>{
    toggle(b,!toggled(b));
    jump(Number(slider.value));
  };
  for(const b of dialog.querySelectorAll('[data-seek]'))b.onclick=()=>jump(Number(b.dataset.seek));
  play.onclick=()=>{
    if(handle!==undefined)return pause();
    const from=Number(slider.value)===end?start:Number(slider.value),at=performance.now();
    play.textContent='Pause';
    function frame(now){
      if(!dialog.open)return pause();
      const tick=Math.min(end,from+Math.floor(Math.max(0,now-at)*.03));
      show(tick);
      if(tick===end)return pause();
      handle=requestAnimationFrame(frame);
    }
    frame(at);
  };
  return {pause,reset(){
    get('[data-trial]').hidden=false;
    toggle(wash,true);toggle(pores,true);
    jump(start);
  }};
}
