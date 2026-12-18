import { recurrentInputKernel, accumulateInputs } from './recurrentInput.mjs';
import { advanceLocal, localWidth, projectLocal, reverseLocal } from './localMemory.mjs';
import { REMAPPED } from './remodelMemory.mjs';
import {NodeType, RLRewardStrategy} from "./constants.js";
import config from '../config.js';
import { bindMuscles } from './muscles.mjs';
import { EFFECTOR_ROLES, initializeAdaptivePolicy } from './neuralInheritance.mjs';
import { ORGAN_INPUTS, ORGAN_LABELS, bodyHeading, sampleBodySenses } from './organSenses.mjs';
import {
    addVectors,
    initializeMatrix,
    initializeVector,
    logPdfGaussian,
    multiplyMatrixVector,
    sampleGaussian, sigmoid
} from "../utils.js";

// A leaky tanh state keeps a bounded memory of recent sensory input.
const UPDATE = 0.35;
let gradScratch = new Float64Array(0);
let returnScratch = new Float64Array(0);
const hasOrganSenses = () => config.TRANSMIT_LEARNING && config.SENSORY_CONTROL;
const isPolicyRow = row => Array.isArray(row) || row instanceof Float64Array;

function dot(row, vector) {
    let sum = 0;
    for (let i = 0; i < row.length; i++) sum += row[i] * vector[i];
    return sum;
}

function updateRow(row, gradient, offset, step) {
    for (let i = 0; i < row.length; i++) row[i] += step * gradient[offset + i];
}

// Inspector labels vary only by role and point index. Share the text, never
// the sampled values or the mutable action objects kept by a training window.
const actuators = EFFECTOR_ROLES.map(role => {
    const grab = role === 'GRABBER_TOGGLE';
    const type = NodeType[role];
    const name = grab ? 'Grabber' : role[0] + role.slice(1).toLowerCase();
    const fields = grab ? ['Toggle'] : type === NodeType.EMITTER ? ['Red', 'Green', 'Blue', 'Exertion'] :
        type === NodeType.SWIMMER || type === NodeType.JET ? ['Magnitude', 'Direction'] : ['Exertion'];
    return { grab, type, width: 'NEURAL_OUTPUTS_PER_' + role, labels: [],
        makeLabels: i => fields.map(field => name + ' @P' + i + ' ' + field) };
});

function sampleAction(nd, outputIndex, label) {
    const mean = nd.rawOutputs[outputIndex];
    const raw = nd.rawOutputs[outputIndex + 1];
    const adaptive = config.TRANSMIT_LEARNING;
    const logScale = adaptive ? Math.max(-3, Math.min(1, raw)) : raw;
    const stdDev = Math.exp(logScale) + 1e-6;
    const sampledAction = sampleGaussian(mean, stdDev);
    const logProb = logPdfGaussian(sampledAction, mean, stdDev);
    nd.currentFrameActionDetails.push(adaptive
        ? { mean, stdDev, sampledAction, logProb, outputIndex, scaleClamped: logScale !== raw, label }
        : { mean, stdDev, sampledAction, logProb, label });
    return sampledAction;
}

export class Brain {
    constructor(softBody, parentPolicy = null) {
        this.softBody = softBody;
        this.brainNode = null;
        this.initialize(parentPolicy);
    }

    initialize(parentPolicy = null) {
        const previous = this.brainNode;
        this.brainNode = this._findOrCreateBrainNode();
        if (config.CONTRACTILE_SPRINGS) bindMuscles(this.softBody, previous !== this.brainNode);

        if (this.brainNode && this.brainNode.neuronData && this.brainNode.neuronData.isBrain) {
            this._calculateBrainVectorSizes();
            const topologyChanged = this._initializeBrainWeightsAndBiases(parentPolicy);
            this._initializeBrainRLComponents();

            if (topologyChanged === REMAPPED) {
                this.softBody.rlBufferRemapsDueToTopology = (this.softBody.rlBufferRemapsDueToTopology || 0) + 1;
                this.softBody.nnTopologyVersion = (this.softBody.nnTopologyVersion || 0) + 1;
            } else if (topologyChanged) {
                this._resetExperienceForTopologyChange();
            }
        }
    }

    _findOrCreateBrainNode() {
        let brainNode = null;
        // First, try to find an already designated brain
        for (const point of this.softBody.massPoints) {
            if (point.neuronData && point.neuronData.isBrain) {
                brainNode = point;
                break;
            }
        }

        // If no brain was pre-designated, find the first NEURON type node
        if (!brainNode) {
            for (const point of this.softBody.massPoints) {
                if (point.nodeType === NodeType.NEURON) {
                    if (!point.neuronData) { // Ensure neuronData exists
                        point.neuronData = {
                            hiddenLayerSize: config.DEFAULT_HIDDEN_LAYER_SIZE_MIN + Math.floor(Math.random() * (config.DEFAULT_HIDDEN_LAYER_SIZE_MAX - config.DEFAULT_HIDDEN_LAYER_SIZE_MIN + 1))
                        };
                    }
                    point.neuronData.isBrain = true;
                    brainNode = point;
                    // Ensure other neurons are not brains
                    this.softBody.massPoints.forEach(otherP => {
                        if (otherP !== point && otherP.nodeType === NodeType.NEURON && otherP.neuronData) {
                            otherP.neuronData.isBrain = false;
                        }
                    });
                    break;
                }
            }
        }
        return brainNode;
    }

    _calculateBrainVectorSizes() {
        const nd = this.brainNode.neuronData;
        const softBody = this.softBody;

        const numEmitterPoints = softBody.numEmitterNodes;
        const numSwimmerPoints = softBody.numSwimmerNodes;
        const numEaterPoints = softBody.numEaterNodes;
        const numPredatorPoints = softBody.numPredatorNodes;
        const numEyeNodes = softBody.numEyeNodes;
        const numJetNodes = softBody.numJetNodes;
        const numPotentialGrabberPoints = softBody.numPotentialGrabberNodes;
        const numAttractorPoints = softBody.numAttractorNodes;
        const numRepulsorPoints = softBody.numRepulsorNodes;

        nd.inputVectorSize = config.NEURAL_INPUT_SIZE_BASE +
                             (hasOrganSenses() ? softBody.massPoints.length * ORGAN_INPUTS : 0) +
                             (numEyeNodes * config.NEURAL_INPUTS_PER_EYE) +
                             (numSwimmerPoints * config.NEURAL_INPUTS_PER_FLUID_SENSOR) +
                             (numJetNodes * config.NEURAL_INPUTS_PER_FLUID_SENSOR) +
                             (softBody.springs.length * config.NEURAL_INPUTS_PER_SPRING_SENSOR);

        nd.outputVectorSize = (numEmitterPoints * config.NEURAL_OUTPUTS_PER_EMITTER) +
                              (numSwimmerPoints * config.NEURAL_OUTPUTS_PER_SWIMMER) +
                              (numEaterPoints * config.NEURAL_OUTPUTS_PER_EATER) +
                              (numPredatorPoints * config.NEURAL_OUTPUTS_PER_PREDATOR) +
                              (numJetNodes * config.NEURAL_OUTPUTS_PER_JET) +
                              (numPotentialGrabberPoints * config.NEURAL_OUTPUTS_PER_GRABBER_TOGGLE) +
                              (numAttractorPoints * config.NEURAL_OUTPUTS_PER_ATTRACTOR) +
                              (numRepulsorPoints * config.NEURAL_OUTPUTS_PER_REPULSOR);
        if (config.CONTRACTILE_SPRINGS && softBody.muscles) nd.outputVectorSize += 2 * softBody.muscles.length;
    }

