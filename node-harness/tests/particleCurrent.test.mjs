import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../sim-server/public/full-sim/js/config.js';
import { Particle } from '../../sim-server/public/full-sim/js/classes/Particle.js';
import { entrainSeed } from '../../sim-server/public/observatory/seedTravel.mjs';

const dt = 1 / 60, drag = .26;
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-11, `${a} vs ${b}`);

function water(t, scale = 1, rules = 108) {
  const n = scale * 96;
  const settings = {
    EVOLUTION_RULES: rules, IS_WORLD_WRAPPING: true, WORLD_WIDTH: 600 * scale, WORLD_HEIGHT: 440 * scale,
    PARTICLE_FLUID_INFLUENCE: drag, IS_PARTICLE_LIFE_INFINITE: false,
    PARTICLE_BASE_LIFE_DECAY: .0005, PARTICLE_LIFE_DECAY_RANDOM_FACTOR: .0014,
  };
  const previous = Object.fromEntries(Object.keys(settings).map(k => [k, config[k]]));
  t.after(() => Object.assign(config, previous));
  Object.assign(config, settings);
  return {
    periodic: true, size: n, referenceSize: 96, scaleX: 600 / 96, scaleY: 440 / 96,
    IX: (x, y) => ((x + n) % n) + n * ((y + n) % n),
    Vx: new Float32Array(n * n), Vy: new Float32Array(n * n),
  };
}

function grain(fluidField, x, y) {
  return Object.assign(Particle.forRestore(), {
    fluidField, pos: { x, y }, vel: { x: .125, y: -.0625 }, size: 1, radius: 1,
    walkAge: 43, walkKey: 753428937496543, life: .8, isEaten: false,
  });
}

// An R107 twin in still water supplies the historical kicks and decay.
// The difference follows the closed-form relaxation from zero drift.
for (const scale of [1, 4, 8]) test(`particle response matches a seed and the two axis scales at ${scale}×`, t => {
  const f = water(t, scale);
  const still = grain({ ...f }, 40, 60);
  f.Vx = new Float32Array(f.Vx.length).fill(.125);
  f.Vy = new Float32Array(f.Vy.length).fill(-.25);
  const p = grain(f, 40, 60), debris = grain(f, 40, 60);
  debris.detritusEnergy = 15;
  const seed = { x: 40, y: 60, vx: 0, vy: 0, response: -dt / Math.log1p(-drag) };
  for (let i = 1; i <= 12; i++) {
    entrainSeed(seed, f, dt);
    p.update(dt);
    debris.update(dt);
    config.EVOLUTION_RULES = 107;
    still.update(dt);
    config.EVOLUTION_RULES = 108;
    const dx = p.vel.x - still.vel.x, dy = p.vel.y - still.vel.y;
    close(dx, seed.vx);
    close(dy, seed.vy);
    close(dx * 100, .125 * 600 * (1 - (1 - drag) ** i));
    close(dy * 100, -.25 * 440 * (1 - (1 - drag) ** i));
    assert.equal(p.life, still.life);
    assert.equal(p.walkAge, 43 + i);
    assert.deepEqual(debris.pos, p.pos);
    assert.deepEqual(debris.vel, p.vel);
    assert.equal(debris.life, p.life);
    assert.equal(debris.detritusEnergy, 15);
  }
});

test('the stencil interpolates between cell centers with independent fractional weights', t => {
  const f = water(t);
  const p = grain(f, 3.75 * f.scaleX, 7.25 * f.scaleY), still = grain(f, p.pos.x, p.pos.y);
  still.update(dt);
  f.Vx[f.IX(3, 7)] = .25;
  f.Vy[f.IX(4, 6)] = -.5;
  p.update(dt);
  close(p.vel.x - still.vel.x, drag * 6 * .25 * 9 / 16);
  close(p.vel.y - still.vel.y, -drag * 4.4 * .5 / 16);
});

test('water on the opposite corner contributes to the step that crosses both seams', t => {
  const f = water(t);
  const p = grain(f, 0, 0), still = grain(f, 0, 0);
  p.vel.x = p.vel.y = still.vel.x = still.vel.y = 0;
  still.update(dt);
  f.Vx[f.IX(95, 95)] = f.Vy[f.IX(95, 95)] = -.5;
  p.update(dt);
  close(p.vel.x - still.vel.x, -drag * 6 / 8);
  close(p.vel.y - still.vel.y, -drag * 4.4 / 8);
  close(p.pos.x, 600 + p.vel.x * 100 * dt);
  close(p.pos.y, 440 + p.vel.y * 100 * dt);
});

test('R107 keeps the original single-cell velocity, noise, wrapping and decay exactly', t => {
  const f = water(t, 1, 107), p = grain(f, 0, 0);
  f.Vx[0] = .125;
  f.Vy[0] = -.25;
  p.update(dt);
  assert.deepEqual([p.pos.x, p.pos.y, p.vel.x, p.vel.y, p.walkAge, p.life],
    [.20023401149470982, 439.78423260812804, .12014040689682588, -.12946043512318284, 44, .7994716704752762]);
});
