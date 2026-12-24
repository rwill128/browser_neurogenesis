// Link tissue is expressed per physical spring. A missing gene block keeps
// the old geometry, including in checkpoints and unbuilt placement probes.
export const LINK_RULES = 183;
export const MOUTH_LINK_RULES = 193;
export const STRUT_RADIUS = .32;
export function linkRadius(edge, r1 = edge.p1.radius, r2 = edge.p2.radius) {
  return (edge.girth === undefined ? STRUT_RADIUS : .11 + .21 * edge.girth) * Math.min(r1,r2);
}

// Keep the genome's spring constant as the upper bound. The adaptive
// integrator still estimates the fastest motion from that same bound.
export function axialScale(edge) {
  return edge.girth === undefined || edge.isRigid ? 1 :
    (.63 + .37 * edge.girth) * (1 - .48 * edge.flex);
}

// Only construction and venom refill are one-off purchases. Ongoing
// maintenance is billed by resting length, even when an arm folds.
export function linkUpkeep(edge, dt = 1, amber = 0) {
  if (edge.girth === undefined || edge.detached || edge.p1.detached || edge.p2.detached) return 0;
  return livingLinkUpkeep(edge,dt,mouthRate(amber));
}

// All active links share the body's current amber resistance. A growing
// joint still pays for its actual rest length at the start of the step.
export const mouthRate = amber => .08 + .25*amber**2;
export function livingLinkUpkeep(edge, dt, rate) {
  const { girth, conductivity, armor, barb, photo, mouth = 0 } = edge;
  return dt * (edge.restLength / 6) * (.025*girth*girth + .045*conductivity**2 +
    .05*armor + .06*barb + .08*photo + rate*mouth);
}

// Treat the illuminated strip as a collector at the center of the
// exposed gap. Endpoint disks cover the rest. Stretching the spring
// cannot create extra pigment, and folding it shut hides the strip.
export function stripAperture(edge) {
  const { p1, p2, photo } = edge;
  if (!(photo > 0) || edge.detached || p1.detached || p2.detached) return 0;
  const dx = p2.pos.x-p1.pos.x, dy = p2.pos.y-p1.pos.y;
  const exposed = Math.min(Math.sqrt(dx*dx+dy*dy), edge.restLength ?? Infinity) - p1.radius - p2.radius;
  if (!(exposed > 0)) return 0;
  // Convert strip area to the usual radius unit at the smaller end's
  // scale. Defensive tissue and feeding pores occupy part of this surface.
  const area = 2 * linkRadius(edge) * exposed;
  return area * photo * (1 - .75*(edge.coat ?? edge.armor)) * (1 - .45*edge.barb)
    * (1 - .65*(edge.mouth ?? 0)) * (1 - (edge.fray ?? 0)) / (Math.PI * Math.min(p1.radius,p2.radius));
}

export function addStripLight(canopy, body) {
  for (const edge of body.springs ?? []) {
    if (!(edge.photo > 0)) continue;
    const aperture = stripAperture(edge);
    if (aperture > 0) {
      const a = edge.p1.pos, b = edge.p2.pos;
      canopy.add(edge, .5*(a.x+b.x), .5*(a.y+b.y), aperture);
    }
  }
}
