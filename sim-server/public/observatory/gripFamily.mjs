import { CLASP_RULES } from '../full-sim/js/classes/claspGenes.mjs';
import { PULSE_TICKS } from './surfacePulses.mjs';

export const familyChoices=[
  ['claspFamily','Gripping a co-parent'],
  ['familyCleaning','Cleaning a co-parent now'],
  ['childOfGrip','Parents gripping each other now'],
];
export const familyKeys=new Set(familyChoices.map(([key])=>key));
// A parent may be attached to two co-parents but clean just one. The
// more specific condition controls which pair is shown in either order.
export function familyFilter(main,also){
  if(main==='familyCleaning' || also==='familyCleaning')return 'familyCleaning';
  return familyKeys.has(main)?main:familyKeys.has(also)?also:undefined;
}
const pairKey=(a,b)=>a<b?a+'/'+b:b+'/'+a;
const valid=id=>Number.isSafeInteger(id) && id>=0;
const cache=new WeakMap();

// Join the living roster to contacts once per requested frame. No inherited
// marker, color or region is evidence of parentage. Each child has its own
// seed and pollen direction even when two parents swap roles.
export function familyIndex(w){
  const version=w.version;
  const prior=cache.get(w);
  if(version!=null && prior?.version===version && prior.tick===w.tick &&
     prior.clasps===w.clasps && prior.pulses===w.surfacePulses)return prior;
  const pairs=new Map(),parents=new Map(),children=new Map(),hasYoung=new Set();
  const data={version,tick:w.tick,clasps:w.clasps,pulses:w.surfacePulses,pairs,parents,children,hasYoung};
  if(!(w.rules>=CLASP_RULES) || (!w.clasps?.length && !w.surfacePulses?.length))return data;
  function add(a,b){
    const key=pairKey(a,b);
    let g=pairs.get(key);
    if(!g)pairs.set(key,g={a:Math.min(a,b),b:Math.max(a,b),links:0,age:0,washing:new Set(),young:[]});
    return g;
  }
  for(const r of w.clasps??[]){
    const g=add(r.a,r.b);
    g.links++;
    g.age=Math.max(g.age,r.age);
    if(r.scrubB>0)g.washing.add(r.a);
    if(r.scrubA>0)g.washing.add(r.b);
  }
  // A wash can still be visible after release. Keep the link to the
  // offspring while inspecting that event, outside the live finder.
  for(const r of w.surfacePulses??[]){
    const when=Math.max(r.tick,r.bite?.tick??0);
    if(r.clean && when>w.tick-PULSE_TICKS && when<=w.tick)add(r.a,r.b);
  }
  if(!pairs.size || !w.living)return data;
  for(const c of w.population??[]){
    if(w.living.get(c.id)!==c)continue;
    const a=c.parentBodyId,b=c.pollenParentId;
    if(valid(a) && a<c.id)hasYoung.add(a);
    if(valid(b) && b<c.id)hasYoung.add(b);
    if(!valid(a) || !valid(b) || a===b || a>=c.id || b>=c.id)continue;
    const g=pairs.get(pairKey(a,b));
    if(!g || !w.living.has(a) || !w.living.has(b))continue;
    if(!g.young.length)for(const id of [a,b]){
      let groups=parents.get(id);
      if(!groups)parents.set(id,groups=[]);
      groups.push(g);
    }
    g.young.push(c.id);
    children.set(c.id,g);
  }
  if(version!=null)cache.set(w,data);
  return data;
}

export function familyMatch(index,id,filter){
  if(filter==='childOfGrip')return !!index.children.get(id)?.links;
  return !!index.parents.get(id)?.some(g=>g.links && (filter==='claspFamily' ||
    filter==='familyCleaning' && g.washing.has(id)));
}

// The finder counts organisms. When more than one partner qualifies,
// anchor the button to one exact pair until it is next painted.
export function familyTarget(w,id,filter){
  const index=familyIndex(w);
  if(!familyMatch(index,id,filter))return;
  if(filter==='childOfGrip')return index.children.get(id);
  return index.parents.get(id).find(g=>g.links && (filter==='claspFamily'||g.washing.has(id)));
}

