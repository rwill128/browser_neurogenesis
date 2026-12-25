import { DYE_CHEMISTRY_RULES, DYE_BLOCK, dyeTarget, dyeActivity, inspectChemistry } from '../full-sim/js/classes/dyeChemistry.mjs';
import { NodeType as N } from '../full-sim/js/classes/constants.js';
import { tissueName } from './tissues.mjs';
import { weightChange } from './eyeResponseView.mjs';
import { DYE_LAYER, dyeColors as colors } from './dyeField.mjs';
import { PULSE_TICKS, mutualWashes, washedMaterials } from './surfacePulses.mjs';
import { cleanerWoundLabels, PUNCTURE_COLOR } from './surfaceDraw.mjs';
import { pointRole } from './displayGeometry.mjs';
import { recordedThorn } from './weaponState.mjs';

const pairKey=(a,b)=>Math.min(a,b)+'/'+Math.max(a,b);
const priority=r=>r.bite ? 7 : r.mutual ? 6 : r.lift ? 5 : r.sting && r.clean ? 4 : r.venom ? 3 : r.sting ? 2 : 1;
const order=(x,y)=>priority(y)-priority(x) || y.last-x.last || x.a-y.a || x.b-y.b;

// Group by direction before ranking. If A stings B and B washes A, neither
// has done both. Multiple sites may work on different cells of one partner.
function recentContacts(w,only) {
  if (!(w.rules>=158) || !w.surfacePulses?.length) return [];
  const bySource=new Map(), mutual=mutualWashes(w.surfacePulses);
  for (const pulse of w.surfacePulses) {
    const {tick,a,b,sting,clean,venomRemoved,lift}=pulse;
    const hit=pulse.bite?.tick<=w.tick ? pulse.bite.tick : 0;
    if (a===b || Math.max(tick,hit)<=w.tick-PULSE_TICKS || tick>w.tick || !w.living.has(a) || !w.living.has(b)) continue;
    if (only && !(a===only.a && b===only.b || b===only.a && a===only.b)) continue;
    const key=a+'/'+b;
    let r=bySource.get(key);
    if (!r) bySource.set(key,r={a,b});
    if (sting) {r.sting=tick;r.stingSite=pulse}
    if (clean) {
      r.clean=tick;
      r.wash=pulse;
      if(hit && hit>(r.bite??w.tick-PULSE_TICKS)){r.bite=hit;r.biteSite=pulse}
      if(mutual.has(pulse) && mutual.get(pulse)>(r.mutual??0)){r.mutual=mutual.get(pulse);r.mutualSite=pulse}
      if(lift && lift>(r.lift??0)){r.lift=lift;r.liftSite=pulse}
    }
    if (venomRemoved) {r.venom=tick;r.venomSite=pulse}
    r.last=Math.max(tick,r.bite??0,r.last??0);
  }
  return [...bySource.values()].sort(order);
}

// Read only the two displayed cells, including during a recording seek.
// In particular, don't expand a saved mesh to decide whether it has a fang.
function organ(w,id,i){
  const body=w.living.get?.(id);
  if(body?.source?.points){
    const nodeType=pointRole(body,i);
    return tissueName({nodeType,thorn:recordedThorn(body.weaponState,i)});
  }
  const p=body?.massPoints?.[i];
  return p && tissueName(p);
}

function washLabels(w,r,material) {
  const {a,i,b,j,series}=r;
  const source=organ(w,a,i),target=organ(w,b,j);
  if(!source || !target)return;
  if(material==='dye' && r.wash.dyeAfter>=DYE_BLOCK)
    return [source+' removed dye',target+(r.tick===w.tick?' still blocked':' blocked at wash')];
  // Only compare readings immediately on either side of the same stroke.
  // Recoating and circulation can both change the next opening reading.
  const pct=v=>v===1?'100':v===0?'0':v<.01?'<1':v>.99?'>99':String(Math.round(100*v));
  const before=pct(series.before),after=pct(series.after);
  const effect=before===after ? after+'% active' : before+' → '+after+'% active';
  return [source+' removed '+material,target+' '+effect];
}

