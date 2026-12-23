// Color-selective transport on the same water cells used by emitters,
// chemical receptors and sight. No other fluid, force or hidden inventory.
import { AFFINITY_RULES, affinityAt } from '../full-sim/js/classes/dyeAffinity.mjs';
import { openingPower } from '../full-sim/js/classes/tissuePower.mjs';
import { surfaceOpenness } from '../full-sim/js/classes/claspGenes.mjs';
import { noteDyeFlow } from '../full-sim/js/classes/dyeFlow.mjs';

const masks = [1,3,2,6,4,5]; // R, RG, G, GB, B, BR
const arenas = new WeakMap();

// Open the last completed water state including this tick's pending splats.
// A band is a pure primary or an equal pair of primaries. The minimum of
// all three channels is gray and never moves. At most two bands are nonzero.
function openCell(row, i, f, q) {
  let r=f.densityR[i], g=f.densityG[i], b=f.densityB[i];
  const k=q ? q.slots[i]-1 : -1;
  if (k>=0) {
    const d=q.data, retain=d[k+3];
    r=Math.fround(retain*r+d[k+4]);
    g=Math.fround(retain*g+d[k+5]);
    b=Math.fround(retain*b+d[k+6]);
  }
  const stock=row.stock;
  stock[0]=Math.max(0,r-Math.max(g,b));
  stock[1]=Math.max(0,Math.min(r,g)-b);
  stock[2]=Math.max(0,g-Math.max(r,b));
  stock[3]=Math.max(0,Math.min(g,b)-r);
  stock[4]=Math.max(0,b-Math.max(r,g));
  stock[5]=Math.max(0,Math.min(b,r)-g);
  row.i=i;
  row.r=r; row.g=g; row.b=b;
  row.dr=row.dg=row.db=row.inR=row.inG=row.inB=0;
  row.out.fill(0);
  return row;
}

function commit(row,f,q) {
  const {i,r,g,b,dr,dg,db}=row;
  if (!(dr || dg || db)) return;
  const clamp = x => Math.fround(Math.min(255,Math.max(0,x)));
  const red=clamp(r+dr), green=clamp(g+dg), blue=clamp(b+db);
  if (red===r && green===g && blue===b) return;
  if (q) {
    // Replace only the composed RGB transform. Keep both velocity entries.
    // offset can grow the underlying array, so take the reference afterwards.
    const k=q.offset(i), d=q.data;
    d[k+3]=0;
    d[k+4]=red; d[k+5]=green; d[k+6]=blue;
  } else {
    f.densityR[i]=red; f.densityG[i]=green; f.densityB[i]=blue;
    f.markCarrierCell?.(i%f.size,Math.floor(i/f.size));
  }
}

