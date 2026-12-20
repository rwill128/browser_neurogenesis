// Keep a small pose only for the events in the finder. The decision can
// long outlast this shape or even the sensory cell. Store no live objects.
export function pressurePose(body,source) {
  const points=body.massPoints, origin=points[source-1].pos;
  const cells=[], links=[], ids=new Map();
  for (const [i,p] of points.entries()) {
    ids.set(p,i);
    cells.push(p.nodeType,p.pos.x-origin.x,p.pos.y-origin.y,p.radius);
  }
  for (const s of body.springs) if (!s.detached && ids.has(s.p1) && ids.has(s.p2))
    links.push(ids.get(s.p1),ids.get(s.p2));
  return {cells,links};
}
