import { JAW_RULES, HELD_JAW_RULES, copyJawGenes } from './jawGenes.mjs';
import { RESERVOIR_RULES } from '../engine/reservoir.mjs';
import { TOUCH_RULES } from './touchResponse.mjs';
import { FANG_BIAS_RULES } from './fangControl.mjs';
import { MOTOR_GAIN_RULES, copyMotorGains } from './motorGains.mjs';
import { KIN_RULES } from './kinGene.mjs';
import { DYE_CHEMISTRY_RULES } from './dyeChemistry.mjs';
import { FILTER_RULES } from './filterGenes.mjs';
import { VENOM_RULES, VENOM_FIELDS, WEAPON_FIELDS } from './thornVenom.mjs';
import { CLASP_RULES, setClaspGenes } from './claspGenes.mjs';
import { RESPONSE_RULES, copyResponse } from './membraneResponse.mjs';
import { DEFENSE_RULES, FANG_POINT_FIELDS } from './fangDefense.mjs';
import { CHANGE_RULES } from './traceAdaptation.mjs';
import { RENEWAL_RULES, LOCAL_RENEWAL_RULES } from './renewal.mjs';
import config from '../config.js';
import {Vec2} from "../utils.js";
import {EyeTargetType, MovementType, NodeType} from "./constants.js";
import { LOCAL_COAT_RULES, SURFACE_RULES } from './surfaceGenes.mjs';
import { AFFINITY_RULES } from './dyeAffinity.mjs';
import { RING_RULES } from './shellRing.mjs';
import { CIRCULATION_RULES } from '../engine/circulation.mjs';
import { RECEPTOR_RULES, DIRECTIONAL_RULES } from './receptorGenes.mjs';
import { RECYCLING_RULES } from './recycling.mjs';
import { BEARING_RULES } from './pressureBearing.mjs';

// Fresh points and compatible restored body points reserve the same slots.
// Unrecognized archives retain their original keys and insertion order.
const originAfter = Symbol();
const reserved = [
    'activationIntervalGene', 'actuationCooldownByChannel', 'swimmerActuation',
    'branchDepth', 'policyOrigin', 'tissueEnergy', '__actuationEvaluatedThisTick',
    'eyeTransmission', 'eyeDyeIndex', 'linkCount', 'rigidLinkCount', 'impactLoad',
    // Only a newly grown point receives a proof, before eye or feeding
    // updates. Reserve it here so deep buds share the ordinary cell layouts.
    'materialProof',
];
const optional = new Set([
    ...reserved,
    'shell', 'shellHit', 'ring', 'localReserve', 'pigmentReady', 'eyeIrradiance', 'eyeScanX', 'eyeScanY', 'eyeAxisX', 'eyeAxisY',
    'reclaim', 'pressureX', 'pressureY', 'traceBaseline', 'fedLastTick', 'intakeLastTick', 'feedingContact', 'eyeSeedCoat',
    'renewedTicks', 'renewalStep', 'dyeLoad', 'dyeSignal', 'dyeX', 'dyeY', 'fouling', 'fangBend', 'jawCommand', ...FANG_POINT_FIELDS,
    // Early R154 archives placed these genes in the tail. Preserve that
    // order on import as well as the fixed prefix used by new points.
    ...WEAPON_FIELDS, ...VENOM_FIELDS, 'reactionArmor',
    // A late bud or a charged gland keeps the ordinary point layout.
    'deferredRole', 'dyeStock', 'dyeRepair', 'dyeBlend',
    // Keep optional contact slots in wire order. Omit unused slots.
    'embedded', 'nectar', 'footActuation',
]);

// Reserve one layout for advanced buds and cells with reduced power.
// The power sample remains transient and absent from the wire. Keep
// explicit extensions in unfamiliar headers when restoring a record.
const hiddenPower = { value: undefined, writable: true, configurable: true };