    /**
     * Resize NN tensors while preserving overlapping learned parameters.
     *
     * Existing rows/cols keep their values; only newly introduced slices are
     * random-initialized. This supports topology growth without wiping policy.
     *
     * Return REMAPPED for preserved experience, true for a required reset.
     */
    _initializeBrainWeightsAndBiases(parentPolicy) {
        const nd = this.brainNode.neuronData;
        if (typeof nd.hiddenLayerSize !== 'number' || nd.hiddenLayerSize < config.DEFAULT_HIDDEN_LAYER_SIZE_MIN || nd.hiddenLayerSize > config.DEFAULT_HIDDEN_LAYER_SIZE_MAX) {
            nd.hiddenLayerSize = config.DEFAULT_HIDDEN_LAYER_SIZE_MIN + Math.floor(Math.random() * (config.DEFAULT_HIDDEN_LAYER_SIZE_MAX - config.DEFAULT_HIDDEN_LAYER_SIZE_MIN + 1));
        }

        if (config.TRANSMIT_LEARNING) {
            return initializeAdaptivePolicy(this.softBody, nd, parentPolicy);
        }

        const prevHidden = Array.isArray(nd.weightsIH) ? nd.weightsIH.length : 0;
        const prevInput = isPolicyRow(nd.weightsIH?.[0]) ? nd.weightsIH[0].length : 0;
        const prevOutput = Array.isArray(nd.weightsHO) ? nd.weightsHO.length : 0;

        nd.weightsIH = this._resizeMatrixPreserve(nd.weightsIH, nd.hiddenLayerSize, nd.inputVectorSize);
        nd.biasesH = this._resizeVectorPreserve(nd.biasesH, nd.hiddenLayerSize);

        nd.weightsHO = this._resizeMatrixPreserve(nd.weightsHO, nd.outputVectorSize, nd.hiddenLayerSize);
        nd.biasesO = this._resizeVectorPreserve(nd.biasesO, nd.outputVectorSize);

        // Treat initial creation (all prev=0) as non-change for buffer-reset purposes.
        if (prevHidden === 0 && prevInput === 0 && prevOutput === 0) {
            return false;
        }

        return (
            prevHidden !== nd.hiddenLayerSize ||
            prevInput !== nd.inputVectorSize ||
            prevOutput !== nd.outputVectorSize
        );
    }

    /**
     * Drop stale experience that was collected under an older topology.
     */
    _resetExperienceForTopologyChange() {
        const nd = this.brainNode?.neuronData;
        if (!nd) return;

        nd.experienceBuffer = [];
        if (config.TRANSMIT_LEARNING) nd.pendingState = null;
        nd.framesSinceLastTrain = 0;
        nd.currentFrameInputVectorWithLabels = [];
        nd.currentFrameActionDetails = [];
        nd.previousEnergyForReward = this.softBody.creatureEnergy;
        nd.previousEnergyChangeForNN = 0;

        // Continuity telemetry: track topology-driven RL resets per creature.
        this.softBody.rlBufferResetsDueToTopology = (this.softBody.rlBufferResetsDueToTopology || 0) + 1;
        this.softBody.nnTopologyVersion = (this.softBody.nnTopologyVersion || 0) + 1;
    }

    /**
     * Helper: resize matrix with value preservation on overlapping region.
     */
    _resizeMatrixPreserve(existingMatrix, targetRows, targetCols) {
        const resized = initializeMatrix(targetRows, targetCols);
        if (!Array.isArray(existingMatrix) || existingMatrix.length === 0) {
            return resized;
        }

        const rowsToCopy = Math.min(targetRows, existingMatrix.length);
        for (let r = 0; r < rowsToCopy; r++) {
            const oldRow = isPolicyRow(existingMatrix[r]) ? existingMatrix[r] : [];
            const colsToCopy = Math.min(targetCols, oldRow.length);
            for (let c = 0; c < colsToCopy; c++) {
                const oldVal = Number(oldRow[c]);
                if (Number.isFinite(oldVal)) {
                    resized[r][c] = oldVal;
                }
            }
        }
        return resized;
    }

    /**
     * Helper: resize vector with value preservation on overlapping prefix.
     */
    _resizeVectorPreserve(existingVector, targetSize) {
        const resized = initializeVector(targetSize);
        if (!Array.isArray(existingVector) || existingVector.length === 0) {
            return resized;
        }

        const copy = Math.min(targetSize, existingVector.length);
        for (let i = 0; i < copy; i++) {
            const oldVal = Number(existingVector[i]);
            if (Number.isFinite(oldVal)) {
                resized[i] = oldVal;
            }
        }
        return resized;
    }

    _initializeBrainRLComponents() {
        const nd = this.brainNode.neuronData;
        if (!nd.experienceBuffer) nd.experienceBuffer = [];
        if (typeof nd.framesSinceLastTrain !== 'number') nd.framesSinceLastTrain = 0;
        if (typeof nd.previousEnergyForReward !== 'number') nd.previousEnergyForReward = this.softBody.creatureEnergy;
        if (typeof nd.previousEnergyChangeForNN !== 'number') nd.previousEnergyChangeForNN = 0;
        if (typeof nd.lastAvgNormalizedReward !== 'number') nd.lastAvgNormalizedReward = 0;
        if (typeof nd.maxExperienceBufferSize !== 'number') nd.maxExperienceBufferSize = 10;
        if (nd.weightsHH) nd.maxExperienceBufferSize = Math.max(2, Math.min(32, config.TRAINING_INTERVAL_FRAMES));
        if (!config.TRANSMIT_LEARNING || !nd.pendingState) {
            nd.currentFrameInputVectorWithLabels = [];
            nd.currentFrameActionDetails = [];
        }
    }

