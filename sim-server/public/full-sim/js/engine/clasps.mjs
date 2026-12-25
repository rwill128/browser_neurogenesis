import { Grazing, NECTAR_RULES } from './nectar.mjs';
import { tissueActivity, chemicalSignal } from '../classes/dyeChemistry.mjs';
import { addPressure } from '../classes/pressureBearing.mjs';
import { MAX_CONDUCTANCE, surfaceOpenness } from '../classes/claspGenes.mjs';
import { wrapDelta } from './topology.mjs';
import { RESPONSE_RULES, poreGate, washGate } from '../classes/membraneResponse.mjs';
import { GRIP_FLOOR, openingWashes, sampleBalance } from './gripBalance.mjs';

export const RECIPROCAL_CLEANING_RULES = 158;

// At most one animal bond can occupy either endpoint. Index the actual
// live link by cell identity, so growth can change a slot without moving
// its sensation. Motors run before the next clasp pass updates tension.
const attachments = new WeakMap();
function indexGrip(link) {
  attachments.set(link.p, link);
  attachments.set(link.q, link);
}

// Only the adhesive side controls the bond. Read the last completed
// pass, without sampling a partner's in-progress motion during this tick.
export function grippedAnimal(p) {
  const link = attachments.get(p);
  if (link?.p === p) return link.b;
}

// A slack attachment is perceptible even when it exerts no impulse.
// Both ends sense it, including the one that didn't initiate the bond.
export function gripSignal(p) {
  const row = attachments.get(p)?.row, rock = p.reefContact;
  if (!row && !rock?.gripped) return 0;
  return .5 + .5 * Math.max(row?.tension ?? 0, rock?.gripped ? rock.pressure ?? 0 : 0);
}

// A contact receptor reads a circular surface marker. Chromatic dye can
// mask a true signal or impersonate another. It has no owner or kin tag.
export function recognition(p, q, water) {
  const d = Math.abs(p.preference - q.signature);
  let signal = Math.max(0, 1 - 2 * Math.min(d, 1-d));
  if (water?.dyes !== false && water?.densityR && p.selectivity) {
    const k = water.IX(Math.floor(q.pos.x/water.scaleX), Math.floor(q.pos.y/water.scaleY));
    const r=water.densityR[k], g=water.densityG[k], b=water.densityB[k];
    const chroma = Math.max(r,g,b) - Math.min(r,g,b);
    if (chroma > .05) signal = signal * 8/(chroma+8) + chemicalSignal(water,k,p.preference);
  }
  return Math.min(1, Math.max(0, 1 - p.selectivity * (1 - signal)));
}

export function stick(p, q, water) {
  if (!(p.adhesion > 0) || (p.canBeGrabber && !p.isGrabbing) || p.reefContact?.gripped) return 0;
  return p.adhesion * recognition(p,q,water) * tissueActivity(p) *
    (1 - .65 * (q.shell ?? 0)) * surfaceOpenness(q);
}

// The link resists opening, never compression. Its extension and relative
// velocity are measured in Verlet units. Only a radial impulse is applied,
// so each endpoint remains free to pivot. Sideways sliding can peel a bond.
export function pull(p, q, strength, x, y, radius) {
  const d = Math.hypot(x,y);
  if (!(strength > GRIP_FLOOR) || !(d > 0)) return -1;
  const nx = x/d, ny = y/d;
  const vx = q.pos.x - q.prevPos.x - (p.pos.x - p.prevPos.x);
  const vy = q.pos.y - q.prevPos.y - (p.pos.y - p.prevPos.y);
  const opening = vx*nx + vy*ny;
  const stretch = Math.max(0, d - 1.06*radius);
  const tension = (stretch + .7*Math.abs(vx*ny - vy*nx) + Math.max(0,opening)*.4) /
    (radius * (.04 + .42*strength));
  if (!(tension <= 1)) return -1;
  const i = p.isFixed ? 0 : p.invMass, j = q.isFixed ? 0 : q.invMass;
  if (stretch > 0 && i+j > 0) {
    const force = Math.max(0, Math.min(.2*radius, .21*stretch + .52*opening)) / (i+j);
    if (force > 0) {
      p.prevPos.x -= force*i*nx;
      p.prevPos.y -= force*i*ny;
      q.prevPos.x += force*j*nx;
      q.prevPos.y += force*j*ny;
      if (i) addPressure(p,force*i,nx,ny,true);
      if (j) addPressure(q,force*j,-nx,-ny,true);
    }
  }
  return tension;
}

