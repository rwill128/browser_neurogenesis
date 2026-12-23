import { mulberry32 } from './random.mjs';
import { sectionOf, depthOf } from './segmentPlan.mjs';
import { tissueActivity } from '../classes/dyeChemistry.mjs';
import { spendLocal } from './localEnergy.mjs';
import { memoryTicks, senseDepth, sideDepth } from '../classes/depthSense.mjs';

export const FLEXION_RULES = 187;
export const isFlexing = f=>Math.abs(f.effort)>.01;
export function activeFlexion(body) {
  return !!body.bends?.some(j=>j.flexor && isFlexing(j.flexor));
}
export function inspectFlexion(body) {
  const rows=[];
  for (const j of body.bends ?? []) {
    if (!j.flexor) continue;
    const {section,drive,effort,sign}=j.flexor;
    const ax=j.a.pos.x-j.c.pos.x,ay=j.a.pos.y-j.c.pos.y;
    const bx=j.b.pos.x-j.c.pos.x,by=j.b.pos.y-j.c.pos.y;
    const dot=ax*bx+ay*by, cross=ax*by-ay*bx;
    const bend=sign*Math.atan2(cross*j.cos-dot*j.sin,dot*j.cos+cross*j.sin);
    rows.push({section,bend,drive,effort});
  }
  return rows.sort((a,b)=>a.section-b.section);
}

// A pair of opposed muscles can turn one hinge. Nothing sets a target
// orientation, forward speed or wave shape. An oscillator only senses
// adjacent functional joints and the strain at its own hinge.
const TAU = 2*Math.PI;
const traits = ['strength','pace','coupling','offset','feedback'];
const clamp = x=>Math.max(0,Math.min(1,x));
const center = p=>p?.segmentSite && !depthOf(p);
const unit = x=>Number.isFinite(x) && x>=0 && x<=1;
export const validFlexGene = g=>!!g && traits.every(k=>unit(g[k]));

export function developFlexors(body,config,mutate,random=Math.random) {
  let draw, template;
  const groups=[];
  const chance=mutate ? config.GLOBAL_MUTATION_RATE_MODIFIER*config.MUTATION_RATE_PERCENT : 0;
  for (const p of body.blueprintPoints) {
    if (!center(p)) { delete p.flexGene; continue; }
    // An embryo can have a provisional ID of -1. Use the conception
    // stream for heritable edits, so siblings have independent draws.
    draw ??= chance>0 ? random : mulberry32(config.EXPLORATION_SEED ^
      Math.imul(body.id+3,0x6427bb1b) ^ Math.imul(body.parentBodyId ?? 0,0x4f53ab09));
    let gene=p.flexGene;
    if (!gene) {
      // The same developmental instructions initially supply all centers.
      // A quiet muscle can subsequently gain strength through mutation.
      template ??= {strength:draw()<.25 ? 0 : draw(),pace:draw(),coupling:draw(),offset:draw(),feedback:draw()};
      gene=template;
    }
    const g=p.organRepeat && p.segmentGroup;
    // Shared developmental changes, plus occasional local departures.
    let deltas=g && groups[g];
    if (!deltas) {
      deltas={};
      if (chance>0) for (const k of traits)
        if (draw()<chance) deltas[k]=.34*(draw()-draw());
      if (g) groups[g]=deltas;
    }
    const next=p.flexGene={...gene};
    for (const k of traits) if (deltas[k]) next[k]=clamp(next[k]+deltas[k]);
    if (chance>0 && draw()<chance*.7) {
      const k=traits[Math.floor(draw()*traits.length)];
      next[k]=clamp(next[k]+.3*(draw()-draw()));
    }
  }
}

export function bindFlexor(j, pivot, left, right) {
  if (!pivot.flexGene || !center(pivot) || !center(left) || !center(right)) return;
  const section=sectionOf(pivot), sign=sectionOf(right)-section;
  if (Math.abs(sign)!==1 || sectionOf(left)!==section-sign) return;
  // Every newborn starts at the same phase. A lag has to develop
  // by local coupling. Repaired tissue has no inherited motor state.
  j.flexor={section,sign,gene:pivot.flexGene,phase:0,drive:0,effort:0};
}

export function validFlexion(b,rules) {
  const plan=b.blueprintPoints ?? [];
  if (!Array.isArray(plan)) return false;
  // Cold seed and pollen reads can precede binding to a particular world.
  if (rules===undefined) rules=plan.some(p=>p.flexGene!==undefined) ? FLEXION_RULES : 0;
  if (!plan.every(p=>rules>=FLEXION_RULES && center(p) ? validFlexGene(p.flexGene) : p.flexGene===undefined)) return false;
  if (b.bends==null) return true;
  if (!Array.isArray(b.bends)) return false;
  const seen=new Set();
  const site=p=>b.id===-1 ? plan[b.massPoints.indexOf(p)] :
    plan.find(q=>q.policyLocus && q.policyLocus===p.policyOrigin);
  for (const j of b.bends) {
    const f=j.flexor;
    if (!f) continue;
    if (rules<FLEXION_RULES || seen.has(f.section) || !unit(f.phase/TAU) ||
        !unit(Math.abs(f.drive)) || !unit(Math.abs(f.effort))) return false;
    const p=site(j.c), a=site(j.a), z=site(j.b);
    if (!center(p)||!center(a)||!center(z)||f.gene!==p.flexGene ||
        f.section!==sectionOf(p) || Math.abs(f.sign)!==1 ||
        sectionOf(z)!==f.section+f.sign || sectionOf(a)!==f.section-f.sign) return false;
    seen.add(f.section);
  }
  return true;
}

