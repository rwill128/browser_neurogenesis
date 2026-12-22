// Shared by recording and replay. Use only the opening body, in its
// continuous local coordinates. All returned indices refer to massPoints
// at this fork, before senescence can renumber them.
export function braceCandidate(b) {
  const points=b?.massPoints, size=points?.length, age=b?.absoluteAgeTicks;
  if (!Array.isArray(points) || size<5 || !Array.isArray(b.springs) || b.isUnstable ||
      !Number.isSafeInteger(b.id) || b.id<0 || !Number.isSafeInteger(age) || age<0) return null;

  // Further renewal can change both the date and the order of actual losses.
  let first=-1, left=Infinity, next=Infinity;
  for (let i=0;i<size;i++) {
    const p=points[i], paid=p?.renewedTicks??0;
    if (!p || p.detached || !Number.isFinite(p.pos?.x) || !Number.isFinite(p.pos?.y) ||
        !Number.isFinite(p.radius) || p.radius<=0 || !Number.isSafeInteger(p.ageTicks) ||
        p.ageTicks<0 || p.ageTicks>age || !Number.isSafeInteger(p.maxAgeTicks) ||
        !Number.isFinite(paid) || paid<0 || paid>p.ageTicks) return null;
    const remaining=p.maxAgeTicks-p.ageTicks+paid;
    if (remaining<left) {
      next=left; left=remaining; first=i;
    } else next=Math.min(next,remaining);
  }
  const gap=next-left, {policyOrigin:origin,nodeType}=points[first];
  if (left<=0 || left>1200 || gap<120 || points[first].ageTicks!==age || !Number.isSafeInteger(nodeType) ||
      typeof origin!=='string' || !origin || !Array.isArray(b.blueprintPoints) ||
      !b.blueprintPoints.some(p=>p?.policyLocus===origin)) return null;

  const index=new Map(points.map((p,i)=>[p,i]));
  if (index.size!==size) return null;
  const graph=points.map(()=>new Set());
  for (const spring of b.springs) {
    const i=index.get(spring?.p1), j=index.get(spring?.p2);
    if (i===undefined || j===undefined || i===j) return null;
    graph[i].add(j);
    graph[j].add(i);
  }
  // Removing one joint leaves only the largest connected piece in the
  // solver. A useful brace must join two different pieces through neighbors.
  const mark=points.map(()=>-1), psize=[];
  for (let i=0;i<size;i++) {
    if (i===first || mark[i]!==-1) continue;
    let linked=false;
    const part=new Set([i]);
    for (const j of part) {
      mark[j]=psize.length;
      for (const k of graph[j]) {
        if (k===first) linked=true;
        else part.add(k);
      }
    }
    if (!linked) return null; // disconnected before the proposed loss
    psize.push(part.size);
  }
  const largest=Math.max(...psize), drop=size-1-largest;
  if (drop<2) return null;

  function side(a,b,p) {
    return (b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x);
  }
  function clear(i,j,d) {
    const a=points[i].pos, z=points[j].pos, dx=z.x-a.x, dy=z.y-a.y;
    if (d<4 || d>9 || d<=points[i].radius+points[j].radius) return false;
    for (const p of points) {
      if (p===points[i] || p===points[j]) continue;
      const x=p.pos.x-a.x, y=p.pos.y-a.y;
      const t=Math.min(1,Math.max(0,(x*dx+y*dy)/(d*d)));
      if (Math.hypot(x-dx*t,y-dy*t)<=p.radius) return false;
    }
    for (const {p1,p2} of b.springs) {
      const p=p1.pos, q=p2.pos;
      if (p===a || p===z || q===a || q===z) {
        // Permit a shared pin, reject overlap with the existing rod.
        const pivot=p===a || p===z?p:q, tip=pivot===p?q:p;
        const sign=pivot===a?1:-1;
        if (side(a,z,tip)===0 && sign*((tip.x-pivot.x)*dx+(tip.y-pivot.y)*dy)>0) return false;
        continue;
      }
      if (Math.max(a.x,z.x)<Math.min(p.x,q.x) || Math.min(a.x,z.x)>Math.max(p.x,q.x) ||
          Math.max(a.y,z.y)<Math.min(p.y,q.y) || Math.min(a.y,z.y)>Math.max(p.y,q.y)) continue;
      if (side(a,z,p)*side(a,z,q)<=0 && side(p,q,a)*side(p,q,z)<=0) return false;
    }
    return true;
  }

  // Pick the shortest local span before testing its benefit. Match the
  // control by length within a single piece. Break ties by endpoint index.
  const spans=[], controls=[];
  for (let i=0;i<size;i++) for (let j=i+1;j<size;j++) {
    if (i===first || j===first || graph[i].has(j)) continue;
    const local=mark[i]!==mark[j];
    if (local && !(graph[first].has(i) && graph[first].has(j))) continue;
    const a=points[i].pos, z=points[j].pos, d=Math.hypot(z.x-a.x,z.y-a.y);
    if (!clear(i,j,d)) continue;
    if (local) spans.push({i,j,d,rescued:Math.max(0,psize[mark[i]]+psize[mark[j]]-largest)});
    else controls.push({i,j,d});
  }
  const rank=(a,b)=>a.d-b.d || a.i-b.i || a.j-b.j;
  const nearest=spans.sort(rank)[0];
  if (!nearest || nearest.rescued<2) return null;
  const distance=e=>Math.abs(e.d-nearest.d);
  const control=controls.sort((a,b)=>distance(a)-distance(b) || rank(a,b))[0];
  if (!control || distance(control)>.5) return null;
  return {id:b.id,age,size,first,left,gap,natal:true,origin,nodeType,
    degree:graph[first].size,psize,drop,nearest,control};
}
