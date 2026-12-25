// Imported only by appetite-survey --contacts in a private world. Follow the
// original pair even after a retarget. The 60-tick windows never overlap for
// one actor. Longer follow-up records latency only, not additional meals.
import {NodeType} from '../full-sim/js/classes/constants.js';
import {tissueActivity} from '../full-sim/js/classes/dyeChemistry.mjs';
import {toothReach, toothAxis, considerSurface} from '../full-sim/js/classes/livingSurface.mjs';
import {applyExtension, socketAngle} from '../full-sim/js/engine/fangMechanics.mjs';
import {projectFang} from '../full-sim/js/engine/fangPass.mjs';
import {wrapDelta} from '../full-sim/js/engine/topology.mjs';

const feeding = p => p.nodeType===NodeType.PREDATOR && !p.thorn;
const mark = (r,key,tick) => { r[key] ??= tick-r.tick; };

// At the exact pose used for strikes, test the most generous possible
// reach, then direction at full travel, then actual extension. These are
// upper bounds. The first obstruction still belongs to the live solver.
function probe(body,target,r,config,tick) {
  if (body.isUnstable || target.isUnstable) return;
  const rules=config.EVOLUTION_RULES;
  let gap=Infinity;
  for (const f of body.massPoints) {
    if (!feeding(f) || f.detached) continue;
    const reach=toothReach(f,rules)*f.radius;
    let full,live;
    for (const q of target.massPoints) {
      if (q.detached) continue;
      const x=wrapDelta(q.pos.x-f.pos.x,config.WORLD_WIDTH);
      const y=wrapDelta(q.pos.y-f.pos.y,config.WORLD_HEIGHT);
      const d2=x*x+y*y, range=reach+q.radius;
      gap=Math.min(gap,Math.sqrt(d2)-range);
      if (d2>range*range) continue;
      mark(r,'near',tick);
      if (!(tissueActivity(f)>0)) continue;
      mark(r,'powered',tick);
      if (full===undefined) {
        const s=body._sanitizePredatorRadiusGene(f.predatorRadiusGene)/config.PREDATOR_RADIUS_GENE_MAX;
        full=applyExtension(toothAxis(body,f,s,true,rules),f,socketAngle(f,rules),1);
        live=projectFang(body,f,config);
      }
      if (!full) continue;
      mark(r,'supported',tick);
      const item={bodyRef:target,pointRef:q};
      considerSurface(full,item,x,y,d2,q.radius);
      if (full.item) mark(r,'aimed',tick);
      if (live) {
        considerSurface(live,item,x,y,d2,q.radius);
        if (live.item) mark(r,'projected',tick);
      }
    }
  }
  if (Number.isFinite(gap)) {
    if (tick===r.tick) r.openGap=gap;
    r.minGap=Math.min(r.minGap??Infinity,gap);
  }
}