// Rebuild the small neighbor table when a limb or joint is lost. Signals
// cannot skip a missing hinge. The cache holds no simulation state.
const cache=new WeakMap();
function circuit(body) {
  let c=cache.get(body.bends);
  if (c && c.size===body.bends.length) return c.rows;
  const axis=[],rows=[];
  for (const j of body.bends) if (j.flexor) {
    const f=j.flexor;
    rows.push(axis[f.section]={j,f,power:0,next:0});
  }
  for (const row of rows) {
    const {section}=row.f;
    row.left=axis[section-1];
    row.right=axis[section+1];
  }
  cache.set(body.bends,{size:body.bends.length,rows});
  return rows;
}

export function activateFlexion(body,dt,fluid,cells) {
  if (!(dt>0) || !body.bends) return 0;
  const rows=circuit(body);
  if (!rows.length) return 0;
  const gene=body.motionGene;
  const sense=gene?.depthMemory !== undefined &&
    senseDepth(body,fluid,cells,memoryTicks(gene.depthMemory));
  const center=sense && body.getAveragePosition();
  for (const row of rows) {
    const {a,b,c}=row.j;
    row.power=row.f.gene.strength>0 && !a.detached && !b.detached && !c.detached ?
      clamp(tissueActivity(c)*(c.senescenceScale??1)) : 0;
  }
  // Simultaneous phase integration. The offset is a preferred relative
  // phase between adjacent clocks, in either direction, including zero.
  for (const row of rows) {
    const {f,left,right,power,j}=row;
    const {gene:g,phase}=f;
    if (!power) { row.next=phase; continue; }
    const lag=4*(g.offset-.5);
    let coupling=0;
    if (left?.power) coupling+=left.power*Math.sin(left.f.phase-phase+lag);
    if (right?.power) coupling+=right.power*Math.sin(right.f.phase-phase-lag);
    const ax=j.a.pos.x-j.c.pos.x,ay=j.a.pos.y-j.c.pos.y;
    const bx=j.b.pos.x-j.c.pos.x,by=j.b.pos.y-j.c.pos.y;
    const strain=f.sign*((ax*by-ay*bx)*j.cos-(ax*bx+ay*by)*j.sin)/
      Math.max(1e-10,Math.sqrt((ax*ax+ay*ay)*(bx*bx+by*by)));
    // A hinge samples the same effort response at its pivot. Only its
    // intrinsic clock changes. Neighbor coupling and strain still matter.
    let pace=.22+1.45*g.pace;
    if (sense) {
      const side=sideDepth(sense,center,j.c.pos.x,j.c.pos.y);
      pace*=1+Math.tanh((2*gene.trendDrive-1)*sense.trend+(2*gene.gradientDrive-1)*side);
    }
    const speed=TAU*pace+12*g.coupling*coupling +
      8*(g.feedback-.5)*strain*Math.cos(phase);
    const next=phase+dt*speed*power;
    row.next=next-TAU*Math.floor(next/TAU);
  }
  let cost=0;
  for (const {f,j,next,power} of rows) {
    f.phase=next;
    f.drive=power ? Math.sin(next) : 0;
    // The pivot supplies both opposed bands. Pay for raised tension
    // each tick and for positive work against the previous motion.
    const request=f.drive*f.gene.strength*power;
    const active=request===0 ? 0 : f.effort+(request-f.effort)*Math.min(1,dt*16);
    const bill=dt*Math.abs(active)*Math.sqrt(j.k)*.12;
    const paid=spendLocal(body,j.c,bill);
    f.effort=bill ? active*(paid/bill) : 0;
    cost+=paid;
  }
  body.energyCostFromMuscleTension=(body.energyCostFromMuscleTension??0)+cost;
  return cost/dt;
}

// Equal and opposite internal loads use the same angular gradient and
// stability bound as the passive hinge. Work is settled per substep.
export function muscleTorque(body,j,gain,velocity,dt) {
  const torque=.96*gain*j.flexor.sign*j.flexor.effort;
  const demand=Math.max(0,torque*velocity)*dt*.0007;
  if (!demand) return torque;
  const paid=spendLocal(body,j.c,Math.min(demand,Math.max(0,body.creatureEnergy)));
  body.creatureEnergy-=paid;
  body.energyCostFromMuscleWork=(body.energyCostFromMuscleWork??0)+paid;
  return torque*(paid/demand);
}
