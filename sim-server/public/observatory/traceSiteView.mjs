import { POLARITY_RULES, traceResponse } from '../full-sim/js/classes/foodScent.mjs';
import { CHANGE_RULES, changeSignal } from '../full-sim/js/classes/traceAdaptation.mjs';
import { SITE_SECTORS, siteCoat } from '../full-sim/js/classes/traceSites.mjs';
import { ARC_RULES, SECTOR_ANGLE, SECTORS, validArcs, arcMean } from '../full-sim/js/classes/shellRing.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { POWER_RULES } from '../full-sim/js/classes/tissuePower.mjs';
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { lastMembraneSample } from './membraneHistory.mjs';

const fraction = n => Number.isFinite(n) && n >= 0 && n <= 1;
function validPower(trace, rules) {
  const { power,cells } = trace;
  if (power === undefined) return true;
  if (!(rules >= POWER_RULES && Array.isArray(power) && power.length === cells.length)) return false;
  for (let i = 0; i < cells.length; i++)
    if (!fraction(power[i]) || (cells[i] === null && power[i] !== 1)) return false;
  return true;
}
const fixed = n => n.toFixed(2);
export const signal = n => n > 0 && n < .0005 ? '&lt;0.001' : n.toFixed(3);
export const percent = x => x > 0 && x < .005 ? '&lt;1%' : x < 1 && x > .995 ? '&gt;99%' : Math.round(100*x)+'%';

// Only consider the optional change channel after the absolute samples
// have passed validSites. Never infer exposure history from a later frame.
export function validChanges(trace, rules) {
  const change = trace?.change;
  if (!(rules >= CHANGE_RULES && fraction(change?.memory) && Array.isArray(change.cells) &&
      Array.isArray(trace.cells) && trace.cells.length <= 256 && change.cells.length === trace.cells.length &&
      validPower(trace,rules))) return false;
  return trace.cells.every((sample,i) => {
    const row = change.cells[i];
    if (sample === null) return row === null;
    const power = trace.power?.[i] ?? 1;
    if (!(Array.isArray(sample) && fraction(sample[0]) && Array.isArray(row) && row.length === 2 &&
        fraction(row[0]) && Number.isFinite(row[1]))) return false;
    return power ? Math.abs(power*changeSignal(sample[0]/power,row[0])-row[1]) < 1e-12 :
      sample[0] === 0 && row[0] === 0 && row[1] === 0;
  });
}

export function validSites(trace,rules) {
  if (!fraction(trace?.density) || !Array.isArray(trace.cells) || trace.cells.length>256 || !validPower(trace,rules)) return false;
  const {sites,polarity,cells,density}=trace;
  if (!fraction(polarity) || !Array.isArray(sites) || sites.length!==cells.length) return false;
  return cells.every((sample,i)=>{
    const site=sites[i];
    if (sample===null) return site===null;
    if (!Array.isArray(sample) || sample.length!==3 || !sample.every(fraction)) return false;
    if (!Array.isArray(site) || (site.length!==5 && site.length!==6)) return false;
    const [x,y,share,water,coat,rim]=site;
    if (![x,y].every(Number.isFinite) || ![share,water,coat].every(fraction) ||
        share>Math.abs(2*polarity-1)+1e-10 || Math.abs(Math.hypot(x,y)-(share?1:0))>1e-9) return false;
    if (site.length===6) {
      if (!Array.isArray(rim) || !Number.isFinite(rim[0]) || Math.abs(rim[0])>Math.PI) return false;
      const ring={angle:rim[0]};
      let mean;
      if (rim.length===2) {
        if (rules<ARC_RULES || !validArcs(rim[1])) return false;
        ring.arcs=rim[1];
        mean=arcMean(ring.arcs,0,SECTORS);
      } else {
        if (rules>=ARC_RULES || rim.length!==SECTORS+1 || !rim.slice(1).every(fraction)) return false;
        ring.thickness=rim.slice(1);
        mean=ring.thickness.reduce((a,b)=>a+b,0)/SECTORS;
      }
      if (Math.abs(mean-sample[2])>1e-10 || (share && Math.abs(siteCoat({ring},x,y)-coat)>1e-10)) return false;
    } else if (coat!==sample[2]) return false;
    if (!share && (water!==sample[1] || coat!==sample[2])) return false;
    const base=traceResponse(sample[1],density,sample[2]), patch=traceResponse(water,density,coat);
    return Math.abs(sample[0]-(trace.power?.[i] ?? 1)*((1-share)*base+share*patch))<1e-9;
  });
}

