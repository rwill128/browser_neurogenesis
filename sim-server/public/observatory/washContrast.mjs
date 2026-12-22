// No playback timer or simulation state. Load only on opening the guide experiment.
export function setupWashContrast(dialog,syncClock){
  const loading=dialog.querySelector('[data-loading]');
  let reset;
  return async()=>{
    dialog.showModal();
    syncClock();
    dialog.scrollTop=0;
    try{
      if(!reset){
        const {washContrastScene}=await import('./washContrastScene.mjs');
        if(!dialog.open)return;
        reset??=washContrastScene(dialog);
      }
      reset();
      loading.hidden=true;
    }catch{
      loading.textContent='The recorded cleaning trials could not be opened.';
      loading.hidden=false;
    }
  };
}