export function chemistryLabels(w,pair) {
  const [r]=recentContacts(w,pair);
  if (!r) return;
  const wash=r.venomSite??r.wash;
  const material=wash && washedMaterials(wash)[0];
  const detail=wash?.series && material && washLabels(w,wash,material);
  const tags=r.bite ? cleanerWoundLabels(r.biteSite.bite) :
    r.mutual ? ['Washed each other','Washed each other'] : r.lift ? ['Washed off dye','Dye block lifted'] :
    r.sting && r.clean ? ['Stung and cleaned','Received both'] :
    r.sting ? ['Stung partner','Was stung'] : detail ? detail :
    r.venom ? ['Removed venom','Venom reduced'] : material ?
      ['Removed '+material,material[0].toUpperCase()+material.slice(1)+' reduced'] : ['Cleaned partner','Was cleaned'];
  const source=r.a===pair.a?0:1;
  // A combined sting and wash can involve different cells on each side.
  const site=r.biteSite ?? r.mutualSite ?? r.liftSite ?? (r.sting && r.clean ? null : r.stingSite ?? wash);
  const slots=site && (source ? [site.j,site.i] : [site.i,site.j]);
  const tone=r.biteSite?.bite.thorn ? PUNCTURE_COLOR : site?.sting || !site && r.sting?'#ff98c9':'#6cedff';
  return {tags:source ? tags.reverse() : tags,source,slots,tone};
}

// Each unordered pair gets one stop. Keep the direction and exact
// contact surfaces of the highest-ranked interaction within that pair.
export function chemistryChoices(w) {
  const seen=new Map();
  for (const r of recentContacts(w)) {
    const key=pairKey(r.a,r.b);
    if (!seen.has(key)) seen.set(key,r);
  }
  return [...seen.values()];
}

// An update during pointer-down must never redirect a click to another
// pair, a reversed interaction, or an earlier sample after a seek.
export function chemistryStillLive(w,shown) {
  const live=shown && recentContacts(w,shown).find(r=>r.a===shown.a);
  return !!live && (!shown.bite || shown.biteSite.bite.thorn===live.biteSite?.bite.thorn) &&
    ['sting','clean','venom','lift','bite','mutual'].every(k=>!shown[k] || live[k]>=shown[k]);
}

export function showChemistryWatch(button,w,shown,active) {
  const action=button.querySelector('b'), ids=button.querySelector('span'), label=button.querySelector('small');
  // Avoid moving the controls below this row whenever a mark fades.
  // Recordings without surface events keep their original layout.
  if (!(w.rules>=158)) button.hidden=true;
  else if (shown) button.hidden=false;
  button.disabled=button.hidden || !shown;
  const sting=!!shown?.sting && !shown.lift && !shown.bite && !shown.mutual;
  button.dataset.effect=sting?'sting':'wash';
  action.textContent=!shown?'Watch contact':(active?'Next ':'Watch ')+(sting?'sting':'cleaning');
  ids.textContent=shown?'#'+shown.a+' → #'+shown.b:'';
  if (!shown) {label.textContent='No recent sting or wash';return}
  if (shown===active) action.textContent='Refocus';
  if(shown.bite || shown.mutual){
    const age=w.tick-(shown.bite||shown.mutual);
    const thorn=shown.biteSite?.bite.thorn;
    label.textContent=(thorn?'Thorn pierced its cleaner':shown.bite?'Fang bit its cleaner':'Washed each other')+
      (age?' · '+age+(age===1?' tick ago':' ticks ago'):' this tick');
    ids.textContent=shown.bite?'#'+shown.b+(thorn?' pierced #':' bit #')+shown.a:'#'+shown.a+' ↔ #'+shown.b;
    return;
  }
  if (sting && shown.clean && shown.sting!==shown.clean) {
    label.textContent='Stung and cleaned · last '+PULSE_TICKS+' ticks';
    return;
  }
  const age=w.tick-(shown.lift || shown.sting || shown.venom || shown.clean);
  const material=shown.wash && washedMaterials(shown.wash)[0];
  label.textContent=(shown.lift?'Dye block lifted':sting && shown.clean?'Stung and cleaned':
    shown.venom?'Removed venom':sting?'Venom bound':material?'Removed '+material:'Cleaned')+
    (age?' · '+age+(age===1?' tick ago':' ticks ago'):' this tick');
}

export function chemistryFinder(button,{current,tracking,track,notify}) {
  let shown,painted,watching;
  function reset(){
    shown=painted=watching=null;
    button.hidden=button.disabled=true;
  }
  function refresh(){
    const w=current(),pair=tracking();
    if (!(w.rules>=158)) return reset();
    if (button.matches(':active') || (w.version!=null && painted===w.version && pair===watching)) return;
    painted=w.version;
    watching=pair;
    const list=chemistryChoices(w);
    const active=pair && list.find(r=>pairKey(pair.a,pair.b)===pairKey(r.a,r.b));
    shown=active ? list[(list.indexOf(active)+1)%list.length] : list[0];
    showChemistryWatch(button,w,shown,active);
  }
  button.onclick=()=>{
    const w=current();
    if (!chemistryStillLive(w,shown)) {
      notify('That contact is no longer visible.');
    } else track(shown.a,shown.b);
    painted=null;
    refresh();
  };
  return {reset,refresh};
}

