import { NodeType } from '../full-sim/js/classes/constants.js';
import { FRINGE_RULES, fringeReach } from '../full-sim/js/classes/mouthFringe.mjs';
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';

export function completedOutlook(body) {
  const r = body.brain?.brainNode?.neuronData?.expectation?.outlook?.recent;
  return !!r && Math.abs(r.predicted - r.single) >= 1;
}

export function changedForecast(body) {
  const r = body.brain?.brainNode?.neuronData?.expectation?.fringe?.recent;
  return !!r && Math.abs(r.predicted - r.before) >= 1;
}

// Like the fang outline, this is geometry for the current pose. The last
// forecast can be several choices old and belong to a different pose.
export function drawFringes(ctx, world, v, id) {
  if (id == null || v.z < 2 || !(world.rules >= FRINGE_RULES)) return false;
  const body = world.living.get(id);
  if (!body) return false;
  const reach = world.buffers ? id === world.selectedId && world.development?.fringeReach : body.surfaceGenes?.fringe;
  if (!(Number.isFinite(reach) && reach > 0 && reach <= 1)) return false;
  let drawn = false;
  for (const p of body.massPoints) {
    if (p.nodeType !== NodeType.EATER || p.detached) continue;
    const r = p.radius * v.z, outer = r + fringeReach(r, reach, world.rules);
    const x = v.w/2 + v.z * wrapDelta(p.pos.x - v.x, world.width);
    const y = v.h/2 + v.z * wrapDelta(p.pos.y - v.y, world.height);
    if (outer-r < 1 || x+outer < 0 || y+outer < 0 || x-outer > v.w || y-outer > v.h) continue;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x,y,outer,0,2*Math.PI);
    ctx.strokeStyle = '#87f4e8c4';
    ctx.lineWidth = 1;
    ctx.stroke();
    // A sparse hatch marks the annulus, without filling the mouth itself.
    if (outer-r >= 3) {
      ctx.beginPath();
      const n = Math.min(48, Math.ceil(outer));
      for (let i=0; i<n; i++) {
        const a = i*2*Math.PI/n, c = Math.cos(a), s = Math.sin(a);
        ctx.moveTo(x+r*c,y+r*s);
        ctx.lineTo(x+outer*c,y+outer*s);
      }
      ctx.strokeStyle = '#72eee661';
      ctx.stroke();
    }
    ctx.restore();
    drawn = true;
  }
  return drawn;
}
