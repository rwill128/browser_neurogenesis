// Only imported by private measurement worlds. Runtime identities keep
// regenerated cells and inherited sites separate, even on a repeated arm.
import { NodeType } from '../full-sim/js/classes/constants.js';
import { isSurfaceThorn } from '../full-sim/js/classes/weaponGenes.mjs';
import { kinReason } from '../full-sim/js/engine/kinRecognition.mjs';
import { strength } from '../full-sim/js/classes/eyeResponses.mjs';
import { toothReach, toothAxis, considerSurface } from '../full-sim/js/classes/livingSurface.mjs';
import { tissueActivity } from '../full-sim/js/classes/dyeChemistry.mjs';
import { applyExtension, socketAngle } from '../full-sim/js/engine/fangMechanics.mjs';
import { visitSweeps } from '../full-sim/js/engine/bodyPairs.mjs';

// Sample exactly the pose offered to the contact solver. Include disabled
// and withdrawn feeding fangs in the search. Test full travel in the live
// support frame, then the real extension. The real solver still decides
// what hits first. These optimistic probes do not see occluders.
function opportunities(cell) {
  const work={}, teeth=[], sockets=new WeakMap();
  let boxes=new Float64Array(0);
  return (population,config)=>{
    const rules=config.EVOLUTION_RULES;
    if (boxes.length<population.length*4) boxes=new Float64Array(population.length*5);
    teeth.length=population.length; // Release references past a population peak.
    for (let i=0;i<population.length;i++) {
      const b=population[i], list=teeth[i]??=[];
      list.length=0;
      let x0=Infinity, x1=-Infinity, y0=Infinity, y1=-Infinity;
      for (const p of b.massPoints) {
        if (p.detached) continue;
        let radius=p.radius;
        if (p.nodeType===NodeType.PREDATOR && !p.thorn && !b.isUnstable) {
          const r=cell(b,p);
          r.poses++;
          const live=tissueActivity(p)>0;
          const open=(p.fangExtension??1)>0;
          const strength=b._sanitizePredatorRadiusGene(p.predatorRadiusGene)/config.PREDATOR_RADIUS_GENE_MAX;
          const t=applyExtension(toothAxis(b,p,strength,true,rules),p,socketAngle(p,rules),1);
          if (live && t && open) r.armed++;
          if (!live) r.disabled++;
          if (!open) r.withdrawn++;
          if (!t) r.noAxis++;
          radius*=toothReach(p,rules);
          let h=sockets.get(p);
          if (!h) sockets.set(p,h={});
          h.p=p; h.r=r; h.t=t; h.radius=radius; h.live=live;
          h.near=h.core=h.aimed=h.projected=false;
          h.length=0;
          if (t && open) {
            const rim=p.radius-t.tip;
            h.length=rim+(p.fangExtension??1)*(t.length-rim);
          }
          list.push(h);
        }
        x0=Math.min(x0,p.pos.x-radius); x1=Math.max(x1,p.pos.x+radius);
        y0=Math.min(y0,p.pos.y-radius); y1=Math.max(y1,p.pos.y+radius);
      }
      boxes[4*i]=x0; boxes[4*i+1]=x1; boxes[4*i+2]=y0; boxes[4*i+3]=y1;
    }
    function probe(i,j,sx,sy) {
      const v=population[j];
      for (const h of teeth[i]) {
        const {p,r,t}=h;
        for (const q of v.massPoints) {
          if (q.detached) continue;
          const x=q.pos.x+sx-p.pos.x, y=q.pos.y+sy-p.pos.y, d2=x*x+y*y;
          if (d2>(h.radius+q.radius)**2) continue;
          if (!h.core && d2<=(p.radius+q.radius)**2) { h.core=true; r.core++; }
          if (!h.near) {
            h.near=true; r.near++;
            if (h.live) {
              r.poweredNear++;
              if (t) r.supportNear++;
            }
          }
          if (!h.live || !t || h.projected) continue;
          considerSurface(t,{bodyRef:v,pointRef:q},x,y,d2,q.radius);
          if (!t.item) continue;
          if (!h.aimed) { r.aimed++; h.aimed=true; }
          if (h.length>0 && t.first<=h.length) { r.projected++; h.projected=true; }
        }
      }
    }
    visitSweeps(boxes,population.length,config.WORLD_WIDTH,config.WORLD_HEIGHT,work,
      (i,j,sx=0,sy=0)=>{ probe(i,j,sx,sy); probe(j,i,-sx,-sy); },config.GRID_CELL_SIZE,true);
  };
}