    process(dt, fluidFieldRef, nutrientField, lightField) {
        if (!this.brainNode) {
            if (!config.SENSORY_CONTROL) this.softBody._applyFallbackBehaviors(dt, fluidFieldRef);
            return;
        }

        const nd = this.brainNode.neuronData;
        if (!nd || !nd.weightsIH || !nd.biasesH || !nd.weightsHO || !nd.biasesO ||
            typeof nd.inputVectorSize !== 'number' ||
            typeof nd.hiddenLayerSize !== 'number' ||
            typeof nd.outputVectorSize !== 'number') {
            if (!config.SENSORY_CONTROL) this.softBody._applyFallbackBehaviors(dt, fluidFieldRef);
            return;
        }

        const delayed = config.TRANSMIT_LEARNING;
        // The first tick may start with an energy allocation made after construction.
        if (delayed && !nd.pendingState) {
            nd.previousEnergyForReward = this.softBody.creatureEnergy;
            if (nd.weightsHH) nd.previousTransfer = this.softBody.energyTransferredToOffspring ?? 0;
        }
        const previousChange = nd.previousEnergyChangeForNN;
        const inputVector = this._gatherBrainInputs(fluidFieldRef, nutrientField, lightField);
        if (delayed && nd.pendingState) {
            // The world has only now applied the previous action's energy costs,
            // feeding, movement and reproduction. Finish it before sampling again.
            this._updateBrainTrainingBuffer(nd.pendingState, previousChange);
            this._triggerBrainPolicyUpdateIfNeeded();
        }
        this._propagateBrainOutputs(inputVector);
        this._applyBrainActionsToPoints(dt);
        if (delayed) {
            nd.pendingState = inputVector;
        } else {
            this._updateBrainTrainingBuffer(inputVector);
            this._triggerBrainPolicyUpdateIfNeeded();
        }
    }

    /**
     * Build a fixed-width observation vector from body, fluid, resource, and sensor state.
     *
     * The ordering must remain stable because policy weights are topology-sensitive.
     */
    _gatherBrainInputs(fluidFieldRef, nutrientField, lightField) {
        const nd = this.brainNode.neuronData;
        const softBody = this.softBody;
        const inputVector = new Array(nd.inputVectorSize);
        let cursor = 0;
        // Only diagnostic views and label-based legacy rewards need hundreds of
        // named objects per animal. Numeric samples always train the controller.
        const labels = !config.NUMERIC_POLICY_INPUTS || softBody.rewardStrategy !== RLRewardStrategy.ENERGY_CHANGE;
        if (labels || nd.currentFrameInputVectorWithLabels?.length !== 0) nd.currentFrameInputVectorWithLabels = [];

        const currentEnergyChange = softBody.creatureEnergy - (nd.previousEnergyForReward || softBody.creatureEnergy);
        const energySecondDerivative = currentEnergyChange - (nd.previousEnergyChangeForNN || 0);
        const normalizedEnergySecondDerivative = Math.tanh(energySecondDerivative / (softBody.currentMaxEnergy * 0.05 || 1));

        let brainIdx;
        if (fluidFieldRef) {
            const brainGx = Math.floor(this.brainNode.pos.x / fluidFieldRef.scaleX);
            const brainGy = Math.floor(this.brainNode.pos.y / fluidFieldRef.scaleY);
            brainIdx = fluidFieldRef.IX(brainGx, brainGy);
            const valR = (fluidFieldRef.densityR[brainIdx] || 0) / 255;
            const valG = (fluidFieldRef.densityG[brainIdx] || 0) / 255;
            const valB = (fluidFieldRef.densityB[brainIdx] || 0) / 255;
            inputVector[cursor++] = valR;
            inputVector[cursor++] = valG;
            inputVector[cursor++] = valB;
            if (labels) nd.currentFrameInputVectorWithLabels.push({ label: 'Sensed Dye (R) @Brain', value: valR });
            if (labels) nd.currentFrameInputVectorWithLabels.push({ label: 'Sensed Dye (G) @Brain', value: valG });
            if (labels) nd.currentFrameInputVectorWithLabels.push({ label: 'Sensed Dye (B) @Brain', value: valB });
        } else {
            inputVector[cursor++] = 0;
            inputVector[cursor++] = 0;
            inputVector[cursor++] = 0;
            if (labels) nd.currentFrameInputVectorWithLabels.push({ label: 'Sensed Dye (R) @Brain', value: 0 });
            if (labels) nd.currentFrameInputVectorWithLabels.push({ label: 'Sensed Dye (G) @Brain', value: 0 });
            if (labels) nd.currentFrameInputVectorWithLabels.push({ label: 'Sensed Dye (B) @Brain', value: 0 });
        }
        const energyRatio = softBody.creatureEnergy / softBody.currentMaxEnergy;
        inputVector[cursor++] = energyRatio;
        if (labels) nd.currentFrameInputVectorWithLabels.push({ label: 'Energy Ratio', value: energyRatio });

        const comPos = softBody.getAveragePosition();
        const relComPosX = (comPos.x - this.brainNode.pos.x) / config.WORLD_WIDTH;
        const relComPosY = (comPos.y - this.brainNode.pos.y) / config.WORLD_HEIGHT;
        inputVector[cursor++] = Math.tanh(relComPosX);
        inputVector[cursor++] = Math.tanh(relComPosY);
        if (labels) nd.currentFrameInputVectorWithLabels.push({ label: 'Relative CoM Pos X', value: inputVector[cursor - 2] });
        if (labels) nd.currentFrameInputVectorWithLabels.push({ label: 'Relative CoM Pos Y', value: inputVector[cursor - 1] });

        const comVel = softBody.getAverageVelocity();
        const normComVelX = Math.tanh(comVel.x / config.MAX_PIXELS_PER_FRAME_DISPLACEMENT);
        const normComVelY = Math.tanh(comVel.y / config.MAX_PIXELS_PER_FRAME_DISPLACEMENT);
        inputVector[cursor++] = normComVelX;
        inputVector[cursor++] = normComVelY;
        if (labels) nd.currentFrameInputVectorWithLabels.push({ label: 'CoM Vel X', value: normComVelX });
        if (labels) nd.currentFrameInputVectorWithLabels.push({ label: 'CoM Vel Y', value: normComVelY });

        if (nutrientField && fluidFieldRef) {
            const currentNutrient = nutrientField[brainIdx] !== undefined ? nutrientField[brainIdx] : 1.0;
            const normalizedNutrient = (currentNutrient - config.MIN_NUTRIENT_VALUE) / (config.MAX_NUTRIENT_VALUE - config.MIN_NUTRIENT_VALUE);
            const finalNutrientVal = Math.max(0, Math.min(1, normalizedNutrient));
            inputVector[cursor++] = finalNutrientVal;
            if (labels) nd.currentFrameInputVectorWithLabels.push({ label: 'Nutrient @Brain', value: finalNutrientVal });
        } else {
            inputVector[cursor++] = 0.5;
            if (labels) nd.currentFrameInputVectorWithLabels.push({ label: 'Nutrient @Brain', value: 0.5 });
        }

        inputVector[cursor++] = normalizedEnergySecondDerivative;
        if (labels) nd.currentFrameInputVectorWithLabels.push({ label: 'Energy Δ-Rate', value: normalizedEnergySecondDerivative });

        for (let i = 0; i < softBody.springs.length; i++) {
            const spring = softBody.springs[i];
            const dx = spring.p1.pos.x - spring.p2.pos.x;
            const dy = spring.p1.pos.y - spring.p2.pos.y;
            const currentLength = Math.sqrt(dx*dx + dy*dy);
            const normalizedLength = Math.tanh((currentLength / spring.restLength) - 1.0);
            inputVector[cursor++] = normalizedLength;
            if (labels) nd.currentFrameInputVectorWithLabels.push({ label: `Spring ${i} Length`, value: normalizedLength });
        }

        for (let pointIndex = 0; pointIndex < softBody.massPoints.length; pointIndex++) {
            const point = softBody.massPoints[pointIndex];
            if (point.nodeType === NodeType.SWIMMER || point.nodeType === NodeType.JET) {
                const typeStr = point.nodeType === NodeType.SWIMMER ? 'Swimmer' : 'Jet';
                const sensedVx = Math.tanh(point.sensedFluidVelocity.x);
                const sensedVy = Math.tanh(point.sensedFluidVelocity.y);
                inputVector[cursor++] = sensedVx;
                inputVector[cursor++] = sensedVy;
                if (labels) nd.currentFrameInputVectorWithLabels.push({ label: `Fluid Vel X @${typeStr} P${pointIndex}`, value: sensedVx });
                if (labels) nd.currentFrameInputVectorWithLabels.push({ label: `Fluid Vel Y @${typeStr} P${pointIndex}`, value: sensedVy });
            }
        }

        const organInputs = hasOrganSenses();
        const relativeVision = organInputs && config.EVOLUTION_RULES >= 5;
        const heading = organInputs ? bodyHeading(softBody, comPos) : 0;
        for (let pointIndex = 0; pointIndex < softBody.massPoints.length; pointIndex++) {
            const point = softBody.massPoints[pointIndex];
            if (point.nodeType === NodeType.EYE) {
                // Keep all three learned columns. In rules 5 the same signal
                // gates range and signed body-relative bearing as well as the
                // continuous forward/lateral components in the organ channels.
                let seesTargetVal = point.seesTarget ? 1 : 0;
                let targetMagVal = point.nearestTargetMagnitude;
                let targetDirVal = (point.nearestTargetDirection / (Math.PI * 2)) + 0.5;
                if (relativeVision) {
                    const signal = point.seesTarget ? point.eyeTransmission ?? 0 : 0;
                    let bearing = point.nearestTargetDirection - heading;
                    if (bearing >= Math.PI) bearing -= Math.PI * 2;
                    else if (bearing < -Math.PI) bearing += Math.PI * 2;
                    seesTargetVal = signal;
                    targetMagVal = signal * point.nearestTargetMagnitude;
                    targetDirVal = signal ? signal * (bearing / Math.PI) : 0;
                }
                inputVector[cursor++] = seesTargetVal;
                inputVector[cursor++] = targetMagVal;
                inputVector[cursor++] = targetDirVal;
                if (labels) nd.currentFrameInputVectorWithLabels.push({ label: `Eye @P${pointIndex} Sees Target`, value: seesTargetVal });
                if (labels) nd.currentFrameInputVectorWithLabels.push({ label: `Eye @P${pointIndex} Target Dist`, value: targetMagVal });
                if (labels) nd.currentFrameInputVectorWithLabels.push({ label: `Eye @P${pointIndex} Target Dir`, value: targetDirVal });
            }
        }

        if (organInputs) {
            // Preserve the inspector buffer and its checkpoint field order.
            const readings = this.organReadings ??= [];
            this.heading = heading;
            const start = cursor;
            cursor = sampleBodySenses(softBody, fluidFieldRef, lightField, inputVector, cursor, heading);
            if (labels) {
                for (let i = 0; i < cursor - start; i++) {
                    const reading = readings[i] ??= {
                        label: `P${Math.floor(i / ORGAN_INPUTS)} ${ORGAN_LABELS[i % ORGAN_INPUTS]}`, value: 0
                    };
                    reading.value = inputVector[start + i];
                    nd.currentFrameInputVectorWithLabels.push(reading);
                }
            }
        }
        while (cursor < nd.inputVectorSize) inputVector[cursor++] = 0;
        if (cursor > nd.inputVectorSize) inputVector.length = nd.inputVectorSize;

        nd.previousEnergyChangeForNN = currentEnergyChange;

        return inputVector;
    }

