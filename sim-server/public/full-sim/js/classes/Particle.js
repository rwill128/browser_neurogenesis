import { CURRENT_DRIFT_RULES, currentAt } from '../engine/currentAt.mjs';
import { OFFSHORE_RULES, passageShare } from '../engine/deepPassage.mjs';
import { groundAt } from '../engine/land.mjs';
import { PERIODIC_RULES, wrap } from '../engine/topology.mjs';
import { philox4x32 } from '../engine/counterRandom.mjs';
import { saveOffer } from './appetite.mjs';
import { APPETITE_RULES } from './motionGene.mjs';
import { looseStock } from './plankton.mjs';
import config from '../config.js';
import {Vec2} from "../utils.js";

// One local random block supplies two kicks and a decay draw. Allocate no
// callbacks or arrays per step. The scratch words never escape the update.
const current = { x: 0, y: 0 };
const randomWords = new Uint32Array(4);
const WORD = 4294967296;

export const MAX_PARTICLE_RADIUS = 2;

// Sample the water at the start of this step. A partial bite changes the
// amount of food, never its spoilage rate. Scraps keep their own clock.
export function spoilageScale(p, rules) {
    const field = p.fluidField;
    if (!(rules >= OFFSHORE_RULES) || !field?.depthField || !(p.planktonEnergy > 0) ||
        !Number.isFinite(p.planktonEnergy) || p.detritusEnergy !== undefined || p.isEaten || !(p.life > 0)) return 1;
    const { x, y } = p.pos;
    const i = field.IX(Math.floor(x / field.scaleX), Math.floor(y / field.scaleY));
    const share = passageShare(field.depthField[i] ?? 0);
    if (!share || (field.land && groundAt(field, x, y) >= .5)) return 1;
    return 1 - .7 * share;
}

// Wash a grain onto the waterline without carrying it inland. Debris and
// food on a dry island keep their stock and normal decay, but
// lose the random walk as well as the current. Sample long displacements
// in the unwrapped chart so a fast jet cannot skip a whole strip of land.
function shoreStep(field, pos, vel, step) {
    const wet = Math.max(0, 1 - 2 * groundAt(field, pos.x, pos.y));
    if (!wet) {
        vel.x = vel.y = 0;
        return 0;
    }
    vel.x *= wet;
    vel.y *= wet;
    const dx = vel.x * step, dy = vel.y * step;
    // A full-speed 60 Hz current moves at most 2.4 grid cells. Bound
    // the sweep even if a loaded particle has an extreme initial kick.
    const taps = Math.min(16, Math.max(1, Math.ceil(Math.max(Math.abs(dx) / field.scaleX, Math.abs(dy) / field.scaleY))));
    for (let k = 1; k <= taps; k++) {
        let hi = k / taps;
        if (groundAt(field, pos.x + hi * dx, pos.y + hi * dy) < .5) continue;
        let lo = (k - 1) / taps;
        for (let i = 0; i < 8; i++) {
            const mid = (lo + hi) / 2;
            if (groundAt(field, pos.x + mid * dx, pos.y + mid * dy) < .5) lo = mid;
            else hi = mid;
        }
        return step * lo;
    }
    return step;
}

// Remove material in proportion to the absorbed share of what this
// consumer could extract. Never credit more than the carried stock.
// Legacy plankton retain their consumer-dependent yield without a cap.
export function takeFood(particle, yieldPerWhole, reserve, capacity, activity = 1) {
    if (particle.isEaten || !(particle.life > 0)) return 0;
    const fraction = particle.foodFraction ?? 1;
    const available = Math.min(yieldPerWhole * fraction, looseStock(particle) ?? Infinity);
    // Inhibition limits throughput, not the value of the meal. Half activity
    // processes at most half a whole grain per contact, leaving the rest
    // for another mouth. The same mouth can finish that half next tick.
    let taken = Math.min(available, capacity - reserve);
    if (activity < fraction) taken = Math.min(taken, available * (activity / fraction));
    if (!(taken > 0 && reserve + taken > reserve)) return 0;
    if (taken < available) {
        const left = (available - taken) / available;
        if (left === 1) return 0;
        // A full bite only flags the particle. A partial bite is the
        // only operation that overwrites the opening amount.
        if (config.EVOLUTION_RULES >= APPETITE_RULES)
            saveOffer(particle, particle.walkAge, looseStock(particle));
        particle.foodFraction = fraction * left;
        if (particle.detritusEnergy !== undefined) particle.detritusEnergy *= left;
        particle.radius *= Math.sqrt(left);
        particle.size = particle.radius;
    } else {
        particle.isEaten = true;
        particle.life = 0;
    }
    return taken;
}