const loads = ['venomLoad','toxinLoad','dyeLoad','fouling'];

// A cleaning patch draws from its own reserves. Dilution makes the same
// secretion less effective on a large cell. Remove a proportional share
// of all bound material, never any defensive stock or inherited capacity.
export function scrub(body, p, q, match, dt, openingActivity, trace, partner, receipt, wash) {
  if (!(p.cleaning > 0 && p.localReserve > 0)) return 0;
  const total = (q.venomLoad ?? 0)+(q.toxinLoad ?? 0)+(q.dyeLoad ?? 0)+(q.fouling ?? 0);
  if (!(total > 0)) return 0;
  const area = q.radius*q.radius;
  const amount = Math.min(area,total*area, 1.2*dt*p.radius*p.radius*p.cleaning*match*(openingActivity ?? tissueActivity(p)),
    p.localReserve/2, body.creatureEnergy/2);
  if (!(amount > 0)) return 0;
  const opening=trace || receipt ? tissueActivity(q) : 0;
  const fraction = Math.max(0,1-amount/(area*total));
  const venom=q.venomLoad??0, toxin=q.toxinLoad??0, dye=q.dyeLoad??0, mucus=q.fouling??0;
  for (const key of loads) if (q[key] > 0) q[key] *= fraction;
  // Record the actual bound material before any observational hooks.
  if (wash) {
    wash.after[0]=q.venomLoad??0;
    wash.after[1]=q.toxinLoad??0;
    wash.after[2]=q.dyeLoad??0;
    wash.after[3]=q.fouling??0;
  }
  p.localReserve -= 2*amount;
  body.creatureEnergy -= 2*amount;
  body.energyCostFromBaseNodes += 2*amount;
  if (receipt) {
    const mask = (venom>0?1:0) | (toxin>0?2:0) | (dye>0?4:0) | (mucus>0?8:0);
    receipt(body,p,partner,q,mask,2*amount,opening,tissueActivity(q));
  }
  // The next wash can remove the last trace. Observe this stroke while
  // the opening load and the actual local debit are still available.
  if (trace) trace(body,p,partner,q,0,amount/area,venom-(q.venomLoad??0),{
    toxin:toxin-(q.toxinLoad??0), mucus:mucus-(q.fouling??0),
    dyeBefore:dye, dyeAfter:q.dyeLoad??0, cost:2*amount,
  },opening,tissueActivity(q));
  return amount/area;
}

// Each cell has at most one partner. Withdrawals and deposits use only
// that cell's share. Even in a multi-body chain a received unit therefore
// cannot cross two connections until circulation runs on the next tick.
export function exchange(a, p, b, q, conductance) {
  if (!(conductance > 0)) return 0;
  const ca = a.currentMaxEnergy/a.massPoints.length, cb = b.currentMaxEnergy/b.massPoints.length;
  const delta = p.localReserve/ca - q.localReserve/cb;
  const amount = conductance * delta / (1/ca + 1/cb);
  const t = amount > 0 ? Math.min(amount, p.localReserve, a.creatureEnergy, Math.max(0, b.currentMaxEnergy-b.creatureEnergy))
    : -Math.min(-amount, q.localReserve, b.creatureEnergy, Math.max(0, a.currentMaxEnergy-a.creatureEnergy));
  if (!t || a.creatureEnergy-t === a.creatureEnergy || b.creatureEnergy+t === b.creatureEnergy) return 0;
  p.localReserve -= t;
  a.creatureEnergy -= t;
  q.localReserve += t;
  b.creatureEnergy += t;
  return t;
}