export function startWeaponAudit(w, final) {
  const grid = w.state.spatialGrid, points = new WeakMap(), cuts = new WeakMap(), crumbs = new WeakMap();
  // Keep identities in the observer only. Pair the physical target of
  // each successful transfer (including lodged teeth) with actual images.
  const seen = new WeakMap(), tissue = new WeakMap();
  const rows = [], history = [], episodes = [], owners = new Map(), recent = new WeakMap();
  if (grid.weaponAudit || grid.observeFood) throw Error('Need a private world');
  const predator = p => p.nodeType === NodeType.PREDATOR;
  function cell(b,p) {
    const surface=isSurfaceThorn(p,w.rules);
    let r = points.get(p);
    if (r && r.id === b.id && r.thorn === !!p.thorn && r.surface===surface) return r;
    r = { key: rows.length, id:b.id, start:w.tick, thorn:!!p.thorn, surface, toxic:!!(!surface && p.thorn && p.venom),
      ticks:0, base:0, protection:0, point:0, motor:0, drive:0, repair:0, venom:0, resistance:0, clean:0,
      self:0, prey:0, seed:0, returned:0, trapped:0, scavenged:0, debris:0, links:0, linkCuts:0, webs:0,
      hits:0, loss:0, family:0, stings:0, encounters:0, incoming:0,
      poses:0, armed:0, disabled:0, withdrawn:0, noAxis:0, core:0, near:0, poweredNear:0,
      supportNear:0, aimed:0, projected:0, withheld:0, sparedSelf:0, selfContacts:0,
      intercepted:0, guards:0, ownDrive:0, embedded:0, preyKin:0, seedMeals:0,
      paidFull:0, empty:0, stopped:0 };
    points.set(p,r);
    rows.push(r);
    return r;
  }
  function watch(name,fn) {
    const old = grid[name];
    grid[name] = (...args) => { old?.apply(grid,args); fn(...args); };
  }
  grid.weaponAudit = {
    pose:opportunities(cell),
    upkeep(b,p,base,protection) {
      const r = cell(b,p);
      r.ticks++;
      r.base += base;
      r.protection += protection;
    },
    spend(b,p,field,amount) {
      // A shared surface pays for the projection and removing fouling
      // picked up during strikes. Exclude all ordinary host costs.
      if (predator(p) || ((field==='point' || field==='clean') && isSurfaceThorn(p,w.rules))) cell(b,p)[field] += amount;
    },
    contact(b,p,t,load) {
      const r = cell(b,p), { bodyRef:v, pointRef:q, link } = t.item;
      if (load?.driveCost) r.drive += load.driveCost;
      if (t.item.guard) return;
      if (load) cuts.set(load,r);
      if (v === b) { r.selfContacts++; r.ownDrive+=load?.driveCost??0; return; }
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
    if (!(paid > 0)) {
      if (load && !p.thorn) {
        if (!(load.cutWork>0)) r.stopped++;
        else if (b.creatureEnergy>=b.currentMaxEnergy) r.paidFull++;
        else if (!(load.available>0)) r.empty++;
      }
      return;
    }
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
  watch('observeSpared',(b,v,p,t)=>{
    if (b===v) cell(b,p).sparedSelf++;
    else if (t.item.pointRef) cell(b,p).withheld++;
  });
  watch('observeInterception',(b,p,v,q)=>{
    cell(b,p).intercepted++;
    cell(v,q).guards++;
  });
  watch('observeEmbeddedMeal',(b,v,p,q,paid)=>{cell(b,p).embedded+=paid;});
  watch('observeExchange',(b,v,payment,p,q)=>{
    const r=cell(b,p), reason=kinReason(b,v);
    const owner=owners.get(b.id);
    if (owner && payment > 0) {
      const meals = owner.victims ??= [];
      let receipt = meals.find(m=>m.id===v.id);
      if (!receipt) {
        const first = seen.get(b)?.get(v.id);
        receipt = {id:v.id,first:w.tick,seen:first ?? null,energy:0};
        meals.push(receipt);
      }
      receipt.energy += payment;
    }
    r.prey += payment;
    if (reason && reason!=='similar') r.preyKin += payment;
    else if (payment > 0) {
      if (owner) owner.firstOutsideMeal ??= w.tick;
    }
    if (predator(q)) cell(v,q).incoming += payment;
  });
  watch('observeSeedBite',(b,p,m,child,tick,gain)=>{
    if (predator(p)) {
      const r=cell(b,p);
      r.seed+=gain;
      r.seedMeals++;
    }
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
  grid.observeFood = { sight(){}, bite:eat, linkBite:eat, tissue(b,eye,target) {
    if (!(strength(eye)>0)) return;
    let v = tissue.get(target);
    if (!v || !v.massPoints.includes(target)) {
      v = w.population.find(body=>body.massPoints.includes(target));
      if (!v) return;
      tissue.set(target,v);
    }
    let images=seen.get(b);
    if (!images) seen.set(b,images=new Map());
    if (!images.has(v.id)) images.set(v.id,w.tick);
  }};
  watch('observeFilterCatch',(b,web,grain,amount)=>{
    const r = crumbs.get(grain);
    if (r && b.id === r.id) r.trapped += amount;
  });
  // A dying animal can eat on its last tick. Read its final counters
  // after the step without retaining dead bodies in the observation.
  const alive = new Map();
  function diet(o,b) {
    o.intakePrey=b.energyGainedFromPredation ?? 0;
    o.intakeLight=b.energyGainedFromPhotosynthesis ?? 0;
    o.intakeOther=b.energyGainedFromEating ?? 0;
  }
  function census() {
    if (w.living) for (const [id,b] of alive) if (!w.living.has(id)) {
      diet(owners.get(id),b);
      alive.delete(id);
    }
    let thorns=0, fangs=0, thornCells=0, fangCells=0, cells=0, surfaces=0, surfaceCells=0;
    for (const b of w.population) {
      let owner = owners.get(b.id);
      if (!owner) {
        owner = { id:b.id, born:w.tick, gen:b.generation, children:0,
          parentBodyId:b.parentBodyId ?? null, pollenParentId:b.pollenParentId ?? null, firstOutsideMeal:null };
        if (w.living) alive.set(b.id,b);
        owners.set(b.id,owner);
        for (const id of new Set([b.parentBodyId,b.pollenParentId])) {
          const parent = owners.get(id);
          if (parent && parent !== owner) parent.children++;
        }
      }
      owner.last = w.tick;
      diet(owner,b);
      let thorn=false, fang=false, surface=false;
      cells += b.massPoints.length;
      for (const p of b.massPoints) if (predator(p) || isSurfaceThorn(p,w.rules)) {
        const r = cell(b,p);
        r.last = w.tick;
        if (r.surface) { surface=true; surfaceCells++; }
        else if (r.thorn) { thorn=true; thornCells++; }
        else { fang=true; fangCells++; }
      }
      if (surface) surfaces++;
      if (thorn) thorns++;
      if (fang) fangs++;
    }
    if (w.tick%600 === 0 || w.tick === final)
      history.push({tick:w.tick, pop:w.population.length, cells, thorns, fangs, thornCells, fangCells, surfaces, surfaceCells});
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
  if (w.living) {
    const owners = [...a.owners.values()];
    check(prey,owners.reduce((s,o)=>s+o.intakePrey,0));
    check(prey,owners.reduce((s,o)=>s+(o.victims?.reduce((a,m)=>a+m.energy,0) ?? 0),0));
    check(rolled(w.state.globalEnergyGains.photosynthesis,'energyGainedFromPhotosynthesis'),
      owners.reduce((s,o)=>s+o.intakeLight,0));
    check(rolled(w.state.globalEnergyGains.eating,'energyGainedFromEating'),
      owners.reduce((s,o)=>s+o.intakeOther,0));
  }
  check(costs,a.rows.reduce((s,r)=>s+r.point+r.motor+r.drive,0));
  if (a.rows.some(r=>r.surface && (r.base || r.protection || r.venom))) throw Error('Surface billed for host');
  if (a.rows.some(r=>r.thorn && (r.prey || r.seed))) throw Error('Thorn credited with a meal');
  const seed=w.dispersal.stats.fangSeedIntake;
  check(seed,a.rows.reduce((s,r)=>s+r.seed,0));
  check(prey,a.rows.reduce((s,r)=>s+(r.thorn ? 0 : r.loss+r.embedded),0));
  if (!a.rows.some(r=>r.poses>0) && a.rows.some(r=>!r.thorn && r.ticks>1)) throw Error('Missing weapon pose samples');
  return {prey,costs,seed};
}
