import {NodeType as N} from '../full-sim/js/classes/constants.js';
import {KIN_RULES} from '../full-sim/js/classes/kinGene.mjs';
import {kinReason,sparesKin} from '../full-sim/js/engine/kinRecognition.mjs';
import {wrapDelta} from '../full-sim/js/engine/topology.mjs';

// Private paired runs start at the same settled pose. Keep the reference
// to this particular living fang. A replacement at its index is a new site.
export function kinFilm(source,w,[id,target],number,flip) {
  const a=w.living.get(id),b=w.living.get(target),p=a?.massPoints[number-1];
  const relation=a && b && kinReason(a,b);
  if(w.rules<KIN_RULES || !relation || relation==='self' || p?.nodeType!==N.PREDATOR || p.thorn || p.detached)
    throw Error('Expected a live R192 feeding fang and recognizable relative at the first frame.');
  const grid=w.state.spatialGrid;
  if(flip)grid.flipKinAt=p;
  const spare=sparesKin(p,grid);
  const prior=grid.observeExchange, withheld=grid.observeSpared;
  let taken=0,contacts=0,first,last;
  grid.observeExchange=(from,to,n,fang,...rest)=>{
    prior?.(from,to,n,fang,...rest);
    if(from===a && to===b && fang===p){
      taken+=n;
      first??=w.tick;
      last=w.tick;
    }
  };
  grid.observeSpared=(from,to,fang,tooth,reason)=>{
    withheld?.(from,to,fang,tooth,reason);
    if(from===a && to===b && fang===p){
      contacts++;
      first??=w.tick;
      last=w.tick;
    }
  };
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  const width=canvas.width=source.width,height=canvas.height=source.height;
  const scale=Math.min(width/920,height/800);
  const accent=spare?'#7ff5ca':'#ff9781',gold='#ffda87',white='#eff6ff';
  const role={parent:'Parent',child:'Offspring',sibling:'Sibling',similar:'Surface match'}[relation];
  function text(s,x,y,color,size,align='left'){
    ctx.font='600 '+size*scale+'px system-ui';
    ctx.textAlign=align;
    ctx.textBaseline='middle';
    ctx.fillStyle=color;
    ctx.fillText(s,x,y);
  }
  function draw(view) {
    ctx.drawImage(source,0,0);
    const px=v=>[width/2+wrapDelta(v.x-view.x,w.width)*view.z,height/2+wrapDelta(v.y-view.y,w.height)*view.z];
    const present=w.living.get(id)===a && a.massPoints.includes(p) && !p.detached;
    const alive=w.living.get(target)===b;
    const active=w.tick-last<5;
    const location=present?px(p.pos):null;
    if(location){
      ctx.beginPath();
      ctx.arc(...location,p.radius*view.z+6*scale,0,Math.PI*2);
      ctx.lineWidth=(active?4:2)*scale;
      ctx.strokeStyle=accent;
      ctx.stroke();
    }
    if(alive){
      const [x,y]=px(b.getAveragePosition());
      const top=Math.min(...b.massPoints.map(q=>px(q.pos)[1]-q.radius*view.z));
      const bottom=Math.max(...b.massPoints.map(q=>px(q.pos)[1]+q.radius*view.z));
      const above=location && location[1]>y;
      const y0=above?top-23*scale:bottom+23*scale;
      const label=role+' #'+target;
      ctx.font='600 '+18*scale+'px system-ui';
      const half=ctx.measureText(label).width/2+10*scale;
      ctx.fillStyle='rgba(4,15,27,.89)';
      ctx.beginPath();
      ctx.roundRect(x-half,y0-16*scale,2*half,32*scale,7*scale);
      ctx.fill();
      text(label,x,y0,gold,18,'center');
    }
    ctx.fillStyle='rgba(4,15,27,.94)';
    ctx.fillRect(0,0,width,64*scale);
    ctx.fillRect(0,height-63*scale,width,63*scale);
    text('Spare kin '+(spare?'on':'off'),24*scale,32*scale,accent,26);
    text('#'+id+'  ·  Fang '+number,235*scale,32*scale,white,19);
    text('Tick '+w.tick,width-24*scale,32*scale,white,18,'right');
    text('Taken from #'+target+' by this fang   '+taken.toFixed(1),24*scale,height-32*scale,accent,21);
    text(alive?'#'+target+' energy   '+b.creatureEnergy.toFixed(1):'#'+target+' died',
      width-24*scale,height-32*scale,gold,21,'right');
    return {id,target,relation,number,flip,spare,present,alive,first,last,contacts,taken,
      site:p.policyOrigin,location,energy:alive?b.creatureEnergy:null,cells:alive?b.massPoints.length:0};
  }
  return {canvas,draw};
}
