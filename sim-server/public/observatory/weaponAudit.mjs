// Only imported by private measurement worlds. Runtime identities keep
// regenerated cells and inherited sites separate, even on a repeated arm.
import { NodeType } from '../full-sim/js/classes/constants.js';
import { kinReason } from '../full-sim/js/engine/kinRecognition.mjs';

export function startWeaponAudit(w, final) {
  const grid = w.state.spatialGrid, points = new WeakMap(), cuts = new WeakMap(), crumbs = new WeakMap();
  const rows = [], history = [], episodes = [], owners = new Map(), recent = new WeakMap();
  if (grid.weaponAudit || grid.observeFood) throw Error('Need a private world');
  const predator = p => p.nodeType === NodeType.PREDATOR;
  function cell(b,p) {
    let r = points.get(p);
    if (r && r.id === b.id && r.thorn === !!p.thorn) return r;
    r = { key: rows.length, id:b.id, start:w.tick, thorn:!!p.thorn, toxic:!!(p.thorn && p.venom),
      ticks:0, base:0, protection:0, point:0, motor:0, drive:0, repair:0, venom:0, resistance:0, clean:0,
      self:0, prey:0, seed:0, returned:0, trapped:0, scavenged:0, debris:0, links:0, linkCuts:0, webs:0,
      hits:0, loss:0, family:0, stings:0, encounters:0, incoming:0 };
    points.set(p,r);
    rows.push(r);
    return r;
  }
  function watch(name,fn) {
    const old = grid[name];
    grid[name] = (...args) => { old?.apply(grid,args); fn(...args); };
  }
  grid.weaponAudit = {
    upkeep(b,p,base,protection) {
      const r = cell(b,p);
      r.ticks++;
      r.base += base;
      r.protection += protection;
    },
    spend(b,p,field,amount) {
      if (predator(p)) cell(b,p)[field] += amount;
    },
    contact(b,p,t,load) {
      const r = cell(b,p), { bodyRef:v, pointRef:q, link } = t.item;
      if (load?.driveCost) r.drive += load.driveCost;
      if (load) cuts.set(load,r);
      if (v === b) return;
      if (link) { r.links++; return; }
      // One episode per point pair over consecutive ticks. Hundreds of
      // frames resting on one patch must not count as hundreds of trials.
      let e = recent.get(p);
      if (!e || e.end !== w.tick-1 || e.target !== q || e.row.victim !== v.id || e.key !== r.key) {
        const row = { key:r.key, victim:v.id, start:w.tick, kin:kinReason(b,v) ?? null, ticks:0,
          loaded:0, worn:0, hits:0, loss:0, maxLoss:0, fraction:0, facing:predator(q) };
        episodes.push(row);
        r.encounters++;
        e = { row, target:q, key:r.key };
        recent.set(p,e);
      }
      e.end = w.tick;
      e.row.ticks++;
      if (load) e.row.loaded++;
    },
  };
  function resolved(b,v,p,q,t,load,before,after,paid) {
    const r = cell(b,p);
    if (b === v) { r.self += paid; return; }
    const e = recent.get(p).row;
    if (before > after) e.worn++;
    if (!(paid > 0)) return;
    e.hits++;
    e.loss += paid;
    e.maxLoss = Math.max(e.maxLoss, paid);
    e.fraction = Math.max(e.fraction, paid / (v.creatureEnergy + paid));
    r.hits++;
    r.loss += paid;
    if (e.kin && e.kin !== 'similar') r.family += paid;
  }
  watch('observeThorn',resolved);
  watch('observeLoad',resolved);
  // The dedicated thorn hook already includes self-strikes. A feeding
  // fang's own wounds bypass observeLoad.
  watch('observeSelfStrike',(b,p,q,t,load,before,after,paid)=>{
    if (!p.thorn) cell(b,p).self += paid;
  });
  watch('observeLinkStrike',(b,p,v,edge,tooth,load,before,fray)=>{
    if (b !== v && (edge.fray > fray || edge.coat < before)) cell(b,p).linkCuts++;
  });
  watch('observeFilterCut',(b,v,p,web,before,after)=>{
    if (b !== v && before > after) cell(b,p).webs++;
  });
  watch('observeVenom',(b,v,p,q,released,bound)=>{
    if (b !== v && bound > 0 && predator(p)) cell(b,p).stings++;
  });
  watch('observeExchange',(b,v,payment,p,q)=>{
    cell(b,p).prey += payment;
    if (predator(q)) cell(v,q).incoming += payment;
  });
  watch('observeSeedBite',(b,p,m,child,tick,gain)=>{
    if (predator(p)) cell(b,p).seed += gain;
  });
  // A link barb can also drop a particle using its closest endpoint.
  // Match the node's actual impulse, never the endpoint alone.
  watch('observeWoundDebris',(b,p,v,q,lost,parcel,load)=>{
    const r = cuts.get(load);
    if (r && b !== v && parcel) {
      crumbs.set(parcel,r);
      r.debris++;
    }
  });
  function eat(b,p,grain,gain) {
    const r = crumbs.get(grain);
    if (r) r[r.id === b.id ? 'returned' : 'scavenged'] += gain;
  }
  grid.observeFood = { sight(){}, bite:eat, linkBite:eat };
  watch('observeFilterCatch',(b,web,grain,amount)=>{
    const r = crumbs.get(grain);
    if (r && b.id === r.id) r.trapped += amount;
  });
  function census() {
    let thorns=0, fangs=0, thornCells=0, fangCells=0, cells=0;
    for (const b of w.population) {
      let owner = owners.get(b.id);
      if (!owner) {
        owner = { id:b.id, born:w.tick, gen:b.generation, children:0 };
        owners.set(b.id,owner);
        for (const id of new Set([b.parentBodyId,b.pollenParentId])) {
          const parent = owners.get(id);
          if (parent && parent !== owner) parent.children++;
        }
      }
      owner.last = w.tick;
      let thorn=false, fang=false;
      cells += b.massPoints.length;
      for (const p of b.massPoints) if (predator(p)) {
        const r = cell(b,p);
        r.last = w.tick;
        if (r.thorn) { thorn=true; thornCells++; } else { fang=true; fangCells++; }
      }
      if (thorn) thorns++;
      if (fang) fangs++;
    }
    if (w.tick%600 === 0 || w.tick === final)
      history.push({tick:w.tick, pop:w.population.length, cells, thorns, fangs, thornCells, fangCells});
  }
  census();
  return {census,rows,episodes,owners,history};
}

// These independent counters already include animals that died. Additional
// expenses such as tissue upkeep and venom are in the general ledger.
export function reconcileWeapons(w,a) {
  const rolled = (initial,field) => w.population.reduce((s,b)=>s+b[field],initial);
  const prey = rolled(w.state.globalEnergyGains.predation,'energyGainedFromPredation');
  const costs = rolled(w.state.globalEnergyCosts.predatorNodes,'energyCostFromPredatorNodes');
  const check = (x,y) => {
    if (!(Math.abs(x-y) <= 1e-8*Math.max(1,x,y))) throw Error('Unmatched weapon energy '+x+' vs '+y);
  };
  check(prey,a.rows.reduce((s,r)=>s+r.prey,0));
  check(costs,a.rows.reduce((s,r)=>s+r.point+r.motor+r.drive,0));
  if (a.rows.some(r=>r.thorn && (r.prey || r.seed))) throw Error('Thorn credited with a meal');
  return {prey,costs};
}