    _propagateBrainOutputs(inputVector) {
        const nd = this.brainNode.neuronData;
        const { weightsIH, biasesH, weightsHH, weightsHO, biasesO } = nd;
        const prior = nd.hiddenState;
        const hidden = new Array(weightsIH.length);
        // Share each sensor read between two independent dot products.
        // Each accumulator still visits its columns strictly left to right.
        let h = 0;
        for (; h + 1 < hidden.length; h += 2) {
            const first = weightsIH[h], second = weightsIH[h + 1];
            let a = 0, b = 0;
            for (let i = 0; i < first.length; i++) {
                const x = inputVector[i];
                a += first[i] * x;
                b += second[i] * x;
            }
            hidden[h] = a;
            hidden[h + 1] = b;
        }
        if (h < hidden.length) {
            const row = weightsIH[h];
            let sum = 0;
            for (let i = 0; i < row.length; i++) sum += row[i] * inputVector[i];
            hidden[h] = sum;
        }
        if (nd.localMemory) advanceLocal(nd.localMemory, inputVector, prior, hidden, UPDATE);
        let sumSquares = 0;
        for (let h = 0; h < hidden.length; h++) {
            const val = hidden[h] + biasesH[h];
            if (weightsHH) {
                const next = (1 - UPDATE) * prior[h] + UPDATE * Math.tanh(val + dot(weightsHH[h], prior));
                hidden[h] = next;
                sumSquares += next * next;
            } else {
                hidden[h] = Math.tanh(val);
            }
        }
        if (weightsHH) {
            nd.previousHiddenState = prior;
            nd.hiddenState = hidden;
            nd.memoryStrength = Math.sqrt(sumSquares / nd.hiddenLayerSize);
        }
        const outputs = new Array(weightsHO.length);
        for (let j = 0; j < outputs.length; j++) outputs[j] = dot(weightsHO[j], hidden) + biasesO[j];
        nd.rawOutputs = outputs;
    }

