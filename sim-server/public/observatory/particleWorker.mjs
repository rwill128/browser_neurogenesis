import { climateFor } from './regionalClimate.mjs';
import { sampleSun } from '../full-sim/js/engine/parallelSun.mjs';
// The drift worker has a private config and one reusable particle. Its only
// inputs are the last complete current and the packed state for this tick.
// Use the live integrator, including its exact interpolation and random walk.
import { searchSight } from '../full-sim/js/engine/sightBatch.mjs';
import config from '../full-sim/js/config.js';
import { Particle } from '../full-sim/js/classes/Particle.js';
import { FluidField } from '../full-sim/js/classes/FluidField.js';
import { sampleCells } from './cellSampling.mjs';

let climate;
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
    if (data.sky) climate = climateFor(data.sky);
    return self.postMessage('ready');
  }
  if (data.sun) return sampleSun(data, climate);
  if (data.sight) return searchSight(data);
  if (data.cells) return sampleCells(field, data);
  const { settings, Vx, Vy, from, to, values, remaining, dt } = data;
  Object.assign(config, settings);
  field.Vx = Vx;
  field.Vy = Vy;
  for (let j = from; j < to; j += 8) {
    p.pos.x = values[j];
    p.pos.y = values[j + 1];
    p.vel.x = values[j + 2];
    p.vel.y = values[j + 3];
    p.life = values[j + 4];
    p.walkKey = values[j + 6];
    p.walkAge = values[j + 7];
    p.update(dt, values[j + 5]);
    values[j] = p.pos.x;
    values[j + 1] = p.pos.y;
    values[j + 2] = p.vel.x;
    values[j + 3] = p.vel.y;
    values[j + 4] = p.life;
    values[j + 7] = p.walkAge;
  }
  // Publish only after writing this worker's entire disjoint range.
  Atomics.sub(remaining, 0, 1);
};
