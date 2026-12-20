// The material coordinate is in units of one display bin. Zero is the
// leading boundary of bin 0, half a bin before the ring's reference angle.
// A sparse alternating list [end, thickness, ...] holds the actual layer.
// The 32 averages are a projection for the atlas, never a contact sample.
export const ARC_RULES = 133;
export const SECTORS = 32;
export const SECTOR_ANGLE = 2 * Math.PI / SECTORS;
export const MAX_ARCS = 128;

export function validFootprint(start,count,rules) {
  return Number.isFinite(start) && start >= 0 && start < SECTORS &&
    Number.isFinite(count) && count > 0 && count <= SECTORS/2 &&
    (rules >= ARC_RULES || (Number.isInteger(start) && Number.isInteger(count)));
}

export function validArcs(a) {
  if (!Array.isArray(a) || a.length < 4 || a.length > 2*MAX_ARCS || a.length%2 || a.at(-2)!==SECTORS)
    return false;
  let last=0;
  for (let i=0;i<a.length;i+=2) {
    if (!Number.isFinite(a[i]) || a[i]<=last || !Number.isFinite(a[i+1]) ||
        a[i+1]<0 || a[i+1]>1 || a[i+1]===a[i-1]) return false;
    last=a[i];
  }
  return true;
}

function mod(x) { return x - SECTORS*Math.floor(x/SECTORS); }

function integral(a,lo,hi) {
  let total=0;
  for (let i=0;i<a.length && lo<hi;i+=2) {
    const end=Math.min(hi,a[i]);
    if (end>lo) {
      total+=(end-lo)*a[i+1];
      lo=end;
    }
  }
  return total;
}

export function arcMean(a,start,count) {
  const lo=mod(start), end=lo+count;
  const sum=integral(a,lo,end) + (end>SECTORS ? integral(a,0,end-SECTORS) : 0);
  return Math.min(1,sum/count);
}

// Resolve roundoff at a coincident pair of boundaries. Dyadic endpoints
// are exact under whole turns, half turns and subtraction across the seam.
// The spacing is less than 2e-13 radians, far below the contact tolerance.
const scale = 2**40;
const edge = x => Math.round(x*scale)/scale;
export function arcPatch(p,load,angle) {
  const r=p.ring, meanBefore=p.shell ?? 0;
  const half=Math.max(1/scale,edge(Math.min(SECTORS/4,load.width/(2*p.radius*SECTOR_ANGLE))));
  const count=2*half;
  const center=.5+(r ? edge((angle-r.angle)/SECTOR_ANGLE) : 0);
  const start=mod(center-half);
  const before=r ? arcMean(r.arcs,start,count) : meanBefore;
  const opposite=r ? arcMean(r.arcs,start+SECTORS/2,count) : meanBefore;
  return {angle,start,count,opposite,before,after:before,meanBefore,meanAfter:meanBefore,continuous:true};
}

// Produce each display bin and the exact area integral in one ordered pass.
export function projectArcs(a,bins) {
  let k=0, x=0, total=0;
  for (let i=0;i<SECTORS;i++) {
    let h=0;
    while (x<i+1) {
      const end=Math.min(a[k],i+1);
      h+=(end-x)*a[k+1];
      x=end;
      if (end===a[k]) k+=2;
    }
    bins[i]=Math.min(1,h);
    total+=bins[i];
  }
  return Math.min(1,total/SECTORS);
}

function append(a,end,h) {
  if (a.length && a[a.length-1]===h) a[a.length-2]=end;
  else a.push(end,h);
}

// Bound long-lived wounds even under continuous rubbing. Preserve both
// contact edges and the total material on either side. Among eligible
// adjacent spans merge the pair with the least integrated absolute change.
function mergePair(a,left,right) {
  let best=Infinity, slot, average;
  for (let i=0;i<a.length-2;i+=2) {
    const lo=i ? a[i-2] : 0, mid=a[i], hi=a[i+2];
    if ((lo<left && left<hi) || (lo<right && right<hi)) continue;
    const u=mid-lo,v=hi-mid;
    const error=Math.abs(a[i+1]-a[i+3])*u*v/(u+v);
    if (error<best) {
      slot=i;
      best=error;
      average=Math.min(1,(a[i+1]*u+a[i+3]*v)/(u+v));
    }
  }
  a.splice(slot,2);
  a[slot+1]=average;
  return best*2/SECTORS;
}

function settle(p,a) {
  // Coalesce equal neighbors in place after repair, shrinkage or a merge.
  let k=0;
  for (let i=0;i<a.length;i+=2) {
    if (k && a[k-1]===a[i+1]) a[k-2]=a[i];
    else { a[k++]=a[i]; a[k++]=a[i+1]; }
  }
  a.length=k;
  if (k===2) { p.shell=a[1]; p.ring=undefined; return; }
  p.ring.arcs=a;
  p.shell=projectArcs(a,p.ring.thickness);
}

export function wearArc(p,patch,remaining,tick) {
  const {angle,start,count}=patch, end=start+count;
  const ring=p.ring ??= {angle,start,count,thickness:new Array(SECTORS),arcs:[SECTORS,p.shell]};
  const a=ring.arcs, next=[], factor=remaining/patch.before;
  const wraps=end>SECTORS, lo=wraps ? end-SECTORS : start, hi=wraps ? start : end;
  let x=0;
  for (let i=0;i<a.length;i+=2) {
    const z=a[i], h=a[i+1], worn=h*factor;
    if (x<lo) append(next,Math.min(lo,z),wraps?worn:h);
    if (x<hi && z>lo) append(next,Math.min(hi,z),wraps?h:worn);
    if (z>hi) append(next,z,wraps?worn:h);
    x=z;
  }
  while (next.length>MAX_ARCS*2) patch.mergeError=(patch.mergeError??0)+mergePair(next,lo,hi);
  ring.start=start;
  ring.count=count;
  p.shellHit=tick;
  settle(p,next);
  patch.after=Math.min(patch.before,arcMean(next,start,count));
  patch.meanAfter=p.shell;
}

export function renewArcs(p,target,shed,rate,unit) {
  const a=p.ring.arcs;
  let gain=0, changed=false;
  for (let i=0;i<a.length;i+=2) {
    const old=a[i+1];
    const h=old>target ? Math.max(target,old-shed) : Math.min(target,old+rate);
    if (h===old) continue;
    if (h>old) gain+=(h-old)*(a[i]-(i?a[i-2]:0));
    a[i+1]=h;
    changed=true;
  }
  if (changed) settle(p,a);
  return gain/SECTORS*unit;
}

export function diluteArcs(p,factor) {
  const a=p.ring.arcs;
  for (let i=1;i<a.length;i+=2) a[i]*=factor;
  settle(p,a);
}