    /**
     * Decode sampled policy actions and apply them to matching node effectors.
     */
    _applyBrainActionsToPoints(dt) {
        const nd = this.brainNode.neuronData;
        const body = this.softBody;
        const points = body.massPoints;
        nd.currentFrameActionDetails = [];
        let cursor = 0;
        for (const actuator of actuators) {
            const { type, grab } = actuator;
            const width = config[actuator.width];
            for (let i = 0; i < points.length; i++) {
                const p = points[i];
                if (grab ? !p.canBeGrabber : p.nodeType !== type) continue;
                // A cooling actuator keeps its old command but owns its rows.
                const start = cursor;
                cursor += width;
                if (!nd.rawOutputs || nd.rawOutputs.length < cursor) continue;
                if (typeof body._shouldEvaluatePointActuation === 'function' &&
                    !body._shouldEvaluatePointActuation(p, grab ? 'grabber' : 'node')) continue;
                const labels = actuator.labels[i] ??= actuator.makeLabels(i);
                if (grab) {
                    p.isGrabbing = sigmoid(sampleAction(nd, start, labels[0])) > 0.5;
                } else if (type === NodeType.EMITTER) {
                    for (let j = 0; j < 3; j++) {
                        p.dyeColor[j] = sigmoid(sampleAction(nd, start + 2 * j, labels[j])) * 255;
                    }
                    p.currentExertionLevel = sigmoid(sampleAction(nd, start + 6, labels[3]));
                } else if (type === NodeType.SWIMMER || type === NodeType.JET) {
                    const magnitude = sampleAction(nd, start, labels[0]);
                    const angle = sampleAction(nd, start + 2, labels[1]) + (hasOrganSenses() ? this.heading : 0);
                    p.currentExertionLevel = sigmoid(magnitude);
                    if (type === NodeType.SWIMMER) {
                        if (!p.swimmerActuation) p.swimmerActuation = { magnitude: 0, angle: 0 };
                        p.swimmerActuation.magnitude = p.currentExertionLevel * config.MAX_SWIMMER_OUTPUT_MAGNITUDE;
                        p.swimmerActuation.angle = angle;
                    } else {
                        p.jetData.currentMagnitude = p.currentExertionLevel * config.MAX_JET_OUTPUT_MAGNITUDE;
                        p.jetData.currentAngle = angle;
                    }
                } else {
                    p.currentExertionLevel = sigmoid(sampleAction(nd, start, labels[0]));
                }
            }
        }
        if (config.CONTRACTILE_SPRINGS && body.muscles) {
            for (const s of body.muscles) {
                const j = cursor;
                cursor += 2;
                s.__actuationEvaluatedThisTick = false;
                if (!body._shouldEvaluatePointActuation(s, 'edge')) continue;
                const command = sampleAction(nd, j, 'Contraction');
                s.excitation = Math.max(0, Math.tanh(command));
            }
        }
    }

