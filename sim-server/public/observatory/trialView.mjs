import { NodeType as N } from '../full-sim/js/classes/constants.js';
import playTrial from './trialPlayer.mjs';
import trialRoutes from './trialRoutes.mjs';
import { saveTrial } from './trialExport.mjs';
import { compareWorld } from './session.mjs';
import { icon } from './icons.mjs';

const options = {
  bearing: ['Reverse one food bearing', 'Follow the first new food particle this animal sees outside the reach of its mouths. For up to 60 ticks, the second brain receives the opposite direction whenever it sees that particle. Distance and brightness stay true. The particle moves freely in both worlds.', 'Direction reversed', 'ticks with a reversed bearing'],
  learning: ['Hold later learning', 'Keep the first training batch in both copies. Then undo new policy weights for this animal alone. Its senses, memory, energy forecasts and exploratory choices stay active.', 'Later learning held', 'training batches rolled back'],
  motor: ['Block propulsion', 'Let this animal command its jets and swimmers and pay for the effort. Block their push on the body and on the water. Currents, muscles and collisions still move it. If both copies have mouths, compare food along their paths.', 'Propulsion blocked', 'motor requests blocked'],
  vision: ['Mute food vision', 'Blank only this animal’s optical readings of plankton and remains before the brain samples them. Food stays in the water. The animal can still feel, smell and eat it.', 'Food vision muted', 'ticks with a reading hidden'],
};
const full=n=>n.toLocaleString('en-US');

export async function trialDialog({source,session,world,id,syncClock}) {
  const dialog=document.getElementById('trialDialog'), stage=document.getElementById('trialStage');
  if (document.querySelector('dialog[open]')) return;
  const el=s=>stage.querySelector(s);
  let ended=false, job, file;
  dialog.addEventListener('close',()=>{
    ended=true;
    job?.abort();
    file=null;
    stage.replaceChildren();
  },{once:true});
  stage.innerHTML='<h2 id="trialTitle">Pausing at a complete tick…</h2>';
  dialog.showModal();
  await syncClock();
  if (ended || !dialog.open) return;
  const b=world.living.get(id), start=world.tick;
  if (!b) { el('h2').textContent='This animal died before the pause.'; return; }
  const available=world.development?.trialOptions ?? [];
  if (!available.length) {
    el('h2').textContent='No controller or propulsion to test yet.';
    return;
  }
  stage.innerHTML=`<div class="trial-header"><div>EXPERIMENT　/　#${id}　·　TICK ${full(start)}</div>
    <h2 id="trialTitle">Two futures for one animal</h2></div>
    <form class="trial-form">
      <label>Change in the second copy<select id="trialMode">${available.map(k=>'<option value="'+k+'">'+options[k][0]+'</option>').join('')}</select></label>
      <label>Duration<select id="trialTicks">${[120,300,600].map(t=>'<option value="'+t+'">'+t+' ticks</option>').join('')}</select></label>
      <button class="primary" id="trialRun" type="submit">Run both</button>
    </form>
    <p id="trialExplain"></p>
    <div id="trialOutput"></div>`;
  const output=el('#trialOutput'), mode=el('#trialMode'), ticks=el('#trialTicks'), run=el('#trialRun');
  function reset() {
    job?.abort();
    el('#trialExplain').textContent=options[mode.value][1];
    output.innerHTML='<p class="trial-info">Your world stays paused. Two temporary copies run one at a time with all organisms, water and physics active. Large worlds can take several minutes. Close to discard the copies and return to the same tick.</p>';
    run.textContent='Run both';
  }
  reset();
  mode.onchange=ticks.onchange=reset;
  el('form').onsubmit=async event=>{
    event.preventDefault();
    if (run.disabled) return;
    job?.abort();
    job=new AbortController();
    const {signal}=job;
    run.disabled=mode.disabled=ticks.disabled=true;
    run.textContent='Running…';
    output.innerHTML='<div id="trialStatus" role="status"></div><progress max="1"></progress><p>Original paused at tick '+full(start)+'. Close to cancel.</p>';
    const status=el('#trialStatus'), bar=el('progress');
    const show=(label,f)=>{
      status.textContent=label+' · '+Math.round(f*100)+'%';
      bar.value=f;
    };
    try {
      show('Copying the starting world',0);
      file??=await session.save(f=>show('Copying the starting world',f));
      if (signal.aborted) return;
      const result=await compareWorld(source,file,{id,mode:mode.value,ticks:Number(ticks.value),start},signal,
        ({phase,loading,fraction})=>show((phase?'2 / 2　':'1 / 2　')+
          (loading?'Restoring the starting world':phase?options[mode.value][2]:'Ordinary'),fraction));
      if (signal.aborted) return;
      const assets={ N, icons:{play:icon('play'),pause:icon('pause')}, treatment:options[result.mode] };
      playTrial(output,result,signal,assets,trialRoutes);
      const save=document.createElement('button');
      save.id='trialSave';
      save.className='secondary';
      save.textContent='Save interactive replay';
      save.type='button';
      save.onclick=()=>saveTrial(result,assets);
      output.append(save);
      run.textContent='Run again';
    } catch (e) {
      if (!signal.aborted) {
        output.textContent='Comparison stopped. '+e.message;
        run.textContent='Retry';
      }
    } finally {
      if (!ended) run.disabled=mode.disabled=ticks.disabled=false;
    }
  };
}
