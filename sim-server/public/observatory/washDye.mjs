import { DYE_BLOCK, dyeTarget } from '../full-sim/js/classes/dyeChemistry.mjs';
import { tissueName } from './tissues.mjs';

// Same unit in a single surface pulse and the inspector's sum over a pair.
export const TRACE_WASH = .0001;

const colors={Red:'#ff8582',Amber:'#ffd877',Violet:'#c6a0ff',Cyan:'#78ecff'};
export const washDyeColor=type=>colors[dyeTarget(type)];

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

// Keep exact zero and full activity distinct from values rounded at either end.
// Draw bars from the measured fraction, never from these captions.
export function washPercent(value,digits=1){
  if(value===0 || value===1)return value*100+'%';
  const label=(100*value).toFixed(digits);
  if(+label===0)return '<'+(10**-digits).toFixed(digits)+'%';
  if(+label===100)return '>'+(100-10**-digits).toFixed(digits)+'%';
  return label+'%';
}

const markup=label=>label.replace('<','&lt;').replace('>','&gt;');
export const activityLabel=n=>markup(washPercent(n));
export function dyeLabel(n){
  const label=washPercent(n,2);
  // A small release can move the cell just under the blocking threshold.
  if(n<DYE_BLOCK && label===(100*DYE_BLOCK).toFixed(2)+'%')return '&lt;'+100*DYE_BLOCK+'%';
  return markup(label);
}

function points(delta){
  if(delta===0)return '0';
  const n=Math.abs(delta)*100;
  // The row label already names the direction for sub-resolution changes.
  if(n<.005)return '&lt;0.01';
  return (delta>0?'+':'−')+n.toFixed(2);
}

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
  const gain=previous===undefined?0:before-previous, removed=after-before;
  const scale=Math.max(Math.abs(gain),Math.abs(removed));
  const compare=(label,v,c)=>'<div class="wash-rate"><span>'+label+'</span><i>'+
    '<b style="width:'+100*Math.abs(v)/scale+'%;background:'+c+'"></b></i>'+
    '<b>'+points(v)+'</b></div>';
  const rates=previous===undefined?'':'<div>Change in percentage points</div>'+
    compare(gain<0?'Fell between washes':gain>0?'Rose between washes':'No change',gain,
      gain<0?'#9ebfd9':'var(--dye)')+compare('Washed off',removed,'#69efde');
  return '<div class="wash-meter" style="--dye:'+colors[color]+'">'+
    '<div><strong>'+color+' dye · '+tissueName(cell)+' '+(pulse.j+1)+'</strong><b>'+status+'</b></div>'+
    '<div class="wash-track" aria-hidden="true"><i style="width:'+100*after+'%"></i>'+
    '<b style="left:'+100*DYE_BLOCK+'%"></b></div>'+
    '<div><span>'+dyeLabel(after)+' after wash</span><span>'+100*DYE_BLOCK+'% blocks activity</span></div>'+
    rates+'</div>';
}
