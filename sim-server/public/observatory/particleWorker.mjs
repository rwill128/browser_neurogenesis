import { climateFor } from './regionalClimate.mjs';
import { sampleSun } from '../full-sim/js/engine/parallelSun.mjs';
// The drift worker has a private config and one reusable particle. Its only
// inputs are the last complete current and the packed state for this tick.
// Use the live integrator, including its exact interpolation and random walk.
import { searchSight } from '../full-sim/js/engine/sightBatch.mjs';
import config from '../full-sim/js/config.js';
import { Particle } from '../full-sim/js/classes/Particle.js';
import { FluidField } from '../full-sim/js/classes/FluidField.js';
import { runExchange } from './parallelExchange.mjs';
import { sampleCells } from './cellSampling.mjs';

let climate;
const sight = [], drift = [];
const field = Object.create(FluidField.prototype);
const p = Particle.forRestore();
p.fluidField = field;
p.vel = {};
p.pos = {};
p.isEaten = false;
// The drift pool is periodic. Only physical walls need a radius.
p.radius = 0;

self.onmessage = ({data}) => {
  if (data.startup) {
    Object.assign(field, data.startup);
    if (data.sky) field.climate = climate = climateFor(data.sky);
    return self.postMessage('ready');
  }
  if (data.sun) return sampleSun(data, climate);
  if (data.sight) {
    const layer = data.food ? 1 : 0;
    if (data.grid) sight[layer] = data;
    else {
      const job = sight[layer];
      job.grid.epoch = data.epoch;
      job.grid.stride = data.stride;
      Object.assign(job, data);
    }
    return searchSight(sight[layer]);
  }
  if (data.exchange) return runExchange(data);
  if (data.cells) return sampleCells(field, data);
  const bank = data.bank ?? 0;
  if (data.values) drift[bank] = data;
  const { settings, from, to, dt } = data;
  const { Vx, Vy, values, rows, bed, remaining } = drift[bank];
  Object.assign(config, settings);
  field.Vx = Vx;
  field.Vy = Vy;
  const previousDepth = field.depthField;
  if (bed) field.depthField = bed;
  for (let i = from / 8; i < to / 8; i++) {
    // Dense visual ordering can change without moving a particle's row.
    const j = rows ? rows[i] : 8 * i;
    p.pos.x = values[j];
    p.pos.y = values[j + 1];
    p.vel.x = values[j + 2];
    p.vel.y = values[j + 3];
    p.life = values[j + 4];
    p.walkKey = values[j + 6];
    p.walkAge = values[j + 7];
    if (bed) {
      p.planktonEnergy = values[j+5];
      p.update(dt);
    } else p.update(dt, values[j+5]);
    values[j] = p.pos.x;
    values[j + 1] = p.pos.y;
    values[j + 2] = p.vel.x;
    values[j + 3] = p.vel.y;
    values[j + 4] = p.life;
    values[j + 7] = p.walkAge;
  }
  if (bed) field.depthField = previousDepth;
  // Publish only after writing this worker's entire disjoint range.
  Atomics.sub(remaining, 0, 1);
};
