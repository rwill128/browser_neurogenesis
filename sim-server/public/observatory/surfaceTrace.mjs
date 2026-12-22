// Compare a working cell with the cell at the same inherited position on
// the living parent who supplied it. A position can change tissue type.
// Never use a cell index, appearance or family name to establish descent.
import { validClaspGenes, sameClaspGenes } from '../full-sim/js/classes/claspGenes.mjs';
import { RESPONSE_RULES, sameResponse, validResponse } from '../full-sim/js/classes/membraneResponse.mjs';
import { isThorn } from '../full-sim/js/classes/weaponGenes.mjs';
import { describeForm } from './regionalForms.mjs';
import { makeShapeReader } from './displayGeometry.mjs';

function uniqueIndex(sites,key,locus) {
  let found=-1;
  for(let i=0;i<sites.length;i++)if(sites[i][key]===locus){
    if(found!==-1)return -1;
    found=i;
  }
  return found;
}

// Child origins have already been verified against the child's germline
// by claspSources. Validate the corresponding parent's *own* plan too.
export function parentSurfaces(living,child,from) {
  if(!living)return;
  let rows;
  for(let i=0;i<from.length;i++){
    if(from[i]==null)continue;
    const p=child.massPoints[i],source=living.get(from[i]);
    if(!source || !validResponse(p) || !(p.permeability || p.cleaning))continue;
    const j=uniqueIndex(source.massPoints,'policyOrigin',p.policyOrigin);
    if(j<0)continue;
    const q=source.massPoints[j];
    const bp=source.blueprintPoints[uniqueIndex(source.blueprintPoints,'policyLocus',p.policyOrigin)];
    if(!bp || q.detached || !validResponse(q) || !validClaspGenes(q) ||
       !sameClaspGenes(q,bp) || !sameResponse(q,bp) ||
       q.nodeType!==bp.nodeType || isThorn(q)!==isThorn(bp) || !!q.canBeGrabber!==!!bp.canBeGrabber)continue;
    if(!(p.permeability && (p.poreBias || q.poreBias)) && !(p.cleaning && (p.washBias || q.washBias)))continue;
    (rows??=[]).push([i,j,q.poreBias,q.washBias,q.permeability,q.cleaning]);
  }
  return rows;
}

// Optional, since the initial R162 recordings contained only parent IDs.
export function validParentSurfaces(world,body,development){
  const source=development?.claspSources, rows=source?.surfaces;
  if(rows===undefined)return true;
  if(!body || world.rules<RESPONSE_RULES || !Array.isArray(rows) || !rows.length ||
     source.id!==body.id || source.tick!==world.tick || body.absoluteAgeTicks!==source.age ||
     !Array.isArray(source.from) || source.from.length!==(body.cellCount??body.massPoints.length) ||
     rows.length>source.from.length)return false;
  let previous=-1;
  const seen=new Set();
  for(const row of rows){
    if(!Array.isArray(row)||row.length!==6)return false;
    const [i,j,poreBias,washBias,permeability,cleaning]=row;
    const id=source.from[i],other=world.living.get(id);
    if(!Number.isSafeInteger(i)||i<=previous||i>=source.from.length ||
       !Number.isSafeInteger(id)||id<0||id>=body.id||!other ||
       (id!==body.parentBodyId && id!==body.pollenParentId) || body.parentBodyId===body.pollenParentId ||
       !Number.isSafeInteger(j)||j<0||j>=(other.cellCount??other.massPoints.length)||
       !validResponse({poreBias,washBias})||!(permeability>=0 && permeability<=1 && cleaning>=0 && cleaning<=1)||
       !Number.isFinite(permeability)||!Number.isFinite(cleaning)||seen.has(id+'/'+j))return false;
    previous=i;
    seen.add(id+'/'+j);
  }
  return true;
}

function contact(links,id,slot){
  for(const r of links){
    const a=r.a===id && r.i===slot;
    if(!a && !(r.b===id && r.j===slot))continue;
    return {partner:a?r.b:r.a,washed:(a?r.cleanB:r.cleanA)>0,flow:!!(r.forward || r.backward)};
  }
}

