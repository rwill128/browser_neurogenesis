import { NodeType as N } from '../full-sim/js/classes/constants.js';
import playTrial from './trialPlayer.mjs';
import trialRoutes from './trialRoutes.mjs';
import { saveTrial } from './trialExport.mjs';
import { compareWorld } from './session.mjs';
import { icon } from './icons.mjs';
import { cues } from './historyCues.mjs';
import { approachWindow } from './trialApproach.mjs';
import { mouthPicker, outletPicker } from './outletPicker.mjs';
import { outletMotion } from './outletMotion.mjs';
import outletPlot from './outletPlot.mjs';
import reachPlot from './reachPlot.mjs';
import { matchesSupport } from './structuralView.mjs';
import { inheritanceTreatment } from './firstController.mjs';

const options = {
  silence: ['Mute brain adjustments', 'In the second copy, the brain can no longer adjust the strength or direction of new commands. The inherited rhythm, direct reactions and existing commands stay active. Sensing, learning rules and brain upkeep stay the same.', 'Brain adjustments muted', 'ticks with a brain adjustment muted'],
  freeze: ['Freeze new learning', 'Keep what this animal has learned up to the pause. In the second copy, its brain still senses, remembers and adjusts movement, but new experience cannot change its connection weights.', 'Learning frozen', 'learning updates prevented'],
  bearing: ['Reverse one food bearing', 'Follow the first new food particle this animal sees outside the reach of its mouths. For up to 60 ticks, the second brain receives the opposite direction whenever it sees that particle. Distance and brightness stay true. The particle moves freely in both worlds.', 'Direction reversed', 'ticks with a reversed bearing'],
  inheritance: inheritanceTreatment,
  learning: ['Hold later learning', 'Keep the first training batch in both copies. Then undo new policy weights for this animal alone. Its senses, memory, energy forecasts and exploratory choices stay active.', 'Later learning held', 'training batches rolled back'],
  motor: ['Block propulsion', 'Let this animal command its jets and swimmers and pay for the effort. Block their push on the body and on the water. Currents, muscles and collisions still move it. If both copies have mouths, compare food along their paths.', 'Propulsion blocked', 'motor requests blocked'],
  mouth: ['Block one mouth', 'Choose one mouth on the starting body. Only its uptake of plankton and remains will be blocked. The cell still registers contact, and seed feeding and other mouths work normally.'],
  vision: ['Mute food vision', 'Blank only this animal’s optical readings of plankton and remains before the brain samples them. Food stays in the water. The animal can still feel, smell and eat it.', 'Food vision muted', 'ticks with a reading hidden'],
};
const full=n=>n.toLocaleString('en-US');

export function historyTreatment(key,initial=false) {
  const [label,meaning]=cues[key];
  if (initial) return [label+' · original weights',meaning+
    ' For this signal alone, the second copy uses the motor connections as they first developed. Both copies keep their senses, memories and ongoing learning.',
    label+' · original weights','ticks with a change to a motor mean'];
  return ['Mute '+label.toLowerCase()+' history',meaning+
    ' In the second copy, mute only its normalized changes on the short path to the motors. The recurrent brain still gets the reading. Both animals keep learning.',
    label+' history muted','ticks with a nonzero signal muted'];
}