export function transportDye(f, population, dt, tick, grid) {
  if (!(dt>0 && f?.densityR && f.size>=3)) return;
  const q=f.solver?.inputs;
  const rate=-Math.expm1(-9*dt), limit=-Math.expm1(-36*dt);
  let scratch=arenas.get(f);
  if (!scratch) {
    scratch={sites:new Map(), faces:new Map(), cells:[], links:[], terms:[], owners:[]};
    arenas.set(f,scratch);
  }
  const {sites,faces,cells,links,terms,owners}=scratch;
  let count=0, edges=0, nterms=0, nowners=0, owner;
  let band, power, body, point;
  // Reject absent bands before allocating either endpoint. A pending RGB
  // blend can change the dominant channel, so defer to openCell for those.
  const R=f.densityR, G=f.densityG, B=f.densityB;
  function possible(i) {
    const slot=q?.slots[i];
    if (slot && (q.data[slot+3]!==q.data[slot+4] || q.data[slot+4]!==q.data[slot+5])) return true;
    const r=R[i], g=G[i], b=B[i];
    switch (band) {
      case 0: return r>g && r>b;
      case 1: return r>b && g>b;
      case 2: return g>r && g>b;
      case 3: return g>r && b>r;
      case 4: return b>r && b>g;
      default: return b>g && r>g;
    }
  }
  function read(i) {
    let row=sites.get(i);
    if (!row) {
      row=cells[count++] ??= {stock:new Float64Array(6),out:new Float64Array(6)};
      sites.set(i,openCell(row,i,f,q));
    }
    return row;
  }
  function face(a,b,axis,slope) {
    if (!slope || !(possible(a) || possible(b))) return;
    // An edge has one canonical direction (right or down), even at a seam.
    // Both sides can have advocates. Cancel opposing pressures before
    // looking up the source, including when the other side is empty.
    const key=a*12+band*2+axis;
    let edge=faces.get(key);
    if (!edge) {
      const left=read(a), right=read(b);
      if (!(left.stock[band]>0 || right.stock[band]>0)) return;
      edge=links[edges++] ??= {};
      edge.a=left; edge.b=right; edge.band=band;
      edge.sum=edge.pull=edge.push=0;
      edge.head=null;
      faces.set(key,edge);
    }
    if (!owner) {
      owner=owners[nowners++] ??= {};
      owner.body=body; owner.p=point; owner.band=band; owner.moved=0;
    }
    const term=terms[nterms++] ??= {};
    term.owner=owner; term.next=edge.head;
    edge.head=term;
    const weight=term.weight=power*slope;
    edge.sum+=weight;
    if (weight>0) edge.pull+=weight;
    else edge.push-=weight;
  }
  for (body of population) {
    if (body.isUnstable) continue;
    for (point of body.massPoints) {
      const code=point.dyeAffinity;
      if (!code || point.detached) continue;
      const strength=openingPower(body,point,AFFINITY_RULES)*surfaceOpenness(point);
      if (!(strength>0)) continue;
      // Distribute potential over cell centers. As a node crosses a grid
      // boundary the pressure changes continuously, even while stationary.
      const u=point.pos.x/f.scaleX-.5, v=point.pos.y/f.scaleY-.5;
      const x=Math.floor(u), y=Math.floor(v), dx=u-x, dy=v-y;
      const a=f.IX(x,y), b=f.IX(x+1,y), c=f.IX(x,y+1), d=f.IX(x+1,y+1);
      const wa=(1-dx)*(1-dy), wb=dx*(1-dy), wc=(1-dx)*dy, wd=dx*dy;
      for (band=0;band<6;band++) {
        power=affinityAt(code,band)*strength;
        if (!power) continue;
        owner=null;
        face(a,b,0,wb-wa); face(c,d,0,wd-wc);
        face(a,c,1,wc-wa); face(b,d,1,wd-wb);
        face(f.IX(x-1,y),a,0,wa); face(b,f.IX(x+2,y),0,-wb);
        face(f.IX(x-1,y+1),c,0,wc); face(d,f.IX(x+2,y+1),0,-wd);
        face(f.IX(x,y-1),a,1,wa); face(c,f.IX(x,y+2),1,-wc);
        face(f.IX(x+1,y-1),b,1,wb); face(d,f.IX(x+1,y+2),1,-wd);
      }
    }
  }

  // First share every finite source. Then share receiving headroom per
  // RGB channel. Use the tighter bound for both halves of a secondary hue.
  for (let i=0;i<edges;i++) {
    const e=links[i];
    e.from=e.sum>0 ? e.a : e.b;
    e.to=e.sum>0 ? e.b : e.a;
    e.want=Math.abs(e.sum)*rate*e.from.stock[e.band];
    e.from.out[e.band]+=e.want;
  }
  for (let i=0;i<edges;i++) {
    const e=links[i];
    if (!e.want) continue;
    const {from,to,band:k}=e, mask=masks[k];
    e.want*=Math.min(1,limit*from.stock[k]/from.out[k]);
    if (mask&1) to.inR+=e.want;
    if (mask&2) to.inG+=e.want;
    if (mask&4) to.inB+=e.want;
  }
  for (let i=0;i<edges;i++) {
    const e=links[i];
    if (!e.want) continue;
    const {from,to}=e, mask=masks[e.band];
    const amount=e.want*Math.min(1, mask&1 ? (255-to.r)/to.inR : 1,
      mask&2 ? (255-to.g)/to.inG : 1, mask&4 ? (255-to.b)/to.inB : 1);
    if (!(amount>1e-6)) continue;
    if (mask&1) { from.dr-=amount; to.dr+=amount; }
    if (mask&2) { from.dg-=amount; to.dg+=amount; }
    if (mask&4) { from.db-=amount; to.db+=amount; }
    const share=amount/(e.sum>0 ? e.pull : e.push);
    for (let t=e.head;t;t=t.next)
      if (t.weight*e.sum>0) t.owner.moved+=Math.abs(t.weight)*share;
  }
  for (let i=0;i<count;i++) commit(cells[i],f,q);
  for (let i=0;i<nowners;i++) {
    const a=owners[i];
    if (a.moved>0) {
      noteDyeFlow(a.p,a.band,a.moved,tick);
      grid?.observeDyeTransport?.(a.body,a.p,a.band,a.moved,tick);
    }
    a.body=a.p=null;
  }
  sites.clear();
  faces.clear();
}
