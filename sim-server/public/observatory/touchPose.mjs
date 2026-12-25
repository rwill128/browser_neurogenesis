import { nodeNames, tissueColor } from './tissues.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';

// A historical decision, in map orientation. Both cell numbers are from
// this sample, independent of the current pose or any later growth.
export function touchPose({pose,source,cell,jet,foot,intake},direction) {
  if (!pose) return '';
  if (intake) direction=0;
  const {cells,links}=pose, f=n=>n.toFixed(2);
  if (!Array.isArray(cells) || !Array.isArray(links) || cells.length%4 || links.length%2 ||
      !Number.isFinite(direction) || ![source,cell].every(i=>Number.isSafeInteger(i) && i>0 && i<=cells.length/4) ||
      !links.every(i=>Number.isInteger(i) && i>=0 && i<cells.length/4)) return '';
  const sensor=(source-1)*4, motor=(cell-1)*4;
  if (cells[sensor]===NodeType.EYE || cells[sensor+1]!==0 || cells[sensor+2]!==0 ||
      cells[motor] !== (jet ? NodeType.JET : foot ? NodeType.FOOT : NodeType.SWIMMER)) return '';
  let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
  for(let i=0;i<cells.length;i+=4) {
    const type=cells[i], x=cells[i+1], y=cells[i+2], r=cells[i+3];
    if (!Number.isInteger(type) || !nodeNames[type] || !(r>0) ||
        ![x,y,r].every(v=>Number.isFinite(v) && Math.abs(v)<1e7)) return '';
    x0=Math.min(x0,x-r); x1=Math.max(x1,x+r);
    y0=Math.min(y0,y-r); y1=Math.max(y1,y+r);
  }
  const scale=Math.min(116/(x1-x0),82/(y1-y0),10);
  const x=i=>f(72+(cells[i+1]-(x0+x1)/2)*scale);
  const y=i=>f(54+(cells[i+2]-(y0+y1)/2)*scale);
  const radius=i=>Math.max(1,cells[i+3]*scale);
  const gold='#ffd080', mint='#78ebd1';
  let edges='',dots='';
  for(let i=0;i<links.length;i+=2){
    const a=links[i]*4, b=links[i+1]*4;
    edges+='M'+x(a)+' '+y(a)+'L'+x(b)+' '+y(b);
  }
  for(let i=0;i<cells.length;i+=4) {
    const color=tissueColor(cells[i]);
    dots+='<circle cx="'+x(i)+'" cy="'+y(i)+'" r="'+f(radius(i))+'" fill="'+color+
      '" fill-opacity=".45" stroke="'+color+'"/>';
  }
  const name=nodeNames[cells[sensor]]+' '+source, port=nodeNames[cells[motor]]+' '+cell;
  const pivot=radius(sensor)+4;
  return `<figure class="contact-diagram touch-pose"><svg viewBox="0 0 288 108" role="img"
    aria-label="${name} ${intake ? 'registered intake' : 'felt pressure'}. ${port} issued the compared command.">
    <path d="${edges}" fill="none" stroke="#588192" stroke-width="3" stroke-linecap="round"/>
    ${dots}
    <circle cx="${x(motor)}" cy="${y(motor)}" r="${f(radius(motor)+2)}" fill="none" stroke="${mint}" stroke-width="2"/>
    <g transform="translate(${x(sensor)} ${y(sensor)}) rotate(${f(direction*180/Math.PI)})" fill="${gold}">
      ${intake ? `<circle r="${f(pivot)}" fill="none" stroke="${gold}" stroke-width="2"/>` :
        `<circle r="2.5"/><path d="M${f(.77*pivot)} ${f(-.64*pivot)} A${f(pivot)} ${f(pivot)} 0 0 1 ${f(.77*pivot)} ${f(.64*pivot)}"
       fill="none" stroke="${gold}" stroke-linecap="round" stroke-width="3.5"/>`}
    </g>
    <g font-size="12" fill="#a9c1d1"><text x="152" y="23">${intake ? 'Felt intake' : 'Felt pressure'}</text>
      <text x="152" y="41" fill="${gold}" font-weight="600">${name}</text>
      <text x="152" y="70">Fresh command</text>
      <text x="152" y="88" fill="${mint}" font-weight="600">${port}</text>
    </g></svg></figure>`;
}
