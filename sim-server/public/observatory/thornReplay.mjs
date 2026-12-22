export function setupThornReplay(dialog,syncClock){
  const loading=dialog.querySelector('[data-loading]');
  let scene;
  dialog.addEventListener('close',()=>scene?.pause());
  return async()=>{
    dialog.showModal();
    syncClock();
    dialog.scrollTop=0;
    try{
      if(!scene){
        const {thornScene}=await import('./thornScene.mjs');
        if(!dialog.open)return;
        scene??=thornScene(dialog);
      }
      scene.reset();
      loading.hidden=true;
    }catch{
      loading.textContent='The recorded encounter could not be opened.';
      loading.hidden=false;
    }
  };
}
