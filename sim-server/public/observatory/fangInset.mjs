import { NodeType } from '../full-sim/js/classes/constants.js';
import { FANG_REACH_RULES, toothReach } from '../full-sim/js/classes/livingSurface.mjs';
import { validBend } from '../full-sim/js/classes/jawGenes.mjs';
import { fangProjection } from '../full-sim/js/classes/fangControl.mjs';
import { isThorn } from '../full-sim/js/classes/weaponGenes.mjs';
import { pointColor, tissueName } from './tissues.mjs';

// The selected detail supplies the unobstructed projection in this pose.
// Rotate the joined cells into the fang's frame. World positions on the
// same soft body already share one continuous image, even at a seam.
export function socketPose(body,t,links,rules) {
  if(!Number.isSafeInteger(t?.cell)||!(t.tip>0)||!links?.length||links.length>256)return;
  const p=body.massPoints[t.cell-1];
  if(!p||p.nodeType!==NodeType.PREDATOR||p.detached||isThorn(p)||
    t.inhibited||t.depleted||t.fouled||t.envenomed||t.impaired||t.withdrawn||t.unsupported)return;
  const {dx,dy,tip}=t, r=p.radius,extension=fangProjection(p);
  if(![p.pos?.x,p.pos?.y,dx,dy,tip,r,extension].every(Number.isFinite)||
    !(r>0&&extension>0&&extension<=1&&tip>=r*.199999&&tip<=r*.780001))return;
  const length=Math.hypot(dx,dy),beyond=length+tip-r,limit=(toothReach(p,rules)-1)*r;
  if(!(length>0&&beyond>=-1e-6*r&&beyond<=limit*extension+1e-6*r))return;
  // Measure gaps along the live stroke. Draw in the resting frame so
  // the tooth swings while the socket and its supports stay in place.
  const bend=rules>=FANG_REACH_RULES ? p.fangBend ?? 0 : 0;
  if(!validBend(bend))return;
  const cos=Math.cos(bend),sin=Math.sin(bend);
  const ux=dx/length,uy=dy/length;
  const cells=[];
  let nearest;
  for(const q of links){
    const cell=body.massPoints.indexOf(q)+1;
    if(!cell||q===p||q.detached||!Number.isSafeInteger(q.nodeType)||!tissueName(q)||!(q.radius>0)||
      ![q.pos?.x,q.pos?.y,q.radius].every(Number.isFinite))return;
    const a=q.pos.x-p.pos.x,b=q.pos.y-p.pos.y;
    const x=a*ux+b*uy,y=b*ux-a*uy;
    if(!Number.isFinite(x+y+q.radius))return;
    const site={x:x*cos-y*sin,y:x*sin+y*cos,r:q.radius,cell,role:tissueName(q),color:pointColor(q)};
    cells.push(site);
    if(x<=0)continue;
    // A rounded tip can reach a cell along the side of the projection,
    // even when the final tip center is farther away.
    const at=Math.min(x,length);
    const gap=Math.hypot(x-at,y)-q.radius-tip;
    if(!nearest||gap<nearest.gap)nearest={...site,gap};
  }
  // Avoid claiming a sign for near-tangent Float32 packet coordinates.
  const epsilon=Math.max(.005,Math.hypot(p.pos.x,p.pos.y)*2**-22);
  const status=!nearest?'away':Math.abs(nearest.gap)<=epsilon?'near':nearest.gap<0?'overlap':'gap';
  return {cell:t.cell,r,cells,length,tip,beyond:Math.max(0,beyond),nearest,status,cos,sin,
    reach:rules>=FANG_REACH_RULES ? r+limit : 0,
    shortened:extension>=.01&&beyond/extension<limit-.01};
}