// Show the pre-motion pose only at its actual observation tick. The
// matching body may have moved, grown or lost tissue since that sample.
export function siteMarks(world,v,body,picker) {
  if (!(world.rules>=POLARITY_RULES && body && world.living.has(body.id) && v.z>=1)) return [];
  const sample=world.buffers ? world.selectedId===body.id && world.development?.membraneSample :
    lastMembraneSample(world,body);
  if (sample?.tick!==world.tick || !Array.isArray(sample.cells) || !validSites(sample.trace,world.rules) ||
      !sample.trace.density || sample.cells.length!==sample.trace.cells.length) return [];
  const {cells,trace}=sample;
  const marks=[];
  const changing=picker?.sense==='change' && validChanges(trace,world.rules);
  let peak=-1, best=-1, strongest=-1, magnitude=-1;
  for (const [i,cell] of cells.entries()) {
    if (!Array.isArray(cell) || cell.length!==7) return [];
    const [type,x,y,r]=cell;
    if ((type===NodeType.EYE)!==(trace.cells[i]===null)) return [];
    if (type===NodeType.EYE) continue;
    if (![x,y,r].every(Number.isFinite) || !(r>0 && r<world.width)) return [];
    const [dx,dy,share]=trace.sites[i], value=trace.cells[i][0];
    if (value>best) { peak=i; best=value; }
    if (changing && Math.abs(trace.change.cells[i][1])>magnitude) {
      strongest=i;
      magnitude=Math.abs(trace.change.cells[i][1]);
    }
    const u=v.w/2+v.z*wrapDelta(x-v.x,world.width), t=v.h/2+v.z*wrapDelta(y-v.y,world.height);
    const radius=r*v.z;
    if (radius>=4 && u>=-radius && u<=v.w+radius && t>=-radius && t<=v.h+radius)
      marks.push({i,x:u,y:t,radius,angle:Math.atan2(dy,dx),share});
  }
  const picked=Number(picker?.picked);
  const key=body.id+'/'+cells.map(c=>c[0]).join(',');
  if (changing && picker.sampleKey===key) peak=strongest;
  const choice=picker?.sampleKey===key && Number.isInteger(picked) && trace.cells[picked] ? picked : peak;
  for (const mark of marks) mark.selected=mark.i===choice;
  return marks;
}

