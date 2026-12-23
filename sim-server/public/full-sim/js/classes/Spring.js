import { axialScale } from '../engine/linkTissue.mjs';
import config from '../config.js';
import {Vec2} from "../utils.js";

// MassPoint.applyForce consumes the vector synchronously. The scratch value
// belongs to this solver, so each stored spring needs only its physical state.
const force = new Vec2();

// A spring added by a growing bud historically recorded contractility
// before its two activation fields. Match the ordinary spring layout in
// memory, retaining that earlier wire order only for the affected edges.
const budOrder = new WeakSet();
export function assignBudMuscle(edge, capacity) {
    edge.activationIntervalGene = undefined;
    edge.actuationCooldownByChannel = undefined;
    edge.contractility = capacity;
    budOrder.add(edge);
}

export function springFields(edge) {
    const fields = Object.keys(edge);
    if (fields[8] === 'contractility' && fields[6] === 'activationIntervalGene' &&
        fields[7] === 'actuationCooldownByChannel' && budOrder.has(edge)) {
        fields[6] = 'contractility';
        fields[7] = 'activationIntervalGene';
        fields[8] = 'actuationCooldownByChannel';
    }
    return fields;
}

export class Spring {
    // The reader supplies every field. Skip defaults and random draws.
    static #restore = Symbol();
    static forRestore() {
        return new Spring(Spring.#restore);
    }

    constructor(p1, p2, stiffness, dampingFactor, restLength = null, isRigid = false) {
        if (p1 === Spring.#restore) return;
        this.p1 = p1;
        this.p2 = p2;
        this.isRigid = isRigid;
        if (this.isRigid) {
            this.stiffness = config.RIGID_SPRING_STIFFNESS;
            this.dampingFactor = config.RIGID_SPRING_DAMPING;
        } else {
            this.stiffness = stiffness;
            this.dampingFactor = dampingFactor;
        }
        this.restLength = restLength === null ? p1.pos.sub(p2.pos).mag() : restLength;
    }
    applyForce(steps = 1, first = true) {
        const { p1, p2 } = this;
        const dx = p1.pos.x - p2.pos.x;
        const dy = p1.pos.y - p2.pos.y;
        const length = Math.sqrt(dx * dx + dy * dy);
        const active = config.CONTRACTILE_SPRINGS && !this.isRigid && this.muscleTension > 0;
        if (active && first) this.lengthAtActivation = length;
        if (length === 0) return;

        const nx = dx / length;
        const ny = dy / length;
        const vx = (p1.pos.x - p1.prevPos.x) - (p2.pos.x - p2.prevPos.x);
        const vy = (p1.pos.y - p1.prevPos.y) - (p2.pos.y - p2.prevPos.y);
        let tension = -this.stiffness * axialScale(this) * (length - this.restLength);
        if (active) tension -= this.muscleTension;
        // A damaged joint has less tensile stiffness and pulls less
        // strongly when contracted. Its compressed surfaces still meet.
        if (this.fray > 0 && tension < 0) tension *= 1 - .65*this.fray;
        const damping = -this.dampingFactor * (vx * nx + vy * ny) * steps;

        // Keep the two products separate to preserve the original rounding.
        force.x = nx * tension + nx * damping;
        force.y = ny * tension + ny * damping;
        p1.applyForce(force);
        p2.applyForce(force.mulInPlace(-1));
    }
    draw(ctx) {
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(this.p1.pos.x, this.p1.pos.y);
        ctx.lineTo(this.p2.pos.x, this.p2.pos.y);
        ctx.strokeStyle = this.isRigid ? 'rgba(255, 255, 0, 0.9)' : 'rgba(150,150,150,0.6)'; // Bright yellow for rigid springs
        ctx.lineWidth = this.isRigid ? 3 : 2; // Thicker line for rigid springs
        ctx.stroke();
    }
}