const fixed=n=>n.toFixed(2);
function diagram(s) {
  const {cell,r,cells,length,tip,nearest,reach,cos,sin}=s;
  const all=[...cells,{x:0,y:0,r,cell,role:'Fang',color:'#ff917a'}];
  // Keep the whole swing in frame without zooming on every stroke.
  const x0=Math.min(...all.map(c=>c.x-c.r)),x1=Math.max(reach||length+tip,...all.map(c=>c.x+c.r));
  const y0=Math.min(-reach,...all.map(c=>c.y-c.r)),y1=Math.max(reach,...all.map(c=>c.y+c.r));
  const scale=Math.min(12,228/(x1-x0),124/(y1-y0));
  const x=n=>fixed(124+(n-(x0+x1)/2)*scale),y=n=>fixed(72+(n-(y0+y1)/2)*scale);
  const home=x(0)+' '+y(0);
  const end=x(length*cos)+' '+y(length*sin);
  const guide=reach ? `<path d="M${x(r)} ${y(0)}H${x(reach)}"
    stroke="#a4d8ff" stroke-width="1.5" stroke-dasharray="3 3"/>` : '';
  const rods=cells.map(c=>{
    const d=Math.hypot(c.x,c.y);
    if(d<=r+c.r)return '';
    const a=r/d,b=1-c.r/d;
    return `M${x(a*c.x)} ${y(a*c.y)}L${x(b*c.x)} ${y(b*c.y)}`;
  }).join('');
  // Keep outlines inside the measured disks. A narrow gap should not
  // appear to close just because two centered strokes are thick.
  const disk=(r,width,alpha,color)=>{
    width=Math.min(width,r*scale);
    return `<circle r="${fixed(r*scale-width/2)}" fill-opacity="${alpha}" stroke="${color}" stroke-width="${fixed(width)}"/>`;
  };
  const disks=all.map(c=>{
    const highlight=c.cell===cell||c.cell===nearest?.cell;
    const label=c.r*scale>=(String(c.cell).length*4+4)?`<text y="4">${c.cell}</text>`:'';
    return `<g transform="translate(${x(c.x)} ${y(c.y)})" fill="${c.color}">
      <title>${c.role} ${c.cell}</title>
      ${disk(c.r,highlight?1.8:1.1,highlight ? .28 : .14,c.color)}${label}</g>`;
  }).join('');
  return `<svg viewBox="0 0 248 144" aria-hidden="true">
    <path d="${rods}" stroke="#627892" stroke-width="3"/>
    <path d="M${home}L${end}" stroke="#ffcf7a" stroke-width="${fixed(tip*2*scale)}" stroke-opacity=".32" stroke-linecap="round"/>
    ${disks}
    <path d="M${x(r*cos)} ${y(r*sin)}L${end}" stroke="#ffcf7a" stroke-width="1.5"/>
    ${guide}
    <g transform="translate(${end})" fill="#ffcf7a">${disk(tip,1.7,.4,'#ffda94')}</g>
  </svg>`;
}

// One socket only. The active inspector already has this body and its
// spring endpoints. No extra roster expansion or observations.
export function fangInset(s) {
  const {nearest:q,status}=s;
  const result=status==='near'?'Near contact':status==='away'?'No joint ahead':
    fixed(Math.abs(q.gap))+' '+status;
  const reach=s.beyond<.005?'&lt;0.01':fixed(s.beyond);
  const joints=s.cells.length+' joint'+(s.cells.length>1?'s':'');
  const title='Fang '+s.cell+(q?' · '+q.role+' '+q.cell:'');
  const names=s.cells.map(c=>c.role+' '+c.cell).join(', ');
  const orientation=s.reach?'The resting direction points right.':'This view is rotated so the fang points right.';
  const caption=s.reach?'Gold shows the tip now. The dashed line marks its resting angle.':
    'Gold shows how far the fang reaches.'+(s.shortened?'':' Overlap can occur without injury.');
  return `<figure class="fang-inset ${status}" title="${orientation}" aria-label="${title}. ${result}. Joined to ${names}. ${orientation}">
    <figcaption><b>${title}</b><strong>${result}</strong></figcaption>
    ${diagram(s)}
    <div><span>${joints}</span><span>${reach} units beyond rim</span></div>
    <small>${caption}${s.shortened?' Opposing joints shorten its reach.':''}</small>
  </figure>`;
}