export function drawSites(ctx,marks) {
  if (!marks.length) return;
  const half=SITE_SECTORS*SECTOR_ANGLE/2;
  ctx.save();
  ctx.lineCap='round';
  for (const {x,y,radius,angle,share,selected} of marks) {
    if (selected) {
      ctx.beginPath();
      ctx.arc(x,y,radius+4,0,2*Math.PI);
      ctx.strokeStyle='#081827';
      ctx.lineWidth=3.5;
      ctx.stroke();
      ctx.strokeStyle='#ffffff';
      ctx.lineWidth=1.6;
      ctx.stroke();
    }
    if (!share) continue;
    ctx.beginPath();
    ctx.arc(x,y,radius,angle-half,angle+half);
    ctx.strokeStyle='#161421';
    ctx.lineWidth=4.2;
    ctx.stroke();
    ctx.strokeStyle='#ffce74';
    ctx.lineWidth=2.4;
    ctx.stroke();
    if (selected) {
      ctx.beginPath();
      ctx.arc(x+radius*Math.cos(angle),y+radius*Math.sin(angle),3,0,2*Math.PI);
      ctx.fillStyle='#ffce74';
      ctx.fill();
      ctx.strokeStyle='#161421';
      ctx.lineWidth=1;
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function arc(site,x,y,r) {
  if (!site?.[2]) return '';
  const angle=Math.atan2(site[1],site[0]), half=SITE_SECTORS*SECTOR_ANGLE/2;
  const at=a=>fixed(x+r*Math.cos(a))+' '+fixed(y+r*Math.sin(a));
  return `<path d="M${at(angle-half)}A${fixed(r)} ${fixed(r)} 0 0 1 ${at(angle+half)}"
    stroke="#ffcf76" stroke-width="2.2" fill="none" pointer-events="none"/>`;
}

function sectors(rim,shell) {
  // Enlarge thickness for readability. The outer gold arc is the
  // receptor footprint, independent of whether any coating remains.
  const angle=rim?.[0] ?? 0;
  let d='';
  if (rim?.length===2) {
    const a=rim[1];
    const xy=(r,u)=>fixed(35+r*Math.cos(u))+' '+fixed(35+r*Math.sin(u));
    // Use the same moving boundaries as the receptor. Even a notch
    // narrower than one display bin can completely expose a small tip.
    for (let i=0;i<a.length;i+=2) {
      const h=a[i+1];
      if (!h) continue;
      const from=angle+((i?a[i-2]:0)-.5)*SECTOR_ANGLE;
      const to=angle+(a[i]-.5)*SECTOR_ANGLE;
      const wide=to-from>Math.PI?1:0, r=16+13*Math.sqrt(h);
      d+='M'+xy(16,from)+'L'+xy(r,from)+'A'+fixed(r)+' '+fixed(r)+' 0 '+wide+' 1 '+xy(r,to)+
        'L'+xy(16,to)+'A16 16 0 '+wide+' 0 '+xy(16,from)+'Z';
    }
    return '<path d="'+d+'" fill="#bbddf5"/>';
  }
  for (let j=0;j<SECTORS;j++) {
    const t=rim?rim[j+1]:shell;
    if (!t) continue;
    const a=angle+j*SECTOR_ANGLE, x=Math.cos(a), y=Math.sin(a), end=16+13*Math.sqrt(t);
    d+='M'+fixed(35+16*x)+' '+fixed(35+16*y)+'L'+fixed(35+end*x)+' '+fixed(35+end*y);
  }
  return `<path d="${d}" stroke="#bbddf5" stroke-width="3.2"/>`;
}

export function placement(trace,i,adapted = false) {
  if (!trace.density) return '';
  const [x,y,share,water,coat,rim]=trace.sites[i], [value,center,shell]=trace.cells[i];
  const base=traceResponse(center,trace.density,shell) * (trace.power?.[i] ?? 1);
  const shift=value-base;
  const tiny=Math.abs(shift)<.0005, amount=(shift<0?'−':'+')+Math.abs(shift).toFixed(3);
  const difference=adapted ? 'Rim effect '+(tiny?'&lt;0.001':amount) :
    tiny ? 'Under 0.001 change' : amount+' signal';
  const side=trace.polarity>.5?'Away from joints':'Toward joints';
  return `<div class="sense-site">
    <svg viewBox="0 0 70 70" role="img" aria-label="Receptor patch on cell ${i+1}">
      <circle cx="35" cy="35" r="30" fill="#112337" stroke="#425771"/>
      <circle cx="35" cy="35" r="16" fill="#243b55"/>
      ${sectors(rim,shell)}
      ${share?`<path d="M35 35L${fixed(35+31*x)} ${fixed(35+31*y)}" stroke="#ffcf76" stroke-dasharray="2 2"/>
        ${arc(trace.sites[i],35,35,31)}
        <circle cx="${fixed(35+31*x)}" cy="${fixed(35+31*y)}" r="3" fill="#ffcf76"/>`:''}
      <circle cx="35" cy="35" r="3" fill="#b5cfe7"/>
    </svg>
    <div><b>${share?percent(share)+' on rim':'Distributed'}</b><span>${share?side:'No single patch'}</span>
      <span>${difference}</span></div>
    <table><thead><tr><th>Sample</th><th>Trace</th><th>Coat</th><th>Share</th></tr></thead>
      <tbody><tr><th>Cell</th><td>${signal(center)}</td><td>${percent(shell)}</td><td>${percent(1-share)}</td></tr>
      ${share?`<tr><th>Rim</th><td>${signal(water)}</td><td>${percent(coat)}</td><td>${percent(share)}</td></tr>`:''}</tbody></table>
  </div>`;
}
