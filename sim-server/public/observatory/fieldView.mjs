import { FIELD_VIEW_RULES } from './fieldForces.mjs';
import { involvesPair } from './surfaceDraw.mjs';
import { tissueName } from './tissues.mjs';

export const fieldChoices=[
  ['pulling','Attractor pulling another animal'],
  ['pushing','Repulsor pushing another animal'],
  ['fieldGrip','Using a field on a grip partner'],
  ['fieldBoth','Both partners using fields'],
];
export const fieldKeys=new Set(fieldChoices.map(([k])=>k));
export const fieldTone=pull=>pull?'#b5a0ff':'#ffac62';
const key=(a,b)=>a+'/'+b;
const strength=r=>Math.hypot(r.x,r.y);

// Preserve the strongest qualifying partner for a follow click. A second
// field on a third animal cannot imply reciprocal action by this pair.
export function fieldIndex(w,filter){
  const best=new Map();
  if(!w.fieldForces?.length || !fieldKeys.has(filter))return best;
  const pairs=new Set();
  if(filter==='fieldGrip')for(const {a,b} of w.clasps??[]){
    pairs.add(key(a,b));pairs.add(key(b,a));
  }
  if(filter==='fieldBoth')for(const {a,b} of w.fieldForces)pairs.add(key(b,a));
  for(const r of w.fieldForces){
    const qualifies=filter==='pulling' || filter==='pushing' ?
      !(r.fixed&2) && r.pull===(filter==='pulling') : pairs.has(key(r.a,r.b));
    if(!qualifies)continue;
    const was=best.get(r.a);
    if(!was || strength(r)>strength(was))best.set(r.a,r);
  }
  return best;
}

export function fieldLabels(w,pair){
  const links=w.fieldForces?.filter(r=>involvesPair(r,pair));
  if(!links?.length)return;
  const side=id=>{
    const own=links.filter(r=>r.a===id);
    if(!own.length){
      const hit=links.filter(r=>!(r.fixed&2));
      if(!hit.length)return 'Fixed target';
      return hit.every(r=>r.pull)?'Pulled':hit.every(r=>!r.pull)?'Pushed':'Pushed and pulled';
    }
    return own.every(r=>r.pull)?'Attractor':own.every(r=>!r.pull)?'Repulsor':'Both fields';
  };
  return [side(pair.a),side(pair.b)];
}

const fmt=x=>x<.005?x.toPrecision(2):x.toFixed(2);
const pct=x=>(100*x).toFixed(0)+'%';
export function fieldPanel(w,body,reading,relation,pair=null){
  if(!(w.rules>=FIELD_VIEW_RULES) || !w.living.has(body.id))return '';
  const tracked=pair && (pair.a===body.id || pair.b===body.id);
  const hits=w.fieldForces?.filter(r=>tracked ? involvesPair(r,pair) : r.a===body.id || r.b===body.id)??[];
  if(!hits.length && !tracked)return '';
  let html=hits.length?'':'<p>No force recorded between #'+pair.a+' and #'+pair.b+' this tick.</p>';
  for(const r of hits){
    const own=body.id===r.a;
    const other=own?r.b:r.a;
    const actor=(r.pull?'Attractor ':'Repulsor ')+(r.i+1);
    const target=(tissueName(w.living.get(r.b).massPoints[r.j])??'Cell')+' '+(r.j+1);
    const fixed=r.fixed===1?actor:r.fixed===2?target:null;
    const label=own?'Target':'Field source';
    html+='<div class="grip-pair">'+relation(label,other)+
      reading('<span style="color:'+fieldTone(r.pull)+'">'+actor+'</span> → '+target,fmt(strength(r))+' force')+
      reading('Command / available effort',pct(r.command)+' / '+pct(r.effort))+
      reading('Reach',fmt(r.reach)+' units')+
      (fixed?'<p>'+fixed+' was fixed. Only the other cell took force.</p>':'')+'</div>';
  }
  return '<section class="block" id="fieldForces" tabindex="-1"><div class="sectionhead"><h2>Push and pull</h2>'+
    '<small>This tick</small></div>'+html+
    '<p>Violet arrows pull cells together. Orange arrows push them apart. A dotted arc shows reach. The arrows show force before springs, drag and collisions change the motion.</p></section>';
}
