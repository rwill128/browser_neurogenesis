// Keep recorded data out of the simulation, worker and save streams.
export function setupSeedStory(dialog,syncClock){
  const loading=dialog.querySelector('[data-loading]');
  let scene;
  dialog.addEventListener('close',()=>scene?.stop());
  return async()=>{
    dialog.showModal();
    syncClock();
    dialog.scrollTop=0;
    try {
      if(!scene){
        const [{seedScene},{default:routes}]=await Promise.all([import('./seedScene.mjs'),import('./seedRoutes.mjs')]);
        if(!dialog.open)return;
        scene??=seedScene(dialog,routes);
      }
      loading.hidden=true;
      scene.reset();
    }catch {
      loading.textContent='The recorded seed paths could not be opened.';
      loading.hidden=false;
    }
  };
}
