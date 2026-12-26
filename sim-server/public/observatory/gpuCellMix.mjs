import { NodeType } from '../full-sim/js/classes/constants.js';
import { BLUE_ARMOR, VIOLET_POISON } from './gpuMorphology.mjs';
import { DIGESTER } from './gpuDigestion.mjs';
import { SWIVEL } from './gpuSwivel.mjs';
import { CELL_ROLES } from './gpuPopulation.mjs';

// Match the markings in the organ shader even when a rare type occupies
// less than one pixel of the distribution bar. Each cell has one role.
const types = {
  [-1]: ['Thorns','#ffedc4','<path d="M9 2 13 9 9 16 5 9Z" fill="#432c53"/>'],
  [NodeType.PREDATOR]: ['Fangs','#ff626d','<circle r="5" cx="9" cy="9" fill="none" stroke="#9d162b" stroke-width="1.5"/><circle r="2.5" cx="9" cy="9" fill="#ffe4cd"/>'],
  [NodeType.EATER]: ['Mouths','#ffbf53','<circle r="4.7" cx="9" cy="9" fill="#070e19"/>'],
  [NodeType.PHOTOSYNTHETIC]: ['Chloroplasts','#94d452','<path d="M2 7Q9 5 16 7M2 11Q9 9 16 11" stroke="#406a25" stroke-width="2" fill="none"/>'],
  [NodeType.NEURON]: ['Neurons','#b696ff','<circle cx="9" cy="9" r="3" fill="#f6dfff"/>'],
  [NodeType.EMITTER]: ['Emitters','#d64996','<path d="M9 6h.1M6 11h.1M12 11h.1" stroke="#ffc3df" stroke-width="4" stroke-linecap="round"/>'],
  [NodeType.SWIMMER]: ['Swimmers','#59dcc3','<path d="M3 8Q9 6 15 6M3 12Q9 10 15 10" stroke="#116262" stroke-width="2.5" fill="none"/>'],
  [NodeType.EYE]: ['Eyes','#74d9fa','<circle cx="9" cy="9" r="4" fill="#0a1424"/><circle cx="7" cy="7" r="1.5" fill="white"/>'],
  [NodeType.JET]: ['Jets','#579fff','<circle cx="9" cy="9" r="4" fill="#112e64" stroke="#bcf6ff" stroke-width="1.5"/>'],
  [NodeType.ATTRACTOR]: ['Attractors','#ffc18d','<path d="M4 5L7 9 4 13M14 5L11 9 14 13" fill="none" stroke="#663a26" stroke-width="2"/>'],
  [NodeType.REPULSOR]: ['Repulsors','#c8dbf1','<path d="M7 5L4 9 7 13M11 5L14 9 11 13" fill="none" stroke="#384c6e" stroke-width="2"/>'],
  [NodeType.FOOT]: ['Feet','#e28956','<path d="M5 11L11 6M8 14L14 9" stroke="#75352c" stroke-width="3" stroke-linecap="round"/>'],
  [BLUE_ARMOR]: ['Blue armor','#396bff','<path d="M9 2 15 5.5V12.5L9 16 3 12.5V5.5Z" fill="#2751ca" stroke="#adeaff" stroke-width="1.5"/>'],
  [VIOLET_POISON]: ['Poison','#ce87ff','<path d="M9 2Q18 14 9 14Q0 14 9 2" fill="#8e25cf" stroke="#ffe0ff"/>'],
  [DIGESTER]: ['Gut cells','#fb903c','<path d="M13 3C0 4 3 15 9 14Q12 14 13 3Z" fill="#91420c" stroke="#ffed8a" stroke-width="1.5"/>'],
  [SWIVEL]: ['Swivels','#ffc366','<circle cx="9" cy="9" r="5.5" fill="#122430" stroke="#c7682d"/><path d="M9 9L14 5" stroke="#79ffe5" stroke-width="2.4" stroke-linecap="round"/><circle cx="9" cy="9" r="2.3" fill="#ffda7d"/>'],
};

export function cellRows({ cells, cellCounts, carrierCounts }) {
  if (!cells) return [];
  return CELL_ROLES.filter(role => cellCounts[role+1]>0).map(role => {
    const [name,color,mark] = types[role];
    const count = cellCounts[role+1], bodies = carrierCounts[role+1];
    const percent = count * 100 / cells;
    const share = percent<.01 ? '<0.01%' : percent>=99.95 && count<cells ? '>99.9%' :
      percent.toLocaleString(undefined,{maximumFractionDigits:percent<1 ? 2 : 1})+'%';
    return {role,name,color,mark,count,bodies,share};
  }).sort((a,b) => b.count-a.count || a.role-b.role);
}

export function showCellMix(section,census) {
  const rows = cellRows(census);
  const table = section.querySelector('tbody');
  const bar = section.querySelector('.cellBar');
  table.replaceChildren();
  bar.replaceChildren();
  section.querySelector('table').hidden = bar.hidden = !rows.length;
  section.querySelector('p').textContent = rows.length ?
    'Share of all live cells. Each body counts once per type. Select a row to browse.' : 'No living cells.';
  for (const {role,name,color,mark,count,bodies,share} of rows) {
    const segment = document.createElement('span');
    segment.style.flex = String(count);
    segment.style.background = color;
    segment.title = name+' · '+share;
    bar.append(segment);
    const row = table.insertRow();
    const label = document.createElement('th');
    label.scope = 'row';
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.role = role;
    if(role===SWIVEL) button.title='A swivel turns an arm. Its pointer follows the arm and turns mint while tracking a target.';
    if(role===NodeType.PHOTOSYNTHETIC) button.title='Browse chloroplasts and compare how much direct links and green dye improve light conversion.';
    button.setAttribute('aria-label','Browse organisms with '+name.toLowerCase());
    button.innerHTML = '<svg viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="8" fill="'+
      color+'"/>'+mark+'</svg><span class="cellName">'+name+'</span>';
    label.append(button);
    row.append(label);
    row.insertCell().textContent = count.toLocaleString();
    const part = row.insertCell();
    part.textContent = share;
    part.style.color = 'color-mix(in srgb, '+color+' 75%, white)';
    row.insertCell().textContent = bodies.toLocaleString();
  }
}