function attach(a,p,b,q) {
  const row = { a:a.id, b:b.id, i:a.massPoints.indexOf(p), j:b.massPoints.indexOf(q),
    age:0, flow:0, forward:0, backward:0, tension:0, cleanA:0, cleanB:0,
    match:0, conductance:0, scrubA:0, scrubB:0 };
  return {a,p,b,q,row};
}

const fields = ['a','b','i','j','age','flow','forward','backward','tension','cleanA','cleanB',
  'match','conductance','scrubA','scrubB'];

export class ClaspPass {
  constructor() {
    this.links = [];
    this.rows = [];
    this.busy = new Set();
    this.candidates = [];
  }

  // Called on the collision solver's own disk contacts in stable order.
  // A link contact or near miss cannot attach. Reject fast pass-throughs
  // again at the resolved pose rather than tethering separated bodies.
  consider(a,p,b,q) {
    if (p.nectar || q.nectar) (this.grazing ??= new Grazing()).consider(a,p,b,q);
    if (a===b || !(p.adhesion || q.adhesion) || this.busy.has(p) || this.busy.has(q)) return;
    this.candidates.push(a,p,b,q);
  }

  finish(state, config, dt) {
    const grid=state.spatialGrid, water=state.fluidField;
    const {links,rows,busy,candidates}=this;
    const width=config.WORLD_WIDTH, height=config.WORLD_HEIGHT;
    const simultaneous=config.EVOLUTION_RULES>=RECIPROCAL_CLEANING_RULES;
    const regulated=config.EVOLUTION_RULES>=RESPONSE_RULES;
    const existing = links.length;
    for (let k=0; k<candidates.length; k+=4) {
      const a=candidates[k],p=candidates[k+1],b=candidates[k+2],q=candidates[k+3];
      if (busy.has(p) || busy.has(q) || grid.omitClasp?.(a,b,p,q)) continue;
      const x=wrapDelta(q.pos.x-p.pos.x,width),y=wrapDelta(q.pos.y-p.pos.y,height);
      if (x*x+y*y > (1.06*(p.radius+q.radius))**2) continue;
      // Private offer-only controls. Recognition for holding, washing and
      // exchange below still sees the real water even on the opening tick.
      const dry=grid.clearOffer?.(a,p,b,q,water) ?? 0;
      const first=stick(p,q,dry&1?undefined:water), second=stick(q,p,dry&2?undefined:water);
      if (!(Math.max(first,second)>.09)) continue;
      const link = first>second || (first===second && a.id<b.id) ? attach(a,p,b,q) : attach(b,q,a,p);
      links.push(link);
      busy.add(p); busy.add(q);
    }
    candidates.length=0;
    let n=0;
    for(let k=0;k<links.length;k++){
      const link=links[k], {a,p,b,q,row}=link;
      // Growth and senescence may have removed or renumbered either end.
      const i=a.massPoints.indexOf(p), j=b.massPoints.indexOf(q);
      const valid = !a.isUnstable && !b.isUnstable && !p.detached && !q.detached && i>=0 && j>=0 &&
        p.localReserve>0 && b.creatureEnergy>0 && a.creatureEnergy>0 && q.localReserve>=0 &&
        !(k<existing && grid.omitClasp?.(a,b,p,q));
      const strength = valid ? stick(p,q,water) : 0;
      const tension = strength>0 ? pull(p,q,strength,wrapDelta(q.pos.x-p.pos.x,width),
        wrapDelta(q.pos.y-p.pos.y,height),p.radius+q.radius) : -1;
      if (tension<0) {
        busy.delete(p); busy.delete(q);
        if (row.age) {
          attachments.delete(p); attachments.delete(q);
          grid.observeUnclasp?.(row,a,p,b,q);
        }
        continue;
      }
      row.i=i; row.j=j;
      if (!row.age) indexGrip(link);
      row.age++;
      row.tension=tension;
      row.match=recognition(p,q,water);
      const reverse=recognition(q,p,water);
      // Conducting pores must be present at both ends. Geometric matching
      // is unnecessary for hostile attachment but both membranes gate flow.
      row.conductance=MAX_CONDUCTANCE*Math.sqrt(p.permeability*q.permeability)*row.match*reverse*
        (1-.7*tension)*surfaceOpenness(p)*surfaceOpenness(q);
      let washes;
      if (!grid.omitCleaning?.(a,b,p,q) && (p.cleaning>0 || q.cleaning>0)) {
        // Each point has only one partner. The first scrub can change
        // p's activity, so quote its work on the same opening chemistry
        // as q's. Older worlds evaluated p after q had already cleaned it.
        const opening=simultaneous && p.cleaning>0 && (regulated || q.cleaning>0) ? tissueActivity(p) : undefined;
        const otherOpening=regulated && q.cleaning>0 ? tissueActivity(q) : undefined;
        const tracer=grid.observeSurfacePulse;
        // Sample both cells before either local payment. Only the
        // secretion rate changes. Surface recognition stays the same.
        const ab=regulated ? row.match*washGate(a,p) : row.match;
        const ba=regulated ? reverse*washGate(b,q) : reverse;
        if(regulated)washes=openingWashes(row,p,q,ab,ba,opening,otherOpening);
        row.scrubA=scrub(b,q,p,ba,dt,otherOpening,tracer,a,grid.recordWash,washes?.washB);
        row.scrubB=scrub(a,p,q,ab,dt,opening,tracer,b,grid.recordWash,washes?.washA);
      } else row.scrubA=row.scrubB=0;
      row.cleanA+=row.scrubA;row.cleanB+=row.scrubB;
      const closed=grid.omitExchange?.(a,b,p,q);
      if(regulated){
        const gate=row.conductance>0?poreGate(a,p,b,q):null;
        if(gate!==null)row.conductance*=gate;
        sampleBalance(row,grid.surfaceTick,strength,a,p,b,q,gate===null?null:1-gate,washes);
      }
      row.flow=closed?0:exchange(a,p,b,q,row.conductance);
      if(row.flow>0)row.forward+=row.flow;
      else row.backward-=row.flow;
      links[n]=link;rows[n++]=row;
      grid.observeClasp?.(row,a,p,b,q);
    }
    links.length=rows.length=n;
    if (config.EVOLUTION_RULES>=NECTAR_RULES) this.grazing?.finish(state,config,dt);
  }

