import { recordedThorn } from './weaponState.mjs';
import { isThorn, isSurfaceThorn } from '../full-sim/js/classes/weaponGenes.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { FILTER_RULES, usesFilterWeb, MIN_MUCUS, validWebState } from '../full-sim/js/classes/filterGenes.mjs';
import { DEPLOYED } from '../full-sim/js/engine/filterShape.mjs';

// One sparse record per affected animal. Read the endpoint roles straight
// from the packed geometry so a search needn't decode every recorded mesh.
export function readFilter(row, body, rules, tick, count, role) {
  if (!Array.isArray(row) || row.length < 3 || row.length > 3+2*count ||
      row.length % 2 !== 1 || (row[1] === null && row.length === 3))
    throw Error('Invalid filter record.');
  const [, web, mucus] = row;
  if (web !== null) {
    if (!usesFilterWeb(rules) || !Number.isFinite(mucus) || mucus < MIN_MUCUS || mucus > 1 ||
        !validWebState(web, tick, i => i < count && role(i) === NodeType.EATER))
      throw Error('Invalid filter membrane.');
    body.filterWeb = web;
    body.mucus = mucus;
  } else if (mucus !== null) throw Error('Invalid filter record.');
  let last = -1;
  for (let k = 3; k < row.length; k+=2) {
    const i = row[k], value = row[k+1];
    if (!Number.isSafeInteger(i) || i <= last || i >= count || (role(i) !== NodeType.PREDATOR && !recordedThorn(body.weaponState,i)) ||
        !Number.isFinite(value) || !(value > 0 && value <= 1)) throw Error('Invalid fouled fang.');
    (body.fouledFangs ??= [])[i] = value;
    last = i;
  }
}

export const filterChoices = [
  ['filterOpen', 'Open filter membrane'],
  ['filterLoaded', 'Filter holding food'],
  ['filterFed', 'Fed through a filter'],
  ['filterTorn', 'Torn filter'],
  ['fouled', 'Fouled fang or thorn'],
];
export const openFilter = web => web?.a >= 0 && web.integrity >= DEPLOYED;
const hasCargo = web => web.load >= .01;

export const filterAvailable = (rules, key) =>
  key === 'fouled' ? rules >= FILTER_RULES : usesFilterWeb(rules);

export function filterMatch(world, body, key) {
  if (!filterAvailable(world.rules, key)) return false;
  const web = body.filterWeb;
  if (key === 'fouled') return world.buffers ? !!body.fouledFangs : body.massPoints.some(p => p.fouling > 0);
  if (key === 'filterOpen') return openFilter(web);
  if (key === 'filterLoaded') return openFilter(web) && hasCargo(web);
  if (key === 'filterFed') return web?.meals > 0;
  if (key === 'filterTorn') return web?.a >= 0 && web.tears > 0 && !openFilter(web);
  return false;
}

function percent(v) {
  return v > 0 && v < .01 ? '&lt;1%' : v < 1 && v > .99 ? '&gt;99%' : Math.round(100*v)+'%';
}
const energy = n => n > 0 && n < .01 ? '&lt;0.01' : n.toFixed(2);

export function filterPanel(world, body, reading) {
  if (!(world.rules >= FILTER_RULES)) return;
  const web = usesFilterWeb(world.rules) ? body.filterWeb : undefined;
  const thorn = p=>isThorn(p) || isSurfaceThorn(p,world.rules);
  let fangRows = '', filterRows = '', status;
  if (filterMatch(world,body,'fouled')) {
    const cells = body.massPoints;
    for (let i = 0; i < cells.length; i++) {
      const fouling = world.buffers ? body.fouledFangs[i] : cells[i].fouling;
      if (fouling > 0) fangRows += reading((thorn(cells[i])?'Thorn ':'Fang ')+(i+1), percent(fouling)+' fouled');
    }
    if (cells.some(thorn)) fangRows += '<p>Buildup on the tip reduces cutting power. Cleaning costs the cell energy.</p>';
    else fangRows += '<p>Buildup on the tip weakens the bite. Cleaning costs the cell energy. Low reserves and cyan can weaken it further.</p>';
  }
  if (web) {
    const active = web.a >= 0;
    status = !active ? 'Detached' : !openFilter(web) ? (web.tears ? 'Torn' : 'Building') :
      hasCargo(web) ? 'Holding food' : 'Open';
    if (active) {
      const a = body.massPoints[web.a].pos, b = body.massPoints[web.b].pos;
      const width = Math.hypot(a.x-b.x,a.y-b.y);
      filterRows += reading('Mouths '+(web.a+1)+' and '+(web.b+1), width.toFixed(1)+' apart') +
        reading('Integrity', percent(web.integrity)) + reading('Food held',energy(web.load));
    }
    filterRows += reading('Capture events',web.caught.toLocaleString('en-US')) +
      reading('Energy delivered',energy(web.meals)) + reading('Energy spent',energy(web.cost)) +
      reading('Tears',web.tears.toLocaleString('en-US'));
    if (web.spilled) filterRows += reading('Energy spilled',energy(web.spilled));
    filterRows += '<p>This older world still simulates mouth filters. Totals cover this animal’s life.</p>';
    filterRows += reading('Inherited mucus',percent(body.mucus ?? body.surfaceGenes.mucus));
  }
  if (!web && !fangRows) return;
  const title = web ? 'Filter membrane' : body.massPoints.some(thorn) ? 'Tip fouling' : 'Fang fouling';
  const summary = status ?? 'Cleaning';
  const html = '<section class="block" id="filterFeeding" tabindex="-1"><div class="sectionhead"><h2>'+title+
    '</h2><small>'+summary+'</small></div>'+filterRows+fangRows+'</section>';
  return { title, summary, html };
}

export function canvasFouling(ctx, p, amount, z) {
  ctx.save();
  ctx.lineWidth = Math.max(.2*p.radius,.8/z);
  ctx.strokeStyle = '#f1bdff';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(p.pos.x, p.pos.y, p.radius*.53, Math.PI*.5, Math.PI*(.5+2*amount));
  ctx.stroke();
  ctx.restore();
}
