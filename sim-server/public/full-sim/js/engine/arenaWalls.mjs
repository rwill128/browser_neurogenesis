// Verlet velocity is pos - prevPos. At a solid edge, damp and reverse
// only the incoming normal component. Keep sliding and separating motion.
export function reflectAtWalls(point, width, height, restitution = 0.4) {
  const { pos, prevPos, radius: r } = point;
  if (pos.x < r || pos.x > width - r) {
    const vx = pos.x - prevPos.x;
    const left = pos.x < r;
    pos.x = left ? r : width - r;
    prevPos.x = pos.x - ((left ? vx < 0 : vx > 0) ? -restitution * vx : vx);
  }
  if (pos.y < r || pos.y > height - r) {
    const vy = pos.y - prevPos.y;
    const top = pos.y < r;
    pos.y = top ? r : height - r;
    prevPos.y = pos.y - ((top ? vy < 0 : vy > 0) ? -restitution * vy : vy);
  }
}
