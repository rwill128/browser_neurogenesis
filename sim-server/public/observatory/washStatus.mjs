import { tissueName } from './tissues.mjs';
import { activityLabel, dyeLabel, washPercent } from './washDye.mjs';

const loads=['Venom','Toxin','Dye','Mucus'];

// A patch can be active with a clean target. Conversely, a loaded target
// may have an inactive cleaner. Use only the observations from this grip
// before the transfer. Slot positions and the direction of flow can change.
export function patchReading(w,paid){
  if(!w)return;
  const material=[];
  for(let i=0;i<loads.length;i++)if(w.before[i]>0)
    material.push({label:loads[i],before:w.before[i],after:w.after[i]});
  const reason=paid?'Washed':!material.length?'Surface clean':!w.local?'No local energy':
    !w.activity?'Cleaner inactive':!w.match?'No response':'No wash';
  return {reason,material,activity:w.activity,paid};
}

function patchName(world,id,i){
  const p=world.living.get(id)?.massPoints?.[i];
  return (p&&tissueName(p)||'Cell')+' '+(i+1);
}

function patchRow(world,from,i,to,j,patch,paid){
  const s=patchReading(patch,paid);
  if(!s)return '';
  const sender=patchName(world,from,i),target=patchName(world,to,j);
  let detail='';
  for(const {label,before,after} of s.material){
    const format=label==='Dye'?dyeLabel:activityLabel;
    const v=format(before),u=format(after);
    const result=after===before ? v : u===v ? v+' · trace removed' : v+' → '+u;
    detail+='<div class="gb-status"><span>'+label+' on '+target+'</span><b>'+result+'</b></div>';
  }
  const state=s.reason==='No response'?'Surface match or secretion blocked':s.reason;
  return '<div class="gb-patch'+(paid?' working':'')+'">'+
    '<div class="gb-status"><strong>#'+from+' · '+sender+'</strong><span>'+activityLabel(s.activity)+' active</span></div>'+
    '<div class="gb-status"><span>→ #'+to+' · '+target+'</span><strong>'+state+'</strong></div>'+
    detail+'</div>';
}

export function patchCard(world,row,s){
  if(!s.washA&&!s.washB)return '';
  return '<div class="gb-patches"><div class="gb-top">Cleaning this tick</div>'+
    patchRow(world,row.a,row.i,row.b,row.j,s.washA,s.paidA)+
    patchRow(world,row.b,row.j,row.a,row.i,s.washB,s.paidB)+'</div>';
}

// Use the compact recorder caption only for an unambiguous, idle patch.
// A second patch or a stroke has its own reading in the full inspector.
export function idlePatch(world,row,s){
  if(!s || !!s.washA===!!s.washB || s.paidA || s.paidB)return;
  const a=!!s.washA,w=s.washA??s.washB;
  const {reason,material,activity}=patchReading(w,0);
  const target=patchName(world,a?row.b:row.a,a?row.j:row.i);
  const source=patchName(world,a?row.a:row.b,a?row.i:row.j);
  const label=material.length===0?target:material.length===1?
    material[0].label+' on '+target+' · '+washPercent(material[0].before,2):
    target+' · '+material.length+' materials';
  return {source,activity,reason,label};
}
