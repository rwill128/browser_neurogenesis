import { TRACE_WASH } from './washDye.mjs';

// Positive flow leaves the initiating cell. Express all rows from the
// selected organism's perspective, regardless of which cell attached.
export const partnerOf = (r,id) => r.a===id ? r.b : r.b===id ? r.a : undefined;
export const flowFrom = (r,id) => r.a===id ? r.flow : -r.flow;

// Finder receives only indexed links for this animal, never the full roster.
export function sendsToSeveral(rows,id) {
  if (!rows || rows.length<2) return false;
  let first;
  for (const r of rows) {
    const other=partnerOf(r,id);
    if (other==null || other===id || !(flowFrom(r,id)>0)) continue;
    if (first!=null && first!==other) return true;
    first=other;
  }
  return false;
}

// Energy can arrive and leave on distinct sites. Its path inside the
// animal is unknown, even when the two amounts are equal.
export function sendsAndReceivesAcrossPartners(rows,id) {
  if (!rows || rows.length<2) return false;
  let neighbor,more=false,sends=false,receives=false;
  for (const r of rows) {
    const other=partnerOf(r,id);
    if (other==null || other===id) continue;
    const flow=flowFrom(r,id);
    if (!flow) continue;
    neighbor ??= other;
    more ||= neighbor !== other;
    sends ||= flow>0;
    receives ||= flow<0;
    if (more && sends && receives) return true;
  }
  return false;
}

// Search only the indexed grips of this recipient and its actual suppliers.
// A payment in either direction qualifies, even if another cell cancels it.
export function receivesFromLinkedSuppliers(index,id) {
  const rows=index.get(id);
  if (!rows || rows.length<2) return false;
  const suppliers=new Set();
  for (const r of rows) {
    if (flowFrom(r,id)<0) suppliers.add(partnerOf(r,id));
  }
  if (suppliers.size<2) return false;
  for (const a of suppliers) {
    for (const r of index.get(a)) {
      if (r.flow && suppliers.has(partnerOf(r,a))) return true;
    }
  }
  return false;
}

// Recheck the selected body and both partners after a step or seek.
// Follow these same IDs even if the flow reversed before the click.
export function currentPartnerPair(world,id,key) {
  if (!/^\d+-\d+$/.test(key)) return;
  const [a,b]=key.split('-').map(Number);
  if (a>=b || a===id || b===id || ![id,a,b].every(n=>world.living.has(n))) return;
  let first=false,second=false,between=false;
  for (const r of world.clasps ?? []) {
    const other=partnerOf(r,id);
    first ||= other===a;
    second ||= other===b;
    between ||= partnerOf(r,a)===b;
    if (first && second && between) return [a,b];
  }
}

export function neighborRoutes(rows,id) {
  const routes=new Map();
  for (const r of rows) {
    const other=partnerOf(r,id);
    if (other==null || other===id) continue;
    let route=routes.get(other);
    if (!route) {
      route={other,grips:0,sent:0,received:0,wash:0,washed:0};
      routes.set(other,route);
    }
    const a=r.a===id, flow=flowFrom(r,id);
    route.grips++;
    if (flow>0) route.sent+=flow;
    if (flow<0) route.received-=flow;
    // Each scrub is the drop in load on the named target. Sum across
    // touched cells without confusing that with the cleaner's energy cost.
    route.wash+=(a?r.scrubB:r.scrubA)??0;
    route.washed+=(a?r.scrubA:r.scrubB)??0;
  }
  // Keep the targets in place as their rates fluctuate.
  return [...routes.values()].sort((a,b)=>a.other-b.other);
}

// During a three-body watch, hue belongs to the organism. Keep other
// contacts neutral and leave wash and idle links in their own palette.
function tone(tones,id) {
  return tones ? ' style="color:'+(tones.get(id)??'#c4d4e4')+'"' : '';
}

