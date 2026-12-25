// A shared growth address survives mutation and pollen. It identifies an
// instruction, not a guarantee of the same reach, tissues or ancestry path.
import { makeShapeReader } from './displayGeometry.mjs';
import { pointColor,tissueName } from './tissues.mjs';
import { tipSpring } from './tipSupportView.mjs';

// Map each qualifying organism to one shared site. Repeated links on a
// single body never suffice. The detached viewer already has a sparse
// roster, so no recorded meshes need to be opened by the finder.
export function sharedSupports(w){
  const first=new Map(),matches=new Map();
  function add(id,key){
    const previous=first.get(key);
    if(previous===undefined){first.set(key,id);return}
    if(previous===id)return;
    if(!matches.has(previous))matches.set(previous,key);
    if(!matches.has(id))matches.set(id,key);
  }
  if(w.buffers){
    for(const b of w.tipOwners??[])for(const edge of b.tipEdges.values())add(b.id,edge.key);
  }else{
    for(const b of w.population)for(const s of b.springs??[])
      if(s.closingSite && tipSpring(b,s,w.bodyScale))add(b.id,'growth-'+s.closingSite);
  }
  return matches;
}

function spans(b,key){
  if(!b?.tipEdges)return [];
  return [...b.tipEdges.values()].filter(e=>e.key===key);
}

export function sharedTarget(w,from,to,key){
  const a=w.living.get(from),b=w.living.get(to);
  if(a!==b && spans(a,key).length && spans(b,key).length)return b;
}

function parents(b) {
  return [b.parentBodyId,b.pollenParentId].filter(Number.isSafeInteger);
}

// A small group of coexisting bodies. Prefer visible family links. A
// shared site does not tell us which parent supplied a sexual child's plan.
export function sharedGroup(w,b,pin,page=0){
  if(!pin?.startsWith('growth-site-') || w.living.get(b.id)!==b || !w.tipOwners?.length)return;
  const key=pin.split('/')[0],links=spans(b,key);
  if(!links.length)return;
  const direct=parents(b);
  const grand=direct.flatMap(id=>{
    const parent=w.living.get(id);
    return parent?parents(parent):[];
  });
  const first={body:b,links,label:'Selected',key};
  const peers=[];
  for(const other of w.tipOwners){
    if(other.id===b.id)continue;
    const edges=spans(other,key);
    if(!edges.length)continue;
    const source=parents(other);
    const rank=direct.includes(other.id)?0:grand.includes(other.id)?1:source.includes(b.id)?2:
      source.some(id=>direct.includes(id))?3:4;
    const label=['Parent','Grandparent','Child','Sibling','Gen '+other.generation][rank];
    peers.push({body:other,links:edges,label,key,rank});
  }
  if(!peers.length)return;
  peers.sort((a,b)=>a.rank-b.rank || a.body.id-b.body.id);
  const pages=Math.ceil(peers.length/2),index=page%pages;
  return {members:[first,...peers.slice(index*2,index*2+2)],count:peers.length+1,pages,index};
}

// Use one shared world scale. Snapshot only the shapes actually drawn,
// before the next call reuses the same recorded geometry scratch space.
function miniature(entry,read){
  const {massPoints:cells,springs}=read(entry.body);
  const index=new Map();
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  const points=cells.map((p,i)=>{
    const {x,y}=p.pos,r=p.radius;
    index.set(p,i);
    x0=Math.min(x0,x-r);x1=Math.max(x1,x+r);
    y0=Math.min(y0,y-r);y1=Math.max(y1,y+r);
    return {x,y,r,color:pointColor(p),name:tissueName(p)};
  });
  const rods=springs.map(s=>[index.get(s.p1),index.get(s.p2)]);
  return {...entry,points,rods,cx:(x0+x1)/2,cy:(y0+y1)/2,size:Math.max(x1-x0,y1-y0)};
}

function render(m,k){
  const round=x=>Math.round(x*10)/10;
  const pixels=m.points.map(p=>[round(50+(p.x-m.cx)*k),round(50+(p.y-m.cy)*k)]);
  const line=(a,b)=>'M'+pixels[a].join(' ')+'L'+pixels[b].join(' ');
  const rods=m.rods.map(([a,b])=>line(a,b)).join('');
  const springs=m.links.map(e=>line(e.tip,e.neighbor)).join('');
  const circles=m.points.map((p,i)=>{
    const [x,y]=pixels[i],r=Math.max(.8,round(p.r*k));
    return '<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+p.color+'"/>';
  }).join('');
  const ends=m.links.map(e=>{
    const [x,y]=pixels[e.tip];
    return '<circle cx="'+x+'" cy="'+y+'" r="'+(Math.max(.8,round(m.points[e.tip].r*k))+1.6)+'"/>';
  }).join('');
  return '<svg viewBox="0 0 100 100" aria-hidden="true" fill="none" stroke-linecap="round">'+
    '<path d="'+rods+'" stroke="#8399ac" stroke-width="2.3"/>'+
    '<path d="'+springs+'" stroke="#72f8d0" stroke-width="4.5"/>'+
    '<g stroke="#0b1926" stroke-width="1">'+circles+'</g>'+
    '<g stroke="#ffda83" stroke-width="1.6">'+ends+'</g></svg>';
}

export function sharedPanel(w,b,pin,page=0){
  const group=sharedGroup(w,b,pin,page);
  if(!group)return '';
  const read=makeShapeReader();
  const bodies=group.members.map(entry=>miniature(entry,read));
  const k=88/Math.max(1,...bodies.map(x=>x.size));
  const cards=bodies.map((m,i)=>{
    const id=m.body.id,reach=m.links[0].reach;
    const names=m.links.map(e=>m.points[e.tip].name+' ↔ '+m.points[e.neighbor].name);
    const tag=i?'button':'div';
    const nav=i?' type="button" data-site-peer="'+id+'" data-owner="'+b.id+'" data-growth-key="'+m.key+
      '" aria-label="Trace this growth site on '+m.label+' #'+id+', '+names.join(', ')+'"':'';
    return '<'+tag+nav+'><span>'+m.label+'</span><b>#'+id+'</b>'+render(m,k)+
      (reach==null?'':'<span>Reach '+(reach*(w.bodyScale ?? 1)).toFixed(2)+'</span>')+'</'+tag+'>';
  });
  const table=bodies.map(m=>{
    const roles=m.links.map(e=>m.points[e.tip].name+' ↔ '+m.points[e.neighbor].name);
    return '<div><b>#'+m.body.id+'</b><span>'+roles.join('<br>')+'</span></div>';
  });
  const more=group.pages>1?'<button type="button" data-peers-next="1" aria-label="Show the next bodies with this site">More · '+
    (group.index+1)+'/'+group.pages+' →</button>':'';
  return '<div class="shared-site"><div><strong>Shared growth site</strong><span>'+group.count+' living</span>'+more+'</div>'+
    '<div class="site-peers">'+cards.join('')+'</div><div class="site-pairs">'+table.join('')+'</div>'+
    '<p>Same scale. Gold rings mark tips with an added spring. Select a body to follow it.</p></div>';
}
