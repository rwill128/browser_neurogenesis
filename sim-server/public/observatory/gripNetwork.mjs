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

export function neighborRoutes(rows,id) {
  const routes=new Map();
  for (const r of rows) {
    const other=partnerOf(r,id);
    if (other==null || other===id) continue;
    let route=routes.get(other);
    if (!route) {
      route={other,grips:0,sent:0,received:0,wash:false,washed:false};
      routes.set(other,route);
    }
    const a=r.a===id, flow=flowFrom(r,id);
    route.grips++;
    if (flow>0) route.sent+=flow;
    if (flow<0) route.received-=flow;
    if ((a?r.scrubB:r.scrubA)>0) route.wash=true;
    if ((a?r.scrubA:r.scrubB)>0) route.washed=true;
  }
  // Keep the targets in place as their rates fluctuate.
  return [...routes.values()].sort((a,b)=>a.other-b.other);
}

// The owner stays on the left. Each branch ends in one selectable
// partner. Two paths can refer to different cell contacts on the pair.
export function gripNetwork(rows,id,tick,tracked,units) {
  if (rows.length<2) return '';
  const routes=neighborRoutes(rows,id);
  if (routes.length<2) return '';
  let buttons='';
  for (const {other,grips,sent,received,wash,washed} of routes) {
    let paths='';
    const text=[];
    function wire(reverse,kind,label,description) {
      paths+='<span class="gn-wire '+kind+(reverse?' gn-in':'')+'">'+label+'</span>';
      text.push(description);
    }
    if (sent) wire(false,'grip-sent',units(sent)+' energy','sent '+units(sent)+' energy');
    if (received) wire(true,'grip-received',units(received)+' energy','received '+units(received)+' energy');
    if (wash) wire(false,'gn-wash','Wash','washed #'+other);
    if (washed) wire(true,'gn-wash','Wash','was washed by #'+other);
    if (!paths) wire(false,'gn-idle','Attached','neither transferred energy nor washed');
    const count=grips+' grip'+(grips===1?'':'s');
    buttons+='<button type="button" data-grip-peer="'+other+'" data-owner="'+id+'"'+
      (other===tracked?' aria-current="true"':'')+
      ' aria-label="Watch #'+id+' with #'+other+', '+count+'. This tick #'+id+' '+text.join(', ')+'.">'+
      '<span class="gn-paths" aria-hidden="true">'+paths+'</span><span class="gn-peer">#'+other+
      (grips>1?'<small>'+count+'</small>':'')+'</span></button>';
  }
  return '<div class="grip-net"><div class="gn-heading"><strong>'+routes.length+' partners</strong>'+
    '<span>Tick '+tick.toLocaleString()+'</span></div><div class="gn-tree">'+
    '<b>#'+id+'</b><div>'+buttons+'</div></div>'+
    '<small>Choose a partner to watch both.</small></div>';
}