function routeWires(id,{other,grips,sent,received,wash,washed},units,tones) {
  let paths='';
  const text=[];
  function wire(reverse,kind,label,description,title='') {
    const color=kind==='grip-sent' || kind==='grip-received' ? tone(tones,reverse?other:id) : '';
    paths+='<span '+(title?'title="'+title+'" ':'')+'class="gn-wire '+kind+(reverse?' gn-in':'')+'"'+color+'>'+label+'</span>';
    text.push(description);
  }
  if (sent) wire(false,'grip-sent',units(sent)+' energy','sent '+units(sent)+' energy');
  if (received) wire(true,'grip-received',units(received)+' energy','received '+units(received)+' energy');
  function cleaning(reverse,load,target) {
    const trace=load<TRACE_WASH;
    const amount=load<.01?load.toFixed(4):units(load);
    const detail=load+' load removed from #'+target;
    wire(reverse,trace?'gn-wash gn-trace':'gn-wash',trace?'Trace wash':'Wash '+amount,
      (reverse?'was washed by #'+other:'washed #'+other)+' ('+detail+')',detail);
  }
  if (wash) cleaning(false,wash,other);
  if (washed) cleaning(true,washed,id);
  if (!paths) wire(false,'gn-idle','Attached','neither transferred energy nor washed');
  const count=grips+' grip'+(grips===1?'':'s');
  const label='Watch #'+id+' with #'+other+', '+count+'. This tick #'+id+' '+text.join(', ')+'.';
  return {label,html:'<span class="gn-paths" aria-hidden="true">'+paths+'</span><span class="gn-peer"'+tone(tones,other)+'>#'+other+
    (grips>1?'<small>'+count+'</small>':'')+'</span>'};
}

// Only the open inspector scans the roster for connections among its
// neighbors. The smaller ID anchors each row through changes of direction.
function betweenPartners(rows,id,routes,units,tones) {
  const peers=new Map(routes.map(r=>[r.other,r]));
  const groups=new Map();
  for (const r of rows) {
    if (!peers.has(r.a) || !peers.has(r.b)) continue;
    const a=Math.min(r.a,r.b);
    if (!groups.has(a)) groups.set(a,[]);
    groups.get(a).push(r);
  }
  if (!groups.size) return '';
  let buttons='';
  for (const [a,links] of [...groups].sort(([a],[b])=>a-b)) {
    for (const route of neighborRoutes(links,a)) {
      const b=route.other;
      const both=peers.get(a).received && peers.get(b).received;
      const note=both?'Both supply #'+id:'';
      const {label,html}=routeWires(a,route,units,tones);
      const current=tones?.has(a) && tones.has(b);
      const action=current?'Watching all three':'Watch all three';
      const key=a+'-'+b;
      buttons+='<div class="gn-link"><button type="button" data-grip-between="'+key+'" data-owner="'+id+
        '" aria-label="'+label+(note?' '+note+'.':'')+'"><span class="gn-peer"'+tone(tones,a)+'>#'+a+'</span>'+html+
        '<small><span>'+note+'</span>Watch pair</small></button>'+
        '<button type="button" data-grip-trio="'+key+'" data-owner="'+id+'"'+(current?' aria-current="true"':'')+
        ' aria-label="'+action+' organisms #'+id+', #'+a+' and #'+b+'"><i aria-hidden="true"></i>'+action+'</button></div>';
    }
  }
  return '<div class="gn-between"><strong>Between partners</strong>'+buttons+'</div>';
}

// The owner stays on the left. Each branch ends in one selectable
// partner. Two paths can refer to different cell contacts on the pair.
export function gripNetwork(rows,id,tick,tracked,units,allRows=rows,trioTones) {
  if (rows.length<2) return '';
  const routes=neighborRoutes(rows,id);
  if (routes.length<2) return '';
  const tones=trioTones?.has(id) ? trioTones : null;
  let buttons='';
  for (const route of routes) {
    const {other}=route;
    const {label,html}=routeWires(id,route,units,tones);
    buttons+='<button type="button" data-grip-peer="'+other+'" data-owner="'+id+'"'+
      (other===tracked?' aria-current="true"':'')+' aria-label="'+label+'">'+html+'</button>';
  }
  return '<div class="grip-net"><div class="gn-heading"><strong>'+routes.length+' partners</strong>'+
    '<span>Tick '+tick.toLocaleString()+'</span></div><div class="gn-tree">'+
    '<b'+tone(tones,id)+'>#'+id+'</b><div>'+buttons+'</div></div>'+
    '<small>'+(tones?'Energy arrows match the sender.':'Choose a partner to watch both.')+'</small>'+
    betweenPartners(allRows,id,routes,units,tones)+'</div>';
}
