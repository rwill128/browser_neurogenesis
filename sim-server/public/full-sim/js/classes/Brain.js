import { interruptCommands, peripheralSupply } from './neuralPower.mjs';
import { localPower } from './tissuePower.mjs';
import { LATE_POLICY_RULES, unpackPolicy } from './policySnapshot.mjs';
import { forgetLatePolicy } from './bodySlots.mjs';
import { TRIAL } from './trialControl.mjs';
import { OUTLOOK_RULES, priorFringe, issueOutlook, settleOutlook, clearOutlook, closeOutlookWindow } from './mouthOutlook.mjs';
import { noteFringe } from './firstMeals.mjs';
import { FRINGE_RULES, FRINGE_SLOT, strongestFringe } from './mouthFringe.mjs';
import { CHANGE_RULES, CHANGE_SLOT } from './traceAdaptation.mjs';
import { TRACE_RULES, TRACE_SLOT } from './foodScent.mjs';
import { RETINAL_RULES, writeRetinalChange } from './retinalMotion.mjs';
import { LATCH_RULES, GRIP_SWITCHED, GRIP_THRESHOLD, gripClosed } from './gripLatch.mjs';
import { MOTOR_SCORE_RULES } from './motorScore.mjs';
import { DIRECTION_SCORE_RULES } from './directionScore.mjs';
import { EXPECTATION_RULES, ANTICIPATION_RULES, blendForecast, issueExpectation, settleExpectation } from './expectation.mjs';
import { FORECAST_RULES, predictChange } from './energyForecast.mjs';
import { INVESTMENT_RULES, rememberInvestment } from './investment.mjs';
import { motorKeys, motorNoise } from '../engine/motorNoise.mjs';
import { driveTemporal, settleTemporal, trainTemporal, clearTemporalCredit } from './temporal.mjs';
import { advanceLocal } from './localMemory.mjs';
import { trainRecurrentPolicy, UPDATE } from './recurrentLearning.mjs';
import { REMAPPED } from './remodelMemory.mjs';
import {NodeType, RLRewardStrategy} from "./constants.js";
import config from '../config.js';
import { rebindModulation } from './modulation.mjs';
import { bindMuscles } from './muscles.mjs';
import { EFFECTOR_ROLES, initializeAdaptivePolicy } from './neuralInheritance.mjs';
import { MOTION_INPUTS, sampleSelfMotion } from './selfMotion.mjs';
import { BODY_MAP_RULES, sampleBodyMap } from './bodyMap.mjs';
import { hasMotionFeedback, hasCommandFeedback, thrustEffort } from './commandFeedback.mjs';
import { FANG_CONTROL_RULES, FANG_BIAS_RULES, fangProjection, fangTarget, hasFangOutput } from './fangControl.mjs';
import { MOTOR_GAIN_RULES } from './motorGains.mjs';
import { localFangTarget } from './localMotor.mjs';
import { ORGAN_INPUTS, organLabels, bodyHeading, sampleBodySenses } from './organSenses.mjs';
import { MEMBRANE_SLOT, MEMBRANE_SENSE_RULES } from './membraneSense.mjs';
import { UPTAKE_SLOT } from './uptake.mjs';
import { BEARING_RULES, PRESSURE_FORWARD, PRESSURE_LATERAL } from './pressureBearing.mjs';
import {
    addVectors,
    initializeMatrix,
    initializeVector,
    logPdfGaussian,
    multiplyMatrixVector,
    sampleGaussian, sigmoid
} from "../utils.js";

const hasOrganSenses = () => config.TRANSMIT_LEARNING && config.SENSORY_CONTROL;
const isPolicyRow = row => Array.isArray(row) || row instanceof Float64Array;

function dot(row, vector) {
    let sum = 0;
    for (let i = 0; i < row.length; i++) sum += row[i] * vector[i];
    return sum;
}

