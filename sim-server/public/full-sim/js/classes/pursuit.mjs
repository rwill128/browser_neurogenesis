// A prey observation describes one cell at the opening of the tick.
// Change the requested bearing, never the animal's pose or momentum.
import { toothAxis, toothReach } from './livingSurface.mjs';
import { applyExtension } from '../engine/fangMechanics.mjs';

export function intercept(body,g,cue,velocity,rules) {
  if (!g.interceptGain || body.spatialGrid?.omitIntercept?.(body,cue)) return;
  const {dx,dy,vx,vy,fang} = cue;
  const d = Math.hypot(dx,dy);
  if (!d) return;
  const rx = vx-velocity[0], ry = vy-velocity[1];
  const closing = -(rx*dx + ry*dy)/d;
  const gap = Math.max(0,d - fang.radius*toothReach(fang,rules));
  // Estimate time to contact from closure, with a finite horizon when
  // stationary or falling behind. Only lateral drift changes the bearing.
  // At the tooth, let the socket aim at the present surface.
  const ticks = Math.min(90,gap / Math.max(.25,closing));
  const drift = Math.max(-1, Math.min(1,ticks*(dx*ry-dy*rx)/(d*d)));
  const k = g.interceptGain, lead = (1-k)*g.preyLead;
  const x = dx + lead*vx - k*dy*drift;
  const y = dy + lead*vy + k*dx*drift;
  // Retain the signed genetic response, including retreat and crossing.
  const scale = 1/(Math.max(1,Math.hypot(g.preyApproach,g.preyCross)) * Math.sqrt(fang.radius**2 + x*x + y*y));
  cue.x = scale * (x*g.preyApproach - y*g.preyCross);
  cue.y = scale * (y*g.preyApproach + x*g.preyCross);
}

// The inherited mounting angle is the middle of the articulated socket's
// travel. Turn the body to center that range on the target. Damp rotation
// already in progress, including torque from collisions and water.
export function turnPlan(body,g,cue,velocity,center,config) {
  const {fang,dx,dy} = cue;
  if (!(g.pursuitTurn && g.preyApproach > 0 && cue.motorScale > 0) ||
      body.spatialGrid?.omitPursuitTurn?.(body,cue)) return;
  const strength = body._sanitizePredatorRadiusGene(fang.predatorRadiusGene)/config.PREDATOR_RADIUS_GENE_MAX;
  const axis = toothAxis(body,fang,strength,true,config.EVOLUTION_RULES);
  if (!applyExtension(axis,fang,fang.fangAngle,1)) return;
  const error = Math.atan2(axis.ux*dy-axis.uy*dx,axis.ux*dx+axis.uy*dy);
  const turn = g.pursuitTurn * g.preyApproach * Math.tanh(1.5*error - 12*velocity[2]);
  const scale = Math.abs(turn)*cue.motorScale;
  const plan = {cx:center.x,cy:center.y, error, turn, x:cue.x*scale, y:cue.y*scale,
    torque:Math.sign(turn)*Math.hypot(cue.x,cue.y)*scale};
  body.spatialGrid?.observePursuit?.(body,cue,plan);
  return plan;
}

// Replace a fraction of the prey component only. Opposing outlets can
// then make a couple. A motor right at the center has no useful lever.
export function turnStroke(plan,course,p) {
  const rx = p.pos.x-plan.cx, ry = p.pos.y-plan.cy;
  const inv = 1/Math.sqrt(rx*rx+ry*ry+p.radius*p.radius);
  const lever = Math.sqrt(rx*rx+ry*ry)*inv;
  return {x:course.x-plan.x*lever-ry*plan.torque*inv,
          y:course.y-plan.y*lever+rx*plan.torque*inv};
}
