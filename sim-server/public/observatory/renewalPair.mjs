// Opening observation only. Keep the selected point references in the
// replay, since ages and array indices both change after a loss.
export function renewalPair(body) {
  const points=body?.massPoints, trait=body?.surfaceGenes?.renewal;
  if (!Array.isArray(points) || points.length<4 || !Array.isArray(body.springs) ||
      body.isUnstable || !Number.isFinite(body.creatureEnergy) || body.creatureEnergy<=0 ||
      !Number.isSafeInteger(body.id) || body.id<0 ||
      !Number.isSafeInteger(body.absoluteAgeTicks) || body.absoluteAgeTicks<0 ||
      !Number.isFinite(trait) || trait<=0 || trait>=1) return null;

  // Earliest possible wear with no further renewal. Preserve fractional
  // credit and break ties by opening order, before inspecting topology.
  const left=[];
  let pivot=0;
  for (const p of points) {
    const paid=p?.renewedTicks??0;
    if (!p || p.detached || !Number.isSafeInteger(p.ageTicks) ||
        p.ageTicks<0 || p.ageTicks>body.absoluteAgeTicks ||
        !Number.isSafeInteger(p.maxAgeTicks) || p.maxAgeTicks<1 ||
        !Number.isFinite(paid) || paid<0 || paid>p.ageTicks) return null;
    const value=p.maxAgeTicks-p.ageTicks+paid;
    if (value<=0) return null;
    if (!left.length || value<left[pivot]) pivot=left.length;
    left.push(value);
  }
  const lifeLeft=left[pivot];
  if (lifeLeft>1000) return null;

  const index=new Map(points.map((p,i)=>[p,i]));
  if (index.size!==points.length) return null;
  const graph=points.map(()=>[]);
  for (const s of body.springs) {
    const a=index.get(s?.p1), b=index.get(s?.p2);
    if (a===undefined || b===undefined || a===b || s.detached) return null;
    graph[a].push(b);
    graph[b].push(a);
  }

  // Same tie rule as shedDisconnected. Keep the first largest component
  // and list losses in point order, independent of spring traversal.
  function losses(cut) {
    const seen=new Set([cut]);
    let keep;
    for (let i=0;i<points.length;i++) {
      if (seen.has(i)) continue;
      const part=new Set([i]);
      let linked=false;
      for (const j of part) {
        seen.add(j);
        for (const k of graph[j]) {
          if (k===cut) linked=true;
          else part.add(k);
        }
      }
      if (!linked) return null; // Already disconnected before the cut.
      if (!keep || part.size>keep.size) keep=part;
    }
    return points.flatMap((_,i)=>i===cut || keep.has(i)?[]:[i]);
  }

  const drop=losses(pivot);
  if (!drop || drop.length<2) return null;
  let other=-1, contrast=Infinity;
  for (let i=0;i<points.length;i++) {
    const delta=left[i]-lifeLeft;
    if (i===pivot || points[i].ageTicks!==points[pivot].ageTicks ||
        Math.abs(delta)>300 || Math.abs(delta)>=Math.abs(contrast)) continue;
    if (losses(i)?.length===0) { other=i; contrast=delta; }
  }
  if (other<0) return null;
  return {pivot,other,drop,lifeLeft,contrast,amount:Math.min(.2,trait,1-trait)};
}
