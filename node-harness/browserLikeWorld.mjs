import config from '../js/config.js';
import { SoftBody } from '../js/classes/SoftBody.js';
import { Particle } from '../js/classes/Particle.js';
import { stepWorld } from '../js/engine/stepWorld.mjs';
import { runBrowserStepAdapter } from '../js/engine/browserStepAdapter.mjs';
import { RealWorld } from './realWorld.mjs';

// Keep browser physics and ecology enabled, with no pointer interaction during replays.
export const browserStepBehavior = Object.freeze({
  allowReproduction: true,
  maintainCreatureFloor: true,
  maintainParticleFloor: true,
  applyEmitters: true,
  applySelectedPointPush: false,
  creatureSpawnMargin: 50
});

const noop = () => {};

/** Exercise the browser adapter in Node. Only the DOM callbacks are omitted. */
export class BrowserLikeWorld extends RealWorld {
  constructor(scenario, seed) {
    super({ ...scenario, stepBehavior: browserStepBehavior }, seed);
    this.viewport = {};
    this.canvas = { clientWidth: 1280, clientHeight: 720 };
  }

  step(dt) {
    this._activateRuntime();
    this.tick += 1;
    this.time += dt;
    this._applyEvents();

    const result = runBrowserStepAdapter({
      worldState: this.worldState, dt, config, stepWorld,
      stepOptions: {
        ...browserStepBehavior, configViews: this.configViews, config, rng: this.rand,
        SoftBodyClass: SoftBody, ParticleClass: Particle
      },
      viewport: this.viewport, canvas: this.canvas,
      updateInfoPanel: noop, updateInstabilityIndicator: noop, updatePopulationCount: noop
    });
    this._syncAliasesFromWorldState();
    return result;
  }
}
