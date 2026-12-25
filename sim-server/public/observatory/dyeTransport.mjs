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
function openCell(row, i, f, q, stock) {
  let r=f.densityR[i], g=f.densityG[i], b=f.densityB[i];
  const k=q ? q.slots[i]-1 : -1;
  if (k>=0) {
    const d=q.data, retain=d[k+3];
    r=Math.fround(retain*r+d[k+4]);
    g=Math.fround(retain*g+d[k+5]);
    b=Math.fround(retain*b+d[k+6]);
  }
  const j=row.offset;
  stock[j]=Math.max(0,r-Math.max(g,b));
  stock[j+1]=Math.max(0,Math.min(r,g)-b);
  stock[j+2]=Math.max(0,g-Math.max(r,b));
  stock[j+3]=Math.max(0,Math.min(g,b)-r);
  stock[j+4]=Math.max(0,b-Math.max(r,g));
  stock[j+5]=Math.max(0,Math.min(b,r)-g);
  row.i=i;
  row.r=r; row.g=g; row.b=b;
  row.dr=row.dg=row.db=row.inR=row.inG=row.inB=0;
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

// Both callers use the same finite-stock solver. Workers get a snapshot
// of powered tissues in population order, without any mutable body objects.
export function transportDye(f, population, dt, tick, grid) {
  return solve(f,population,dt,tick,grid,null);
}

export function transportPackedDye(f, dt, batch) {
  return solve(f,null,dt,0,null,batch);
}

function solve(f, population, dt, tick, grid, batch) {
  if (!(dt>0 && f?.dyes!==false && f?.densityR && f.size>=3)) return;
  const q=f.solver?.inputs;
  const rate=-Math.expm1(-9*dt), limit=-Math.expm1(-36*dt);
  let scratch=arenas.get(f);
  if (!scratch || scratch.sites.length!==f.densityR.length) {
    scratch={sites:new Uint32Array(f.densityR.length), cells:[], links:[], terms:[], owners:[]};
    arenas.set(f,scratch);
  }
  const {sites,cells,links,terms,owners}=scratch;
  // Only cells reached by a nonzero face need a row. Keep the six
  // channels and twelve outgoing face slots contiguous across all rows.
  let {stock,out,faces}=scratch;
  function grow() {
    const rows=stock ? stock.length/6 : 0;
    const capacity=Math.min(sites.length,rows ? 2*rows : 512);
    const next=new Float64Array(6*capacity), requested=new Float64Array(6*capacity);
    const indices=new Uint32Array(12*capacity);
    if (stock) {
      // No withdrawals are recorded until all faces have been found.
      next.set(stock);
      indices.set(faces);
    }
    stock=scratch.stock=next;
    out=scratch.out=requested;
    faces=scratch.faces=indices;
  }
  if (!stock) grow();
  else {
    faces.fill(0,0,scratch.used*12);
    out.fill(0,0,scratch.used*6);
  }
  let count=0, edges=0, nterms=0, nowners=0, owner;
  let band, power, body, point;
  const R=f.densityR, G=f.densityG, B=f.densityB;
  // Six low bits follow the stock entries in openCell. Bit 6 marks a
  // classified sample, including clear water. All pressures use this
  // same snapshot until commit. A pending color blend can change the
  // dominant channel, so leave all six candidates for openCell then.
  const known=scratch.known ??= new Uint8Array(sites.length);
  known.fill(0);
  function bands(i) {
    if (!known[i]) known[i]=64|classify(i);
    return known[i];
  }
  function classify(i) {
    const slot=q?.slots[i];
    if (slot && (q.data[slot+3]!==q.data[slot+4] || q.data[slot+4]!==q.data[slot+5])) return 63;
    const r=R[i], g=G[i], b=B[i];
    return (r>g && r>b ? 1 : 0) | (r>b && g>b ? 2 : 0) |
      (g>r && g>b ? 4 : 0) | (g>r && b>r ? 8 : 0) |
      (b>r && b>g ? 16 : 0) | (b>g && r>g ? 32 : 0);
  }
  function read(i) {
    const slot=sites[i];
    if (slot) return cells[slot-1];
    if (count*6===stock.length) grow();
    const row=cells[count] ??= {offset:6*count};
    sites[i]=++count;
    return openCell(row,i,f,q,stock);
  }
  function face(a,b,axis,slope,colors) {
    if (!slope || !(colors & (1<<band))) return;
    // An edge has one canonical direction (right or down), even at a seam.
    // Both sides can have advocates. Cancel opposing pressures before
    // looking up the source, including when the other side is empty.
    const left=read(a), key=(left.offset+band)*2+axis;
    const slot=faces[key];
    let edge;
    if (slot) edge=links[slot-1];
    else {
      const right=read(b);
      if (!(stock[left.offset+band]>0 || stock[right.offset+band]>0)) return;
      edge=links[edges] ??= {};
      faces[key]=++edges;
      edge.a=left; edge.b=right; edge.band=band;
      edge.sum=edge.pull=edge.push=0;
      edge.head=null;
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
  function tissue(px,py,code,strength) {
    // Distribute potential over cell centers. As a node crosses a grid
    // boundary the pressure changes continuously, even while stationary.
    const u=px/f.scaleX-.5, v=py/f.scaleY-.5;
    const x=Math.floor(u), y=Math.floor(v), dx=u-x, dy=v-y;
    // The four bilinear samples and their outer neighbors. Only
    // stencils at a boundary need the field's wrap or clamp rule.
    //       ta tb
    //    la  a  b rb
    //    lc  c  d rd
    //       bc bd
    const n=f.size, inside=x>=1 && x+2<n && y>=1 && y+2<n;
    const a=inside ? y*n+x : f.IX(x,y);
    const b=inside ? a+1 : f.IX(x+1,y);
    const c=inside ? a+n : f.IX(x,y+1);
    const d=inside ? c+1 : f.IX(x+1,y+1);
    const la=inside ? a-1 : f.IX(x-1,y), rb=inside ? b+1 : f.IX(x+2,y);
    const lc=inside ? c-1 : f.IX(x-1,y+1), rd=inside ? d+1 : f.IX(x+2,y+1);
    const ta=inside ? a-n : f.IX(x,y-1), bc=inside ? c+n : f.IX(x,y+2);
    const tb=inside ? b-n : f.IX(x+1,y-1), bd=inside ? d+n : f.IX(x+1,y+2);
    const ma=bands(a), mb=bands(b), mc=bands(c), md=bands(d);
    const mla=bands(la), mrb=bands(rb), mlc=bands(lc), mrd=bands(rd);
    const mta=bands(ta), mbc=bands(bc), mtb=bands(tb), mbd=bands(bd);
    const available=ma|mb|mc|md|mla|mrb|mlc|mrd|mta|mbc|mtb|mbd;
    if (!(available&63)) return;
    const wa=(1-dx)*(1-dy), wb=dx*(1-dy), wc=(1-dx)*dy, wd=dx*dy;
    for (band=0;band<6;band++) {
      if (!(available & (1<<band))) continue;
      power=affinityAt(code,band)*strength;
      if (!power) continue;
      owner=null;
      face(a,b,0,wb-wa,ma|mb); face(c,d,0,wd-wc,mc|md);
      face(a,c,1,wc-wa,ma|mc); face(b,d,1,wd-wb,mb|md);
      face(la,a,0,wa,mla|ma); face(b,rb,0,-wb,mb|mrb);
      face(lc,c,0,wc,mlc|mc); face(d,rd,0,-wd,md|mrd);
      face(ta,a,1,wa,mta|ma); face(c,bc,1,-wc,mc|mbc);
      face(tb,b,1,wb,mtb|mb); face(d,bd,1,-wd,md|mbd);
    }
  }
  if (batch) {
    const {rows,count,marks}=batch;
    marks.fill(0,0,count);
    for (let i=0,j=0;i<count;i++,j+=4) {
      point=i;
      tissue(rows[j],rows[j+1],rows[j+2],rows[j+3]);
    }
  } else {
    for (body of population) {
      if (body.isUnstable) continue;
      for (point of body.massPoints) {
        const code=point.dyeAffinity;
        if (!code || point.detached) continue;
        const strength=openingPower(body,point,AFFINITY_RULES)*surfaceOpenness(point);
        if (strength>0) tissue(point.pos.x,point.pos.y,code,strength);
      }
    }
  }

  scratch.used=count;
  // First share every finite source. Then share receiving headroom per
  // RGB channel. Use the tighter bound for both halves of a secondary hue.
  for (let i=0;i<edges;i++) {
    const e=links[i];
    e.from=e.sum>0 ? e.a : e.b;
    e.to=e.sum>0 ? e.b : e.a;
    e.want=Math.abs(e.sum)*rate*stock[e.from.offset+e.band];
    out[e.from.offset+e.band]+=e.want;
  }
  for (let i=0;i<edges;i++) {
    const e=links[i];
    if (!e.want) continue;
    const {from,to,band:k}=e, mask=masks[k];
    e.want*=Math.min(1,limit*stock[from.offset+k]/out[from.offset+k]);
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
  for (let i=0;i<count;i++) {
    const row=cells[i];
    sites[row.i]=0;
    commit(row,f,q);
  }
  for (let i=0;i<nowners;i++) {
    const a=owners[i];
    if (a.moved>0) {
      if (batch) batch.marks[a.p] |= 1<<a.band;
      else {
        noteDyeFlow(a.p,a.band,a.moved,tick);
        grid?.observeDyeTransport?.(a.body,a.p,a.band,a.moved,tick);
      }
    }
    a.body=a.p=null;
  }
}
