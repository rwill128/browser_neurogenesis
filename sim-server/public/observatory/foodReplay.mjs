import { replayAsset } from './replayAsset.mjs';
import {decodeFoodPlate} from './foodPlate.mjs';
import {setupComparison} from './comparisonReplay.mjs';

const title={natural:'Original',early:'Earlier food hidden',grain:'Grain hidden',
  reverse:'Bearing reversed',inherited:'Inherited only'};
const blue='#9bceff',mint='#83f0cd',gold='#ffce67',ink='#071322';
const pretty=n=>n.toLocaleString('en-US');

export function foodCaption(plate,key,tick){
  const a=plate.arms.natural, b=plate.arms[key];
  if(tick<plate.launch)return 'The grain has yet to appear. Eye 2 is already responding to other food in the original. Watch the two mouths as the animal moves.';
  if(tick<a.firstSight){
    if(key==='early')return 'The grain enters both worlds at the same place. Earlier eye signals have already changed how the animal moves. The two currents carry the grain along different paths before the eye sees it.';
    if(key==='inherited')return 'The right replay uses the inherited response to food in this eye. Other learning continues. The animal has yet to see the gold grain.';
    return 'Both worlds are still identical. The change starts when Eye 2 first detects the gold grain.';
  }
  if(tick<a.receipt.tick){
    if(tick===a.firstSight)return 'First sight. At the eye scan, mouth 6 was closer in the original. The distances below are measured a little later in the same tick, when the mouths check for contact.';
    if(tick===a.minima[0].tick)return 'Mouth 6 comes within '+a.minima[0].gap.toFixed(2)+' units in the original, its closest approach. The grain slips past it toward mouth 10.';
    return 'The trail shows where the grain has drifted. Mouth 10 stays attached to a jet on #6965 in both worlds.';
  }
  if(!b.paid)return 'Mouth 10 took '+a.paid.toFixed(2)+' energy in the original. With earlier food hidden, the grain missed both mouths. Another animal, #'+b.receipt.id+', ate it later at tick '+pretty(b.receipt.tick)+'.';
  const change=key==='inherited'?'Removing this eye’s learned adjustments':key==='grain'?'Hiding this grain':'Reversing the grain’s bearing';
  return change+' left the catch at tick '+pretty(b.receipt.tick)+'. Mouth 10 took '+a.paid.toFixed(5)+' energy in the original and '+b.paid.toFixed(5)+' in the replay. Earlier signals mattered more for this meal.';
}

// Keep one world transform across all treatments. Zoom together during the
// long drift, then hold the camera fixed before the close encounter.
export function foodCamera(plate,i){
  const bottom=Math.max(17,...Object.values(plate.arms).map(a=>a.frames[i].grain?.y+3.5||0));
  return 256/(bottom+9);
}

function draw(c,plate,arm,i){
  const f=arm.frames[i], s=foodCamera(plate,i);
  const x=p=>156+s*(p.x-1),y=p=>s*(p.y+9);
  c.setTransform(c.canvas.width/312,0,0,c.canvas.height/256,0,0);
  c.fillStyle=ink;c.fillRect(0,0,312,256);
  c.fillStyle='#254159';
  for(let u=-12;u<=12;u++){
    const px=x({x:u*2.5});
    for(let v=1.5*s;v<256;v+=s*2.5)c.fillRect(px,v,1.4,1.4);
  }
  const circle=(p,r,fill,line,width)=>{
    c.beginPath();c.arc(x(p),y(p),r,0,2*Math.PI);
    if(fill){c.fillStyle=fill;c.fill()}
    if(line){c.strokeStyle=line;c.lineWidth=width;c.stroke()}
  };
  for(let j=0;j<i;j++){
    const p=arm.frames[j].grain;
    if(!p)continue;
    const q=arm.frames[j+1].grain;
    const opacity=f.grain?1:.34;
    c.globalAlpha=opacity*(.28+.65*j/i);
    if(q){
      c.beginPath();c.moveTo(x(p),y(p));c.lineTo(x(q),y(q));c.lineWidth=1.6;c.strokeStyle=gold;c.stroke();
    }
    if(j%5===0)circle(p,2.5,gold);
  }
  c.globalAlpha=1;
  for(const p of f.mouths){
    const held=p.slot===plate.held,color=held?mint:blue,r=p.r*s;
    if(held){
      c.setLineDash([3,4]);circle(p,r+5,null,'#82eddb99',1.6);c.setLineDash([]);
    }
    const g=c.createRadialGradient(x(p),y(p),r*.2,x(p),y(p),r);
    g.addColorStop(0,ink);g.addColorStop(.75,color+'40');g.addColorStop(1,color+'a8');
    circle(p,r,g,color,2);
    c.font='bold '+Math.min(18,r*1.18)+'px system-ui';c.textAlign='center';c.textBaseline='middle';
    c.fillStyle='#effaff';c.fillText(p.slot,x(p),y(p));
  }
  if(f.grain){
    if(f.paid)circle(f.grain,s*f.grain.r+6,null,gold,1.8);
    c.shadowColor=gold;c.shadowBlur=21;
    circle(f.grain,s*f.grain.r,gold,'#fff2c8',1.6);
    c.shadowBlur=0;
  }
  c.fillStyle='#92a7bf';c.textAlign='left';c.font='13px system-ui';
  c.fillText('5 units',14,228);c.fillRect(14,240,5*s,1.5);
}

function pane(figure){
  const find=q=>figure.querySelector(q);
  const canvas=find('canvas'), c=canvas.getContext('2d'), event=find('.angle-event');
  const sum=find('.angle-sum');
  const fields=[6,10].map(()=>sum.appendChild(document.createElement('span')));
  return (plate,arm,i,key)=>{
    find('figcaption').textContent=title[key];
    draw(c,plate,arm,i);
    const f=arm.frames[i],fed=arm.paid>0 && f.tick>=arm.receipt.tick;
    const cue=f.mode==='mute'?(f.sight?'Grain hidden':'Other food hidden'):
      f.mode==='reverse'?'Bearing reversed':f.sight?'Grain detected':'Other food detected';
    event.textContent=fed?'+'+arm.paid.toFixed(2)+' energy':cue;
    event.dataset.event=fed?'clear':['mute','reverse'].includes(f.mode)?'hidden':'';
    for(const [j,p] of f.mouths.entries()){
      const gap=p.gap==null?'—':p.gap<=0?'contact':p.gap.toFixed(2);
      fields[j].textContent=p.slot+' · '+(p.gap>0?'gap ':'')+gap;
    }
    canvas.setAttribute('aria-label',title[key]+'. '+event.textContent+'. Mouth gaps '+fields.map(n=>n.textContent).join(', '));
  };
}

export function setupFoodReplay(dialog,syncClock){
  return setupComparison(dialog,syncClock,{
    url:replayAsset('foodPlate.json'),decode:decodeFoodPlate,
    base:'natural',firstArm:'early',pane,caption:foodCaption,opening:'meal',restartOnOpen:true,
    events:({launch,last,arms:{natural:a}})=>({launch,last,sight:a.firstSight,near:a.minima[0].tick,meal:a.receipt.tick}),
  });
}