// Inspector labels vary only by role and point index. Share the text, never
// the sampled values or the mutable action objects kept by a training window.
const actuators = EFFECTOR_ROLES.map(role => {
    const grab = role === 'GRABBER_TOGGLE';
    const type = NodeType[role];
    const name = grab ? 'Grabber' : role[0] + role.slice(1).toLowerCase();
    const fields = grab ? ['Toggle'] : type === NodeType.EMITTER ? ['Red', 'Green', 'Blue', 'Exertion'] :
        type === NodeType.SWIMMER || type === NodeType.JET || type === NodeType.FOOT ? ['Magnitude', 'Direction'] : ['Exertion'];
    return { grab, type, width: 'NEURAL_OUTPUTS_PER_' + role, labels: [],
        makeLabels: i => fields.map(field => name + ' @P' + i + ' ' + field) };
});

// Only the live controller owns this ring. A full training window plus
// one pending observation can be in use. A restore or a change in topology
// starts with fresh storage, never with rows borrowed from the saved batch.
const observations = new WeakMap();

function nextObservation(nd) {
    const width = nd.inputVectorSize;
    const capacity = nd.maxExperienceBufferSize + 1;
    if (!(capacity >= 3 && capacity <= 33)) return null;
    let ring = observations.get(nd);
    if (!ring || ring.width !== width || ring.rows.length !== capacity) {
        ring = { width, rows: new Array(capacity), cursor: 0 };
        observations.set(nd, ring);
    }
    const index = ring.cursor;
    ring.cursor = (index + 1) % capacity;
    const row = ring.rows[index];
    if (row && row !== nd.pendingState) {
        // A skipped or externally delayed training pass can retain older rows.
        const batch = nd.experienceBuffer;
        let i = 0;
        while (i < batch.length && batch[i].state !== row) i++;
        if (i === batch.length) return row;
    }
    return ring.rows[index] = new Array(width);
}

function sampleAction(nd, outputIndex, label, body, keys) {
    const mean = nd.rawOutputs[outputIndex];
    const raw = nd.rawOutputs[outputIndex + 1];
    const adaptive = config.TRANSMIT_LEARNING;
    const logScale = adaptive ? Math.max(-3, Math.min(1, raw)) : raw;
    const stdDev = Math.exp(logScale) + 1e-6;
    const sampledAction = keys
        ? motorNoise(config.EXPLORATION_SEED, body.id, body.absoluteAgeTicks, keys[outputIndex >>> 1]) * stdDev + mean
        : sampleGaussian(mean, stdDev);
    const logProb = logPdfGaussian(sampledAction, mean, stdDev);
    nd.currentFrameActionDetails.push(adaptive
        ? { mean, stdDev, sampledAction, logProb, outputIndex, scaleClamped: logScale !== raw, label }
        : { mean, stdDev, sampledAction, logProb, label });
    return sampledAction;
}

export class Brain {
    constructor(softBody, parentPolicy = null, genetic = !!softBody.motionGene) {
        this.softBody = softBody;
        this.brainNode = null;
        this.initialize(parentPolicy, genetic);
    }

