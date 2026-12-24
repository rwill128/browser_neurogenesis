// One motion lane searches the published meshes while the coordinator
// finishes feeding and growth. Never read a draft that is still in flight.
import { CollisionPass } from '../full-sim/js/engine/collisions.mjs';
import { visitSweeps } from '../full-sim/js/engine/bodyPairs.mjs';
import { HEADER, POINT, EDGE, solvedMesh } from './meshSampling.mjs';

const shared = (Type,n) => new Type(new SharedArrayBuffer(Type.BYTES_PER_ELEMENT*n));
export class SweepSamples {
  ready = shared(Int32Array, 1);
  begin(config,population,batch) {
    const n = population.length;
    if (!(this.ids?.length >= n)) {
      const size = n + 128;
      this.ids = shared(Float64Array,size);
      this.heads = shared(Int32Array,size+1);
      this.rows = shared(Float64Array,32*size);
      this.valid = new Int8Array(size);
      this.lookup = new Int32Array(size);
      this.source = new Int32Array(size);
    }
    this.batch = batch;
    this.last = -1;
    for (let i=0; i<n; ++i) this.ids[i] = population[i].id;
    this.valid.fill(0,0,n);
    this.source.fill(-1,0,n);
    Atomics.store(this.ready,0,0);
    return { n, ids:this.ids, heads:this.heads, rows:this.rows, ready:this.ready,
      width:config.WORLD_WIDTH, height:config.WORLD_HEIGHT, pitch:config.GRID_CELL_SIZE };
  }
  collect() {
    const status = Atomics.load(this.ready,0), stats = this.batch.stats;
    if (status !== 1) {
      if (status < 0) stats.sweepOverflow++;
      else stats.sweepLate++;
      return;
    }
    stats.sweepReady++;
    return this;
  }
  matches(i,item) {
    const plan = this.batch.owners[i], body = item.body;
    if (!plan?.integrated || plan.body !== body || plan.n !== body.massPoints.length ||
        plan.m !== body.springs.length || item.end-item.start !== plan.n) return false;
    const d = this.batch.mesh.data;
    const { values, starts, stride } = this.batch;
    let j=plan.start+HEADER, u=starts[i];
    // A wrap, pin, shed limb or new bud can change even an accepted pose.
    // Only validate bodies that actually have an overlapping candidate.
    for (let k=0; k<plan.n; ++k,j+=POINT,u+=stride) {
      const p = body.massPoints[k], g = item.grid[item.start+k];
      if (g.pointRef !== p || g.x0 !== values[u] || g.y0 !== values[u+1] ||
          g.x !== d[j+2] || g.y !== d[j+3] || g.radius !== d[j] ||
          p.prevPos.x !== d[j+4] || p.prevPos.y !== d[j+5]) return false;
    }
    for (const s of body.springs) {
      if (body.massPoints[d[j]] !== s.p1 || body.massPoints[d[j+1]] !== s.p2 || s.girth !== d[j+6])
        return false;
      j+=EDGE;
    }
    return true;
  }
  find(i,j,a,b) {
    const { rows, heads, valid } = this;
    const stats = this.batch.stats;
    stats.sweepPairs++;
    // Index each sparse row once. A crowded group can have many pairs
    // in one row, and a missing or extra pair can change visit order.
    const start=heads[i], end=heads[i+1];
    if (start === end) return -1;
    if (this.last !== i) {
      for (let h=start; h<end; h=rows[h+1]) {
        this.lookup[rows[h]]=h;
        this.source[rows[h]]=i;
      }
      this.last=i;
    }
    if (this.source[j] !== i) return -1;
    const k=this.lookup[j];
    if (!valid[i]) valid[i] = this.matches(i,a) ? 1 : -1;
    if (!valid[j]) valid[j] = this.matches(j,b) ? 1 : -1;
    if (valid[i]<0 || valid[j]<0) return -1;
    stats.sweepUsed++;
    stats.sweepHits += (rows[k+1]-k-2)/7;
    return k;
  }
}

// This scratch view contains only the geometry read by CollisionPass.detect.
// It never integrates, resolves an impulse or retains a live body.
const arena = new WeakMap();
export function searchSweeps(field, job, sweep, stride, bodyStride) {
  const { ids, heads, rows, ready, n, width, height, pitch } = sweep;
  const { mesh, values, meta } = job, { offsets, data:d } = mesh;
  let pass = arena.get(field);
  if (!pass) arena.set(field,pass = new CollisionPass());
  if (!(pass.boxes?.length >= 4*n)) pass.boxes = new Float64Array(5*n);
  const { boxes, items } = pass;
  for (let i=0; i<n; ++i) {
    if (items[i]) items[i].loaded = false;
    const k=4*i;
    if (!solvedMesh(mesh,i)) { boxes[k]=Infinity; boxes[k+1]=-Infinity; continue; }
    const j=offsets[i]+16;
    boxes[k]=d[j]; boxes[k+1]=d[j+1]; boxes[k+2]=d[j+2]; boxes[k+3]=d[j+3];
  }
  function item(i) {
    const a = items[i] ??= { body:{massPoints:[], springs:[]}, grid:[], start:0, refreshed:true };
    if (a.loaded) return a;
    a.loaded=true;
    a.left=boxes[i*4]; a.right=boxes[i*4+1]; a.top=boxes[i*4+2]; a.bottom=boxes[i*4+3];
    a.body.id=ids[i];
    const {massPoints:points,springs} = a.body;
    const start=offsets[i], first=meta[i*bodyStride];
    a.end=points.length=(meta[(i+1)*bodyStride]-first)/stride;
    let j=start+HEADER;
    for (let h=0,k=first; h<points.length; h++,j+=POINT,k+=stride) {
      const p=points[h] ??= { index:h, pos:{}, prevPos:{} };
      const g=a.grid[h] ??= {originalIndex:h};
      g.pointRef=p;
      g.x0=values[k]; g.y0=values[k+1];
      g.x=p.pos.x=d[j+2]; g.y=p.pos.y=d[j+3]; g.radius=p.radius=d[j];
      p.prevPos.x=d[j+4]; p.prevPos.y=d[j+5];
    }
    springs.length=d[start];
    for (let h=0; h<springs.length; ++h,j+=EDGE) {
      const s=springs[h] ??= {index:h};
      s.p1=points[d[j]]; s.p2=points[d[j+1]]; s.girth=d[j+6];
    }
    return a;
  }
  // visitSweeps visits i in order. Retain a row even for zero hits so
  // an absent result can never be mistaken for a verified clear pair.
  let next=0, k=0;
  visitSweeps(boxes,n,width,height,pass.work,(i,j,sx=0,sy=0)=>{
    if (k>rows.length) return;
    while (next<=i) heads[next++]=k;
    const a=item(i), b=item(j);
    pass.hits=0;
    pass.detect(a,b,sx,sy);
    if (k+2+7*pass.hits > rows.length) { k=rows.length+1; return; }
    rows[k]=j;
    rows[k+1]=k+2+7*pass.hits;
    k+=2;
    for (let h=0; h<pass.hits; h++) {
      const c=pass.contacts[h];
      rows[k++]=c.a.b===a ? c.p.index : ~c.p.index;
      rows[k++]=c.edge ? ~c.edge.index : c.q.index;
      rows[k++]=c.t; rows[k++]=c.nx; rows[k++]=c.ny;
      rows[k++]=c.reach; rows[k++]=c.remaining;
    }
  },pitch,true);
  while (next<=n) heads[next++]=k;
  Atomics.store(ready,0,k>rows.length ? -1 : 1);
}
