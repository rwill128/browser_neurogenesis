// Only the dialog shell is part of a normal launch.
export function setupExchangeReplay(dialog,syncClock){
  const loading=dialog.querySelector('[data-loading]');
  let scene;
  dialog.addEventListener('close',()=>scene?.pause());
  return async()=>{
    dialog.showModal();
    syncClock();
    dialog.scrollTop=0;
    try{
      if(!scene){
        const {exchangeScene}=await import('./exchangeScene.mjs');
        if(!dialog.open)return;
        scene??=exchangeScene(dialog);
      }
      scene.reset();
      loading.hidden=true;
    }catch{
      loading.textContent='The recorded grip could not be opened.';
      loading.hidden=false;
    }
  };
}