export function preyContacts(w,end) {
  const grid=w.state.spatialGrid, reefs=w.fluid.reefs;
  const rows=[], active=new Map(), later=new Set();
  if (grid.fangSurvey) throw Error('Prey observer already installed');
  function pair(b,t) {
    const e=active.get(b);
    if (e && e.target===t) return e.r;
  }
  function touch(b,t,key) {
    const r=pair(b,t);
    if (r) {
      mark(r,'contact',w.tick);
      mark(r,key,w.tick);
    }
    return r;
  }
  function watch(obj,key,fn) {
    const old=obj[key];
    obj[key]=(...args)=>{ old?.(...args); fn(...args); };
  }
  watch(reefs,'recordPair',(a,b)=>{touch(a,b,'collision');touch(b,a,'collision');});
  watch(grid,'observeClasp',(row,a,p,b)=>{touch(a,b,'grip');touch(b,a,'grip');});
  watch(grid,'observeSpared',(b,t,f)=>{
    if (feeding(f)) touch(b,t,'spared');
  });
  // One hit settles synchronously before FangPass visits the next one.
  // The same window can contain both full and hungry moments.
  let intakeRoom;
  grid.fangSurvey={
    pose(config) {
      for (const [b,{target,r}] of active) probe(b,target,r,config,w.tick);
    },
    contact(b,f,tooth,hold,room) {
      intakeRoom=room;
      const {bodyRef:t,guard,link,web}=tooth.item;
      if (b===t) return;
      touch(t,b,'incoming');
      if (!feeding(f)) {touch(b,t,'thorn');return;}
      const r=touch(b,t,'fang');
      if (!r) return;
      if (guard || link || web) mark(r,guard?'guard':link?'link':'web',w.tick);
      else {
        mark(r,'cell',w.tick);
        mark(r,room>0?'room':'full',w.tick);
        if (hold) mark(r,'lodged',w.tick);
      }
    },
  };
  watch(grid,'observeStrike',(b,t,f,q,n,before,after,potential)=>{
    const r=pair(b,t);
    if (r && !n && potential>0 && before>0) {
      mark(r,'blocked',w.tick);
      r.blockedPotential??=potential;
    }
  });
  watch(grid,'observeLoad',(b,t,f,q,tooth,load,before,after)=>{
    const r=pair(b,t);
    if (!r) return;
    r.cellHits=(r.cellHits??0)+1;
    if (before>after) mark(r,'wear',w.tick);
    if (load?.work>0) mark(r,'work',w.tick);
    if (load?.cutWork>0) {
      mark(r,'breach',w.tick);
      r.cuts=(r.cuts??0)+1;
      if (intakeRoom<=0) r.fullCuts=(r.fullCuts??0)+1;
    }
  });
  watch(grid,'observeLinkStrike',(b,f,t,edge,tooth,load,coat,fray)=>{
    const r=pair(b,t);
    if (r && feeding(f) && (edge.fray>fray || edge.coat<coat)) mark(r,'cutLink',w.tick);
  });
  // A link bite reports a donor endpoint to ordinary exchange observers.
  // Tag that exact receipt before it arrives so a link and a cell paying
  // in the same tick are each counted once, on the correct surface.
  let linkReceipt;
  watch(grid,'observeLinkBite',(b,t,f,edge,n)=>{
    if (n>0) linkReceipt={b,t,f,n};
  });
  watch(grid,'observeExchange',(b,t,n,f)=>{
    if (!(n>0)) return;
    if (linkReceipt && (linkReceipt.b!==b || linkReceipt.t!==t || linkReceipt.f!==f || linkReceipt.n!==n))
      throw Error('Unmatched link payment');
    const surface=linkReceipt ? 'link' : 'cell';
    linkReceipt=undefined;
    const e=active.get(b);
    if (e && t===e.target) {
      mark(e.r,'paid',w.tick);
      mark(e.r,surface+'Paid',w.tick);
      const key=surface+'Amount';
      e.r[key]=(e.r[key]??0)+n;
      e.r.amount=(e.r.amount??0)+n;
    } else if (e) mark(e.r,'paidElsewhere',w.tick);
    for (const old of later) {
      if (old.body===b && old.target===t && old.r.lateMeal==null) {
        mark(old.r,'lateMeal',w.tick);
        old.r.lateSurface=surface;
      }
    }
  });
  watch(grid,'watchPrey',(b,f,t)=>{
    const e=active.get(b);
    if (e && t && t!==e.target) mark(e.r,'retarget',w.tick);
  });
  function open(body,target,fang,food,cue) {
    if (active.has(body) || target.id!==cue.preyId) throw Error('Mismatched feeding window');
    const {x,y,dx,dy}=fang;
    const r={tick:w.tick,id:body.id,prey:target.id,share:cue.preyShare,
      distance:Math.hypot(dx,dy),toward:x*dx+y*dy>0,combined:(x+food.x)*dx+(y+food.y)*dy>0};
    active.set(body,{body,target,r});
    rows.push(r);
  }
  function finishTick() {
    for (const [b,e] of active) {
      const {target:t,r}=e;
      if (w.living.get(b.id)!==b) mark(r,'lostActor',w.tick);
      if (w.living.get(t.id)!==t) mark(r,'lostTarget',w.tick);
      const gone=r.lostActor!=null || r.lostTarget!=null;
      if (gone || w.tick-r.tick===59) {
        active.delete(b);
        if (!gone && r.paid==null && r.tick+299<=end) later.add(e);
      }
    }
    for (const e of later) if (w.tick-e.r.tick>=299 || e.r.lateMeal!=null ||
        !w.living.has(e.body.id) || !w.living.has(e.target.id)) later.delete(e);
  }
  function report(count) {
    if (linkReceipt || active.size || later.size || count.trials!==rows.length ||
        count.immediate!==rows.filter(r=>r.paid===0).length ||
        count.later!==rows.filter(r=>r.paid>0).length ||
        rows.some(r=>(r.cellPaid!=null && !(r.cell<=r.cellPaid)) ||
          (r.linkPaid!=null && !(r.link<=r.linkPaid))))
      throw Error('Prey contact trace disagrees with the original payment ledger');
    return rows;
  }
  return {open,finishTick,report};
}