    /**
     * Append one on-policy transition into the rolling experience buffer.
     */
    _updateBrainTrainingBuffer(inputVector, previousChange) {
        const nd = this.brainNode.neuronData;
        const softBody = this.softBody;

        // A cooling-down effector still acts on its last command. Empty time
        // steps retain those delayed rewards in the return of earlier actions.
        const adaptive = config.TRANSMIT_LEARNING;
        if (adaptive ? nd.outputVectorSize > 0 : nd.currentFrameActionDetails?.length > 0) {
            let reward = 0;

            const findInputValue = (label) => {
                const entry = nd.currentFrameInputVectorWithLabels.find(item => item.label === label);
                return entry ? entry.value : 0;
            };
            const findAndAverageInputValues = (labelPrefix) => {
                const entries = nd.currentFrameInputVectorWithLabels.filter(item => item.label.startsWith(labelPrefix));
                if (entries.length === 0) return 0;
                const sum = entries.reduce((acc, item) => acc + item.value, 0);
                return sum / entries.length;
            };

            switch (softBody.rewardStrategy) {
                case RLRewardStrategy.ENERGY_CHANGE:
                    // Account for energy passed to descendants as a transfer,
                    // not an expenditure. Solar uptake is a real outcome too.
                    reward = softBody.creatureEnergy - nd.previousEnergyForReward;
                    if (nd.weightsHH) reward += (softBody.energyTransferredToOffspring ?? 0) - nd.previousTransfer;
                    else reward -= softBody.energyGainedFromPhotosynthesisThisTick;
                    break;
                case RLRewardStrategy.REPRODUCTION_EVENT:
                    if (softBody.justReproduced) {
                        reward = config.REPRODUCTION_REWARD_VALUE;
                        softBody.justReproduced = false;
                    } else {
                        reward = 0;
                    }
                    break;
                case RLRewardStrategy.PARTICLE_PROXIMITY:
                    let minParticleMagnitude = 1.0;
                    let particleSeenByAnyEye = false;
                    softBody.massPoints.forEach(point => {
                        if (point.nodeType === NodeType.EYE && point.seesTarget) {
                            particleSeenByAnyEye = true;
                            if (point.nearestTargetMagnitude < minParticleMagnitude) {
                                minParticleMagnitude = point.nearestTargetMagnitude;
                            }
                        }
                    });
                    if (particleSeenByAnyEye) {
                        reward = (1.0 - minParticleMagnitude) * config.PARTICLE_PROXIMITY_REWARD_SCALE;
                    } else {
                        reward = 0;
                    }
                    break;
                case RLRewardStrategy.ENERGY_SECOND_DERIVATIVE:
                    const currentEnergyChangeForReward = softBody.creatureEnergy - (nd.previousEnergyForReward || softBody.creatureEnergy);
                    const energySecondDerivativeForReward = currentEnergyChangeForReward - (previousChange ?? nd.previousEnergyChangeForNN ?? 0);
                    reward = energySecondDerivativeForReward * config.ENERGY_SECOND_DERIVATIVE_REWARD_SCALE;
                    break;

                case RLRewardStrategy.SENSED_DYE_R: reward = findInputValue('Sensed Dye (R) @Brain'); break;
                case RLRewardStrategy.SENSED_DYE_R_INV: reward = 1.0 - findInputValue('Sensed Dye (R) @Brain'); break;
                case RLRewardStrategy.SENSED_DYE_G: reward = findInputValue('Sensed Dye (G) @Brain'); break;
                case RLRewardStrategy.SENSED_DYE_G_INV: reward = 1.0 - findInputValue('Sensed Dye (G) @Brain'); break;
                case RLRewardStrategy.SENSED_DYE_B: reward = findInputValue('Sensed Dye (B) @Brain'); break;
                case RLRewardStrategy.SENSED_DYE_B_INV: reward = 1.0 - findInputValue('Sensed Dye (B) @Brain'); break;

                case RLRewardStrategy.ENERGY_RATIO: reward = findInputValue('Energy Ratio'); break;
                case RLRewardStrategy.ENERGY_RATIO_INV: reward = 1.0 - findInputValue('Energy Ratio'); break;

                case RLRewardStrategy.REL_COM_POS_X_POS: reward = Math.max(0, findInputValue('Relative CoM Pos X')); break;
                case RLRewardStrategy.REL_COM_POS_X_NEG: reward = Math.max(0, -findInputValue('Relative CoM Pos X')); break;
                case RLRewardStrategy.REL_COM_POS_Y_POS: reward = Math.max(0, findInputValue('Relative CoM Pos Y')); break;
                case RLRewardStrategy.REL_COM_POS_Y_NEG: reward = Math.max(0, -findInputValue('Relative CoM Pos Y')); break;

                case RLRewardStrategy.REL_COM_VEL_X_POS: reward = Math.max(0, findInputValue('CoM Vel X')); break;
                case RLRewardStrategy.REL_COM_VEL_X_NEG: reward = Math.max(0, -findInputValue('CoM Vel X')); break;
                case RLRewardStrategy.REL_COM_VEL_Y_POS: reward = Math.max(0, findInputValue('CoM Vel Y')); break;
                case RLRewardStrategy.REL_COM_VEL_Y_NEG: reward = Math.max(0, -findInputValue('CoM Vel Y')); break;

                case RLRewardStrategy.SENSED_NUTRIENT: reward = findInputValue('Nutrient @Brain'); break;
                case RLRewardStrategy.SENSED_NUTRIENT_INV: reward = 1.0 - findInputValue('Nutrient @Brain'); break;

                case RLRewardStrategy.AVG_SPRING_EXTENSION: reward = Math.max(0, findAndAverageInputValues('Spring')); break;
                case RLRewardStrategy.AVG_SPRING_COMPRESSION: reward = Math.max(0, -findAndAverageInputValues('Spring')); break;

                case RLRewardStrategy.AVG_FLUID_VEL_X_POS: reward = Math.max(0, findAndAverageInputValues('Fluid Vel X')); break;
                case RLRewardStrategy.AVG_FLUID_VEL_X_NEG: reward = Math.max(0, -findAndAverageInputValues('Fluid Vel X')); break;
                case RLRewardStrategy.AVG_FLUID_VEL_Y_POS: reward = Math.max(0, findAndAverageInputValues('Fluid Vel Y')); break;
                case RLRewardStrategy.AVG_FLUID_VEL_Y_NEG: reward = Math.max(0, -findAndAverageInputValues('Fluid Vel Y')); break;

                case RLRewardStrategy.EYE_SEES_TARGET:
                    const seesTargetValues = nd.currentFrameInputVectorWithLabels.filter(item => item.label.endsWith('Sees Target')).map(i => i.value);
                    reward = seesTargetValues.some(v => v > 0) ? 1.0 : 0.0;
                    break;
                case RLRewardStrategy.EYE_TARGET_PROXIMITY:
                    const distValues = nd.currentFrameInputVectorWithLabels.filter(item => item.label.endsWith('Target Dist') && item.value > 0).map(i => i.value);
                    if (distValues.length > 0) reward = 1.0 - Math.min(...distValues);
                    break;
                case RLRewardStrategy.EYE_TARGET_DISTANCE:
                    const distValuesFar = nd.currentFrameInputVectorWithLabels.filter(item => item.label.endsWith('Target Dist') && item.value > 0).map(i => i.value);
                    if (distValuesFar.length > 0) reward = Math.min(...distValuesFar);
                    break;

                default:
                    reward = (softBody.creatureEnergy - nd.previousEnergyForReward) - softBody.energyGainedFromPhotosynthesisThisTick; // Fallback
            }

            if (adaptive) {
                // Action details are compact for the inspector. Restore the
                // original output pairs for both layers of backpropagation.
                const actionDetails = Array(nd.outputVectorSize / 2).fill(null);
                for (const detail of nd.currentFrameActionDetails) {
                    actionDetails[detail.outputIndex / 2] = detail;
                }
                nd.lastReward = reward;
                const step = { state: inputVector, actionDetails, reward };
                if (nd.weightsHH) {
                    step.prior = nd.previousHiddenState;
                    step.hidden = nd.hiddenState;
                    if (nd.localMemory?.prior) {
                        step.before = nd.localMemory.prior;
                        step.local = nd.localMemory.now;
                    }
                }
                nd.experienceBuffer.push(step);
            } else {
                nd.experienceBuffer.push({
                    state: [...inputVector],
                    actionDetails: JSON.parse(JSON.stringify(nd.currentFrameActionDetails)),
                    reward: reward
                });
            }
            if (nd.experienceBuffer.length > nd.maxExperienceBufferSize) {
                nd.experienceBuffer.shift();
            }
        }
        nd.previousEnergyForReward = softBody.creatureEnergy;
        if (nd.weightsHH) nd.previousTransfer = softBody.energyTransferredToOffspring ?? 0;
    }

    /**
     * Train policy at configured frame cadence to amortize compute cost.
     */
    _triggerBrainPolicyUpdateIfNeeded() {
        const nd = this.brainNode.neuronData;
        nd.framesSinceLastTrain++;
        if (nd.framesSinceLastTrain >= (nd.weightsHH ? nd.maxExperienceBufferSize : config.TRAINING_INTERVAL_FRAMES)) {
            this.updateBrainPolicy();
        }
    }

    /**
     * Compute reward-to-go for each timestep in a trajectory.
     */
    calculateDiscountedRewards(rewards, gamma) {
        const discountedRewards = new Array(rewards.length);
        let runningAdd = 0;
        for (let i = rewards.length - 1; i >= 0; i--) {
            runningAdd = rewards[i] + gamma * runningAdd;
            discountedRewards[i] = runningAdd;
        }
        return discountedRewards;
    }