export const dyeTints = Object.values(colors);
const wheel = ['Red', 'Amber', 'Green', 'Cyan', 'Blue', 'Violet'];
const nearest = hue => wheel[Math.round(hue / 60) % wheel.length];
const toxins = ['Cyan', 'Amber', 'Violet', 'Red'];
// A more saturated tint than the text and arcs, since the stain is
// translucent and often covers a complementary tissue (cyan on red).
const inks = Object.fromEntries(Object.entries({
  Cyan: '#09ebff', Amber: '#ffb41c', Violet: '#bc60ff', Red: '#ff3839',
}).map(([name, css]) => [name, {
  css,
  rgb: css.slice(1).match(/../g).map(pair => parseInt(pair, 16)/255),
}]));

// A stain belongs to this cell. The water around it can already be clear.
// Match the selected cell's 10% threshold and leave overview colors alone.
export function showBoundDye(world, b, z, layer) {
  return z>=1.5 && (layer===0 || layer===DYE_LAYER) && world.rules>=DYE_CHEMISTRY_RULES &&
    (!world.buffers || (world.hasDyeLoad && (b.dyeFlags & 1)));
}

export function stainInk(p) {
  if (p.dyeLoad >= .08 && !p.detached) return inks[dyeTarget(p.nodeType)];
}

export function stainHeight(p) {
  return 1-dyeActivity(p);
}

export function canvasStain(ctx, p, z) {
  const ink = stainInk(p);
  if (!ink) return;
  const r=.75*p.radius, fade=Math.min(1,(r*z-2)/4);
  if (!(fade>0)) return;
  const {x,y}=p.pos, loss=stainHeight(p), level=r*(1-2*loss);
  const edge=Math.sqrt(Math.max(0,r*r-level*level));
  const a=ctx.globalAlpha, start=Math.asin(level/r);
  ctx.beginPath();
  ctx.arc(x,y,r,start,Math.PI-start);
  ctx.globalAlpha=a*fade*.63;
  ctx.fillStyle=ink.css;
  ctx.fill();
  ctx.globalAlpha=a*fade;
  ctx.lineWidth=Math.max(.07*r,1/z);
  ctx.strokeStyle=ink.css;
  ctx.stroke();
  if (loss<1) {
    ctx.beginPath();
    ctx.moveTo(x-edge,y+level);
    ctx.lineTo(x+edge,y+level);
    ctx.strokeStyle='#f1fbff';
    ctx.stroke();
  }
  ctx.globalAlpha=a;
}
const fraction = v => Number.isFinite(v) && v >= 0 && v <= 1;
const bounded = (v, limit) => Number.isFinite(v) && Math.abs(v) <= limit;
const weights = a => a === null || (Array.isArray(a) && a.length === 6 && a.every(v => bounded(v, 2)));
const cell = (points, i) => Number.isSafeInteger(i) && i >= 0 && i < points.length;
const validLoss = row => fraction(row?.load) && fraction(row.activity);
const validCell = (points, r) => validLoss(r) && cell(points, r.index) &&
  toxins.includes(r.color) && dyeTarget(points[r.index].nodeType) === r.color;
const validMuscle = (points, r) => validLoss(r) && cell(points, r.a) && cell(points, r.b) && r.a !== r.b;
const validSensor = (points, r) => cell(points, r?.index) && points[r.index].nodeType === N.EYE &&
  bounded(r.hue, 360) && r.hue >= 0 && fraction(r.signal) && bounded(r.drive, 1) &&
  bounded(r.steer, Math.PI) && weights(r.learned) && weights(r.inherited);

