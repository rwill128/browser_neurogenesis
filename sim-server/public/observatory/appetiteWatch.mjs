import { APPETITE_RULES } from '../full-sim/js/classes/motionGene.mjs';
import { usesRhythm } from './adaptiveView.mjs';

export const supportsAppetite = w => w.rules >= APPETITE_RULES && usesRhythm(w.controller);
export const appetiteChoices = [
  ['mixedMeals','Weighing food against prey'],
  ['favorFood','Food signal outweighs prey'],
  ['favorPrey','Prey signal outweighs food'],
  ['mealShift','Preference reversed from baseline'],
];
export const appetiteKeys = new Map(appetiteChoices.map(([key],i) => [key,1<<i]));

// A reversal compares two shares for this decision, never two ticks or two
// different prey. At a tie neither signal won, even if both were present.
function flags(r) {
  const prey = r.preyShare-.5;
  return 1 | (prey>0 ? 4 : prey<0 ? 2 : 0) | (prey*(r.baseline-.5)<0 ? 8 : 0);
}
export const validAppetiteBits = n => n===1 || n===3 || n===5 || n===11 || n===13;
const recent = (w,r) => r && Number.isSafeInteger(r.tick) && r.tick>=0 && r.tick<=w.tick &&
  w.tick-r.tick<=12 && w.living.has(r.preyId);
const unit = v => Number.isFinite(v) && v>=0 && v<=1;
const sessions = new WeakMap();

// Sample the command once, before either target moves. Keep only scalars
// and never hold a particle or another animal alive for the inspector.
export function startAppetiteWatch(w) {
  const grid = w.state?.spatialGrid;
  if (!grid || typeof w.step!=='function' || !supportsAppetite(w)) return;
  const existing = sessions.get(grid);
  if (existing) return existing;
  if (grid.watchAppetite) return;
  const rows = new WeakMap();
  function sample(body,cue) {
    if (!cue) { rows.delete(body); return; }
    let r = rows.get(body);
    if (!r) { r={}; rows.set(body,r); }
    r.tick = grid.surfaceTick;
    r.preyId = cue.preyId;
    r.seed = cue.seed;
    r.hunger = cue.hunger;
    r.foodValue = cue.foodValue;
    r.preyValue = cue.preyValue;
    r.exposure = cue.exposure;
    r.preyShare = cue.preyShare;
    r.baseline = cue.baseline;
    r.weight = cue.weight;
  }
  Object.defineProperty(grid,'watchAppetite',{value:sample,configurable:true});
  sessions.set(grid,rows);
  return rows;
}

export function readAppetite(w,b,r) {
  if (!b || !r || !supportsAppetite(w) || !Number.isSafeInteger(r.preyId) || r.preyId<0 ||
      r.preyId===b.id || !recent(w,r) || typeof r.seed!=='boolean' ||
      !unit(r.hunger) || !unit(r.exposure) || !unit(r.foodValue) || !unit(r.preyValue) ||
      !unit(r.preyShare) || !unit(r.baseline) || !unit(r.weight)) return null;
  return r;
}

export function appetiteDetail(w,b) {
  if (!b || !supportsAppetite(w) || w.living.get(b.id)!==b) return;
  if (w.buffers) return w.selectedId===b.id ? readAppetite(w,b,w.appetiteCue) ?? undefined : undefined;
  const row = readAppetite(w,b,startAppetiteWatch(w)?.get(b));
  if (row) return {...row};
}

// Only the selected animal needs both quantities and the target's ID.
// Everyone else sends four bits in the existing population scan.
export function appetiteActivity(w,b,rows) {
  if (w.buffers) return b.appetiteActivity ?? 0;
  const r = (rows ?? startAppetiteWatch(w))?.get(b);
  return recent(w,r) ? flags(r) : 0;
}

const percent = x => x>0 && x<.001 ? '&lt;0.1%' : x<1 && x>.999 ? '&gt;99.9%' : Number((100*x).toFixed(1))+'%';
const strength = x => Math.abs(x)<.01 ? '&lt;0.01' : Math.abs(x).toFixed(2);
const preference = x => x>0 ? 'Prey' : x<0 ? 'Food' : 'Neither';

// Show the direction of each pressure separately. Display the controller's
// actual shares rather than reconstructing the decision from rounded genes.
export function appetitePanel(g,r) {
  if (!g?.foodSense || !g.preySense ||
      ![g.mealBias,g.hungerBias,g.mealValue,g.preyExposure].every(n=>Number.isFinite(n) && Math.abs(n)<=1)) return '';
  function line(label, gene, sample, effect, tendency = preference(gene)) {
    const favor = preference(effect);
    return `<tr>
      <th scope="row">${label}${sample ? '<small>'+sample+'</small>' : ''}</th>
      <td>${gene ? tendency+' '+strength(gene) : 'Off'}</td>
      ${r ? '<td data-lean="'+favor+'">'+favor+'</td>' : ''}
    </tr>`;
  }
  const food = r?.seed ? 'Seed' : 'Food';
  const valueBias = g.mealValue>0 ? 'Richer' : 'Poorer';
  return `<div id="appetiteSteering">
    <div class="sectionhead"><h3>Food and prey steering</h3>${r ? '<small>Tick '+r.tick.toLocaleString()+'</small>' : ''}</div>
    ${r ? `<div class="meal-shares">
      <b data-lean="Food">${food} ${percent(1-r.preyShare)}</b>
      <b data-lean="Prey">Prey #${r.preyId} · ${percent(r.preyShare)}</b>
    </div>
    <div class="meal-scale" aria-hidden="true">
      <i style="width:${100*r.preyShare}%"></i><b style="right:${100*r.baseline}%"></b>
    </div>
    <small>White mark at baseline · ${percent(r.baseline)} prey</small>` :
    '<small>Waiting for both signals in one movement command.</small>'}
    <table aria-label="Feeding priorities">
      <thead><tr><th scope="col">Signal</th><th scope="col">Inherited</th>${r ? '<th scope="col">Favors</th>' : ''}</tr></thead>
      <tbody>
        ${line('Base bias', g.mealBias, null, g.mealBias)}
        ${line('Hunger', g.hungerBias, r && percent(r.hunger), r && g.hungerBias*(2*r.hunger-1))}
        ${line(food+' / prey value', g.mealValue, r && r.foodValue.toFixed(2)+' / '+r.preyValue.toFixed(2),
            r && g.mealValue*(r.preyValue-r.foodValue), valueBias)}
        ${line('Exposure', g.preyExposure, r && percent(r.exposure), r && g.preyExposure*(2*r.exposure-1))}
      </tbody>
    </table>
    <small>Inherited strengths run from 0 to 1. Below 50% hunger or exposure, that response reverses. A thinner shell means more exposure.</small>
    ${r ? '<small>Together the two signals use '+percent(r.weight)+' of steering.</small>' : ''}
  </div>`;
}
