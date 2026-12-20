import { NodeType as N } from '../full-sim/js/classes/constants.js';

const coral='#ff987b';
const finite=Number.isFinite;
const fmt=x=>x.toFixed(2);
const amount=x=>x>0 && x<.005 ? '&lt;0.01' : fmt(x);

// The map is an input. The overlay uses independently measured impulses
// from the following motor pass, expressed in the same sensory frame.
export function recoilView(cells, development, tick, reading) {
  const sample=development?.recoil, heading=development?.motion?.forward;
  if (!sample || !finite(heading) || !Number.isSafeInteger(sample.tick) || sample.tick<1 ||
      (tick!==undefined && tick!==sample.tick)) return;
  const { speeds, pushes }=sample;
  if (!Array.isArray(speeds) || speeds.length<1 || speeds.length>60 ||
      !speeds.every(v=>finite(v) && v>=0) || !Array.isArray(pushes) || pushes.length>cells.length) return;
  const sin=Math.sin(heading), cos=Math.cos(heading);
  const bearing=(x,y)=>Math.atan2(-x*cos-y*sin,y*cos-x*sin)*180/Math.PI;
  const vectors=new Map();
  let largest=0, spin=0, vx=0, vy=0;
  for (const p of pushes) {
    if (!Number.isSafeInteger(p?.cell) || ![p.x,p.y,p.turn].every(finite)) return;
    const cell=cells[p.cell-1];
    if (!cell || (cell.type!==N.JET && cell.type!==N.SWIMMER) || vectors.has(cell)) return;
    const length=Math.hypot(p.x,p.y);
    if (!(length>0) || !finite(length)) return;
    const angle=bearing(p.x,p.y);
    vectors.set(cell,{length,angle});
    largest=Math.max(largest,length);
    spin+=p.turn;
    vx+=p.x;
    vy+=p.y;
  }
  const speed=speeds.at(-1), rotation=Math.abs(spin)*180/Math.PI;
  if (!finite(rotation) || Math.abs(Math.hypot(vx,vy)-speed)>1e-8*Math.max(1,speed)) return;
  function arrows(pos) {
    let svg='';
    for (const [cell,{length,angle}] of vectors) {
      const x=10+17*(length/largest);
      const path='M5 0H'+fmt(x)+'M'+fmt(x-4)+' -3.5L'+fmt(x)+' 0L'+fmt(x-4)+' 3.5';
      svg+='<g transform="'+pos(cell)+' rotate('+fmt(angle)+')" fill="none">'+
        '<title>Cell '+cell.id+' · '+amount(length)+' units/s</title>'+
        '<path d="'+path+'" stroke="#07121e" stroke-width="4.8"/>'+
        '<path d="'+path+'" stroke="'+coral+'" stroke-width="2.1"/></g>';
    }
    return svg;
  }
  const peak=Math.max(...speeds);
  let bars='';
  for (let i=0; i<speeds.length; ++i) {
    if (!speeds[i]) continue;
    const x=239-4*(speeds.length-1-i);
    const h=fmt(31*(speeds[i]/peak));
    bars+='<path d="M'+fmt(x)+' 36v-'+h+'" stroke="'+(i===speeds.length-1?'#fff0d4':coral)+'"/>';
  }
  const period=speeds.length===1?'1 tick':speeds.length+' ticks';
  const net=speed ? '<path transform="rotate('+fmt(bearing(vx,vy))+')" d="M-11 0H11M6 -5L11 0L6 5" fill="none" stroke="#fff0d4" stroke-width="2.4"/>' :
    '<circle r="2.5" fill="#91a8bd"/>';
  const direction=spin>0?' clockwise':spin<0?' counterclockwise':'';
  const label='Net push over '+period+', peak '+amount(peak)+' units/s';
  const chart=`<div class="sectionhead"><h3>Motor recoil</h3><small>Last ${period}</small></div>
    <svg viewBox="0 0 288 42" role="img" aria-label="${label}" style="display:block;width:100%">
      <title>${label}</title>
      <path d="M2 37H241" stroke="#394c5d"/><path d="M2 20H241" stroke="#284356" stroke-dasharray="2 4"/>
      <g transform="translate(267 21)" stroke-linejoin="round" stroke-linecap="round">
        <circle r="17" fill="#091422" stroke="#394c5d"/>
        <path d="M-3 -17L0 -20L3 -17" fill="none" stroke="#afc8df"/>
        ${net}
      </g>
      <g stroke-width="2.8">${bars}</g>
    </svg>
    ${reading('Net push now',amount(speed)+' units/s')}
    ${reading('Spin added',amount(rotation)+'°/s'+direction)}
    <p>Bars show the combined push each tick. The dial shows its direction now, with forward up. Both show recoil before drag and collisions.</p>`;
  return { arrows, chart, legend:' Coral arrows show the push on the body at each active motor.' };
}
