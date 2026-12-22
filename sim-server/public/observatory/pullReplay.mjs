import { replayAsset } from './replayAsset.mjs';
import {setupComparison} from './comparisonReplay.mjs';
import {decodePullPlate} from './pullPlate.mjs';
import {drawPull} from './pullDraw.mjs';

const titles={normal:'Original',pair:'Pull off',once:'Skip one pull'};
export function pullCaption(plate,key,tick){
  const i=tick-plate.first, left=plate.arms.normal[i],right=plate.arms[key][i];
  if(tick<=18499)return 'The emitter on #4270 removes dye from #5473’s chloroplast. Both bodies stay attached for the first 17 washes in all three runs.';
  if(tick<18558)return 'The wash has stopped. A different cell on #5473 keeps pulling on the emitter in the original run.';
  if(tick<18606)return 'The grip has released in the original run. The attractor can still pull across the gap.';
  if(tick<18744)return 'A repulsor on #4270 begins pushing back at 18,606 in the original. Watch how the thorn swings past the eye as the bodies turn.';
  if(left.loss)return key==='pair'?
    'Thorn 19 hits eye 2 in the original. With the pull blocked, their centers are even closer at the end of this tick, yet the eye loses nothing.':
    'The original thorn takes 29.58 energy from the eye. With one pull skipped, the first hit comes 112 ticks later.';
  if(right.loss)return 'The replay shows the same thorn hitting the same eye. The red marks show each time it takes energy.';
  if(key==='pair')return 'Without that pull, the eye escapes injury through the entire recording. The animals still gripped and washed. Try skipping just one pull.';
  if(tick<18856)return 'The replay shows no eye injury yet. Watch what happens when the bodies meet again at 18,856.';
  if(tick<18883)return 'The eye can lose energy repeatedly as reserves circulate back into it. Each red mark on the strip records a loss.';
  return 'Skipping one pull led to 17 hits and 52.19 energy lost. Blocking every pull by that cell on this neighbor led to none.';
}

function pane(figure){
  const canvas=figure.querySelector('canvas'), c=canvas.getContext('2d');
  const event=figure.querySelector('.angle-event'), total=figure.querySelector('.angle-sum');
  const strip=figure.querySelector('[data-strip]').getContext('2d');
  return (plate,arm,i,key)=>{
    const f=arm[i];
    figure.querySelector('figcaption').textContent=titles[key];
    drawPull(c,plate,f);
    event.textContent=f.loss?'Eye lost '+f.loss.toFixed(2):f.wash?(f.gripSite===6?'Washing chloroplast':'Washing swimmer'):
      f.grip?'Attached':'No grip';
    event.dataset.event=f.loss?'injury':f.wash?'clear':'';
    total.textContent=f.count+' hit'+(f.count===1?'':'s')+' · '+f.total.toFixed(2)+' lost';
    const action=f.pulled?'Pulling':'Pull withheld';
    canvas.setAttribute('aria-label',titles[key]+'. '+action+'. '+event.textContent+'. '+total.textContent);
    strip.fillStyle='#081421';
    strip.fillRect(0,0,840,38);
    for(const [j,p] of arm.entries()){
      if(p.grip){
        strip.fillStyle=p.wash?'#52e9db':'#527099';
        strip.fillRect(j*2,16,2,10);
      }
      if(p.loss){
        strip.fillStyle='#ff6a7e';
        strip.fillRect(j*2-1,3,4,32);
      }
    }
    strip.fillStyle='white';
    strip.fillRect(i*2,0,2,38);
  };
}

export function setupPullReplay(dialog,syncClock){
  return setupComparison(dialog,syncClock,{
    url:replayAsset('pullPlate.json'),decode:decodePullPlate,
    base:'normal',firstArm:'pair',pane,caption:pullCaption,opening:'hit',restartOnOpen:true,
    events:({first,last,arms})=>({first,last,release:arms.normal.find(f=>!f.grip).tick,
      hit:arms.normal.find(f=>f.loss).tick,late:arms.once.find(f=>f.loss).tick}),
  });
}
