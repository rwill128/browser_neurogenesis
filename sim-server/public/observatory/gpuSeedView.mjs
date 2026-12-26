import { wrapDelta } from '../full-sim/js/engine/topology.mjs';

// Each slot keeps its seed genes after germinating. Only an actual
// dormant embryo can be visited, even if the old position is still set.
export function dormantSeeds(data,{width,height}) {
  const words = new Uint32Array(data.buffer,data.byteOffset,data.length);
  const seeds = [];
  for (let i=0; i<data.length; i+=16) {
    if (words[i+11]!==1) continue;
    const x = data[i+4], y = data[i+5];
    const distance = Math.hypot(wrapDelta(x-data[i+8],width),wrapDelta(y-data[i+9],height));
    seeds.push({slot:i/16,x,y,distance,released:words[i+10],reserve:data[i+12],timer:words[i+14]});
  }
  return seeds.sort((a,b)=>b.distance-a.distance || a.slot-b.slot);
}

export function openingStatus(timer,age) {
  const wait=Math.ceil((timer & 65535)/8)*8-age;
  if(wait>0)return 'First sprout check in '+wait.toLocaleString()+(wait===1?' tick':' ticks');
  return ['Ready for a sprout check','Waiting for light','Waiting for nutrients','Waiting for space'][(timer>>>16)&3];
}

export function seedFinder(camera,scene,readScene,canVisit) {
  const $ = id=>document.getElementById(id);
  const button = $('gpuFindSeed'), label = button.querySelector('span');
  const status = $('gpuSeedStatus'), panel = $('gpuCensus');
  let census, list, cursor, selected, loading;
  function deselect() {
    selected = null;
    status.hidden = true;
  }
  function clear(keepMarker=false) {
    census = list = null;
    cursor = -1;
    loading = false;
    if (!keepMarker) deselect();
  }
  function show(result) {
    clear();
    census = result;
    button.disabled = !result.seeds;
    label.textContent = 'Find seed';
    $('gpuSeedCount').textContent = result.seeds.toLocaleString();
    $('gpuSeedTotals').hidden = $('gpuSeedRange').hidden = !result.seedsReleased;
    for (const name of ['Released','Sprouted','Eaten','Dispersed'])
      $('gpuSeed'+name).textContent = result['seeds'+name].toLocaleString();
  }
  button.onclick = async ()=>{
    if (!census || loading || !canVisit()) return;
    if (!list) {
      // Only the first request at this tick maps seed storage. Selection
      // itself travels with the seed on the GPU if playback resumes.
      const pause = census, current = scene();
      loading = true;
      label.textContent = 'Finding…';
      try {
        const data = await readScene(current,['seeds']);
        if (pause!==census) return;
        list = dormantSeeds(data.seeds,current);
      } catch (error) {
        if (pause===census) {
          label.textContent = 'Retry search';
          console.error(error);
        }
        return;
      } finally {
        if (pause===census) loading = false;
      }
      label.textContent = 'Find seed';
      if (!canVisit()) return;
    }
    if (!list.length) {
      status.textContent = 'No dormant seeds at this tick.';
      status.hidden = false;
      return;
    }
    cursor = (cursor+1)%list.length;
    const item = list[cursor];
    camera.frameSites([item]);
    selected = item;
    const age = (census.tick-item.released)>>>0;
    label.textContent = list.length>1 ? 'Next seed' : 'Center seed';
    status.textContent = (cursor+1).toLocaleString()+' / '+list.length.toLocaleString()+' · '+
      age.toLocaleString()+(age===1?' tick':' ticks')+' · '+item.distance.toFixed(1)+' units from release\n'+
      openingStatus(item.timer,age)+' · '+item.reserve.toFixed(1)+' energy';
    status.hidden = false;
    if (camera.view.w/2 < panel.offsetWidth+60) panel.open = false;
  };
  return { show,clear,deselect,get selected(){return selected;} };
}