// Prefer a wash, then a transfer. Within the same category prefer cases
// with an observed action on both bodies. One card per selected animal.
export function surfaceExample(world,body,development) {
  const source=development?.claspSources;
  if(!source?.surfaces || !world.clasps?.length || world.living.get(body.id)!==body ||
     (world.buffers && (world.selectedId!==body.id || world.development!==development)) ||
     !validParentSurfaces(world,body,development))return;
  let best;
  for(const [i,j,pore,wash,permeability,cleaning] of source.surfaces){
    const p=development.claspSites[i],id=source.from[i];
    const own=contact(world.clasps,body.id,i);
    if(!own)continue;
    const partner=contact(world.clasps,id,j);
    const washed=own.washed && (p.washBias || wash);
    if(!washed && !(own.flow && (p.poreBias || pore)))continue;
    const previous=washed?wash:pore,value=washed?p.washBias:p.poreBias;
    const again=!!(washed?partner?.washed:partner?.flow);
    const score=(washed?2:0)+Number(again);
    if(!best || score>best.score)best={i,j,id,previous,value,washed:!!washed,score,
      enabled:!!(washed?cleaning:permeability),own:own.partner,other:again?partner.partner:null};
  }
  return best;
}

function label(value,wash){
  if(!value)return 'No restriction';
  if(wash)return value>0?'Slower when low':'Slower when full';
  return value>0?'Restricts inflow':'Restricts outflow';
}

// Coordinates and colors come from the same detached geometry used for
// the regional samples. Scale is shared, and only the two sites get rings.
function portrait(shape,site,scale) {
  const p=shape.points[site];
  const x=i=>shape.points[i].x*scale, y=i=>shape.points[i].y*scale;
  const links=shape.links.map(([i,j])=>'M'+x(i)+' '+y(i)+'L'+x(j)+' '+y(j)).join('');
  const cells=shape.points.map((q,i)=>'<circle cx="'+x(i)+'" cy="'+y(i)+'" r="'+Math.max(1,q.radius*scale)+
    '" fill="'+q.color+'" stroke="#091423" stroke-width=".8"/>').join('');
  return '<svg viewBox="-62 -43 124 86" role="img" aria-label="'+p.name+' '+(site+1)+' on organism '+shape.id+'">'+
    '<path stroke="#6c91a7" stroke-width="1.3" d="'+links+'"/>'+cells+
    '<circle fill="none" stroke="#fff" stroke-width="1.7" cx="'+x(site)+'" cy="'+y(site)+'" r="'+(p.radius*scale+3.2)+'"/></svg>';
}

export function surfaceCard(world,body,development,relation){
  const trace=surfaceExample(world,body,development);
  if(!trace)return '';
  const {i,j,id,washed,previous,value,enabled,own,other}=trace;
  const shape=b=>describeForm(world,b,makeShapeReader()(b));
  const parent=shape(world.living.get(id)),child=shape(body);
  const scale=Math.min(110/Math.max(parent.width,child.width,1),72/Math.max(parent.height,child.height,1));
  const role=body.pollenParentId==null?'Parent':id===body.pollenParentId?'Pollen parent':'Seed parent';
  const same=enabled && value===previous;
  const summary=!enabled?(washed?'New cleaning patch':'New open pore'):
    (same?'Same ':'Changed ')+(washed?'wash response':'pore restriction');
  const action=washed?'Washed':'Exchanged with';
  const strength=v=>Math.abs(v)<.01&&v!==0?'&lt;1%':Math.round(Math.abs(v)*100)+'%';
  const shared=washed?'Both slow washing by up to '+strength(value)+' as their cells '+(value>0?'empty':'fill')+'.':
    'Both reduce '+(value>0?'inflow':'outflow')+' by '+strength(value)+'.';
  function column(form,slot,caption,limit,partner,on) {
    const part=form.points[slot].name+' '+(slot+1);
    const rate=on?label(limit,washed)+(limit?' · '+strength(limit):''):washed?'No cleaning patch':'Sealed pore';
    return '<div><small>'+caption+'</small>'+portrait(form,slot,scale)+'<b>'+part+'</b>'+
      (same?'':'<span>'+rate+'</span>')+
      '<small>'+(partner!=null?action+' #'+partner:'')+'</small></div>';
  }
  return '<div class="surface-trace"><h3>'+summary+'</h3><div>'+
    column(parent,j,role+' #'+id,previous,other,enabled)+
    column(child,i,'Selected #'+body.id,value,own,true)+'</div>'+
    (same?'<p>'+shared+'</p>':'')+
    relation('Inspect '+role.toLowerCase(),id)+'</div>';
}
