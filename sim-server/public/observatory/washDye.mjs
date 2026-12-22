import { DYE_BLOCK, dyeTarget } from '../full-sim/js/classes/dyeChemistry.mjs';
import { tissueName } from './tissues.mjs';

const colors={Red:'#ff8582',Amber:'#ffd877',Violet:'#c6a0ff',Cyan:'#78ecff'};

function sameSites(r,link) {
  return r.a===link.a && r.i===link.i && r.b===link.b && r.j===link.j ||
         r.a===link.b && r.i===link.j && r.b===link.a && r.j===link.i;
}

export function washOnLink(world,link,shown) {
  let dye='',priority=false;
  if(link.scrubA || link.scrubB)for(const r of world.surfacePulses??[]){
    if(r.tick!==world.tick || !r.wash || !sameSites(r,link))continue;
    dye+=dyeMeter(world,r);
    if(r.wash.dyeBefore>=DYE_BLOCK)priority=true;
    shown.add(r);
  }
  return {dye,priority};
}

// Start from an observed wash, then require the corresponding live link.
// Either cell can have supplied the grip, and both can clean simultaneously.
export function blockedWashes(world) {
  const matches=new Map();
  let links;
  for(const r of world.surfacePulses??[]){
    const w=r.wash;
    if(r.tick!==world.tick || !w || !(w.dyeBefore>=DYE_BLOCK && w.dyeBefore>w.dyeAfter))continue;
    if(!links){
      links=new Map();
      for(const link of world.clasps??[]){
        if(link.scrubB>0)links.set(link.a+'/'+link.i,link);
        if(link.scrubA>0)links.set(link.b+'/'+link.j,link);
      }
    }
    const link=links.get(r.a+'/'+r.i);
    if(!link || !sameSites(r,link))continue;
    const previous=matches.get(r.a);
    if(!previous || w.dyeAfter<previous.wash.dyeAfter)matches.set(r.a,r);
  }
  return matches;
}

const amount=n=>n===0?'0':n<.00005?'&lt;0.0001':n.toFixed(4);
const percent=n=>n<DYE_BLOCK && Math.round(n*1000)>=DYE_BLOCK*1000
  ? '&lt;'+DYE_BLOCK*100+'%' : (n*100).toFixed(1)+'%';

// These samples refer to the wash phase. A load crossing the cutoff
// neither guarantees a motor command nor measures useful work next tick.
export function dyeMeter(world,pulse) {
  const cell=world.living.get(pulse.b)?.massPoints?.[pulse.j];
  const color=cell && dyeTarget(cell.nodeType);
  const wash=pulse.wash;
  if(!color || !wash || !pulse.series || !(wash.dyeBefore>wash.dyeAfter))return '';
  const {dyeBefore:before,dyeAfter:after}=wash, previous=pulse.series.previousDye;
  const blocked=after>=DYE_BLOCK, wasBlocked=before>=DYE_BLOCK;
  const status=blocked?(pulse.tick===world.tick?'Still blocked':'Blocked at wash'):wasBlocked?'Dye block lifted':'Below cutoff';
  const gain=before-previous, removed=before-after;
  const scale=Math.max(Math.abs(gain),removed);
  const compare=(label,v,c)=>'<div class="wash-rate"><span>'+label+'</span><i>'+
    '<b style="width:'+100*Math.abs(v)/scale+'%;background:'+c+'"></b></i>'+
    '<b>'+amount(Math.abs(v))+'</b></div>';
  const rates=previous===undefined?'':compare(gain<0?'Fell between washes':gain>0?'Rose between washes':'No change',gain,
    gain<0?'#9ebfd9':'var(--dye)')+compare('Washed off',removed,'#69efde');
  return '<div class="wash-meter" style="--dye:'+colors[color]+'">'+
    '<div><strong>'+color+' dye · '+tissueName(cell)+' '+(pulse.j+1)+'</strong><b>'+status+'</b></div>'+
    '<div class="wash-track" aria-hidden="true"><i style="width:'+100*after+'%"></i>'+
    '<b style="left:'+100*DYE_BLOCK+'%"></b></div>'+
    '<div><span>'+percent(after)+' after wash</span><span>'+100*DYE_BLOCK+'% blocks activity</span></div>'+
    rates+'</div>';
}
