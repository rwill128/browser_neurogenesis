import { SECTORS, SECTOR_ANGLE } from '../full-sim/js/classes/shellRing.mjs';
import { displayedPatchMean } from './shellPacket.mjs';
import { shellByte, shellFlash } from './surfaceView.mjs';

const turn = 2*Math.PI;

// Canvas has no smooth union or contact buffer. Keep the outside wash
// close to this disk so it cannot cover the core of a touching neighbor.
export function canvasShell(ctx, p, tick, pixels, opacity, block, loss) {
  const { pos: {x,y}, radius: r, ring } = p;
  const patch = displayedPatchMean(ring);
  const fade = shellFlash(p, tick);
  const from = ring && ring.angle + (ring.start - .5) * SECTOR_ANGLE;
  const to = ring && from + ring.count * SECTOR_ANGLE;

  function arc(radius, width, a, b, color, strength) {
    ctx.globalAlpha = opacity * strength;
    ctx.strokeStyle = color;
    ctx.lineWidth = width * r;
    ctx.beginPath();
    ctx.arc(x, y, radius * r, a, b);
    ctx.stroke();
  }
  function gel(h, a, b) {
    if (!(h > 0)) return;
    const coat = Math.sqrt(h);
    const strength = coat * (3 - coat * (3 - coat));
    // As in the shader, thickness affects both saturation and the bevel.
    arc(1.06, .58, a, b, '#1960ee', (strength+coat) * .5);
    arc(.95, .076 + .26 * coat, a, b, '#398aff', strength);
    if (block) arc(1.04, .60, a, b, '#74dbff', Math.min(.88, 1.16*block));
    if (r * pixels > 8) {
      const gleam = ring ? .55 - .23 * (Math.cos(a) + Math.sin(a)) : .66;
      arc(1.27, .052, a, b, '#a9e7ff', strength * gleam);
    }
  }

  if (ring) {
    // A narrow wound can lie across two sampled sectors without clearing
    // either one. Use its own measured thickness inside the last cut.
    if (patch !== undefined) {
      gel(patch, from, to);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x,y);
      ctx.arc(x,y,1.5*r,to,from+turn);
      ctx.clip();
    }
    for (let i = 0; i < SECTORS; i++) {
      const a = ring.angle + (i-.5) * SECTOR_ANGLE;
      gel(ring.thickness[i], a, a + SECTOR_ANGLE);
    }
    if (patch !== undefined) ctx.restore();
    if (loss) arc(1.06, .58, 0, turn, '#ff4828', .88*loss);
    if (fade) {
      arc(1.07, .56, from, to, patch === 0 ? '#ff3d1a' : '#ff8040', .46*fade);
      arc(.925, .13, from, to, '#ff9261', fade);
    }
  } else {
    gel(shellByte(p) / 255, 0, turn);
    if (loss) arc(1.06, .58, 0, turn, '#ff4828', .88*loss);
    // Older recordings locate wear on a cell, without a direction.
    if (fade) for (let i=0; i<8; i++)
      arc(.925, .13, (i+.25)*turn/8, (i+.75)*turn/8, '#ff9261', fade);
  }
}
