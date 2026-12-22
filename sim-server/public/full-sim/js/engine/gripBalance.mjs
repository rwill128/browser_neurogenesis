// Observer only. Each link has its own identity even if the same two
// cells separate and reattach. Nothing here is part of a world save.
const samples=new WeakMap();
export const GRIP_FLOOR=.035;

export function sampleBalance(row,tick,strength,a,p,b,q,restriction){
  let observation=samples.get(row);
  if(!observation)samples.set(row,observation={current:{},previous:0});
  // The same link survives changes of cell slot. At this point propulsion
  // has finished and the solver has yet to overwrite last tick's flow.
  observation.previous=row.age>1 ? row.flow : 0;
  const s=observation.current;
  s.tick=tick;
  s.strength=strength;
  // Use exactly the exchange solver's denominator. The most recent
  // wash has been paid and the transfer has not happened yet.
  s.a=p.localReserve/(a.currentMaxEnergy/a.massPoints.length);
  s.b=q.localReserve/(b.currentMaxEnergy/b.massPoints.length);
  // A scrub field names the recipient. Each bill uses the recipient's area.
  s.paidA=2*row.scrubB*(q.radius*q.radius);
  s.paidB=2*row.scrubA*(p.radius*p.radius);
  s.restriction=restriction;
}

export function gripBalance(row,tick){
  const s=samples.get(row)?.current??row.balance;
  return s?.tick===tick?s:undefined;
}

export function precedingFlow(row,tick){
  const record=samples.get(row);
  return record?.current.tick===tick?record.previous:undefined;
}