    /**
     * Truncated backpropagation through the complete recent on-policy window.
     * Carry the hidden value across windows but detach its gradient at the
     * oldest observation. No action is inferred on an actuator's idle ticks.
     */
    _trainRecurrentPolicy(nd) {
        const batch = nd.experienceBuffer;
        const n = batch.length, H = nd.hiddenLayerSize;
        // Use only prior windows for the baseline. Centering the current
        // trajectory can punish the early action that produced a late gain.
        const baseline = nd.rewardBaseline;
        if (returnScratch.length < n) returnScratch = new Float64Array(n);
        const returns = returnScratch;
        let running = 0;
        for (let t = n - 1; t >= 0; t--) {
            running = (batch[t].reward - baseline) + config.DISCOUNT_FACTOR_GAMMA * running;
            returns[t] = running;
        }
        let sumSquares = 0, sumRewards = 0, sumReturns = 0;
        for (let t = 0; t < n; t++) {
            sumSquares += returns[t] * returns[t];
            sumRewards += batch[t].reward;
            sumReturns += returns[t];
        }
        const rms = Math.sqrt(sumSquares / n);
        nd.rewardBaseline += 0.1 * (sumRewards / n - baseline);
        nd.lastAvgNormalizedReward = sumReturns / n;
        if (!(rms > 0 && config.LEARNING_RATE > 0)) return;

        // Updates run synchronously. Share one cleared scratch arena across all
        // bodies without storing gradients in any organism or its checkpoint.
        const I = nd.inputVectorSize, O = nd.outputVectorSize;
        // A contiguous arena for local gradients and one temporal adjoint
        // per scalar. Keep both outside the SIMD input-gradient staging area.
        const local = nd.localMemory;
        const localStart = H * (I + H + O + 3) + O;
        const localEnd = local ? localStart + local.rows.length * localWidth(H) : localStart;
        const history = local ? localEnd + local.rows.length : localEnd;
        const length = history + n * H;
        const kernel = recurrentInputKernel();
        const packed = kernel && H > 0 && I > 0 && length + n * I <= kernel.scratch.length;
        if (!packed && gradScratch.length < length) gradScratch = new Float64Array(length * 2);
        const g = packed ? kernel.scratch : gradScratch;
        g.fill(0, 0, history);
        const bo = H, ih = bo + O, hh = ih + H * I, ho = hh + H * H;
        let dh = ho + O * H, earlier = dh + H;
        let latest = -1;
        for (let t = n - 1; t >= 0; t--) {
            const { prior, hidden, actionDetails } = batch[t];
            const advantage = returns[t] / (rms + 1e-6);
            for (let a = 0; a < actionDetails.length; a++) {
                const action = actionDetails[a];
                if (!action) continue;
                if (latest < 0) latest = t;
                const { mean, sampledAction, stdDev, scaleClamped } = action;
                const z = (sampledAction - mean) / stdDev;
                const dm = advantage * z / stdDev;
                const ds = scaleClamped ? 0 : advantage * (z * z - 1) * (stdDev - 1e-6) / stdDev;
                const j = 2 * a;
                g[bo+j] += dm;
                g[bo+j+1] += ds;
                const meanRow = nd.weightsHO[j], scaleRow = nd.weightsHO[j + 1];
                const offset = ho + j * H;
                for (let h = 0; h < H; h++) {
                    g[offset+h] += dm * hidden[h];
                    g[offset+H+h] += ds * hidden[h];
                    g[dh+h] += dm * meanRow[h] + ds * scaleRow[h];
                }
            }
            // Trailing idle ticks already contributed their rewards above.
            // Earlier idle ticks propagate gradients from later decisions.
            if (latest < 0) continue;
            g.fill(0, earlier, earlier+H);
            for (let h = 0; h < H; h++) {
                const candidate = (hidden[h] - (1 - UPDATE) * prior[h]) / UPDATE;
                const dz = g[dh+h] * UPDATE * Math.max(0, 1 - candidate * candidate);
                g[h] += dz;
                g[history + t * H + h] = dz;
                const recurrent = hh + h * H;
                const row = nd.weightsHH[h];
                g[earlier+h] += (1 - UPDATE) * g[dh+h];
                for (let k = 0; k < H; k++) {
                    g[recurrent+k] += dz * prior[k];
                    g[earlier+k] += dz * row[k];
                }
            }
            if (local) reverseLocal(local, batch[t], g, localStart, history + t * H, earlier, UPDATE);
            const tmp = dh;
            dh = earlier;
            earlier = tmp;
        }

        if (latest < 0) return;
        // The wide input gradient is independent of the hidden-state recursion.
        // Use the shared SIMD arena when the entire history fits. The
        // scalar path handles older engines and unusually large windows.
        if (!packed || !accumulateInputs(kernel, batch, latest, length, history, ih, I, H)) {
            scalarInputs(g, batch, latest, history, ih, I, H);
        }

        // Clip the whole averaged gradient, preserving its direction. Project
        // recurrent rows into a contractive range to bound long-run sensitivity.
        let norm2 = 0;
        for (let i = 0; i < ho + H * O; i++) norm2 += g[i] * g[i];
        for (let i = localStart; i < localEnd; i++) norm2 += g[i] * g[i];
        if (!(norm2 > 0 && Number.isFinite(norm2))) return;
        const step = config.LEARNING_RATE / Math.max(n, Math.sqrt(norm2) / 5);
        updateRow(nd.biasesH, g, 0, step);
        updateRow(nd.biasesO, g, bo, step);
        for (let h = 0; h < H; h++) {
            const row = nd.weightsIH[h], start = ih + h * I;
            for (let i = 0; i < row.length; i++) row[i] += step * g[start + i];
        }
        for (let h = 0; h < H; h++) updateRow(nd.weightsHH[h], g, hh + h * H, step);
        for (let j = 0; j < O; j++) updateRow(nd.weightsHO[j], g, ho + j * H, step);
        if (local) {
            const width = localWidth(H);
            for (let j = 0; j < local.rows.length; j++) {
                updateRow(local.rows[j].theta, g, localStart + j * width, step);
            }
            projectLocal(local, H, nd.weightsHH);
        } else {
            for (const row of nd.weightsHH) {
                let sum = 0;
                for (const w of row) sum += Math.abs(w);
                if (sum > 0.98) for (let j = 0; j < H; j++) row[j] *= 0.98 / sum;
            }
        }
        nd.learningUpdates++;
    }