// Shell, wear and a local deficit can arise independently. Reserve their
// wire order before feeding and vision add role-specific keys.
function reserveSurface(point, rules = config.EVOLUTION_RULES) {
    if (rules >= SURFACE_RULES) {
        point.shell = undefined;
        point.shellHit = undefined;
        if (rules >= RING_RULES) point.ring = undefined;
        if (rules >= CIRCULATION_RULES) point.localReserve = undefined;
        if (rules >= RECEPTOR_RULES) {
            point.pigmentReady = undefined;
            point.eyeIrradiance = undefined;
            point.eyeScanX = undefined;
            point.eyeScanY = undefined;
            if (rules >= DIRECTIONAL_RULES) {
                point.eyeAxisX = undefined;
                point.eyeAxisY = undefined;
            }
        }
        if (rules >= RECYCLING_RULES) point.reclaim = undefined;
        if (rules >= BEARING_RULES) {
            point.pressureX = undefined;
            point.pressureY = undefined;
        }
        if (rules >= CHANGE_RULES) {
            point.traceBaseline = undefined;
            // Eyes and feeding cells would otherwise change shape on their
            // first update. pointFields omits unused slots from the save.
            point.fedLastTick = undefined;
            point.intakeLastTick = undefined;
            point.feedingContact = undefined;
            point.eyeSeedCoat = undefined;
        }
        if (rules >= RENEWAL_RULES) {
            point.renewedTicks = undefined;
            point.renewalStep = undefined;
        }
        if (rules >= DYE_CHEMISTRY_RULES) {
            point.dyeLoad = undefined;
            point.dyeSignal = undefined;
            point.dyeX = undefined;
            point.dyeY = undefined;
        }
        if (rules >= FILTER_RULES) point.fouling = undefined;
        if (rules >= DEFENSE_RULES) {
            if (rules >= JAW_RULES) point.fangBend = undefined;
            if (rules >= HELD_JAW_RULES) point.jawCommand = undefined;
            point.fangExtension = undefined;
            point.edgeWear = undefined;
            point.rootStrain = undefined;
            point.selfWound = undefined;
            point.toxinStock = undefined;
            point.toxinLoad = undefined;
        }
        if (rules >= VENOM_RULES) {
            if (point.fangAngle === undefined) {
                point.fangAngle = undefined;
                point.thorn = undefined;
                point.venom = undefined;
            }
            point.venomStock = undefined;
            point.venomLoad = undefined;
        }
        if (rules >= CLASP_RULES) {
            point.reactionArmor = undefined;
            point.deferredRole = undefined;
            if (rules >= RESERVOIR_RULES) {
                point.dyeStock = undefined;
                point.dyeRepair = undefined;
                point.dyeBlend = undefined;
                point.embedded = undefined;
                point.nectar = undefined;
            }
            if (!Object.hasOwn(point, 'localPower')) Object.defineProperty(point, 'localPower', hiddenPower);
        }
    }
}

// Only compact the optional tail when it can be represented in exactly
// the same order on disk. The origin may have been assigned after funding
// or even after a point has started moving.
function hasKnownOrder(fields, start) {
    if (fields[start - 1] !== 'senescenceScale') return false;
    for (let i = 0; i < start; i++) {
        if (fields[i] === 'fangAngle' && fields[i + 1] === 'thorn' && fields[i + 2] === 'venom') i += 2;
        else if (optional.has(fields[i])) return false;
    }
    let cursor = start;
    for (const key of optional) {
        if (fields[cursor] !== key) continue;
        cursor++;
        if ((key === 'tissueEnergy' || key === 'rigidLinkCount') && fields[cursor] === 'policyOrigin') cursor++;
    }
    return cursor === fields.length;
}

