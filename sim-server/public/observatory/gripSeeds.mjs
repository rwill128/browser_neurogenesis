import { seedState } from './seed-state.mjs';

// Private pair film. Track the mote that was actually fertilized and the
// journey object transferred at germination. Coordinates and timestamps
// alone cannot disambiguate two seeds from the same pollination tick.
export function gripSeeds(world, a, b) {
  const rows=[], seeds=new Map(), growing=new Map();
  const byJourney=new WeakMap();
  let pollinations;
  function admitted(id,child) {
    const j=child.observation?.journey;
    const r=j && byJourney.get(j);
    if(r && child.parentBodyId===r.parent && child.pollenParentId===r.donor &&
       child.observation.tick===world.tick) {
      byJourney.delete(j);
      r.status='sprouted';
      r.child=id;
      r.born=world.tick;
      r.landed=true;
      r.journey=j.slice();
      growing.set(id,r);
    }
    // A dormant seed can still sprout long after a parent's death.
    for(const parent of [child.parentBodyId,child.pollenParentId]){
      const s=growing.get(parent);
      if(s && s.firstChild===undefined){
        s.firstChild=id;
        s.reproduced=world.tick;
      }
    }
  }
  function observe() {
    const d=world.dispersal;
    if(!d?.stats)return;
    const fresh=pollinations!==d.stats.pollinated;
    pollinations=d.stats.pollinated;
    if(fresh||seeds.size){
      for(const m of d.motes){
        if(m.kind!=='seed')continue;
        let r=seeds.get(m);
        if(!r){
          if(!fresh||m.journey?.[3]!==world.tick)continue;
          const {parentBodyId:parent,pollenParentId:donor}=seedState(m);
          if(!((parent===a&&donor===b)||(parent===b&&donor===a)))continue;
          r={number:rows.length+1,parent,donor,release:m.journey[0],fertilized:m.journey[3]};
          r.journey=m.journey.slice();
          seeds.set(m,r);byJourney.set(m.journey,r);rows.push(r);
        }
        r.x=m.x;r.y=m.y;r.landed=!!m.landed;
        if(r.landed)r.journey=m.journey.slice();
        r.status=m.landed?'landed':'floating';
        r.seen=world.tick;
      }
      for(const [m,r] of seeds)if(r.seen!==world.tick){
        seeds.delete(m);
        if(r.child===undefined){
          r.journey=m.journey.slice();
          r.landed=!!m.landed;
          r.x=m.x;r.y=m.y;
          if(Number.isFinite(m.ruptureDepth)){
            r.status='ruptured';
            r.depth=m.ruptureDepth;
            r.exposure=m.exposure;
          }else r.status=m.consumed?'eaten':'missing';
          r.ended=world.tick;
        }
      }
    }
    if(!rows.length)return;
    for(const [id,r] of growing){
      const child=world.living.get(id);
      if(child){
        const p=child.getAveragePosition?.();
        if(p){r.x=p.x;r.y=p.y}
      }else if(r.death===undefined){
        r.status='died';r.death=world.tick;
      }
      if(r.death!==undefined&&r.firstChild!==undefined)growing.delete(id);
    }
    // Return detached plain records. Previous frames cannot acquire the
    // result of a future pollination, birth or death.
    const brood=rows.map(r=>({...r,journey:r.journey.slice()}));
    const latest=brood.findLast(r=>r.status==='landed'||r.status==='floating');
    if(!latest)return {brood};
    const {parent,donor,x,y,landed,release,fertilized}=latest;
    return {brood,shared:{parent,donor,x,y,landed,release,fertilized}};
  }
  return {admitted,observe};
}

// Keep older sprouts visible when a pair makes more seeds. The film
// metadata retains the full set, even when the key only has three slots.
export function seedLabels(brood){
  const when=r=>Math.max(r.fertilized,r.ended??0,r.born??0,r.death??0,r.reproduced??0);
  const chosen=brood.length<=3?brood:brood.slice().sort((x,y)=>when(y)-when(x)||y.number-x.number)
    .slice(0,3).sort((x,y)=>x.number-y.number);
  return chosen.map(r=>{
    const here=r.status==='floating'||r.status==='landed'||r.status==='sprouted';
    const caption=r.child===undefined?
      ({floating:'Afloat',landed:'Landed',eaten:'Eaten',ruptured:'Ruptured',missing:'Lost track'})[r.status]:
      '#'+r.child+(r.status==='died'?' died':' sprouted');
    return {r,here,caption:r.firstChild===undefined?caption:'#'+r.child+' → #'+r.firstChild};
  });
}