// --- Particle Class (for fluid visualization) ---
export class Particle {
    // The reader supplies every field. Skip defaults and random draws.
    static #restore = Symbol();
    static forRestore() {
        return new Particle(Particle.#restore);
    }

    constructor(x, y, fluidFieldRef) {
        if (x === Particle.#restore) return;
        this.pos = config.EVOLUTION_RULES >= PERIODIC_RULES
            ? new Vec2(wrap(x, config.WORLD_WIDTH), wrap(y, config.WORLD_HEIGHT)) : new Vec2(x, y);
        const u = Math.random(), v = Math.random();
        this.vel = new Vec2(u * 0.2 - 0.1, v * 0.2 - 0.1);
        if (config.EVOLUTION_RULES >= 36) {
            // Reuse the two birth draws, including for detritus whose
            // launch velocity is later replaced by the tissue velocity.
            this.walkKey = Math.floor(u * 0x200000) * WORD + Math.floor(v * WORD);
            this.walkAge = 0;
        }
        this.fluidField = fluidFieldRef;
        this.life = 1.0;
        this.lifeDecay = config.PARTICLE_BASE_LIFE_DECAY + Math.random() * config.PARTICLE_LIFE_DECAY_RANDOM_FACTOR;
        this.size = Math.random() * (MAX_PARTICLE_RADIUS - 0.5) + 0.5;
        // Boundary tests use the same radius as the visible particle.
        this.radius = this.size;
        this.isEaten = false;
    }

    update(dt, spoilage = spoilageScale(this, config.EVOLUTION_RULES)) {
        if (this.isEaten) {
             // Particle is fading out after being eaten
             this.life -= 0.2 * dt * 60; // Faster fade for eaten particles
             if (this.life <= 0) {
                 // To be removed in updatePhysics
             }
            return;
        }

        if (!this.fluidField) return;
        const field = this.fluidField;
        let fluidVelX, fluidVelY;
        if (config.EVOLUTION_RULES >= CURRENT_DRIFT_RULES && field.referenceSize > 0) {
            // Both food and floating embryos sample the same water velocity.
            // Particles retain their own drag, launch impulse and random walk.
            currentAt(field, this.pos, this.radius, current);
            fluidVelX = current.x;
            fluidVelY = current.y;
        } else {
            const idx = field.IX(Math.floor(this.pos.x / field.scaleX), Math.floor(this.pos.y / field.scaleY));
            fluidVelX = field.Vx[idx];
            fluidVelY = field.Vy[idx];
        }
        this.vel.x = this.vel.x * (1.0 - config.PARTICLE_FLUID_INFLUENCE) + fluidVelX * config.PARTICLE_FLUID_INFLUENCE;
        this.vel.y = this.vel.y * (1.0 - config.PARTICLE_FLUID_INFLUENCE) + fluidVelY * config.PARTICLE_FLUID_INFLUENCE;
        const local = this.walkKey !== undefined;
        let decay;
        if (local) {
            const age = this.walkAge++;
            philox4x32(age | 0, (age / WORD) | 0, 0, 0x57414c4b,
                this.walkKey | 0, (this.walkKey / WORD) | 0, randomWords);
            this.vel.x += (randomWords[0] / WORD - 0.5) * 0.05;
            this.vel.y += (randomWords[1] / WORD - 0.5) * 0.05;
            decay = randomWords[2] / WORD;
        } else {
            this.vel.x += (Math.random() - 0.5) * 0.05;
            this.vel.y += (Math.random() - 0.5) * 0.05;
        }

        // Preserve the previous position for any observer holding it while
        // avoiding a second, temporary Vec2 for every displacement.
        const step = field.land ? shoreStep(field, this.pos, this.vel, dt * 100) : dt * 100;
        this.pos = new Vec2(this.pos.x + this.vel.x * step, this.pos.y + this.vel.y * step);

        if (config.IS_WORLD_WRAPPING && config.EVOLUTION_RULES >= PERIODIC_RULES) {
            this.pos.x = wrap(this.pos.x, config.WORLD_WIDTH);
            this.pos.y = wrap(this.pos.y, config.WORLD_HEIGHT);
        } else if (config.IS_WORLD_WRAPPING) {
            if (this.pos.x < 0) this.pos.x += config.WORLD_WIDTH;
            if (this.pos.x > config.WORLD_WIDTH) this.pos.x -= config.WORLD_WIDTH;
            if (this.pos.y < 0) this.pos.y += config.WORLD_HEIGHT;
            if (this.pos.y > config.WORLD_HEIGHT) this.pos.y -= config.WORLD_HEIGHT;
        } else {
            if (this.pos.x - this.radius < 0) {
                this.pos.x = this.radius;
                this.vel.x = 0;
            } else if (this.pos.x + this.radius > config.WORLD_WIDTH) {
                this.pos.x = config.WORLD_WIDTH - this.radius;
                this.vel.x = 0;
            }
            if (this.pos.y - this.radius < 0) {
                this.pos.y = this.radius;
                this.vel.y = 0;
            } else if (this.pos.y + this.radius > config.WORLD_HEIGHT) {
                this.pos.y = config.WORLD_HEIGHT - this.radius;
                this.vel.y = 0;
            }
        }

        if (!config.IS_PARTICLE_LIFE_INFINITE) {
            this.life -= (config.PARTICLE_BASE_LIFE_DECAY + (local ? decay : Math.random()) * config.PARTICLE_LIFE_DECAY_RANDOM_FACTOR) * dt * 60 * spoilage;
            if (this.life <=0) {
               // To be removed in updatePhysics
            }
        } else {
            this.life = 1.0;
        }
    }

    // respawn() removed as particles are now emitted and removed

    draw(ctx) {
        const alpha = config.IS_PARTICLE_LIFE_INFINITE ? 0.7 : Math.max(0, this.life * 0.7);
        if (alpha <= 0.01 && !config.IS_PARTICLE_LIFE_INFINITE) return;
        ctx.fillStyle = `rgba(220, 220, 250, ${alpha})`;
        ctx.beginPath();
        ctx.arc(this.pos.x, this.pos.y, this.size, 0, Math.PI * 2);
        ctx.fill();
    }
}
