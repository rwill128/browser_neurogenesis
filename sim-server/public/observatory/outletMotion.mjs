import { wrapDelta } from '../full-sim/js/engine/topology.mjs';

// One position and orientation estimate for the SAME cells at every tick.
// Numbering in the view changes after loss. Newly grown cells have ID zero.
// Work in the local mesh before adding the wrapped world translation.
function cloud(f, tracked) {
  const {cells}=f.pose, points=new Map();
  let x=0, y=0;
  for (const [i,id] of f.outlet.ids.entries()) if (tracked.has(id)) {
    const u=cells[4*i], v=cells[4*i+1];
    points.set(id,[u,v]);
    x+=u; y+=v;
  }
  x/=tracked.size; y/=tracked.size;
  for (const p of points.values()) { p[0]-=x; p[1]-=y; }
  return {points,x:f.pose.x+x,y:f.pose.y+y};
}

// Best planar rotation from the blocked to the ordinary shape. Positive
// angles are clockwise in the viewer. Fit is a normalized correlation,
// equal to one for a rigid turn (also invariant to uniform scaling).
function orientation([a,b]) {
  let dot=0,cross=0,aa=0,bb=0;
  for (const [id,[x,y]] of a.points) {
    const [u,v]=b.points.get(id);
    dot+=u*x+v*y; cross+=u*y-v*x;
    aa+=x*x+y*y; bb+=u*u+v*v;
  }
  const scale=Math.sqrt(aa*bb), size=Math.hypot(dot,cross);
  if (!scale || size<1e-10*scale) return [null,null];
  return [Math.atan2(cross,dot)*180/Math.PI,Math.min(1,size/scale)];
}

export function outletMotion(r) {
  if (!r.outlet || r.mode!=='motor') return;
  const arms=r.arms.map(a=>a.frames);
  let last=Math.min(...arms.map(a=>a.length))-1;
  while (last>=0 && !arms.every(a=>a[last].pose)) last--;
  if (last<0) return;
  const opening=arms[0][0].pose.cells;
  let diameter=0;
  for (let i=2;i<opening.length;i+=4) diameter+=2*opening[i];
  diameter/=opening.length/4;
  const tracked=new Set(arms[0][0].outlet.ids.filter(id=>id && id!==r.outlet));
  for (const a of arms) for (let i=0;i<=last;i++) {
    const live=new Set(a[i].outlet.ids);
    for (const id of tracked) if (!live.has(id)) tracked.delete(id);
  }
  const path=[],previous=[],sum=[[0,0],[0,0]];
  let gapAt=null,turnAt=null;
  if (tracked.size) for (let i=0;i<=last;i++) {
    const clouds=arms.map(a=>cloud(a[i],tracked));
    clouds.forEach((c,k)=>{
      if (i) {
        sum[k][0]+=wrapDelta(c.x-previous[k].x,r.width);
        sum[k][1]+=wrapDelta(c.y-previous[k].y,r.height);
      }
      previous[k]=c;
    });
    const [[x,y],[u,v]]=sum;
    const gap=Math.hypot(x-u,y-v)/diameter;
    const [angle,fit]=orientation(clouds);
    path.push({x,y,u,v,gap,angle,fit});
    if (gap>0 && (gapAt==null || gap>path[gapAt].gap)) gapAt=i;
    if (angle && (turnAt==null || Math.abs(angle)>Math.abs(path[turnAt].angle))) turnAt=i;
  }
  return {tracked:[...tracked],diameter,path,last,gapAt,turnAt};
}