// The reader has already registered this point, so cycles and aliases
// can refer to it while its fields are being restored.
export function readPointFields(point, fields, read, rules) {
    const start = fields.indexOf('activationIntervalGene');
    if (start < 1 || !hasKnownOrder(fields, start)) {
        for (const key of fields) point[key] = read();
        return;
    }
    for (let i = 0; i < start; i++) point[fields[i]] = read();

    // An explicitly encoded undefined must remain an own property. A
    // reserved slot with the same value means absence, so keep that
    // unusual record sparse instead. At most one value per optional key.
    const tail = new Array(fields.length - start);
    for (let i = 0; i < tail.length; i++) tail[i] = read();
    if (!tail.includes(undefined)) {
        point[originAfter] = null;
        for (const key of reserved) point[key] = undefined;
        // A headerless embryo can wake while a different basin is bound.
        // Reserve the whole optional tail in that case. Unused slots are
        // absent on the wire, including when the embryo predates pigment.
        reserveSurface(point, rules ?? (point.fangReach !== undefined ? HELD_JAW_RULES : point.adhesion === undefined ? VENOM_RULES : RESERVOIR_RULES));
    }
    for (let i = 0; i < tail.length; i++) {
        const key = fields[start + i];
        if (key === 'policyOrigin') assignOrigin(point, tail[i]);
        else point[key] = tail[i];
    }
}

export function assignOrigin(point, value) {
    if (point[originAfter] === null && point.policyOrigin === undefined) {
        if (point.rigidLinkCount !== undefined) point[originAfter] = 'rigidLinkCount';
        else if (point.tissueEnergy !== undefined) point[originAfter] = 'tissueEnergy';
    }
    point.policyOrigin = value;
}

// Preserve the original wire order for points first named on admission
// (after construction) or during later development (after integration).
export function pointFields(point) {
    const fields = Object.keys(point);
    const after = point[originAfter];
    if (after === undefined) return fields;
    let used = 0;
    for (let i = 0; i < fields.length; i++) {
        const key = fields[i];
        if (after && key === 'policyOrigin') continue;
        if (point[key] === undefined && optional.has(key)) continue;
        fields[used++] = key;
        if (key === after) fields[used++] = 'policyOrigin';
    }
    fields.length = used;
    return fields;
}

