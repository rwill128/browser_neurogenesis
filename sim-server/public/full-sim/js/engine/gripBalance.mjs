// Observer only. Each link has its own identity even if the same two
// cells separate and reattach. Nothing here is part of a world save.
const samples=new WeakMap();
export const GRIP_FLOOR=.035;

function reading(row){
  let r=samples.get(row);
  if(!r)samples.set(row,r={current:{},previous:0});
  return r;
}

// Named for the payer. Only active patches allocate, once per persistent
// grip. Packet writers must copy both arrays before retaining any frame.
function open(w,p,q,activity,match){
  if(activity===undefined)return;
  w??={before:[0,0,0,0],after:[0,0,0,0]};
  w.activity=activity;
  w.local=p.localReserve;
  w.match=match;
  // A blocked or unfunded patch has identical opening and closing loads.
  w.after[0]=w.before[0]=q.venomLoad??0;
  w.after[1]=w.before[1]=q.toxinLoad??0;
  w.after[2]=w.before[2]=q.dyeLoad??0;
  w.after[3]=w.before[3]=q.fouling??0;
  return w;
}

export function openingWashes(row,p,q,ab,ba,activityA,activityB){
  const r=reading(row);
  r.washA=open(r.washA,p,q,activityA,ab);
  r.washB=open(r.washB,q,p,activityB,ba);
  return r;
}

export function sampleBalance(row,tick,strength,a,p,b,q,restriction,washes){
  const observation=washes??reading(row);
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
  if(washes?.washA)s.washA=washes.washA;
  else if(s.washA)delete s.washA;
  if(washes?.washB)s.washB=washes.washB;
  else if(s.washB)delete s.washB;
}

export function gripBalance(row,tick){
  const s=samples.get(row)?.current??row.balance;
  return s?.tick===tick?s:undefined;
}

export function precedingFlow(row,tick){
  const record=samples.get(row);
  return record?.current.tick===tick?record.previous:undefined;
}
