import { CHANGE_RULES } from '../full-sim/js/classes/traceAdaptation.mjs';
import { tint } from './membraneSampleView.mjs';
import { NodeType as N } from '../full-sim/js/classes/constants.js';
import { TRACE_RULES } from '../full-sim/js/classes/foodScent.mjs';
import { nodeNames } from './tissues.mjs';
import { recentTraceTurn, TRACE_TURN_MIN } from './traceTurn.mjs';

const fraction = n => Number.isFinite(n) && n >= 0 && n <= 1;
const fixed = n => n.toFixed(2);
const mint = '#75e6c2', gold = '#ffcf80';
const validPair = pair => Array.isArray(pair) && pair.length === 2 &&
  pair.every(a => Array.isArray(a) && a.length === 2 && fraction(a[0]) && Number.isFinite(a[1]));

function difference([[a,u],[b,v]]) {
  return Math.hypot(a*Math.cos(u)-b*Math.cos(v),a*Math.sin(u)-b*Math.sin(v));
}

function describe([[a,u],[b,v]]) {
  if (!a && !b) return 'Both idle';
  if (!a || !b) return 'One idle';
  const deg = Math.abs(Math.atan2(Math.sin(u-v),Math.cos(u-v))) * 180/Math.PI;
  return deg < .05 ? 'Under 0.1°' : (deg < 10 ? deg.toFixed(1) : Math.round(deg))+'° apart';
}

// Requested pushes share map orientation and a fixed full-effort circle.
// The engine specifies a jet by its exhaust. Reverse both jet arrows so
// they point in the requested direction of recoil, as a swimmer's do.
function arrow([effort,angle],jet,color,dashed) {
  if (!effort) return '';
  const d = jet ? -1 : 1, x = 43*d*effort*Math.cos(angle), y = 43*d*effort*Math.sin(angle);
  const head = Math.min(6,effort*18);
  return `<g transform="rotate(${fixed(Math.atan2(y,x)*180/Math.PI)})">
    <path d="M0 0H${fixed(effort*43)}" stroke="${color}" stroke-width="2.6" ${dashed?'stroke-dasharray="4 2"':''}/>
    <path transform="translate(${fixed(effort*43)} 0)" d="M-${head} -${head*.65}L0 0 -${head} ${head*.65}" fill="none" stroke="${color}" stroke-width="2.4"/></g>`;
}

function dial(title,pair,jet) {
  const label = describe(pair);
  const pct = ([v]) => !v ? 'Idle' : v < .005 ? '&lt;1%' : Math.round(v*100)+'%';
  return `<div class="turn-dial"><b>${title}</b>
    <svg viewBox="-52 -52 104 104" role="img" aria-label="Requested push, ${title}. ${label}">
      <circle r="43" fill="#0a1728" stroke="#3b5166"/>
      <path d="M-43 0H43M0 -43V43" stroke="#253b4e"/>
      ${arrow(pair[0],jet,mint,false)}${arrow(pair[1],jet,gold,true)}
      <circle r="2.3" fill="#e9f8ff"/>
    </svg>
    <strong>${label}</strong><div><span>${pct(pair[0])}</span><span>${pct(pair[1])}</span></div></div>`;
}

function diagram(cells,links,cell) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for(const [,x,y,r] of cells) {
    left=Math.min(left,x-r); top=Math.min(top,y-r);
    right=Math.max(right,x+r); bottom=Math.max(bottom,y+r);
  }
  const scale = Math.min(106/(right-left),78/(bottom-top),12);
  const pos = cells.map(([,x,y,r])=>[fixed(60+(x-(right+left)/2)*scale),
    fixed(45+(y-(bottom+top)/2)*scale),Math.max(1.1,r*scale)]);
  const at = i => pos[i][0]+' '+pos[i][1];
  const edges = links.map(([i,j])=>'M'+at(i)+'L'+at(j)).join('');
  const points = pos.map(([x,y,r],i) => {
    const [type,,,,value] = cells[i];
    const fill = value===null ? '#101d2c' : tint(value);
    return `<g transform="translate(${x} ${y})"><title>${nodeNames[type]} ${i+1} · ${value===null?'Vision':value.toFixed(3)}</title>
      <circle r="${fixed(r)}" fill="${fill}" stroke="${value===null?'#7b9bb6':'#0a1928'}"/>
      ${i===cell-1?`<circle r="${fixed(r+2)}" fill="none" stroke="white" stroke-width="1.7"/>`:''}</g>`;
  }).join('');
  return `<svg viewBox="0 0 120 90" role="img" aria-label="Measured pose with motor ${cell} circled">
    <path d="${edges}" stroke="#63839c" stroke-width="2.5"/>${points}</svg>`;
}

export function traceTurnPanel(event,rules,tick) {
  if (!(rules>=TRACE_RULES && Number.isSafeInteger(event?.tick) && event.tick>0 &&
      Number.isSafeInteger(tick) && recentTraceTurn(event,tick))) return;
  const {cells,links,cell,jet,live,received,mean,shift} = event;
  if (!Array.isArray(cells) || cells.length>256 || !Array.isArray(links) || links.length>1024 ||
      !Number.isSafeInteger(cell) || cell<1 || cell>cells.length || typeof jet!=='boolean' ||
      !fraction(mean) || !Number.isFinite(shift) || shift<TRACE_TURN_MIN ||
      !validPair(live) || Math.abs(difference(live)-shift)>1e-9 ||
      (received!==undefined && !validPair(received))) return;
  let count=0, sum=0, low=1, high=0;
  for(const item of cells) {
    if (!Array.isArray(item) || item.length!==5) return;
    const [type,x,y,r,value] = item;
    if (!(Number.isInteger(type) && nodeNames[type] && r>0 &&
        [x,y,r].every(a=>Number.isFinite(a) && Math.abs(a)<1e7))) return;
    if (type===N.EYE) { if (value!==null) return; continue; }
    if (!fraction(value)) return;
    low=Math.min(low,value); high=Math.max(high,value); sum+=value; count++;
  }
  if (high<=low || Math.abs(sum/count-mean)>1e-12 || cells[cell-1][0] !== (jet ? N.JET : N.SWIMMER) ||
      !links.every(p=>Array.isArray(p) && p.length===2 && p[0]!==p[1] &&
        p.every(i=>Number.isInteger(i) && i>=0 && i<cells.length))) return;
  const motor = (jet ? 'Jet ' : 'Swimmer ') + cell;
  const html = `<section class="block turn-panel" tabindex="-1" id="traceTurn">
    <div class="sectionhead"><h2>Food trace &amp; thrust</h2><small>Tick ${event.tick.toLocaleString('en-US')}</small></div>
    <div class="turn-pose">${diagram(cells,links,cell)}<div><b>${motor}</b>
      <span>${count} readings</span><span>${low.toFixed(3)}–${high.toFixed(3)}</span>
      <span>Mean ${mean.toFixed(3)}</span></div></div>
    <div class="turn-key"><span>Local readings</span><span>Body mean</span></div>
    <div class="turn-charts">${dial('Current links',live,jet)}${received ? dial('Initial links',received,jet) : ''}</div>
    <p>The solid arrow under Current links shows the actual command. Dashed arrows show what happens if every non-eye cell reports the same mean for one decision. Length shows effort.${rules>=CHANGE_RULES?' The separate change signals stay as measured.':''}${jet?' Arrows point opposite the exhaust.':''}</p>
    ${received ? '<p>Under Initial links, each sensory history connection has its original weight. The brain keeps its other learning. All four commands use the same prior experience and random draws.</p>' : ''}
  </section>`;
  return {html,label:describe(live)};
}