export async function trialDialog({source,session,world,id,syncClock,preferredCue,preferredOutlet,preferredMark}) {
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
  if (world.buffers && world.selectedId!==id) {
    el('h2').textContent='The selection changed. Reopen the experiment from the organism.';
    return;
  }
  const available=world.development?.trialOptions ?? [];
  // The worker may have finished another step before it paused. Never
  // follow a compacted cell number to an unrelated motor or silently
  // broaden a single-cell request to all propulsion.
  const requested=preferredOutlet!==undefined || preferredMark!==undefined;
  const stale=preferredMark!==undefined && (!matchesSupport(world,b,preferredMark) ||
    (preferredMark.index+1!==preferredOutlet && !preferredMark.lost.has(preferredOutlet-1)));
  const pickers={
    motor:available.includes('motor') && outletPicker(b,stale ? null : preferredOutlet),
    mouth:available.includes('mouth') && mouthPicker(b,undefined,world.development.ages),
  };
  if (requested && !pickers.motor) {
    el('h2').textContent='No matching motor at the pause. Choose a living jet or swimmer.';
    return;
  }
  const keys=world.development?.responses?.cues?.filter(k=>Object.hasOwn(cues,k)) ?? [];
  const group=initial=>'<optgroup label="'+(initial?'Test lifetime learning':'Mute one sensory history')+'">'+
    keys.map(k=>'<option value="'+(initial?'receipt-':'history-')+k+'">'+historyTreatment(k,initial)[0]+'</option>').join('')+'</optgroup>';
  const history=keys.length && available.includes('learning')
    ? (world.development.responses.retained!=null ? group(true) : '')+group(false) : '';
  if (!available.length) {
    el('h2').textContent='No controller, motor or mouth to test yet.';
    return;
  }
  stage.innerHTML=`<div class="trial-header"><div>EXPERIMENT　/　#${id}　·　TICK ${full(start)}</div>
    <h2 id="trialTitle">Two futures for one animal</h2></div>
    <form class="trial-form">
      <label>Change in the second copy<select id="trialMode">${available.map(k=>'<option value="'+k+'">'+options[k][0]+'</option>').join('')}${history}</select></label>
      <label>Duration<select id="trialTicks">${[120,300,600].map(t=>'<option value="'+t+'">'+t+' ticks</option>').join('')}</select></label>
      <button class="primary" id="trialRun" type="submit">Run both</button>
    </form>
    ${pickers.motor?.html ?? ''}
    ${pickers.mouth?.html ?? ''}
    <p id="trialExplain"></p>
    <div id="trialOutput"></div>`;
  const output=el('#trialOutput'), mode=el('#trialMode'), ticks=el('#trialTicks'), run=el('#trialRun');
  const outlet=el('#trialOutletPicker'), mouth=el('#trialMouthPicker');
  if (requested) mode.value='motor';
  else if (preferredCue && keys.includes(preferredCue) && mode.querySelector('option[value="receipt-'+preferredCue+'"]'))
    mode.value='receipt-'+preferredCue;
  const selectedCue=()=>mode.value.split('-')[1];
  const treatment=()=>selectedCue() ? historyTreatment(selectedCue(),mode.value.startsWith('receipt-')) :
    pickers[mode.value]?.treatment ?? options[mode.value];
  function reset() {
    job?.abort();
    if (outlet) outlet.hidden=mode.value!=='motor';
    if (mouth) mouth.hidden=mode.value!=='mouth';
    run.disabled=Object.hasOwn(pickers,mode.value) && !pickers[mode.value]?.ready;
    el('#trialExplain').textContent=run.disabled && mode.value==='motor'
      ? 'The opening anatomy changed. Choose a motor on this body before running the comparison.'
      : mode.value==='mouth' && !pickers.mouth ? 'No mouth could be identified on the starting body.'
      : treatment()[1];
    output.innerHTML='<p class="trial-info">Your world stays paused. Two temporary copies run one at a time with all organisms, water and physics active. Large worlds can take several minutes. Close to discard the copies and return to the same tick.</p>';
    run.textContent='Run both';
  }
  if (pickers.motor) pickers.motor.bind(outlet,reset);
  if (pickers.mouth) pickers.mouth.bind(mouth,reset);
  reset();
  mode.onchange=ticks.onchange=reset;
  el('form').onsubmit=async event=>{
    event.preventDefault();
    if (run.disabled) return;
    job?.abort();
    const description=treatment();
    const picker=pickers[mode.value];
    const request={id,mode:mode.value.split('-')[0],cue:selectedCue(),ticks:Number(ticks.value),start,
      ...picker?.options};
    job=new AbortController();
    const {signal}=job;
    run.disabled=mode.disabled=ticks.disabled=true;
    picker?.lock(true);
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
      const result=await compareWorld(source,file,request,signal,
        ({phase,loading,fraction})=>show((phase?'2 / 2　':'1 / 2　')+
          (loading?'Restoring the starting world':phase?description[2]:'Ordinary'),fraction));
      if (signal.aborted) return;
      if (result.outlet!==request.outlet) throw new Error('The replay did not match the chosen motor.');
      if (result.mouth!==request.mouth) throw new Error('The replay did not match the chosen mouth.');
      const assets={ N, icons:{play:icon('play'),pause:icon('pause')}, treatment:description,
        ...(result.outlet && { motion:outletMotion(result) }),
        approach:approachWindow(result) };
      playTrial(output,result,signal,assets,trialRoutes,outletPlot,reachPlot);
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
      if (!ended) {
        run.disabled=mode.disabled=ticks.disabled=false;
        picker?.lock(false);
      }
    }
  };
}
