// Equal areas of living coating, in a frame carried by the local joints.
// Only a nonuniform cell needs an array. The existing shell scalar is its
// mean, used for light collection, feeding costs and stored material.
export const RING_RULES = 125;
import { ARC_RULES, SECTORS, SECTOR_ANGLE, validArcs, validFootprint, projectArcs,
  arcPatch, wearArc, renewArcs, diluteArcs } from './coatingArcs.mjs';
export { ARC_RULES, SECTORS, SECTOR_ANGLE, validArcs, validFootprint, arcMean } from './coatingArcs.mjs';
const mask = SECTORS - 1;
const wrap = a => a > Math.PI ? a - 2*Math.PI : a < -Math.PI ? a + 2*Math.PI : a;

function mean(thickness, start = 0, count = SECTORS) {
  let sum = 0;
  for (let j = 0; j < count; j++) sum += thickness[(start+j) & mask];
  return sum/count;
}

export function validRing(p, rules, dormant = false) {
  const r = p.ring;
  if (r === undefined) return true;
  if (!r || rules < RING_RULES || dormant || !Number.isSafeInteger(p.shellHit) || p.shellHit < 0 ||
      !Number.isFinite(p.shell) || !Number.isFinite(r.angle) || Math.abs(r.angle) > Math.PI ||
      !validFootprint(r.start,r.count,rules ?? (r.arcs ? ARC_RULES : RING_RULES)) ||
      !Array.isArray(r.thickness) || r.thickness.length !== SECTORS) return false;
  if (r.arcs !== undefined || rules>=ARC_RULES) {
    if (rules<ARC_RULES || !validArcs(r.arcs)) return false;
    const bins=new Array(SECTORS);
    return projectArcs(r.arcs,bins)===p.shell && bins.every((v,i)=>v===r.thickness[i]);
  }
  let varied = false;
  for (const x of r.thickness) {
    if (!Number.isFinite(x) || x < 0 || x > 1) return false;
    if (x !== r.thickness[0]) varied = true;
  }
  return varied && p.shell === mean(r.thickness);
}

export const breached = p => p.ring ? (p.ring.arcs ? p.ring.arcs.includes(0) :
  p.ring.breached ?? p.ring.thickness.includes(0)) : p.shell === 0;

function settle(p) {
  const t = p.ring.thickness;
  for (let j = 1; j < SECTORS; j++) if (t[j] !== t[0]) {
    p.shell = mean(t);
    return;
  }
  p.shell = t[0];
  p.ring = undefined;
}

// One pressure footprint at first tangency. The contact normal points
// INTO the struck cell. Use the opposite direction on its own rim.
// Resolve one effective tip width along the circumference, at least one
// sector and at most the near half. Align the first patch without giving
// the world axes a privileged direction. Keep that frame on repeat hits.
export function contactPatch(p, load, rules) {
  const angle = Math.atan2(-load.ny, -load.nx);
  if (rules>=ARC_RULES || p.ring?.arcs) return arcPatch(p,load,angle);
  const count = Math.max(1,Math.min(SECTORS/2,Math.round(load.width/(p.radius*SECTOR_ANGLE))));
  const r = p.ring, meanBefore = p.shell ?? 0;
  const start = r ? Math.round((angle-r.angle)/SECTOR_ANGLE - (count-1)/2) & mask : 0;
  const before = r ? mean(r.thickness,start,count) : meanBefore;
  const opposite = r ? mean(r.thickness,start + SECTORS/2,count) : meanBefore;
  return {angle,start,count,opposite,before,after:before,meanBefore,meanAfter:meanBefore};
}

// Remove the same fraction of the available material across the patch.
// Full clearance must store exact zeros, even for a partly bare contact.
// Keep the same work price per effective width as a first uniform strike.
export function wearPatch(p, patch, remaining, tick) {
  if (!(remaining < patch.before)) return;
  if (patch.continuous) return wearArc(p,patch,remaining,tick);
  const {start,count,angle} = patch;
  const r = p.ring ??= {angle:wrap(angle - (count-1)*SECTOR_ANGLE/2), start,count,
    thickness:new Array(SECTORS).fill(p.shell)};
  const scale = remaining / patch.before;
  for (let j=0; j<count; j++) r.thickness[(start+j) & mask] *= scale;
  r.start = start;
  r.count = count;
  patch.after = mean(r.thickness,start,count);
  p.shellHit = tick;
  settle(p);
  patch.meanAfter = p.shell;
}

// Weakening a thick side cannot subsidize repair of a thin one. A single
// cell-wide repair delay still applies. The rate and the available energy
// budget are shared by area so a uniform coat pays the original price.
export function renewRing(p, target, shed, rate, unit) {
  if (p.ring.arcs) return renewArcs(p,target,shed,rate,unit);
  const t = p.ring.thickness;
  let gain = 0;
  for (let j=0; j<SECTORS; j++) {
    const old = t[j];
    if (old > target) t[j] = Math.max(target, old-shed);
    else if (old < target && rate > 0) {
      t[j] = Math.min(target,old+rate);
      gain += t[j]-old;
    }
  }
  settle(p);
  return (gain/SECTORS)*unit;
}

export function diluteShell(p, factor) {
  if (!p.ring) { p.shell *= factor; return; }
  if (p.ring.arcs) return diluteArcs(p,factor);
  const t = p.ring.thickness;
  for (let j=0; j<SECTORS; j++) t[j] *= factor;
  settle(p);
}
