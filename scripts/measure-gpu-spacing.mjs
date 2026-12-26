// node scripts/measure-gpu-spacing.mjs > docs/data/gpu-spacing.csv
// Identify islands once on the classic periodic field. Measure the shortest
// distance to a different island before and after moving those same tiles.
// Ignore tiny outcrops and use tile centres in physical world units.
import { createResidentBasin } from '../sim-server/public/observatory/gpuSpacing.mjs';

function edges(i,n) {
  return [i%n ? i-1 : i+n-1, (i+1)%n ? i+1 : i+1-n,
          (i+n*n-n)%(n*n), (i+n)%(n*n)];
}

function islands(world) {
  const {n,to}=world.spacing;
  const seen=new Uint8Array(n*n);
  const shallow=i=>world.state.depthField[to[i]]<=.47;
  const groups=[];
  for (let i=0; i<seen.length; i++) {
    if (seen[i] || !shallow(i)) continue;
    const group=[i];
    seen[i]=1;
    for (const j of group) for (const k of edges(j,n)) {
      if (seen[k] || !shallow(k)) continue;
      seen[k]=1;
      group.push(k);
    }
    if (group.length>=256) groups.push(group);
  }
  return groups;
}

function distances(groups,n,sx,sy,to) {
  const shores=groups.map(group=>{
    const sites=new Set(to ? group.map(i=>to[i]) : group);
    const points=[];
    for (const i of sites) if (edges(i,n).some(j=>!sites.has(j)))
      points.push({x:i%n,y:Math.floor(i/n)});
    return points;
  });
  const nearest=groups.map(()=>Infinity);
  for (let i=0;i<groups.length;i++) for (let j=i+1;j<groups.length;j++) {
    let square=Infinity;
    for (const a of shores[i]) for (const b of shores[j]) {
      const x=Math.abs(a.x-b.x), y=Math.abs(a.y-b.y);
      const dx=sx*Math.min(x,n-x), dy=sy*Math.min(y,n-y);
      square=Math.min(square,dx*dx+dy*dy);
    }
    nearest[i]=Math.min(nearest[i],Math.sqrt(square));
    nearest[j]=Math.min(nearest[j],Math.sqrt(square));
  }
  return nearest;
}

console.log('habitat,scale,seed,patch,tiles,classic,wide');
for (const scale of [4,8]) for (const habitat of ['tidelands','archipelago']) {
  for (const seed of [1467904446,1321,502223776,74]) {
    const world=await createResidentBasin({scale,habitat,seed,gpu:false,controller:'genetic',dyes:false});
    const {n,to}=world.spacing;
    const {scaleX:sx,scaleY:sy}=world.fluid;
    const groups=islands(world);
    if (groups.length>=2) {
      const classic=distances(groups,n,sx,sy);
      const wide=distances(groups,world.fieldSize,sx,sy,to);
      groups.forEach((group,i)=>console.log([habitat,scale,seed,i,group.length,
        classic[i].toFixed(2),wide[i].toFixed(2)].join(',')));
    }
    world.dispose();
  }
}
