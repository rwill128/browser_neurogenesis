// The source is local recorded evidence. Nothing steps or mutates the open
// world. Keep one clock for both views, including when the user scrubs.
export function setupComparison(dialog,syncClock,{
  url, decode, base, firstArm, pane, caption:describe, events, opening, restartOnOpen=false,
}){
  const find=s=>dialog.querySelector(s),slider=find('input'),play=find('[data-play]');
  const output=find('output'),caption=find('[data-caption]'),message=find('[data-message]'),study=find('[data-study]');
  const arms=[...dialog.querySelectorAll('[data-arm]')],jumps=[...dialog.querySelectorAll('[data-jump]')];
  let plate,panes,timer,request,key,restart;
  const resize=new ResizeObserver(()=>{if(plate&&dialog.open)show(+slider.value)});
  function stop(){
    clearTimeout(timer);timer=undefined;
    restart=false;
    play.textContent='Play';
  }
  function show(tick){
    slider.value=tick;
    output.textContent='Tick '+tick.toLocaleString('en-US');
    for(const button of arms)button.setAttribute('aria-pressed',button.dataset.arm===key);
    for(const button of jumps)button.setAttribute('aria-pressed',button.value===String(tick));
    panes[0](plate,plate.arms[base],tick-plate.first,base);
    panes[1](plate,plate.arms[key],tick-plate.first,key);
    caption.textContent=describe(plate,key,tick);
  }
  slider.oninput=()=>{stop();show(+slider.value)};
  for(const button of arms)button.onclick=()=>{key=button.dataset.arm;show(+slider.value)};
  for(const button of jumps)button.onclick=()=>{stop();show(+button.value)};
  play.onclick=()=>{
    if(timer!==undefined)return stop();
    if(restart||+slider.value===plate.last)show(plate.first);
    restart=false;
    play.textContent='Pause';
    function next(){
      if(!dialog.open||!plate)return stop();
      show(+slider.value+1);
      if(+slider.value===plate.last)return stop();
      timer=setTimeout(next,50);
    }
    timer=setTimeout(next,50);
  };
  dialog.addEventListener('close',()=>{
    stop();request?.abort();resize.disconnect();plate=undefined;study.hidden=true;
  });
  return async ()=>{
    dialog.showModal();
    syncClock();dialog.scrollTop=0;
    message.hidden=false;
    message.textContent='Loading both recordings…';
    const controller=request=new AbortController();
    try{
      const response=await fetch(url,{signal:controller.signal});
      if(!response.ok)throw Error('Recording unavailable');
      const data=await response.json();
      if(!dialog.open || controller!==request)return;
      plate=decode(data);
      key=firstArm;
      panes??=[...dialog.querySelectorAll('figure')].map(pane);
      const times=events(plate);
      slider.min=plate.first;slider.max=plate.last;
      for(const b of jumps)b.value=times[b.dataset.jump];
      message.hidden=true;study.hidden=false;
      restart=restartOnOpen;
      play.textContent=restart?'Replay':'Play';
      show(times[opening]);
      resize.observe(study);
    }catch{
      if(!controller.signal.aborted){
        study.hidden=true;
        message.hidden=false;
        message.textContent='The recordings could not load. Close this comparison and open it again to retry.';
      }
    }
  };
}
