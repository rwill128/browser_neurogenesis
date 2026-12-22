import { groundAt, plantedFoot } from '../full-sim/js/engine/land.mjs';
import { makeShapeReader } from './displayGeometry.mjs';

// Classify an animal by all its living cells. A long arm reaching the
// surf puts the animal on the shore even when its centre is inland.
export function location(fluid, points) {
  let dry = true, wet = true, planted = 0;
  for (const p of points) {
    const g = groundAt(fluid, p.pos.x, p.pos.y);
    if (g > 0) wet = false;
    if (g < 1) dry = false;
    if (plantedFoot(fluid,p)) planted++;
  }
  return { zone: wet ? 'water' : dry ? 'land' : 'shore', planted };
}

export function placeName(w, {x, y}) {
  const region = w.regions.regionAt(x,y);
  if (!w.fluid.land) return region.name;
  const ground = groundAt(w.fluid, x, y);
  const surface = ground >= 1 ? 'Land' : ground > 0 ? 'Shore' : 'Sea';
  return surface + ' · Region ' + (region.id+1);
}

const names = { water:'In water', shore:'At the shore', land:'On land' };

export function footingLabel(w, body) {
  const { zone, planted } = location(w.fluid, body.massPoints);
  return names[zone] + (planted ? ' · ' + planted + (planted === 1 ? ' foot planted' : ' feet planted') : '');
}

export function shoreGroups(w) {
  const groups = { water:[], shore:[], land:[], planted:[] };
  const read = makeShapeReader();
  for (const b of w.population) {
    const { zone, planted } = location(w.fluid, read(b).massPoints);
    groups[zone].push(b);
    if (planted) groups.planted.push(b);
  }
  return groups;
}

export function showShore(element, w) {
  element.hidden = !w.fluid.land;
  if (element.hidden) return;
  const groups = shoreGroups(w);
  for (const button of element.querySelectorAll('[data-zone]')) {
    const n = groups[button.dataset.zone].length;
    button.disabled = !n;
    button.querySelector('b').textContent = n.toLocaleString();
  }
}
