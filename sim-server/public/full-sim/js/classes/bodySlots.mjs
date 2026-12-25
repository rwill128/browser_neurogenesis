import config from '../config.js';

// Different subsets and arrival orders of these fields produced over a
// hundred layouts in a mature basin. Keep their values in one sparse record.
// Use bodyFields() for serialization or presence tests. Direct reads and
// writes still use body.name, including for an explicitly stored undefined.
const state = Symbol('organism fields');
const extension = Symbol('ordinary property');
// Previously, a repair plan was an ordinary extension. The first new
// budget/history field written during repair recorded that extension's
// position permanently, even if a later injury replaced the plan.
const repairOrder = Symbol('repair field order');
const finished = Symbol('completed repair');
const optional = new Set([
    'energyCostFromRenewal', 'motionGene', 'modulation', 'eyeResponses', 'dyeReceptors', 'chemistry', 'filterWeb',
    'restAxis', 'waterCoupling', 'surfaceGenes', 'tunedDepth', 'provisions', 'lastExchange', 'dispersalGenes', '__newbornStabilityApplied', 'reefGrips', 'reefContacts', 'observation',
    'energyCostFromMuscleTension', 'energyCostFromMuscleWork', 'preyPredatedThisTick',
    'maturation', 'rlBufferRemapsDueToTopology', 'energyTransferredToOffspring', 'autonomousInvestment',
    'energyLostToShedding', 'latePolicy', 'policyParentId', 'pollenParentId', 'pollenRootId', 'seedParents', 'alleleSource',
    'regeneration', 'nectarEaten', 'depthSense', 'preyTargetId', 'energyCostFromFootNodes',
]);

// A harness or editor may append an ordinary property between life events.
// Record only its position. Its value and descriptor remain on the body.
function noteExtensions(body, fields, values) {
    const end = fields.indexOf('_tempVec3') + 1;
    for (let i = end; i < fields.length; i++) {
        const key = fields[i];
        if (values[key] === extension) continue;
        if (optional.has(key) && Object.getOwnPropertyDescriptor(body, key)?.get === layout[key].get) continue;
        // A deleted accessor may have been recreated as a data property.
        delete values[key];
        values[key] = extension;
    }
    return end;
}

// Non-enumerable accessors avoid introducing unassigned fields into object
// spreads. A sparse copy including all assigned slots uses bodyFields().
const layout = Object.fromEntries([...optional].map(name => [name, {
    configurable: true,
    get() { return this[state][name]; },
    set(value) {
        const values = this[state];
        if (!Object.hasOwn(values, name)) {
            noteExtensions(this, Object.keys(this), values);
            if (name !== 'regeneration' && name !== 'nectarEaten' && values.regeneration &&
                values[repairOrder] === undefined) values[repairOrder] = true;
        } else if (name === 'regeneration' && values[repairOrder] === finished) {
            values[repairOrder] = true;
        }
        values[name] = value;
    },
}]));

// Use a fractional value to let V8 start frequently changed counters in
// double storage. All placeholders are replaced before the organism is
// visible. Keep the order and writable descriptors of every archived field.
const blank = { value: undefined, writable: true, enumerable: true, configurable: true };
const numeric = { ...blank, value: 0.5 };
const counters = /^(energy(?:Cost|Gained)From|fluidCoupling|creatureEnergy$|growthCooldownRemaining$|motionGuardMax|rigidConstraintProjectionMax|edgeLengthClamp(?:Max|Total))/;

export function prepareHeader(body, fields, end) {
    for (let i = 0; i < end; i++) {
        const key = fields[i];
        Object.defineProperty(body, key, counters.test(key) ? numeric : blank);
    }
}

export function bodyPrefix(fields) {
    if (!config.NUMERIC_POLICY_INPUTS || !config.EVOLUTION_RULES) return -1;
    // Rules 14–27 have a 139-field header through the scratch vectors.
    // Rules 28 add a birth note and 33 add a germline sensory gene.
    // Avoid inferring the wire layout from current rules when inspecting a historical specimen.
    const end = fields.indexOf('_tempVec3') + 1;
    const note = fields.indexOf('planChange');
    const gene = fields.indexOf('temporalGene');
    // Rules 41 keep the live bending joints immediately after the birth note.
    const bends = fields[8] === 'bends';
    // Rules 198 add a permanent motor count, even on marine bodies.
    const feet = fields.indexOf('numFootNodes');
    if (feet >= 0 && (!bends || fields[feet - 1] !== 'numRepulsorNodes')) return -1;
    if (end === (feet >= 0 ? 143 : bends ? 142 : 141)) {
        if (note !== 7 || gene !== end - 6) return -1;
    } else if (gene !== -1 || !(end === 139 && note === -1 || end === 140 && note === 7)) return -1;
    if (fields[0] !== 'id' || fields[1] !== 'massPoints' || fields[2] !== 'springs' ||
        fields[note < 0 ? 7 : bends ? 9 : 8] !== 'blueprintPoints' || fields[end - 5] !== 'muscles' ||
        fields[end - 4] !== 'brain' || fields[end - 3] !== '_tempVec1' ||
        fields[end - 2] !== '_tempVec2' || fields[end - 1] !== '_tempVec3') return -1;
    for (let i = 0; i < fields.length; i++) if (optional.has(fields[i]) !== (i >= end)) return -1;
    return end;
}

export function reserveBody(body, fields = Object.keys(body), end = bodyPrefix(fields)) {
    if (end < 0) return;
    const values = Object.create(null);
    for (let i = end; i < fields.length; i++) values[fields[i]] = undefined;
    // Previously these records restored as ordinary data properties.
    // Removing a plan freed its position, just like a plain object.
    if (Object.hasOwn(values, 'regeneration') || Object.hasOwn(values, 'nectarEaten')) values[repairOrder] = false;
    Object.defineProperty(body, state, { value: values });
    Object.defineProperties(body, layout);
}

export function bodyFields(body) {
    const fields = Object.keys(body);
    let values = body[state];
    if (!values) return fields;
    // Keep encoding read-only, even for externally extended specimens.
    if (fields.at(-1) !== '_tempVec3') {
        values = Object.assign(Object.create(null), values);
        fields.length = noteExtensions(body, fields, values);
    }
    for (const key of Object.keys(values)) {
        if (key === 'regeneration' && values[repairOrder] === finished) continue;
        if (Object.hasOwn(body, key)) fields.push(key);
    }
    return fields;
}

// Drop the snapshot itself as well as its archive entry. The optional
// accessor can stay in place on the shared body layout.
export function forgetLatePolicy(body) {
    if (body[state]) delete body[state].latePolicy;
    else delete body.latePolicy;
}

// A completed repair leaves no entry in a save. From rules 195, release
// its position too, so a later injury appends the same field on either
// side of a save/load. Historical worlds retain their original ordering.
export function forgetRegeneration(body, rules) {
    const values = body[state];
    if (!values) delete body.regeneration;
    else if (rules >= 195 || !values[repairOrder]) delete values.regeneration;
    else {
        values.regeneration = undefined;
        values[repairOrder] = finished;
    }
}
