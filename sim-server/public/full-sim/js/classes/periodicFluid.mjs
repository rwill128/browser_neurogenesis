import { wrap } from '../engine/topology.mjs';

// Every location is a real cell. In-place relaxation would give the first
// row and column a different numerical neighborhood from the last. Jacobi
// reads one complete iterate, including both sides of each seam, before
// replacing it. Alternate the existing coefficient scratch and output planes.
export function relaxPeriodic(field, out, source, type, a, c) {
    const n = field.size, count = field._getSolverIterationsForField(type);
    const pressure = type === 'pressure';
    const viscosity = (type === 'velX' || type === 'velY') && field.viscosityField;
    const weights = field._linSolveEffectiveCRecip;
    const scratch = field._linSolveEffectiveA;
    if (viscosity) {
        const min = field.config.MIN_VISCOSITY_MULTIPLIER, max = field.config.MAX_VISCOSITY_MULTIPLIER;
        for (let i = 0; i < source.length; i++) {
            const v = Number.isFinite(viscosity[i]) ? viscosity[i] : 1;
            const local = a * Math.max(min, Math.min(max, v));
            weights[i] = local / (1 + 4 * local);
        }
    }
    const weight = a / c;
    let previous = source;
    for (let step = 0; step < count; step++) {
        const next = (count - step) % 2 === 1 ? out : scratch;
        if (pressure && step === 0) {
            // The starting pressure is zero everywhere.
            for (let i = 0; i < source.length; i++) next[i] = source[i] * 0.25;
        } else {
            for (let row = 0; row < n * n; row += n) {
                const north = row === 0 ? n * (n - 1) : -n;
                const south = row + n === n * n ? -row : n;
                const last = row + n - 1;
                for (let i = row; i <= last; i++) {
                    const sum = previous[i === row ? last : i - 1] + previous[i === last ? row : i + 1] +
                        previous[i + north] + previous[i + south];
                    // Writing diffusion as a difference keeps a constant
                    // field constant, even where local viscosity changes.
                    next[i] = pressure ? (source[i] + sum) * 0.25
                        : source[i] + (viscosity ? weights[i] : weight) * (sum - 4 * source[i]);
                }
            }
        }
        previous = next;
    }
}

export function projectPeriodic(field, vx, vy, pressure, divergence) {
    const n = field.size, scale = field.referenceSize, land = field.land;
    for (let row = 0; row < n * n; row += n) {
        const north = row === 0 ? n * (n - 1) : -n;
        const south = row + n === n * n ? -row : n;
        const last = row + n - 1;
        for (let i = row; i <= last; i++) {
            const dx = vx[i === last ? row : i + 1] - vx[i === row ? last : i - 1];
            const dy = vy[i + south] - vy[i + north];
            divergence[i] = -0.5 * (dx + dy) / scale;
        }
    }
    relaxPeriodic(field, pressure, divergence, 'pressure', 1, 4);
    for (let row = 0; row < n * n; row += n) {
        const north = row === 0 ? n * (n - 1) : -n;
        const south = row + n === n * n ? -row : n;
        const last = row + n - 1;
        for (let i = row; i <= last; i++) {
            // A velocity of zero on dry ground must survive both pressure
            // projections. Only the wet fraction takes the pressure impulse.
            const wetScale = land ? scale * (1 - land[i]) : scale;
            vx[i] -= 0.5 * (pressure[i === last ? row : i + 1] - pressure[i === row ? last : i - 1]) * wetScale;
            vy[i] -= 0.5 * (pressure[i + south] - pressure[i + north]) * wetScale;
        }
    }
}

function sample(data, nw, ne, sw, se, u, v) {
    return (1 - v) * ((1 - u) * data[nw] + u * data[ne]) + v * ((1 - u) * data[sw] + u * data[se]);
}

// Split the displacement before adding the grid coordinate, as on WebGPU.
// This gives a subcell current the same fractional weights at every origin.
// Share the four taps for both velocity components or all three dye planes.
export function advectPeriodic(field, dt, vx, vy, from, to, from2, to2, from3, to3) {
    const n = field.size, scale = -dt * field.referenceSize;
    for (let y = 0, i = 0; y < n; y++) {
        for (let x = 0; x < n; x++, i++) {
            const dx = vx[i] * scale, dy = vy[i] * scale;
            const tx = Math.floor(dx), ty = Math.floor(dy);
            const u = dx - tx, v = dy - ty;
            const left = wrap(x + tx, n), top = wrap(y + ty, n);
            const right = left + 1 === n ? 0 : left + 1;
            const bottom = top + 1 === n ? 0 : top + 1;
            const nw = top * n + left, ne = top * n + right;
            const sw = bottom * n + left, se = bottom * n + right;
            to[i] = sample(from, nw, ne, sw, se, u, v);
            if (to2) to2[i] = sample(from2, nw, ne, sw, se, u, v);
            if (to3) to3[i] = sample(from3, nw, ne, sw, se, u, v);
        }
    }
}
