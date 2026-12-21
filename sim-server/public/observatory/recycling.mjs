import { takeTissue } from '../full-sim/js/classes/tissue.mjs';
import { Particle } from '../full-sim/js/classes/Particle.js';
import { withRandomSource } from '../full-sim/js/engine/randomScope.mjs';

// One or more finite food parcels follow the actual final mesh. There
// is no fixed payout per birth, per blueprint point or per death.
export function recycle(body, state, config, rng, dt) {
  const cells = body.lastCells ?? body.massPoints;
  const reserve = body.creatureEnergy;
  let left = Number.isFinite(reserve) ? Math.max(0, reserve) : 0;
  // This is a terminal transfer. Any share that cannot enter the water
  // dissipates, even if another caller still holds the removed animal.
  body.creatureEnergy = 0;
  if (body.filterWeb?.load>0) {
    left += body.filterWeb.load;
    body.filterWeb.load = 0;
  }
  if (body.provisions) {
    left += body.provisions.held;
    body.provisions.held = 0;
  }
  for (const point of cells) left += takeTissue(point);
  if (!(left > 0 && Number.isFinite(left))) return;
  const count = Math.min(cells.length, Math.ceil(left / config.ENERGY_PER_PARTICLE));
  for (let i = 0; i < count && state.particles.length < config.PARTICLE_POPULATION_CEILING; i++) {
    const cell = cells[Math.floor(((i + 0.5) * cells.length) / count)];
    const amount = left / (count - i);
    left -= amount;
    if (!Number.isFinite(cell.pos.x + cell.pos.y)) continue;
    const p = withRandomSource(rng, () => new Particle(cell.pos.x, cell.pos.y, state.fluidField));
    p.detritusEnergy = amount;
    const vx = (cell.pos.x - cell.prevPos.x) / (dt * 100);
    const vy = (cell.pos.y - cell.prevPos.y) / (dt * 100);
    p.vel.x = Number.isFinite(vx) ? vx : 0;
    p.vel.y = Number.isFinite(vy) ? vy : 0;
    state.particles.push(p);
  }
}