const num=n=>n.toLocaleString('en-US');
const age=n=>num(n)+(n===1?' tick':' ticks');
export function familyPanel(w,body,portrait){
  if(!(w.rules>=CLASP_RULES) || !w.living?.has(body.id))return;
  const {parents,children,hasYoung}=familyIndex(w);
  const own=children.get(body.id);
  const groups=parents.get(body.id)??[];
  if(!own && !groups.length)return;
  function family(g,child,kids){
    // Swapped seed and pollen roles need their own pair of labels.
    if(!kids){
      if(child)return family(g,true,[body.id]);
      const left=[],right=[];
      for(const id of g.young)(w.living.get(id).parentBodyId===g.a?left:right).push(id);
      return [left,right].filter(ids=>ids.length).map(ids=>family(g,false,ids)).join('');
    }
    const id=kids[0];
    const c=w.living.get(id),a=c.parentBodyId,b=c.pollenParentId;
    const first=w.tick-g.age+1;
    // The packet can abbreviate either list. Only describe a return
    // when a single list proves both the current and prior encounter.
    let apart;
    if(g.links)for(const [parent,other] of [[a,b],[b,a]]){
      const visits=w.living.get(parent).observation?.gripHistory?.recent?.filter(r=>r.id===other);
      if(visits?.[0]?.end===w.tick && visits[0].start<=first && visits[1]?.end<visits[0].start-1){
        apart=visits[0].start-visits[1].end-1;
        break;
      }
    }
    function person(i,role){
      const x=w.living.get(i);
      const text='<small>'+role+'</small><b>#'+i+'</b>';
      return i===body.id ? '<div class="kin-current">'+portrait(x)+'<span>'+text+'</span></div>' :
        '<button type="button" data-family-parent="'+i+'" aria-label="Follow '+role+' #'+i+'">'+
          portrait(x)+'<span>'+text+'</span></button>';
    }
    let html='<div class="kin-pair" data-family-a="'+g.a+'" data-family-b="'+g.b+'">'+
      '<div class="kin-adults">'+person(a,'Seed parent')+person(b,'Pollen parent')+'</div>'+
      '<div class="kin-stem" aria-hidden="true"></div>';
    for(const [i,k] of kids.entries()){
      const x=w.living.get(k);
      const born=w.tick-x.absoluteAgeTicks;
      const hasDate=Number.isSafeInteger(born) && born>0 && born<=w.tick;
      const earlier=hasDate && g.links && first>born;
      const when=hasDate?'Sprouted at '+num(born):'Living offspring';
      const journey=x.observation?.journey;
      const formed=journey?.[12]===born && valid(journey[3]) && journey[3]<=born;
      const label='<span><b>#'+k+'</b> '+when+'<small>'+
        (earlier?age(first-born)+' before this grip':hasDate?age(x.absoluteAgeTicks)+' old':'Age unknown')+'</small>'+
        (formed?'<small>Seed formed at '+num(journey[3])+'</small>':'')+
        (hasYoung.has(k)?'<small>Has living offspring</small>':'')+'</span>';
      html+=child?'<div class="kin-child kin-current">'+portrait(x)+label+'</div>':
        '<button class="kin-child" data-family-child="'+k+'" type="button">'+(i<4?portrait(x):'')+label+'</button>';
    }
    if(apart)html+='<small class="kin-return">Reattached after '+age(apart)+' apart</small>';
    const anchor=body.id===b?b:a;
    if(g.links)html+='<button type="button" class="kin-watch" data-family-watch="'+anchor+'" data-other="'+(anchor===a?b:a)+'">'+
      '<span>Watch parents</span><b>'+(g.links>1?'Longest grip · ': '')+age(g.age)+'</b></button>';
    else html+='<small>Since released</small>';
    return html+'</div>';
  }
  return {summary:own?'Their parents':'Shared offspring',
    html:'<section class="block" id="gripFamily" tabindex="-1"><div class="sectionhead"><h2>'+
    (own && !groups.length?(own.links?'Parents in contact':'Parents after release'):own?'Family contacts':'Shared living offspring')+'</h2></div>'+
    (own?family(own,true):'')+groups.map(g=>family(g,false)).join('')+'</section>'};
}
