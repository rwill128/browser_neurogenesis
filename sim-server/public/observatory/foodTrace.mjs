import { looseStock } from '../full-sim/js/classes/plankton.mjs';
import { FOOD_YIELD } from '../full-sim/js/classes/provisions.mjs';

// At each water transport boundary, a remaining reference grain adds
// .04 units across its four neighboring tile centers. Scent accumulates
// independently of dissolved nutrients and saturates at one per tile.
export function releaseFoodTrace(water, particles) {
  const a = water.foodTrace;
  for (let k = 0; k < particles.length; k++) {
    const p = particles[k], amount = looseStock(p) * (.04 / FOOD_YIELD);
    if (!(amount > 0)) continue;
    const u = p.pos.x / water.scaleX - .5, v = p.pos.y / water.scaleY - .5;
    const i = Math.floor(u), j = Math.floor(v), dx = u-i, dy = v-j;
    const nw = water.IX(i,j), ne = water.IX(i+1,j);
    const sw = water.IX(i,j+1), se = water.IX(i+1,j+1);
    const north = amount * (1-dy), south = amount * dy;
    a[nw] = Math.min(1, a[nw] + north * (1-dx));
    a[ne] = Math.min(1, a[ne] + north * dx);
    a[sw] = Math.min(1, a[sw] + south * (1-dx));
    a[se] = Math.min(1, a[se] + south * dx);
  }
}