    /**
     * Run a policy-gradient style update from buffered on-policy experience.
     */
    updateBrainPolicy() {
        if (!this.brainNode) return;
        const nd = this.brainNode.neuronData;

        if (!nd.experienceBuffer || nd.experienceBuffer.length < nd.maxExperienceBufferSize) {
            return;
        }
        if (nd.weightsHH) {
            this._trainRecurrentPolicy(nd);
            nd.experienceBuffer = [];
            nd.framesSinceLastTrain = 0;
            return;
        }

        const states = nd.experienceBuffer.map(exp => exp.state);
        const actionDetailsBatch = nd.experienceBuffer.map(exp => exp.actionDetails);
        const rewards = nd.experienceBuffer.map(exp => exp.reward);

        const discountedRewards = this.calculateDiscountedRewards(rewards, config.DISCOUNT_FACTOR_GAMMA);

        let meanDiscountedReward = 0;
        for (const r of discountedRewards) meanDiscountedReward += r;
        meanDiscountedReward /= discountedRewards.length;

        let stdDevDiscountedReward = 0;
        for (const r of discountedRewards) stdDevDiscountedReward += (r - meanDiscountedReward) ** 2;
        stdDevDiscountedReward = Math.sqrt(stdDevDiscountedReward / discountedRewards.length);

        const normalizedDiscountedRewards = discountedRewards.map(
            r => (r - meanDiscountedReward) / (stdDevDiscountedReward + 1e-6)
        );

        nd.lastAvgNormalizedReward = meanDiscountedReward;

        // The legacy initializers draw from the simulation RNG even at zero
        // range. New worlds need no random numbers to allocate gradients.
        const matrix = config.TRANSMIT_LEARNING
            ? (rows, cols) => Array.from({ length: rows }, () => new Float64Array(cols))
            : initializeMatrix;
        const vector = config.TRANSMIT_LEARNING ? size => new Float64Array(size) : initializeVector;
        const gradWeightsHO_acc = matrix(nd.outputVectorSize, nd.hiddenLayerSize, 0);
        const gradBiasesO_acc = vector(nd.outputVectorSize, 0);
        const gradWeightsIH_acc = matrix(nd.hiddenLayerSize, nd.inputVectorSize, 0);
        const gradBiasesH_acc = vector(nd.hiddenLayerSize, 0);

        for (let t = 0; t < nd.experienceBuffer.length; t++) {
            const state_t = states[t];
            const actionDetails_t = actionDetailsBatch[t];
            const G_t_normalized = normalizedDiscountedRewards[t];

            const hiddenLayerInputs_t = multiplyMatrixVector(nd.weightsIH, state_t);
            const hiddenLayerBiasedInputs_t = addVectors(hiddenLayerInputs_t, nd.biasesH);
            const hiddenActivations_t = hiddenLayerBiasedInputs_t.map(val => Math.tanh(val));

            let currentActionDetailIdx = 0;
            for (let i = 0; i < nd.outputVectorSize / 2; i++) {
                const meanOutputIdx = i * 2;
                const stdDevOutputIdx = i * 2 + 1;

                const ad = actionDetails_t[currentActionDetailIdx];

                if (!ad) { 
                    currentActionDetailIdx++;
                    continue; 
                }
                currentActionDetailIdx++;

                const { sampledAction, mean, stdDev } = ad;
                const grad_logProb_d_mean = (sampledAction - mean) / (stdDev * stdDev + 1e-9); 
                const grad_logProb_d_stdDev_output = (((sampledAction - mean) ** 2) - (stdDev * stdDev)) / (stdDev * stdDev * stdDev + 1e-9);

                const error_mean = G_t_normalized * grad_logProb_d_mean;
                const error_stdDev = ad.scaleClamped ? 0 : G_t_normalized * grad_logProb_d_stdDev_output * (stdDev - 1e-6);

                for (let k = 0; k < nd.hiddenLayerSize; k++) {
                    gradWeightsHO_acc[meanOutputIdx][k] += error_mean * hiddenActivations_t[k];
                    gradWeightsHO_acc[stdDevOutputIdx][k] += error_stdDev * hiddenActivations_t[k];
                }
                gradBiasesO_acc[meanOutputIdx] += error_mean;
                gradBiasesO_acc[stdDevOutputIdx] += error_stdDev;
            }

            const d_tanh = (x) => 1 - x * x;
            for (let h = 0; h < nd.hiddenLayerSize; h++) {
                let sum_error_weighted_HO = 0;
                for (let j = 0; j < nd.outputVectorSize; j++) {
                    const actionDetailIndex = Math.floor(j/2);
                    if (actionDetailIndex >= actionDetails_t.length) {
                        continue; 
                    }

                    const currentActionDetail = actionDetails_t[actionDetailIndex];
                    if (!currentActionDetail || (j % 2 === 1 && currentActionDetail.scaleClamped)) {
                        continue;
                    }

                    const error_from_output_j = (j % 2 === 0) ? 
                        G_t_normalized * (currentActionDetail.sampledAction - currentActionDetail.mean) / (currentActionDetail.stdDev**2 + 1e-9) :
                        G_t_normalized * (((currentActionDetail.sampledAction - currentActionDetail.mean)**2 - currentActionDetail.stdDev**2) / (currentActionDetail.stdDev**3 + 1e-9)) * (currentActionDetail.stdDev - 1e-6);
                    sum_error_weighted_HO += error_from_output_j * nd.weightsHO[j][h];
                }
                const error_h = sum_error_weighted_HO * d_tanh(hiddenActivations_t[h]);

                for (let i_input = 0; i_input < nd.inputVectorSize; i_input++) {
                    gradWeightsIH_acc[h][i_input] += error_h * state_t[i_input];
                }
                gradBiasesH_acc[h] += error_h;
            }
        }

        const batchSize = nd.experienceBuffer.length;
        for (let j = 0; j < nd.outputVectorSize; j++) {
            for (let k = 0; k < nd.hiddenLayerSize; k++) {
                nd.weightsHO[j][k] += config.LEARNING_RATE * gradWeightsHO_acc[j][k] / batchSize;
            }
            nd.biasesO[j] += config.LEARNING_RATE * gradBiasesO_acc[j] / batchSize;
        }
        for (let h = 0; h < nd.hiddenLayerSize; h++) {
            for (let i = 0; i < nd.inputVectorSize; i++) {
                nd.weightsIH[h][i] += config.LEARNING_RATE * gradWeightsIH_acc[h][i] / batchSize;
            }
            nd.biasesH[h] += config.LEARNING_RATE * gradBiasesH_acc[h] / batchSize;
        }

        if (config.TRANSMIT_LEARNING && config.LEARNING_RATE > 0 && (
            gradBiasesO_acc.some(Boolean) || gradBiasesH_acc.some(Boolean) ||
            gradWeightsHO_acc.some(row => row.some(Boolean)) || gradWeightsIH_acc.some(row => row.some(Boolean))
        )) nd.learningUpdates++;
        nd.experienceBuffer = [];
        nd.framesSinceLastTrain = 0;
    }
} 

function scalarInputs(g, batch, latest, history, ih, I, H) {
    for (let h = 0; h < H; h++) {
        const offset = ih + h * I;
        let t = latest;
        for (; t >= 4; t -= 5) {
            const s0 = batch[t].state, s1 = batch[t - 1].state, s2 = batch[t - 2].state;
            const s3 = batch[t - 3].state, s4 = batch[t - 4].state;
            const p = history + t * H + h;
            const d0 = g[p], d1 = g[p - H], d2 = g[p - 2 * H];
            const d3 = g[p - 3 * H], d4 = g[p - 4 * H];
            for (let i = 0; i < I; i++) {
                let sum = g[offset + i];
                sum += d0 * s0[i];
                sum += d1 * s1[i];
                sum += d2 * s2[i];
                sum += d3 * s3[i];
                sum += d4 * s4[i];
                g[offset + i] = sum;
            }
        }
        for (; t >= 0; t--) {
            const state = batch[t].state, dz = g[history + t * H + h];
            for (let i = 0; i < I; i++) g[offset + i] += dz * state[i];
        }
    }
}