// Worker details can arrive a frame after the user changes selection.
// Never map positions, cell indices or sensor labels from a previous animal.
export function showDyeEffects(world, focus, zoom, layer, pin, arc, line, dot) {
  if (world.dyes === false || !(world.rules >= DYE_CHEMISTRY_RULES) || !focus || pin || zoom < 1.5 ||
      (layer !== 0 && layer !== DYE_LAYER)) return;
  const state = world.buffers
    ? world.selectedId === focus.id && world.development?.chemistry
    : inspectChemistry(focus);
  if (!state) return;
  const points = focus.massPoints;
  if (Array.isArray(state.cells)) for (const r of state.cells) {
    if (!validCell(points, r) || r.activity > .9) continue;
    const p = points[r.index];
    arc(p.pos, p.radius * 1.12 + 3 / zoom, colors[r.color], 1 - r.activity);
  }
  if (Array.isArray(state.muscles)) for (const r of state.muscles) {
    if (!validMuscle(points, r) || r.activity > .9) continue;
    const a = points[r.a], b = points[r.b];
    const dx = b.pos.x - a.pos.x, dy = b.pos.y - a.pos.y, span = Math.hypot(dx, dy);
    if (span > a.radius + b.radius) line(a.pos.x + dx * a.radius / span, a.pos.y + dy * a.radius / span,
      b.pos.x - dx * b.radius / span, b.pos.y - dy * b.radius / span, colors.Violet);
  }
  if (Array.isArray(state.sensors)) for (const r of state.sensors) {
    if (!validSensor(points, r) || r.signal < .05) continue;
    const p = points[r.index];
    dot(p.pos.x + p.radius * .8, p.pos.y - p.radius * .8, colors[nearest(r.hue)]);
  }
}

const percent = n => n > 0 && n < .01 ? '&lt;1%' : n > .99 && n < 1 ? '&gt;99%' : Math.round(n * 100) + '%';
const signed = (v, digits) => (Number(v.toFixed(digits)) > 0 ? '+' : '') + v.toFixed(digits);
const swatch = name => '<i style="--dye:' + colors[name] + '"></i>' + name;
const bar = (color, value) => '<span class="dye-bar" style="--dye:' + colors[color] + ';--level:' + 100 * value + '%"></span>';

export function chemistryPanel(body, state) {
  if (!state || !toxins.every(color => fraction(state.resistance?.[color]))) return '';
  const { cells, sensors, muscles } = state;
  const points = body.massPoints;
  if (!Array.isArray(cells) || !Array.isArray(sensors) || !Array.isArray(muscles) ||
      cells.length + sensors.length > points.length || muscles.length > (body.springs?.length ?? 0) ||
      !cells.every(r => validCell(points, r)) || !sensors.every(r => validSensor(points, r)) ||
      !muscles.every(r => validMuscle(points, r))) return '';
  const affected = [];
  function tissue(label, dye, r) {
    if (r.activity >= 1) return;
    const loss = 1 - r.activity;
    affected.push(`<tr><th scope="row">${label}</th><td>${swatch(dye)}</td>
      <td>${percent(loss)}${bar(dye,loss)}</td></tr>`);
  }
  for (const r of cells) tissue(tissueName(points[r.index]) + ' ' + (r.index + 1), r.color, r);
  for (const r of muscles) tissue('Muscle ' + (r.a + 1) + '–' + (r.b + 1), 'Violet', r);
  return `<section class="block dye-response" id="dyeResponse">
    <div class="sectionhead"><h2>Dye response</h2><small>${affected.length ? 'Up to ' +
      percent(Math.max(...cells.concat(muscles).map(r => 1 - r.activity))) + ' loss' : 'No impairment'}</small></div>
    ${affected.length ? `<table aria-label="Activity lost to dye"><thead><tr><th>Tissue</th><th>Dye</th><th>Loss</th></tr></thead>
      <tbody>${affected.join('')}</tbody></table>` : ''}
    <small>Inherited resistance</small>
    <div class="dye-resistance">${toxins.map(c => `<span>${swatch(c)}<b>${percent(state.resistance[c])}</b></span>`).join('')}</div>
    ${sensors.length ? `<table aria-label="Dye receptors"><thead><tr><th>Receptor</th><th>Input</th><th>Drive</th><th>Steer</th></tr></thead>
      ${sensors.map(s => {
        const c = nearest(s.hue);
        return `<tbody><tr><th scope="row" title="Eye ${s.index + 1} · tuned to ${s.hue.toFixed(1)}°">${s.index + 1} · ${swatch(c)}</th>
          <td>${percent(s.signal)}${bar(c, s.signal)}</td><td>${signed(s.drive, 2)}</td><td>${signed(s.steer * 180 / Math.PI, 1)}°</td></tr>
          ${s.learned ? `<tr class="eye-learning"><th colspan="2" scope="row">Change since birth</th>
            ${weightChange(s, 0)}${weightChange(s, 3)}</tr>` : ''}</tbody>`;
      }).join('')}</table>
      <small>Drive and Steer are inherited. A positive angle turns a stroke toward stronger dye. A negative angle turns it away. Angles show the maximum turn at a unit gradient. Hover over a receptor for its tuning.</small>` : ''}
  </section>`;
}