    initialize(parentPolicy = null, genetic = !!this.softBody.motionGene) {
        // Founders switch after stocking so brain setup consumes the same
        // random stream in both worlds. Descendants and new tissue skip it.
        if (genetic) {
            rebindModulation(this.softBody);
            const point = this.brainNode;
            if (point) {
                const { hiddenLayerSize } = point.neuronData;
                point.neuronData = { isBrain: false, hiddenLayerSize, sensorPointIndex: -1, effectorPointIndex: -1 };
                this.brainNode = null;
            }
            if (config.CONTRACTILE_SPRINGS) bindMuscles(this.softBody, false);
            return;
        }
        const previous = this.brainNode;
        this.brainNode = this._findOrCreateBrainNode();
        if (config.CONTRACTILE_SPRINGS) bindMuscles(this.softBody, previous !== this.brainNode);

        if (this.brainNode && this.brainNode.neuronData && this.brainNode.neuronData.isBrain) {
            this._calculateBrainVectorSizes();
            const late = config.EVOLUTION_RULES >= LATE_POLICY_RULES && this.softBody.latePolicy;
            const topologyChanged = this._initializeBrainWeightsAndBiases(late ? unpackPolicy(late) : parentPolicy);
            if (late) {
                this.brainNode.neuronData.latePolicyAge = this.softBody.absoluteAgeTicks;
                forgetLatePolicy(this.softBody);
            }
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
        const numEaterPoints = config.EVOLUTION_RULES >= 61 ? 0 : softBody.numEaterNodes;
        const numPredatorPoints = hasFangOutput(config.EVOLUTION_RULES) ? softBody.numPredatorNodes : 0;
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
                              (numRepulsorPoints * config.NEURAL_OUTPUTS_PER_REPULSOR) +
                              ((softBody.numFootNodes || 0) * config.NEURAL_OUTPUTS_PER_FOOT);
        if (config.CONTRACTILE_SPRINGS && softBody.muscles) nd.outputVectorSize += 2 * softBody.muscles.length;
        if (hasMotionFeedback()) {
            if (config.EVOLUTION_RULES >= BODY_MAP_RULES) {
                nd.bodyMapWidth = 2 * (softBody.massPoints.length + numEyeNodes);
                nd.inputVectorSize += nd.bodyMapWidth;
            }
            if (config.EVOLUTION_RULES >= RETINAL_RULES) nd.inputVectorSize += 2 * numEyeNodes;
            nd.inputVectorSize += MOTION_INPUTS.length;
        }
        if (hasCommandFeedback()) nd.inputVectorSize += nd.outputVectorSize / 2;
        if (config.EVOLUTION_RULES >= 63) nd.restingThrust = true;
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

        this._discardCredit(nd);

        // Continuity telemetry: track topology-driven RL resets per creature.
        this.softBody.rlBufferResetsDueToTopology = (this.softBody.rlBufferResetsDueToTopology || 0) + 1;
        this.softBody.nnTopologyVersion = (this.softBody.nnTopologyVersion || 0) + 1;
    }

    _discardCredit(nd) {
        nd.experienceBuffer = [];
        if (nd.eligibility) delete nd.eligibility;
        if (nd.returnPower !== undefined) delete nd.returnPower;
        if (config.TRANSMIT_LEARNING) nd.pendingState = null;
        if (nd.pendingForecast !== undefined) delete nd.pendingForecast;
        if (nd.expectation) {
            delete nd.expectation.pending;
            delete nd.expectation.room;
            if (nd.expectation.outlook) clearOutlook(nd.expectation.outlook);
            if (nd.expectation.fringe) {
                delete nd.expectation.fringe.pending;
                delete nd.expectation.fringe.ordinary;
                delete nd.expectation.fringe.opening;
            }
        }
        nd.framesSinceLastTrain = 0;
        nd.currentFrameInputVectorWithLabels = [];
        nd.currentFrameActionDetails = [];
        nd.previousEnergyForReward = this.softBody.creatureEnergy;
        nd.previousEnergyChangeForNN = 0;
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

        // A silent core cannot settle a reward, drive a motor or sample an
        // observation. Discard unfinished credit across the gap. Recurrent
        // state, acquired weights, motor clocks and latch state survive.
        if (!localPower(this.brainNode)) {
            interruptCommands(this.softBody);
            if (nd.pendingState || nd.experienceBuffer.length) {
                this._discardCredit(nd);
                if (nd.temporal) clearTemporalCredit(nd.temporal);
                if (nd.localMemory) delete nd.localMemory.supply;
            }
            nd.commandFeedback?.fill(0);
            nd.rawOutputs = null;
            return;
        }

        const history = this.softBody.observation?.experience;
        const priorUpdates = history && nd.learningUpdates;
        const delayed = config.TRANSMIT_LEARNING;
        // The first tick may start with an energy allocation made after construction.
        if (delayed && !nd.pendingState) {
            nd.previousEnergyForReward = this.softBody.creatureEnergy;
            if (nd.weightsHH) nd.previousTransfer = this.softBody.energyTransferredToOffspring ?? 0;
            if (nd.weightsHH && config.EVOLUTION_RULES >= INVESTMENT_RULES) nd.previousInvestment = this.softBody.autonomousInvestment ?? 0;
        }
        const previousChange = nd.previousEnergyChangeForNN;
        const row = delayed && nd.weightsHH && config.NUMERIC_POLICY_INPUTS ? nextObservation(nd) : null;
        const read = this.softBody[TRIAL]?.read;
        const inputVector = read
            ? read(() => this._gatherBrainInputs(fluidFieldRef, nutrientField, lightField, row, true))
            : this._gatherBrainInputs(fluidFieldRef, nutrientField, lightField, row, true);
        if (delayed && nd.pendingState) {
            // The world has only now applied the previous action's energy costs,
            // feeding, movement and reproduction. Finish it before sampling again.
            this.softBody.spatialGrid?.observeFood?.settling?.(this);
            this._updateBrainTrainingBuffer(nd.pendingState, previousChange);
            this._triggerBrainPolicyUpdateIfNeeded();
        }
        // Observe only the actual sensory pass, never a preview of a different action.
        let sampledFringe;
        if (this.softBody.observation?.firstMeals?.current != null && this.softBody.numEaterNodes) {
            sampledFringe = strongestFringe(this.softBody.massPoints, inputVector, ORGAN_INPUTS);
            noteFringe(this.softBody, sampledFringe);
        }
        if (delayed && config.EVOLUTION_RULES >= FORECAST_RULES && nd.weightsHH &&
            this.softBody.rewardStrategy === RLRewardStrategy.ENERGY_CHANGE) {
            nd.pendingForecast = predictChange(this.softBody, nd.rewardBaseline);
            if (config.EVOLUTION_RULES >= EXPECTATION_RULES) {
                const signal = config.EVOLUTION_RULES >= FRINGE_RULES && this.softBody.surfaceGenes?.fringe !== undefined
                    ? sampledFringe ?? strongestFringe(this.softBody.massPoints, inputVector, ORGAN_INPUTS) : undefined;
                issueExpectation(nd, this.softBody, signal);
                if (config.EVOLUTION_RULES >= OUTLOOK_RULES && signal !== undefined) {
                    const prior = priorFringe(this.softBody.massPoints, inputVector, nd.pendingState, ORGAN_INPUTS, signal);
                    issueOutlook(nd.expectation, prior, this.softBody.temporalGene.anticipation);
                }
            }
        }
        // Optional sensory comparisons. Sample after training and
        // before advancing memory, then match only motors sampled here.
        const compare = this.softBody.spatialGrid?.observeFood?.decision?.(this, inputVector);
        const compareBite = this.softBody.spatialGrid?.observeBiteFlow?.inputs?.(this, inputVector);
        this._propagateBrainOutputs(inputVector);
        this._applyBrainActionsToPoints(dt);
        compare?.();
        compareBite?.();
        // Count a tick once, even if the controller resampled several
        // organs. Held actions and empty training windows count zero.
        // The body keeps its history when it loses or replaces a brain.
        if (history) {
            if (nd.currentFrameActionDetails.length) history.choices++;
            if (nd.learningUpdates > priorUpdates) history.updates++;
        }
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
    _gatherBrainInputs(fluidFieldRef, nutrientField, lightField, row = null, observe = false) {
        const nd = this.brainNode.neuronData;
        const softBody = this.softBody;
        const inputVector = row ?? new Array(nd.inputVectorSize);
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
            const dyes = fluidFieldRef.dyes !== false;
            const valR = dyes ? (fluidFieldRef.densityR[brainIdx] || 0) / 255 : 0;
            const valG = dyes ? (fluidFieldRef.densityG[brainIdx] || 0) / 255 : 0;
            const valB = dyes ? (fluidFieldRef.densityB[brainIdx] || 0) / 255 : 0;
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
        const firstEye = cursor;
        const heading = organInputs ? bodyHeading(softBody, comPos, true) : 0;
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

        // One adjacent pair of actual optical samples per physical eye.
        // Remapping clears the old triplet of a new or retargeted sensor.
        // A held motor still leaves a full controller sample each tick.
        if (nd.retinalWidth) {
            const start = cursor;
            for (let i = firstEye; i < start; i += 3) {
                cursor = writeRetinalChange(inputVector, cursor, nd.pendingState, inputVector, i, config.EYE_DETECTION_RADIUS);
            }
            if (labels) for (let i = start; i < cursor; i++)
                nd.currentFrameInputVectorWithLabels.push({ label: nd.policyLayout.inputs[i], value: inputVector[i] });
        }
        if (nd.bodyMapWidth) {
            const start = cursor;
            cursor = sampleBodyMap(softBody.massPoints, comPos, heading, inputVector, start);
            if (labels) for (let j = start; j < cursor; j++)
                nd.currentFrameInputVectorWithLabels.push({ label: nd.policyLayout.inputs[j], value: inputVector[j] });
        }

        // This sample describes the momentum that survived the previous
        // integration and collisions, before issuing this tick's commands.
        if (nd.motionStart !== undefined) {
            cursor = sampleSelfMotion(softBody, heading, inputVector, cursor);
            if (labels) for (let j = 0; j < MOTION_INPUTS.length; j++) {
                nd.currentFrameInputVectorWithLabels.push({
                    label: MOTION_INPUTS[j], value: inputVector[nd.motionStart + j]
                });
            }
        }

        // Read a copy of the prior issued command before any motor samples
        // this tick. A cooling motor retains that same reading.
        if (nd.commandFeedback) {
            const commands = nd.commandFeedback;
            for (let i = 0; i < commands.length; i++) {
                inputVector[cursor++] = commands[i];
                if (labels) nd.currentFrameInputVectorWithLabels.push({
                    label: 'Prior command ' + nd.policyLayout.outputs[2 * i], value: commands[i]
                });
            }
        }
        if (organInputs) {
            // Preserve the inspector buffer and its checkpoint field order.
            const readings = this.organReadings ??= [];
            this.heading = heading;
            const start = cursor;
            cursor = sampleBodySenses(softBody, fluidFieldRef, lightField, inputVector, cursor, heading, null, observe);
            if (config.EVOLUTION_RULES >= TRACE_RULES)
                softBody.spatialGrid?.observeTraceInputs?.(softBody, inputVector, start, ORGAN_INPUTS);
            if (labels) {
                for (let i = 0; i < cursor - start; i++) {
                    const slot = i % ORGAN_INPUTS;
                    const reading = readings[i] ??= { label: '', value: 0 };
                    if (!reading.label || slot === UPTAKE_SLOT ||
                        (config.EVOLUTION_RULES >= FRINGE_RULES && slot === FRINGE_SLOT) ||
                        (config.EVOLUTION_RULES >= TRACE_RULES && slot === TRACE_SLOT) ||
                        (config.EVOLUTION_RULES >= CHANGE_RULES && slot === CHANGE_SLOT) ||
                        (config.EVOLUTION_RULES >= MEMBRANE_SENSE_RULES && slot === MEMBRANE_SLOT) ||
                        (config.EVOLUTION_RULES >= BEARING_RULES && (slot === PRESSURE_FORWARD || slot === PRESSURE_LATERAL))) {
                        const cell = Math.floor(i / ORGAN_INPUTS);
                        const label = organLabels(softBody.massPoints[cell], config.EVOLUTION_RULES)[slot];
                        reading.label = `P${cell} ${label}`;
                    }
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
        if (nd.localMemory) advanceLocal(nd.localMemory, inputVector, prior, hidden, UPDATE, peripheralSupply(this.softBody, nd));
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
        if (nd.temporal) {
            const trial = this.softBody?.[TRIAL];
            driveTemporal(nd.temporal, inputVector, outputs, trial?.history);
            // An experiment may compare the completed means before sampling.
            // The real input features and eligibility remain with this brain.
            trial?.project?.(nd, outputs);
        }
        nd.rawOutputs = outputs;
    }

    /**
     * Decode sampled policy actions and apply them to matching node effectors.
     */
    _applyBrainActionsToPoints(dt) {
        const nd = this.brainNode.neuronData;
        const body = this.softBody;
        const points = body.massPoints;
        const keys = config.EVOLUTION_RULES >= 35 && nd.policyLayout ? motorKeys(nd.policyLayout.outputs) : null;
        const commands = nd.commandFeedback;
        const drive = localPower(this.brainNode);
        nd.currentFrameActionDetails = [];
        let cursor = 0;
        for (const actuator of actuators) {
            const { type, grab } = actuator;
            if ((type === NodeType.EATER && config.EVOLUTION_RULES >= 61) ||
                (type === NodeType.PREDATOR && !hasFangOutput(config.EVOLUTION_RULES))) continue;
            const width = config[actuator.width];
            for (let i = 0; i < points.length; i++) {
                const p = points[i];
                if (grab ? !p.canBeGrabber : p.nodeType !== type) continue;
                // A cooling actuator keeps its old command but owns its rows.
                const start = cursor;
                cursor += width;
                // The homologous row stays aligned for offspring that inherit
                // a mobile fang here. A passive spine owns no action or reward.
                if (!grab && type === NodeType.PREDATOR && p.thorn) continue;
                if (!nd.rawOutputs || nd.rawOutputs.length < cursor) continue;
                if (typeof body._shouldEvaluatePointActuation === 'function' &&
                    !body._shouldEvaluatePointActuation(p, grab ? 'grabber' : 'node')) continue;
                const labels = actuator.labels[i] ??= actuator.makeLabels(i);
                if (grab) {
                    const sample = sampleAction(nd, start, labels[0], body, keys);
                    if (config.EVOLUTION_RULES >= LATCH_RULES) {
                        // A command to close an already closed latch does no work.
                        // Record the previous state so later credit and replays
                        // can evaluate the same decision after the hand moves.
                        const closed = !!p.isGrabbing;
                        const threshold = closed ? -GRIP_THRESHOLD : GRIP_THRESHOLD;
                        nd.currentFrameActionDetails.at(-1).gripThreshold = threshold;
                        p.isGrabbing = gripClosed(sample, threshold) && localPower(p) > 0;
                        if (p.isGrabbing !== closed) p.__actuationEvaluatedThisTick |= GRIP_SWITCHED;
                    } else {
                        p.isGrabbing = gripClosed(sample);
                    }
                    if (commands) commands[start / 2] = p.isGrabbing ? 1 : -1;
                } else if (type === NodeType.PREDATOR && config.EVOLUTION_RULES >= FANG_CONTROL_RULES) {
                    const signal = sampleAction(nd, start, labels[0], body, keys);
                    const command = config.EVOLUTION_RULES >= FANG_BIAS_RULES ? signal + (p.fangBias ?? 0) : signal;
                    const target = config.EVOLUTION_RULES >= MOTOR_GAIN_RULES
                        ? localFangTarget(body,p,config,command) : fangTarget(body.surfaceGenes.retraction,command);
                    const from = fangProjection(p);
                    p.currentExertionLevel = drive === 1 ? target : from + drive * (target - from);
                    if (commands) commands[start / 2] = p.currentExertionLevel;
                } else if (type === NodeType.EMITTER) {
                    for (let j = 0; j < 3; j++) {
                        p.dyeColor[j] = sigmoid(sampleAction(nd, start + 2 * j, labels[j], body, keys)) * 255;
                        if (commands) commands[start / 2 + j] = p.dyeColor[j] / 255;
                    }
                    p.currentExertionLevel = drive * sigmoid(sampleAction(nd, start + 6, labels[3], body, keys));
                    if (commands) commands[start / 2 + 3] = p.currentExertionLevel;
                } else if (type === NodeType.SWIMMER || type === NodeType.JET || type === NodeType.FOOT) {
                    const magnitude = sampleAction(nd, start, labels[0], body, keys);
                    const direction = sampleAction(nd, start + 2, labels[1], body, keys);
                    const angle = direction + (hasOrganSenses() ? this.heading : 0);
                    p.currentExertionLevel = drive * thrustEffort(nd, magnitude);
                    if (commands) {
                        // Normalized thrust in the body's frame at issuance.
                        // A later turn must not change a held measurement.
                        const idle = nd.restingThrust && p.currentExertionLevel === 0;
                        commands[start / 2] = idle ? 0 : p.currentExertionLevel * Math.cos(direction);
                        commands[start / 2 + 1] = idle ? 0 : p.currentExertionLevel * Math.sin(direction);
                    }
                    if (type === NodeType.FOOT) {
                        p.footActuation.angle = angle;
                    } else if (type === NodeType.SWIMMER) {
                        if (!p.swimmerActuation) p.swimmerActuation = { magnitude: 0, angle: 0 };
                        p.swimmerActuation.magnitude = p.currentExertionLevel * config.MAX_SWIMMER_OUTPUT_MAGNITUDE;
                        p.swimmerActuation.angle = angle;
                    } else {
                        p.jetData.currentMagnitude = p.currentExertionLevel * config.MAX_JET_OUTPUT_MAGNITUDE;
                        p.jetData.currentAngle = angle;
                    }
                } else {
                    p.currentExertionLevel = drive * sigmoid(sampleAction(nd, start, labels[0], body, keys));
                    if (commands) commands[start / 2] = p.currentExertionLevel;
                }
            }
        }
        if (config.CONTRACTILE_SPRINGS && body.muscles) {
            for (const s of body.muscles) {
                const j = cursor;
                cursor += 2;
                s.__actuationEvaluatedThisTick = false;
                if (!body._shouldEvaluatePointActuation(s, 'edge')) continue;
                const command = sampleAction(nd, j, 'Contraction', body, keys);
                s.excitation = drive * Math.max(0, Math.tanh(command));
                if (commands) commands[j / 2] = s.excitation;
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
                    // Involuntary construction, provisioning overhead and pollen
                    // costs stay in the reserves and senses. The last motor
                    // command did not choose to spend them.
                    if (nd.weightsHH && config.EVOLUTION_RULES >= INVESTMENT_RULES) {
                        const paid = (softBody.autonomousInvestment ?? 0) - nd.previousInvestment;
                        reward += paid;
                        if (paid > 0) rememberInvestment(softBody, nd, paid, reward);
                    }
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
                // Zero thrust makes the sampled direction physically invisible.
                // Keep the raw effort and the inspector's original pair. Both
                // learners must still settle credit from earlier active strokes.
                let samples = nd.currentFrameActionDetails;
                if (nd.restingThrust && config.EVOLUTION_RULES >= 64) {
                    const keys = nd.policyLayout.outputs;
                    for (const detail of nd.currentFrameActionDetails) {
                        if (detail.sampledAction > 0) continue;
                        const key = keys[detail.outputIndex];
                        if (key.endsWith('/JET/0') || key.endsWith('/SWIMMER/0') || key.endsWith('/FOOT/0')) {
                            actionDetails[detail.outputIndex / 2 + 1] = null;
                            samples = actionDetails;
                        }
                    }
                }
                const predict = config.EVOLUTION_RULES >= FORECAST_RULES && nd.weightsHH &&
                    softBody.rewardStrategy === RLRewardStrategy.ENERGY_CHANGE;
                const forecast = predict ? nd.pendingForecast ?? nd.rewardBaseline : nd.rewardBaseline;
                const contextual = predict && config.EVOLUTION_RULES >= EXPECTATION_RULES;
                let immediate = forecast, outlookCredit = 0, advance = 0, repay = 0;
                if (contextual) {
                    const estimate = settleExpectation(nd, reward, forecast, softBody);
                    const outlook = nd.expectation.outlook;
                    if (outlook) settleOutlook(nd.expectation, reward - forecast, softBody.temporalGene.creditDecay);
                    // A matched replay can withhold the correction from this
                    // learner. Predictions and earlier stored choices stay intact.
                    const mode = softBody.spatialGrid?.useExpectation?.(softBody);
                    const fringe = nd.expectation.fringe;
                    if (mode !== false) {
                        const weight = config.EVOLUTION_RULES >= ANTICIPATION_RULES ? softBody.temporalGene.anticipation : 1;
                        immediate = blendForecast(forecast, mode === 'history' && fringe ? fringe.before : estimate, weight);
                    }
                    if (fringe?.signal) fringe.recent.weighted = immediate;
                    if (outlook && mode !== false && mode !== 'no-outlook') outlookCredit = outlook.lastCredit;
                    if (outlook && (mode === 'carry' || outlook.boundary)) {
                        const gamma = nd.temporal?.gene.creditDecay ?? config.DISCOUNT_FACTOR_GAMMA;
                        if (!nd.experienceBuffer.length && outlook.boundary?.at === nd.expectation.count - 1 && gamma > 0)
                            repay = outlook.boundary.advance / gamma;
                        if (nd.experienceBuffer.length + 1 === nd.maxExperienceBufferSize &&
                            nd.framesSinceLastTrain + 1 >= nd.maxExperienceBufferSize) {
                            if (mode === 'carry' && config.LEARNING_RATE > 0 && gamma > 0) advance = outlookCredit;
                            closeOutlookWindow(nd, advance);
                        }
                    }
                }
                nd.lastReward = reward;
                if (predict) nd.lastForecast = forecast;
                // Resolve the previous action before updating the receptor
                // history. No future reading may enter its action score.
                if (nd.temporal && config.LEARNING_RATE > 0) {
                    settleTemporal(nd.temporal, samples,
                        reward - forecast + advance - repay, nd.temporal.gene.creditDecay ?? config.DISCOUNT_FACTOR_GAMMA,
                        config.EVOLUTION_RULES >= MOTOR_SCORE_RULES ? nd.policyLayout?.outputs : undefined,
                        // The temporal path doubles the immediate term. Subtract
                        // the delayed baseline once, only on this action's score.
                        reward - immediate - .5*(outlookCredit - advance), config.EVOLUTION_RULES >= DIRECTION_SCORE_RULES);
                }
                const step = { state: inputVector, actionDetails, reward };
                if (predict) step.forecast = forecast;
                if (contextual) step.immediateForecast = immediate;
                if (contextual && nd.expectation.outlook) step.outlookCredit = outlookCredit;
                if (nd.weightsHH) {
                    step.prior = nd.previousHiddenState;
                    step.hidden = nd.hiddenState;
                    if (nd.localMemory?.prior) {
                        step.before = nd.localMemory.prior;
                        step.local = nd.localMemory.now;
                        if (nd.localMemory.supply) step.supply = nd.localMemory.supply;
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
        if (nd.weightsHH && config.EVOLUTION_RULES >= INVESTMENT_RULES) nd.previousInvestment = softBody.autonomousInvestment ?? 0;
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

    _trainRecurrentPolicy(nd) {
        trainRecurrentPolicy(nd);
        if (nd.temporal) {
            if (!(config.LEARNING_RATE > 0)) clearTemporalCredit(nd.temporal);
            else if (trainTemporal(nd.temporal, nd.returnPower)) nd.temporalUpdates++;
        }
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
            const train = this.softBody?.[TRIAL]?.train;
            if (train) train(nd, () => this._trainRecurrentPolicy(nd));
            else this._trainRecurrentPolicy(nd);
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
