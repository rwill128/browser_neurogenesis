import { mapChoiceView } from './mapChoiceView.mjs';
import { recoilView } from './recoilView.mjs';
import { BODY_MAP_RULES } from '../full-sim/js/classes/bodyMap.mjs';
import { NodeType as N } from '../full-sim/js/classes/constants.js';
import { EYE_REACH } from './dimensions.mjs';
import { focusedEye } from './receptorView.mjs';
import { tissueColor } from './tissues.mjs';

// A body moves between sensing and display. Use only the actual decision
// vector, never the screen positions. A remap clears rawOutputs until the
// new layout has had its first complete sample.
export function inspectBodyMap(body, rules) {
  const nd = body.brain?.brainNode?.neuronData;
  if (!(rules >= BODY_MAP_RULES && nd?.bodyMapWidth && nd.pendingState && nd.rawOutputs)) return;
  return nd.pendingState.slice(nd.motionStart - nd.bodyMapWidth, nd.motionStart);
}

function unpack(values, i, signal=1) {
  const x = values[i], y = values[i+1];
  if (![x,y,signal].every(Number.isFinite) || !(signal > 0 && signal <= 1)) return;
  const length = signal*signal - x*x - y*y;
  if (length <= 0) return;
  const gain = EYE_REACH / Math.sqrt(length);
  // Forward is up and positive lateral points right.
  return { x:y*gain, y:-x*gain };
}

const distance = (a,b) => Math.hypot(b.x-a.x,b.y-a.y);

export function decodeMap(body, values, vision, rules) {
  if (!(rules >= BODY_MAP_RULES) || !Array.isArray(values) || !values.length) return;
  const focus = focusedEye(body,vision);
  const cells = [];
  let k = 0, aim, eye, mouth;
  for (const point of body.massPoints) {
    const pos = unpack(values,k);
    if (!pos) return;
    const cell = { ...pos, type:point.nodeType, id:cells.length+1 };
    cells.push(cell);
    k += 2;
    if (cell.type !== N.EYE) continue;
    if (focus?.cell === cell.id && focus.target >= 0) {
      aim = unpack(values,k,focus.signal);
      if (!aim || Math.abs(distance(cell,aim)-EYE_REACH*focus.range)>1e-6) return;
      eye = cell;
    }
    k += 2;
  }
  if (!cells.length || values.length !== k ||
      !values.every(n => Number.isFinite(n) && Math.abs(n) <= 1)) return;
  // These distances are for the observer. The controller has no nearest
  // mouth, interception point or heading-error signal.
  if (aim && focus.target === 0) {
    for (const p of cells) if (p.type === N.EATER && (!mouth || distance(p,aim)<distance(mouth,aim))) mouth=p;
  }
  return { cells, aim, eye, mouth };
}

export function bodyMapPanel(body, development, reading, rules, tick) {
  const map = decodeMap(body,development?.bodyMap,development?.vision,rules);
  if (!map) return '';
  const { cells, aim, eye, mouth } = map;
  const recoil = recoilView(cells,development,tick,reading);
  const f = x => x.toFixed(2);
  let extentX=8, extentY=8;
  for (const p of aim ? [...cells,aim] : cells) {
    extentX=Math.max(extentX,Math.abs(p.x));
    extentY=Math.max(extentY,Math.abs(p.y));
  }
  const scale = recoil ? Math.min(111/extentX,62/extentY) : Math.min(124/extentX,80/extentY);
  const pos = p => 'translate('+f(144+p.x*scale)+' '+f(112+p.y*scale)+')';
  const at = p => f(144+p.x*scale)+','+f(112+p.y*scale);
  const index = new Map(body.massPoints.map((p,i)=>[p,cells[i]]));
  let mesh = '';
  for (const s of body.springs) {
    const a=index.get(s.p1), b=index.get(s.p2);
    if (a && b) mesh += 'M'+at(a)+'L'+at(b);
  }
  const blue='#91d7ff', yellow='#ffd479', green='#75ebce';
  const link = (p,color) => '<path d="M'+at(p)+'L'+at(aim)+'" stroke="'+color+'" stroke-width="1.6" stroke-dasharray="4 3"/>';
  const nodes = cells.map(p => {
    const focus=p===eye || p===mouth;
    const color=tissueColor(p.type);
    return '<g transform="'+pos(p)+'"><circle r="'+(focus?7:Math.min(5,Math.max(2,1.3*scale)))+'" fill="'+color+'" stroke="#08131f" stroke-width="1.4"/>'+
      (focus?'<circle r="3" fill="#0a1928"/>':'')+'</g>';
  }).join('');
  const label = p => (p===eye?'Eye ':'Mouth ')+p.id+' to target';
  const value = p => distance(p,aim).toFixed(1)+' units';
  const row = p => reading('<span style="color:'+(p===eye?blue:yellow)+'">'+label(p)+'</span>',value(p));
  const visible = aim ? row(eye)+(mouth ? row(mouth) : '') : '';
  const legend = mouth ? 'Blue traces the eye’s view. Gold measures from the nearest mouth.' :
    aim ? 'Blue traces the eye’s view.' : 'Each dot marks a cell at the last decision.';
  const bar = [1,2,5,10,20,50,100,200].filter(v=>v*scale<=52).at(-1);
  return `<section class="block body-map">
    <div class="sectionhead"><h2>Body map</h2><small>${recoil?'Input and push':'Neural input'}</small></div>
    <figure class="contact-diagram">
    <svg viewBox="0 0 288 224" role="img" aria-label="Cell positions before movement. Forward is up. ${legend}${recoil?.legend ?? ''}">
      <path d="M144 25V202M12 112H276" stroke="#284356" stroke-dasharray="2 4"/>
      <path d="M140 26L144 21L148 26" fill="none" stroke="#9cb9d4"/>
      <text x="144" y="14" fill="#afc8df" font-size="10" text-anchor="middle">Forward</text>
      <path d="${mesh}" stroke="#50697d" stroke-width="2" fill="none"/>
      ${aim?link(eye,blue)+(mouth?link(mouth,yellow):''):''}
      ${nodes}
      ${recoil?.arrows(pos) ?? ''}
      ${aim?'<g transform="'+pos(aim)+'"><circle r="8" stroke="'+green+'" fill="#091422" fill-opacity=".45"/><circle r="3" fill="'+green+'"/></g>':''}
      ${bar?'<path d="M14 208v5h'+f(bar*scale)+'v-5" fill="none" stroke="#95adc5"/><text x="'+f(20+bar*scale)+'" y="215" font-size="10" fill="#95adc5">'+bar+(bar===1?' unit':' units')+'</text>':''}
    </svg>
    <figcaption>${legend}${recoil?.legend ?? ''} Forward follows the body as it turns.</figcaption></figure>
    ${visible}
    ${mapChoiceView(cells,development,rules)}
    ${recoil?.chart ?? ''}
  </section>`;
}