// --- MassPoint Class (Soft Body with Verlet Integration) ---
export class MassPoint {
    // The reader supplies every field. Skip defaults and random draws.
    static #restore = Symbol();
    static forRestore() {
        return new MassPoint(MassPoint.#restore);
    }

    constructor(x, y, mass = 0.5, radius = 5, color = 'rgba(0,150,255,0.8)') {
        if (x === MassPoint.#restore) return;
        this.pos = new Vec2(x, y);
        this.prevPos = new Vec2(x, y);
        this.force = new Vec2(); // Initialized as a Vec2 object
        this.mass = mass;
        this.invMass = this.mass !== 0 ? 1 / this.mass : 0;
        this.radius = radius;
        this.color = color;
        this.nodeType = NodeType.EATER; // Default to a base type, will be set in createShape
        this.movementType = MovementType.NEUTRAL; // Default movement type
        this.dyeColor = [0, 0, 0]; // Still needed for Emitter type
        this.neuronData = null;
        this.currentExertionLevel = 0; // New: For dynamic energy costs
        this.predatorRadiusGene = Number(config.PREDATOR_RADIUS_GENE_MIN) || 0.2;
        // These genes exist before activation, even in a non-weapon bud.
        // Keep them in the fixed prefix so sparse and fully reserved
        // cells grow their optional state in the same order.
        if (config.EVOLUTION_RULES >= VENOM_RULES) {
            this.fangAngle = 0;
            this.thorn = false;
            this.venom = 0;
        }
        if (config.EVOLUTION_RULES >= CLASP_RULES) setClaspGenes(this);
        if (config.EVOLUTION_RULES >= RESPONSE_RULES) copyResponse(this);
        if (config.EVOLUTION_RULES >= LOCAL_RENEWAL_RULES) this.renewalBias = 0;
        if (config.EVOLUTION_RULES >= TOUCH_RULES) this.touchBias = 0;
        if (config.EVOLUTION_RULES >= LOCAL_COAT_RULES) this.coatTarget = 0;
        if (config.EVOLUTION_RULES >= AFFINITY_RULES) this.dyeAffinity = 0;
        if (config.EVOLUTION_RULES >= FANG_BIAS_RULES) this.fangBias = 0;
        if (config.EVOLUTION_RULES >= MOTOR_GAIN_RULES) copyMotorGains(this);
        if (config.EVOLUTION_RULES >= KIN_RULES) this.spareKin = false;
        if (config.EVOLUTION_RULES >= JAW_RULES) copyJawGenes(this);
        this.reefGripOnly = Boolean(config.SENSORY_CONTROL);
        this.reefContact = null;
        this.isGrabbing = false; // New: For NN-controlled grabbing state
        this.isDesignatedEye = false; // New: To identify the creature's primary eye point
        this.canBeGrabber = false; // New: Gene, false by default
        this.eyeTargetType = EyeTargetType.PARTICLE; // New: What this eye targets
        this.seesTarget = false;       // Renamed from seesParticle
        this.nearestTargetMagnitude = 0; // Renamed from nearestParticleMagnitude
        this.nearestTargetDirection = 0; // Renamed from nearestParticleDirection
        this.maxEffectiveJetVelocity = 0; // New: For JET type
        this.sensedFluidVelocity = new Vec2(); // For JET and SWIMMER
        this.jetData = {currentMagnitude: 0, currentAngle: 0}; // For JET type

        // Per-node aging (new): nodes can die of old age independently.
        this.ageTicks = 0;
        const minNodeAge = Math.max(10, Math.floor(Number(config.NODE_MAX_AGE_TICKS_MIN) || 2000));
        const maxNodeAge = Math.max(minNodeAge, Math.floor(Number(config.NODE_MAX_AGE_TICKS_MAX) || minNodeAge));
        this.maxAgeTicks = minNodeAge + Math.floor(Math.random() * Math.max(1, (maxNodeAge - minNodeAge + 1)));
        this.senescenceScale = 1;
        // Declare the frequently updated optional fields on the instance.
        // Keep the reserved order used for compatible restored points.
        this[originAfter] = null;
        this.activationIntervalGene = undefined;
        this.actuationCooldownByChannel = undefined;
        this.swimmerActuation = undefined;
        this.branchDepth = undefined;
        this.policyOrigin = undefined;
        this.tissueEnergy = undefined;
        this.__actuationEvaluatedThisTick = undefined;
        this.eyeTransmission = undefined;
        this.eyeDyeIndex = undefined;
        this.linkCount = undefined;
        this.rigidLinkCount = undefined;
        this.impactLoad = undefined;
        this.materialProof = undefined;
        reserveSurface(this);
    }

    applyForce(f) {
        this.force.addInPlace(f);
    } // Use addInPlace

    get isFixed() { // Getter for convenience, based on movementType OR if grabbing
        return this.movementType === MovementType.FIXED || (!this.reefGripOnly && this.isGrabbing);
    }

    update(dt) {
        if (this.isFixed || this.invMass === 0) { // isFixed getter now includes isGrabbing
            this.force.x = this.force.y = 0;
            return;
        }

        const ax = this.force.x * this.invMass;
        const ay = this.force.y * this.invMass;

        const tempX = this.pos.x;
        const tempY = this.pos.y;

        this.pos.x = 2 * this.pos.x - this.prevPos.x + ax * dt * dt;
        this.pos.y = 2 * this.pos.y - this.prevPos.y + ay * dt * dt;

        this.prevPos.x = tempX;
        this.prevPos.y = tempY;

        this.force.x = this.force.y = 0;
    }

    draw(ctx) {
        // Draw interaction radii first (underneath the point)
        const exertion = this.currentExertionLevel || 0; // Default to 0 if undefined

        if (this.nodeType === NodeType.EATER) {
            const effectiveEatingRadiusMultiplier = config.EATING_RADIUS_MULTIPLIER_BASE + (config.EATING_RADIUS_MULTIPLIER_MAX_BONUS * exertion);
            ctx.beginPath();
            ctx.arc(this.pos.x, this.pos.y, this.radius * effectiveEatingRadiusMultiplier, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(255, 165, 0, ${0.15 + exertion * 0.2})`; // Increased base opacity
            ctx.fill();
        }
        if (this.nodeType === NodeType.PREDATOR) {
            const minGene = Math.max(0.05, Number(config.PREDATOR_RADIUS_GENE_MIN) || 0.2);
            const maxGene = Math.max(minGene, Number(config.PREDATOR_RADIUS_GENE_MAX) || minGene);
            const rawGene = Number(this.predatorRadiusGene);
            const gene = Number.isFinite(rawGene) ? Math.max(minGene, Math.min(maxGene, rawGene)) : minGene;
            const predationRadius = this.radius * gene * Math.max(0, Math.min(1, exertion));
            ctx.beginPath();
            ctx.arc(this.pos.x, this.pos.y, predationRadius, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(255, 50, 50, ${0.15 + exertion * 0.2})`; // Increased base opacity
            ctx.fill();
        }
        if (this.nodeType === NodeType.ATTRACTOR) {
            const effectiveAttractionRadiusMultiplier = config.ATTRACTION_RADIUS_MULTIPLIER_BASE + (config.ATTRACTION_RADIUS_MULTIPLIER_MAX_BONUS * exertion);
            ctx.beginPath();
            ctx.arc(this.pos.x, this.pos.y, this.radius * effectiveAttractionRadiusMultiplier, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(255, 105, 180, ${0.1 + exertion * 0.2})`;
            ctx.fill();
        }
        if (this.nodeType === NodeType.REPULSOR) {
            const effectiveRepulsionRadiusMultiplier = config.REPULSION_RADIUS_MULTIPLIER_BASE + (config.REPULSION_RADIUS_MULTIPLIER_MAX_BONUS * exertion);
            ctx.beginPath();
            ctx.arc(this.pos.x, this.pos.y, this.radius * effectiveRepulsionRadiusMultiplier, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(128, 0, 128, ${0.1 + exertion * 0.2})`;
            ctx.fill();
        }


        ctx.beginPath();
        ctx.arc(this.pos.x, this.pos.y, this.radius, 0, Math.PI * 2);
        let mainColor = this.isFixed ? 'rgba(255,0,0,0.9)' : this.color;
        if (this.nodeType === NodeType.NEURON) {
            mainColor = 'rgba(200, 100, 255, 0.9)';
        } else if (this.nodeType === NodeType.PREDATOR) {
            mainColor = 'rgba(255, 50, 50, 0.9)';
        } else if (this.nodeType === NodeType.SWIMMER) {
            mainColor = 'rgba(0,200,255,0.9)'; // Bright blue for Swimmer
        } else if (this.nodeType === NodeType.PHOTOSYNTHETIC) {
            mainColor = 'rgba(60, 179, 113, 0.9)'; // MediumSeaGreen for photosynthesis
        } else if (this.nodeType === NodeType.EMITTER) {
            mainColor = 'rgba(0,255,100,0.9)';
        } else if (this.nodeType === NodeType.EATER) {
            mainColor = 'rgba(255,165,0,0.9)';
        } else if (this.nodeType === NodeType.EYE) { // New Eye color
            mainColor = 'rgba(180, 180, 250, 0.9)'; // Light purple/blue for Eye
        } else if (this.nodeType === NodeType.JET) { // New Jet color
            mainColor = 'rgba(255, 255, 100, 0.9)'; // Yellow for Jet
        } else if (this.nodeType === NodeType.ATTRACTOR) {
            mainColor = 'rgba(255, 105, 180, 0.9)'; // Hot Pink for Attractor
        } else if (this.nodeType === NodeType.REPULSOR) {
            mainColor = 'rgba(128, 0, 128, 0.9)';   // Purple for Repulsor
        }
        ctx.fillStyle = mainColor;
        ctx.fill();

        // Glow effect using shadow
        ctx.save(); // Save context state before applying shadow
        ctx.shadowColor = mainColor;
        ctx.shadowBlur = 7;
        ctx.fill(); // Re-fill to apply shadow as a glow
        ctx.restore(); // Restore context state to remove shadow for subsequent drawings


        if (this.nodeType === NodeType.NEURON) {
            ctx.beginPath(); // Inner dot for neuron
            ctx.arc(this.pos.x, this.pos.y, this.radius * 0.5, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(250, 200, 255, 0.9)';
            ctx.fill();
        }
        // ctx.closePath(); // Already closed by fill()
    }
}
