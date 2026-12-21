export const DEPLOYED = .25;

// Intact animals are unwrapped across world seams. A positive bow is
// perpendicular to the directed chord from the first mouth to the second.
export function filterMidpoint(a,b,bow,out={}) {
  const dx=b.pos.x-a.pos.x, dy=b.pos.y-a.pos.y;
  const k=bow/(Math.hypot(dx,dy)||1);
  out.x=(a.pos.x+b.pos.x)*.5-dy*k;
  out.y=(a.pos.y+b.pos.y)*.5+dx*k;
  return out;
}