  restore(rows, living, tick, check, width, height) {
    for (const row of rows) {
      check(row && Object.getPrototypeOf(row)===Object.prototype &&
        Object.keys(row).length===fields.length && fields.every(k=>Number.isFinite(row[k])));
      const a=living.get(row.a),b=living.get(row.b),p=a?.massPoints[row.i],q=b?.massPoints[row.j];
      check(a && b && a!==b && Number.isSafeInteger(row.i) && Number.isSafeInteger(row.j) &&
        p && q && p.adhesion>0 && !p.detached && !q.detached && !this.busy.has(p) && !this.busy.has(q));
      check(Number.isSafeInteger(row.age) && row.age>0 && row.age<=tick &&
        row.forward>=Math.max(0,row.flow) && row.backward>=Math.max(0,-row.flow) &&
        row.scrubA>=0 && row.scrubA<=1 && row.scrubB>=0 && row.scrubB<=1 &&
        row.cleanA>=row.scrubA && row.cleanB>=row.scrubB &&
        row.match>=0 && row.match<=1 && row.conductance>=0 && row.conductance<=MAX_CONDUCTANCE &&
        row.tension>=0 && row.tension<=1);
      // Even the strongest attachment peels beyond this extension.
      const d=Math.hypot(wrapDelta(q.pos.x-p.pos.x,width),wrapDelta(q.pos.y-p.pos.y,height));
      check(d>0 && d<=(1.52+1e-10)*(p.radius+q.radius));
      this.busy.add(p);this.busy.add(q);
      const link = {a,p,b,q,row};
      indexGrip(link);
      this.links.push(link);
      this.rows.push(row);
    }
  }
}
