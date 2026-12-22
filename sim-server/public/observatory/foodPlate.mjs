// A single unrotated world-space inset. Positions come from the feeding
// pass before any bite shrinks the grain. Optical sampling is earlier in
// the same tick. The grip is observed later, so only its occupancy is used.
export function decodeFoodPlate({arms,radii,...plate}) {
  const {first,last,subject}=plate, out={};
  for (const [name,{rows,from,...record}] of Object.entries(arms)) {
    const {firstSight,lastSight,receipt}=record;
    const prefix=from ? arms[from].rows.slice(0,last-first+1-rows.length) : [];
    const frames=prefix.concat(rows).map((row,i)=>{
      const tick=first+i;
      const disk=k=>({x:row[k*2]/1e5,y:row[k*2+1]/1e5,r:radii[k]});
      const grain=row.length===6?disk(2):null;
      const mouths=[6,10].map((slot,j)=>{
        const m=disk(j);
        const gap=grain?Math.hypot(m.x-grain.x,m.y-grain.y)-m.r-grain.r:null;
        return {...m,slot,gap};
      });
      // A positive optical win remains a win when it is hidden from the
      // controller. Each displayed tick had a loose-particle win in eye 2.
      const sight=tick>=firstSight && tick<=lastSight;
      let mode='ordinary';
      if (name==='sham'||name==='inherited') mode=name;
      else if (sight && name==='reverse') mode='reverse';
      else if ((tick<firstSight && (name==='early'||name==='both')) ||
               (sight && (name==='grain'||name==='both'))) mode='mute';
      const paid=receipt.id===subject && receipt.tick===tick ? receipt.paid : 0;
      return {tick,mouths,grain,sight,mode,paid};
    });
    out[name]={...record,frames};
  }
  return {...plate,arms:out};
}
