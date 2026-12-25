import config from '../config.js';
import { PERIODIC_RULES, wrap } from '../engine/topology.mjs';
import { advectPeriodic, projectPeriodic, relaxPeriodic } from './periodicFluid.mjs';

function pressureCell(p, div, i, n) {
    p[i] = (div[i] + (p[i + 1] + p[i - 1] + p[i + n] + p[i - n])) * 0.25;
}

export class FluidField {
    constructor(size, diffusion, viscosity, dt, scaleX, scaleY, settings = config) {
        this.config = settings;
        this.dyes = settings.DYES_ENABLED !== false;
        this.size = Math.round(size);
        // A larger ocean may have more cells at the same physical spacing.
        // Only the reference grid determines transport coefficients. The array
        // stride, boundaries and computational domain always use the real size.
        const reference = Number(settings.FLUID_REFERENCE_SIZE);
        this.referenceSize = Number.isFinite(reference) && reference > 2 ? reference : this.size;
        this.dt = dt;
        this.diffusion = diffusion;
        this.viscosity = viscosity;
        this.scaleX = scaleX; 
        this.scaleY = scaleY; 
        // Legacy wrapping copies ghost cells. A periodic world instead
        // assigns area to all n × n cells, including the four corners.
        this.periodic = settings.EVOLUTION_RULES >= PERIODIC_RULES;
        this.useWrapping = this.periodic;
        this.maxVelComponent = this.config.MAX_FLUID_VELOCITY_COMPONENT;
        this.viscosityField = null;

        this.densityR = new Float32Array(this.size * this.size);
        this.densityG = new Float32Array(this.size * this.size);
        this.densityB = new Float32Array(this.size * this.size);
        this.densityR0 = new Float32Array(this.size * this.size);
        this.densityG0 = new Float32Array(this.size * this.size);
        this.densityB0 = new Float32Array(this.size * this.size);

        this.Vx = new Float32Array(this.size * this.size);
        this.Vy = new Float32Array(this.size * this.size);
        this.Vx0 = new Float32Array(this.size * this.size);
        this.Vy0 = new Float32Array(this.size * this.size);

        // Scratch coefficient buffers for variable-viscosity solver path (reused to avoid per-step allocation).
        this._linSolveEffectiveA = new Float32Array(this.size * this.size);
        this._linSolveEffectiveCRecip = new Float32Array(this.size * this.size);

        this.iterations = 4; 

        /**
         * Active-tile tracking scaffold (phase 1 for sparse fluid architecture).
         *
         * This does not yet restrict solver compute to active tiles; it tracks spatial activity so
         * we can quantify sparsity and progressively migrate solver work to active regions.
         */
        this.activeTileSize = Math.max(1, Math.floor(Number(this.config.FLUID_ACTIVE_TILE_SIZE_CELLS) || 32));
        this.activeTileHalo = Math.max(0, Math.floor(Number(this.config.FLUID_ACTIVE_TILE_HALO_TILES) || 1));
        this.activeTileTtlMax = Math.max(1, Math.floor(Number(this.config.FLUID_ACTIVE_TILE_TTL_STEPS) || 12));
        this.activeTileCols = Math.max(1, Math.ceil(this.size / this.activeTileSize));
        this.activeTileRows = Math.max(1, Math.ceil(this.size / this.activeTileSize));
        this.totalActiveTiles = this.activeTileCols * this.activeTileRows;
        this.carrierTiles = this._createTileTracker(); // dye/creature/particle carriers -> full-res priority
        this.momentumTiles = this._createTileTracker(); // velocity-only regions -> lower-frequency priority
        this._domainRowBuckets = Array.from({ length: this.size }, () => []);
        this._domainTouchedRows = new Int32Array(this.size);
        this._domainTouchedCount = 0;
        this.coarseMomentumBlockSize = 2; // phase A scaffold: 2x2 momentum-only macro blocks
        this.fullDomain = this._normalizeDomain(null);
        this.lastStepPerf = {
            totalMs: 0,
            seedMomentumMs: 0,
            diffuseVelMs: 0,
            projectMs: 0,
            advectVelMs: 0,
            diffuseDensityMs: 0,
            advectDensityMs: 0,
            fadeMs: 0
        };
        this.lastActiveTileTelemetry = {
            carrierActiveTiles: 0,
            momentumTilesTotal: 0,
            momentumTilesNonCarrier: 0,
            coarseMomentumBlockSize: this.coarseMomentumBlockSize,
            coarseMomentumBlockCount: 0,
            coarseMomentumCoveragePct: 0,
            totalTiles: this.activeTileCols * this.activeTileRows,
            carrierPct: 0,
            momentumPct: 0,
            momentumNonCarrierPct: 0,
            carrierTouchedTiles: 0,
            momentumTouchedTiles: 0,
            sleepingCarrierTiles: 0,
            sleepingMomentumTiles: 0
        };
    }

    IX(x, y) {
        if (this.periodic) return wrap(Math.floor(x), this.size) + wrap(Math.floor(y), this.size) * this.size;
        if (this.useWrapping) {
            x = (Math.floor(x) % this.size + this.size) % this.size;
            y = (Math.floor(y) % this.size + this.size) % this.size;
        } else {
            x = Math.max(0, Math.min(x, this.size - 1));
            y = Math.max(0, Math.min(y, this.size - 1));
        }
        return Math.floor(x) + Math.floor(y) * this.size;
    }

    _tileKey(tx, ty) {
        const x = Math.max(0, Math.min(this.activeTileCols - 1, Math.floor(tx)));
        const y = Math.max(0, Math.min(this.activeTileRows - 1, Math.floor(ty)));
        return y * this.activeTileCols + x;
    }

    _tileTx(tileId) {
        return tileId % this.activeTileCols;
    }

    _tileTy(tileId) {
        return Math.floor(tileId / this.activeTileCols);
    }

    _createTileTracker() {
        return {
            ttl: new Uint16Array(this.totalActiveTiles),
            index: new Int32Array(this.totalActiveTiles).fill(-1),
            active: new Int32Array(this.totalActiveTiles),
            count: 0,
            touched: new Uint8Array(this.totalActiveTiles),
            touchedCount: 0
        };
    }

    _trackerHas(tracker, tileId) {
        return tracker.ttl[tileId] > 0;
    }

    _trackerActivate(tracker, tileId) {
        if (tracker.ttl[tileId] < this.activeTileTtlMax) tracker.ttl[tileId] = this.activeTileTtlMax;
        if (tracker.index[tileId] < 0) {
            const pos = tracker.count;
            tracker.active[pos] = tileId;
            tracker.index[tileId] = pos;
            tracker.count = pos + 1;
        }
        if (tracker.touched[tileId] === 0) {
            tracker.touched[tileId] = 1;
            tracker.touchedCount += 1;
        }
    }

    _trackerClearTouched(tracker) {
        const active = tracker.active;
        for (let i = 0; i < tracker.count; i++) {
            const tileId = active[i];
            tracker.touched[tileId] = 0;
        }
        tracker.touchedCount = 0;
    }

    _markTileByCoord(tileTracker, tx, ty) {
        if (!Number.isFinite(tx) || !Number.isFinite(ty)) return;
        const clampedTx = Math.max(0, Math.min(this.activeTileCols - 1, Math.floor(tx)));
        const clampedTy = Math.max(0, Math.min(this.activeTileRows - 1, Math.floor(ty)));
        const tileId = this._tileKey(clampedTx, clampedTy);
        this._trackerActivate(tileTracker, tileId);
    }

    _markTileAroundCell(tileTracker, gx, gy) {
        if (this.periodic) {
            if (!Number.isFinite(gx) || !Number.isFinite(gy)) return;
            gx = wrap(Math.floor(gx), this.size);
            gy = wrap(Math.floor(gy), this.size);
        }
        const tx = Math.floor((Math.max(0, Math.min(this.size - 1, Math.floor(gx))) / this.activeTileSize));
        const ty = Math.floor((Math.max(0, Math.min(this.size - 1, Math.floor(gy))) / this.activeTileSize));
        // Clip the rectangle once. Clamping each neighbour separately
        // repeats the edge tiles, and activation is idempotent until
        // decay. Keep the same first-hit row and column order.
        const halo = this.activeTileHalo, cols = this.activeTileCols;
        if (this.periodic && (tx < halo || ty < halo || tx + halo >= cols || ty + halo >= this.activeTileRows)) {
            const rows = this.activeTileRows;
            const height = Math.min(rows, 2 * halo + 1), width = Math.min(cols, 2 * halo + 1);
            for (let y = 0; y < height; y++) {
                const row = wrap(ty - halo + y, rows) * cols;
                for (let x = 0; x < width; x++) this._trackerActivate(tileTracker, row + wrap(tx - halo + x, cols));
            }
            return;
        }
        if (Number.isInteger(halo) && tx >= 0 && tx < cols && ty >= 0 && ty < this.activeTileRows) {
            const left = Math.max(0, tx - halo), right = Math.min(cols - 1, tx + halo);
            const bottom = Math.min(this.activeTileRows - 1, ty + halo);
            for (let y = Math.max(0, ty - halo); y <= bottom; y++) {
                const end = y * cols + right;
                for (let id = y * cols + left; id <= end; id++) this._trackerActivate(tileTracker, id);
            }
            return;
        }
        for (let oy = -this.activeTileHalo; oy <= this.activeTileHalo; oy++) {
            for (let ox = -this.activeTileHalo; ox <= this.activeTileHalo; ox++) {
                this._markTileByCoord(tileTracker, tx + ox, ty + oy);
            }
        }
    }

    /**
     * Mark carrier activity around a fluid-grid cell (gx,gy), including halo tiles.
     */
    markCarrierCell(gx, gy) {
        this._markTileAroundCell(this.carrierTiles, gx, gy);
    }

    /**
     * Mark momentum-only activity around a fluid-grid cell (gx,gy), including halo tiles.
     */
    markMomentumCell(gx, gy) {
        this._markTileAroundCell(this.momentumTiles, gx, gy);
    }

    /**
     * Seed carrier activity around creature centers before each fluid step.
     */
    seedCarrierTilesFromBodies(bodies) {
        if (!Array.isArray(bodies) || bodies.length === 0) return;
        for (const b of bodies) {
            if (!b || b.isUnstable) continue;
            const c = typeof b.getAveragePosition === 'function' ? b.getAveragePosition() : null;
            if (!c) continue;
            const gx = Math.floor((Number(c.x) || 0) / Math.max(1e-6, this.scaleX));
            const gy = Math.floor((Number(c.y) || 0) / Math.max(1e-6, this.scaleY));
            this.markCarrierCell(gx, gy);
        }
    }

    /**
     * Seed carrier activity around particles before each fluid step.
     */
    seedCarrierTilesFromParticles(particles) {
        if (!Array.isArray(particles) || particles.length === 0) return;
        for (const p of particles) {
            if (!p || p.life <= 0 || !p.pos) continue;
            const gx = Math.floor((Number(p.pos.x) || 0) / Math.max(1e-6, this.scaleX));
            const gy = Math.floor((Number(p.pos.y) || 0) / Math.max(1e-6, this.scaleY));
            this.markCarrierCell(gx, gy);
        }
    }

    /**
     * Mark momentum tiles from the evolved velocity field so "invisible currents" are represented
     * even when no fresh addVelocity() impulse happened this tick.
     */
    seedMomentumTilesFromVelocityField() {
        const threshold = Math.max(0, Number(this.config.FLUID_MOMENTUM_ACTIVITY_SPEED_THRESHOLD) || 0);
        if (threshold <= 0) return;
        const thresholdSq = threshold * threshold;
        const inset = this.periodic ? 0 : 1;
        const N = this.size;
        // A hit refreshes a complete tile and halo. Subsequent hits in this
        // tile have no effect. Preserve raster order of the first hit so tile
        // activation, expiry, and replay diagnostics remain identical.
        if (this.config.FLUID_FORCE_FULL_DOMAIN === true && this.activeTileSize > 1) {
            const step = this.activeTileSize;
            const seen = this._momentumRow ??= new Int32Array(this.activeTileCols);
            seen.fill(-1);
            const vx = this.Vx, vy = this.Vy;
            for (let y = inset; y < N - inset; y++) {
                const ty = Math.floor(y / step), row = y * N;
                for (let tx = 0; tx < seen.length; tx++) {
                    if (seen[tx] === ty) continue;
                    const end = row + Math.min(N - inset, (tx + 1) * step);
                    for (let i = row + Math.max(inset, tx * step); i < end; i++) {
                        if (vx[i] * vx[i] + vy[i] * vy[i] >= thresholdSq) {
                            this.markMomentumCell(i - row, y);
                            seen[tx] = ty;
                            break;
                        }
                    }
                }
            }
            return;
        }
        for (let y = inset; y < N - inset; y++) {
            let idx = y * N + inset;
            const rowEnd = y * N + N - inset;
            while (idx < rowEnd) {
                const vx = this.Vx[idx];
                const vy = this.Vy[idx];
                if ((vx * vx + vy * vy) >= thresholdSq) {
                    const gx = idx % N;
                    this.markMomentumCell(gx, y);
                }
                idx++;
            }
        }
    }

    _decayTileMap(tileTracker) {
        let sleeping = 0;
        let i = 0;
        while (i < tileTracker.count) {
            const tileId = tileTracker.active[i];
            const ttl = tileTracker.ttl[tileId];
            if (ttl <= 1) {
                tileTracker.ttl[tileId] = 0;
                const lastIdx = tileTracker.count - 1;
                const lastTileId = tileTracker.active[lastIdx];
                tileTracker.active[i] = lastTileId;
                tileTracker.index[lastTileId] = i;
                // Clear after the swap so the last tile can wake again even
                // when it was its own swap partner.
                tileTracker.index[tileId] = -1;
                tileTracker.touched[tileId] = 0;
                tileTracker.count = lastIdx;
                sleeping += 1;
                continue;
            }
            tileTracker.ttl[tileId] = ttl - 1;
            i += 1;
        }
        return sleeping;
    }

    /**
     * Phase A scaffold for coarse momentum-only processing:
     * group momentum-non-carrier tiles into 2x2 macro blocks and report coverage telemetry.
     */
    _collectCoarseMomentumBlocks() {
        const blockSize = Math.max(2, Math.floor(Number(this.coarseMomentumBlockSize) || 2));
        const blocks = new Set();
        for (let i = 0; i < this.momentumTiles.count; i++) {
            const key = this.momentumTiles.active[i];
            if (this._trackerHas(this.carrierTiles, key)) continue;
            const tx = this._tileTx(key);
            const ty = this._tileTy(key);
            const bx = Math.floor(tx / blockSize);
            const by = Math.floor(ty / blockSize);
            blocks.add(this._tileKey(bx, by));
        }

        const coarseMomentumBlockCount = blocks.size;
        const totalTiles = Math.max(1, this.activeTileCols * this.activeTileRows);
        const approxCoveredTiles = Math.min(totalTiles, coarseMomentumBlockCount * blockSize * blockSize);
        return {
            coarseMomentumBlockSize: blockSize,
            coarseMomentumBlockCount,
            coarseMomentumCoveragePct: approxCoveredTiles / totalTiles
        };
    }

    _finalizeActiveTileTelemetry() {
        const sleepingCarrierTiles = this._decayTileMap(this.carrierTiles);
        const sleepingMomentumTiles = this._decayTileMap(this.momentumTiles);

        const totalTiles = Math.max(1, this.activeTileCols * this.activeTileRows);
        const carrierActiveTiles = this.carrierTiles.count;
        const momentumTilesTotal = this.momentumTiles.count;
        let momentumTilesNonCarrier = 0;
        for (let i = 0; i < this.momentumTiles.count; i++) {
            const key = this.momentumTiles.active[i];
            if (!this._trackerHas(this.carrierTiles, key)) momentumTilesNonCarrier++;
        }
        const coarse = this._collectCoarseMomentumBlocks();
        this.lastActiveTileTelemetry = {
            carrierActiveTiles,
            momentumTilesTotal,
            momentumTilesNonCarrier,
            coarseMomentumBlockSize: coarse.coarseMomentumBlockSize,
            coarseMomentumBlockCount: coarse.coarseMomentumBlockCount,
            coarseMomentumCoveragePct: coarse.coarseMomentumCoveragePct,
            totalTiles,
            carrierPct: carrierActiveTiles / totalTiles,
            momentumPct: momentumTilesTotal / totalTiles,
            momentumNonCarrierPct: momentumTilesNonCarrier / totalTiles,
            carrierTouchedTiles: this.carrierTiles.touchedCount,
            momentumTouchedTiles: this.momentumTiles.touchedCount,
            sleepingCarrierTiles,
            sleepingMomentumTiles
        };
        this._trackerClearTouched(this.carrierTiles);
        this._trackerClearTouched(this.momentumTiles);
    }

    getActiveTileTelemetry() {
        return { ...this.lastActiveTileTelemetry };
    }

    getLastStepPerf() {
        return { ...this.lastStepPerf };
    }

    getActiveTileDebugCells(maxCells = 30000) {
        const out = [];
        const limit = Math.max(0, Math.floor(Number(maxCells) || 0));
        const seen = new Set();

        for (let i = 0; i < this.carrierTiles.count; i++) {
            if (limit > 0 && out.length >= limit) break;
            const key = this.carrierTiles.active[i];
            const tx = this._tileTx(key);
            const ty = this._tileTy(key);
            seen.add(key);
            out.push({ tx, ty, kind: 'carrier' });
        }

        for (let i = 0; i < this.momentumTiles.count; i++) {
            if (limit > 0 && out.length >= limit) break;
            const key = this.momentumTiles.active[i];
            if (seen.has(key)) continue;
            const tx = this._tileTx(key);
            const ty = this._tileTy(key);
            out.push({ tx, ty, kind: 'momentumOnly' });
        }

        return {
            tileSizeCells: this.activeTileSize,
            cells: out,
            truncated: limit > 0 && out.length >= limit
        };
    }

    addDensity(x, y, emitterR, emitterG, emitterB, emissionStrength) {
        if (this.dyes === false) return;
        const idx = this.IX(x, y);
        this.markCarrierCell(x, y);
        const normalizedEmissionEffect = (emissionStrength / 50.0) * this.config.DYE_PULL_RATE;
        this.densityR[idx] = Math.max(0, Math.min(255, this.densityR[idx] + (emitterR - this.densityR[idx]) * normalizedEmissionEffect));
        this.densityG[idx] = Math.max(0, Math.min(255, this.densityG[idx] + (emitterG - this.densityG[idx]) * normalizedEmissionEffect));
        this.densityB[idx] = Math.max(0, Math.min(255, this.densityB[idx] + (emitterB - this.densityB[idx]) * normalizedEmissionEffect));
    }

    _finiteOrZero(value) {
        const n = Number(value);
        return Number.isFinite(n) ? n : 0;
    }

    _clampVelocityComponent(value) {
        const safeMax = Math.max(0, Number(this.maxVelComponent) || 0);
        const v = this._finiteOrZero(value);
        return Math.max(-safeMax, Math.min(v, safeMax));
    }

    addVelocity(x, y, amountX, amountY) {
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;

        const ax = this._finiteOrZero(amountX);
        const ay = this._finiteOrZero(amountY);
        if (Math.abs(ax) <= 1e-9 && Math.abs(ay) <= 1e-9) return;

        const idx = this.IX(x, y);
        const baseX = this._clampVelocityComponent(this.Vx[idx]);
        const baseY = this._clampVelocityComponent(this.Vy[idx]);
        const nextX = this._clampVelocityComponent(baseX + ax);
        const nextY = this._clampVelocityComponent(baseY + ay);

        if (Math.abs(nextX - baseX) <= 1e-12 && Math.abs(nextY - baseY) <= 1e-12) return;

        this.markMomentumCell(x, y);
        this.Vx[idx] = nextX;
        this.Vy[idx] = nextY;
    }

    clampVelocityComponents(arr) {
        const limit = this.maxVelComponent, low = -limit;
        // Almost all these velocities are already in range. Skip
        // the store and the two Math calls for these Float32 values. Preserve
        // the original handling of NaN, non-positive limits and signed zero.
        const inPlace = limit > 0 && arr instanceof Float32Array;
        for (let i = 0; i < arr.length; i++) {
            const value = arr[i];
            if (inPlace && value >= low && value <= limit) continue;
            arr[i] = Math.max(low, Math.min(value, limit));
        }
    }

    _getSolverIterationsForField(field_type) {
        const fallback = Math.max(1, Math.floor(Number(this.iterations) || 4));

        if (field_type === 'velX' || field_type === 'velY') {
            return Math.max(1, Math.floor(Number(this.config.FLUID_SOLVER_ITERATIONS_VELOCITY) || fallback));
        }
        if (field_type === 'pressure') {
            return Math.max(1, Math.floor(Number(this.config.FLUID_SOLVER_ITERATIONS_PRESSURE) || fallback));
        }
        if (field_type === 'density') {
            return Math.max(1, Math.floor(Number(this.config.FLUID_SOLVER_ITERATIONS_DENSITY) || fallback));
        }
        return fallback;
    }

    _normalizeDomain(domainLike) {
        const N = this.size;
        const inset = this.periodic ? 0 : 1;
        const maxCell = N - 1 - inset;
        if (domainLike && domainLike.rowSpans instanceof Map) return domainLike;

        const xMin = domainLike ? Math.max(inset, Math.min(maxCell, Math.floor(domainLike.xMin))) : inset;
        const xMax = domainLike ? Math.max(xMin, Math.min(maxCell, Math.floor(domainLike.xMax))) : maxCell;
        const yMin = domainLike ? Math.max(inset, Math.min(maxCell, Math.floor(domainLike.yMin))) : inset;
        const yMax = domainLike ? Math.max(yMin, Math.min(maxCell, Math.floor(domainLike.yMax))) : maxCell;
        const rowSpans = new Map();
        for (let y = yMin; y <= yMax; y++) rowSpans.set(y, [[xMin, xMax]]);
        return { rowSpans, xMin, xMax, yMin, yMax, _compiledRows: null };
    }

    _compileDomain(domainLike) {
        const domain = this._normalizeDomain(domainLike);
        if (Array.isArray(domain._compiledRows)) return domain;
        const rows = [];
        for (const [y, spans] of domain.rowSpans.entries()) rows.push([y, spans]);
        domain._compiledRows = rows;
        return domain;
    }

    _forEachDomainSpan(domainLike, fn) {
        const domain = this._compileDomain(domainLike);
        for (let r = 0; r < domain._compiledRows.length; r++) {
            const [y, spans] = domain._compiledRows[r];
            for (let s = 0; s < spans.length; s++) {
                const span = spans[s];
                fn(y, span[0], span[1]);
            }
        }
    }

    lin_solve(b, x, x0, a_global_param, c_global_param, field_type, base_diff_rate, dt_param, bounds = null) {
        if (this.periodic) return relaxPeriodic(this, x, x0, field_type, a_global_param, c_global_param);
        const N = this.size;
        const domain = this._compileDomain(bounds);
        const cRecipGlobal = 1.0 / c_global_param;
        const solverIterations = this._getSolverIterationsForField(field_type);

        const isVelocityField = (field_type === 'velX' || field_type === 'velY');
        const viscosityField = (isVelocityField && this.viscosityField) ? this.viscosityField : null;

        if (!viscosityField) {
            for (let k_iter = 0; k_iter < solverIterations; k_iter++) {
                for (let r = 0; r < domain._compiledRows.length; r++) {
                    const [j, spans] = domain._compiledRows[r];
                    for (let s = 0; s < spans.length; s++) {
                        const span = spans[s];
                        let idx = j * N + span[0];
                        const rowEnd = j * N + span[1] + 1;
                        while (idx < rowEnd) {
                            x[idx] = (x0[idx] + a_global_param * (x[idx + 1] + x[idx - 1] + x[idx + N] + x[idx - N])) * cRecipGlobal;
                            idx++;
                        }
                    }
                }
                this.set_bnd(b, x);
            }
            return;
        }

        const minVisc = Number(this.config.MIN_VISCOSITY_MULTIPLIER);
        const maxVisc = Number(this.config.MAX_VISCOSITY_MULTIPLIER);
        const gridFactor = (this.referenceSize - 2) ** 2;
        const baseScale = dt_param * base_diff_rate * gridFactor;

        const effectiveAByIdx = this._linSolveEffectiveA;
        const effectiveCRecipByIdx = this._linSolveEffectiveCRecip;

        // Build local coefficients once; reuse across all Gauss-Seidel iterations in this solve.
        for (let r = 0; r < domain._compiledRows.length; r++) {
            const [j, spans] = domain._compiledRows[r];
            for (let s = 0; s < spans.length; s++) {
                const span = spans[s];
                let idx = j * N + span[0];
                const rowEnd = j * N + span[1] + 1;
                while (idx < rowEnd) {
                    let localMultiplier = viscosityField[idx];
                    if (!Number.isFinite(localMultiplier)) localMultiplier = 1;
                    if (localMultiplier < minVisc) localMultiplier = minVisc;
                    else if (localMultiplier > maxVisc) localMultiplier = maxVisc;

                    const effectiveA = baseScale * localMultiplier;
                    effectiveAByIdx[idx] = effectiveA;
                    effectiveCRecipByIdx[idx] = 1.0 / (1 + 4 * effectiveA);
                    idx++;
                }
            }
        }

        for (let k_iter = 0; k_iter < solverIterations; k_iter++) {
            for (let r = 0; r < domain._compiledRows.length; r++) {
                const [j, spans] = domain._compiledRows[r];
                for (let s = 0; s < spans.length; s++) {
                    const span = spans[s];
                    let idx = j * N + span[0];
                    const rowEnd = j * N + span[1] + 1;
                    while (idx < rowEnd) {
                        const effectiveA = effectiveAByIdx[idx];
                        const effectiveCRecip = effectiveCRecipByIdx[idx];
                        x[idx] = (x0[idx] + effectiveA * (x[idx + 1] + x[idx - 1] + x[idx + N] + x[idx - N])) * effectiveCRecip;
                        idx++;
                    }
                }
            }
            this.set_bnd(b, x);
        }
    }

    diffuse(b, x_out, x_in, base_diff_rate, dt, field_type = 'density', bounds = null) {
        const a_global = dt * base_diff_rate * (this.referenceSize - 2) * (this.referenceSize - 2);
        this.lin_solve(b, x_out, x_in, a_global, 1 + 4 * a_global, field_type, base_diff_rate, dt, bounds);
    }

    // Independent planes can advance together without changing the
    // Gauss-Seidel order within any plane. Keep the west neighbour in a
    // register. fround is essential: the scalar loop reads a Float32 store.
    // The upper row leads the lower by one cell in both diffusion loops.
    // This makes their updates independent: the new north value is ready
    // and the south value is still from the preceding iteration.
    _diffuseVelocityFull() {
        const n = this.size, vx = this.Vx0, vy = this.Vy0, sx = this.Vx, sy = this.Vy;
        const a = this._linSolveEffectiveA, c = this._linSolveEffectiveCRecip;
        const viscosity = this.viscosityField;
        const min = Number(this.config.MIN_VISCOSITY_MULTIPLIER);
        const max = Number(this.config.MAX_VISCOSITY_MULTIPLIER);
        const scale = this.dt * this.viscosity * (this.referenceSize - 2) ** 2;
        // The two components share this tick's viscosity, including any
        // local edits. Compute both rounded coefficients once per cell.
        for (let row = n; row < n * (n - 1); row += n) {
            for (let i = row + 1; i < row + n - 1; i++) {
                let v = viscosity[i];
                if (!Number.isFinite(v)) v = 1;
                if (v < min) v = min;
                else if (v > max) v = max;
                const weight = scale * v;
                a[i] = weight;
                c[i] = 1 / (1 + 4 * weight);
            }
        }
        const count = this._getSolverIterationsForField('velX');
        for (let k = 0; k < count; k++) {
            let row = n;
            for (; row < n * (n - 2); row += 2 * n) {
                let i = row + 1, j = row + n + 1;
                let ux = Math.fround((sx[i] + a[i] * (vx[i + 1] + vx[row] + vx[i + n] + vx[i - n])) * c[i]);
                let uy = Math.fround((sy[i] + a[i] * (vy[i + 1] + vy[row] + vy[i + n] + vy[i - n])) * c[i]);
                vx[i] = ux;
                vy[i] = uy;
                let lx = vx[j - 1], ly = vy[j - 1];
                for (++i; i < row + n - 1; i++, j++) {
                    lx = Math.fround((sx[j] + a[j] * (vx[j + 1] + lx + vx[j + n] + ux)) * c[j]);
                    ly = Math.fround((sy[j] + a[j] * (vy[j + 1] + ly + vy[j + n] + uy)) * c[j]);
                    ux = Math.fround((sx[i] + a[i] * (vx[i + 1] + ux + vx[i + n] + vx[i - n])) * c[i]);
                    uy = Math.fround((sy[i] + a[i] * (vy[i + 1] + uy + vy[i + n] + vy[i - n])) * c[i]);
                    vx[i] = ux;
                    vy[i] = uy;
                    vx[j] = lx;
                    vy[j] = ly;
                }
                vx[j] = Math.fround((sx[j] + a[j] * (vx[j + 1] + lx + vx[j + n] + ux)) * c[j]);
                vy[j] = Math.fround((sy[j] + a[j] * (vy[j + 1] + ly + vy[j + n] + uy)) * c[j]);
            }
            if (row < n * (n - 1)) {
                let wx = vx[row], wy = vy[row];
                for (let i = row + 1; i < row + n - 1; i++) {
                    const w = a[i], inv = c[i];
                    wx = Math.fround((sx[i] + w * (vx[i + 1] + wx + vx[i + n] + vx[i - n])) * inv);
                    wy = Math.fround((sy[i] + w * (vy[i + 1] + wy + vy[i + n] + vy[i - n])) * inv);
                    vx[i] = wx;
                    vy[i] = wy;
                }
            }
            this.set_bnd(1, vx);
            this.set_bnd(2, vy);
        }
    }

    _diffuseDyeFull() {
        const n = this.size, r = this.densityR0, g = this.densityG0, b = this.densityB0;
        const sr = this.densityR, sg = this.densityG, sb = this.densityB;
        const a = this.dt * this.diffusion * (this.referenceSize - 2) * (this.referenceSize - 2);
        const inv = 1 / (1 + 4 * a);
        const count = this._getSolverIterationsForField('density');
        for (let k = 0; k < count; k++) {
            let row = n;
            for (; row < n * (n - 2); row += 2 * n) {
                let i = row + 1, j = row + n + 1;
                let ur = Math.fround((sr[i] + a * (r[i + 1] + r[row] + r[i + n] + r[i - n])) * inv);
                let ug = Math.fround((sg[i] + a * (g[i + 1] + g[row] + g[i + n] + g[i - n])) * inv);
                let ub = Math.fround((sb[i] + a * (b[i + 1] + b[row] + b[i + n] + b[i - n])) * inv);
                r[i] = ur;
                g[i] = ug;
                b[i] = ub;
                let lr = r[j - 1], lg = g[j - 1], lb = b[j - 1];
                for (++i; i < row + n - 1; i++, j++) {
                    lr = Math.fround((sr[j] + a * (r[j + 1] + lr + r[j + n] + ur)) * inv);
                    lg = Math.fround((sg[j] + a * (g[j + 1] + lg + g[j + n] + ug)) * inv);
                    lb = Math.fround((sb[j] + a * (b[j + 1] + lb + b[j + n] + ub)) * inv);
                    ur = Math.fround((sr[i] + a * (r[i + 1] + ur + r[i + n] + r[i - n])) * inv);
                    ug = Math.fround((sg[i] + a * (g[i + 1] + ug + g[i + n] + g[i - n])) * inv);
                    ub = Math.fround((sb[i] + a * (b[i + 1] + ub + b[i + n] + b[i - n])) * inv);
                    r[i] = ur;
                    g[i] = ug;
                    b[i] = ub;
                    r[j] = lr;
                    g[j] = lg;
                    b[j] = lb;
                }
                r[j] = Math.fround((sr[j] + a * (r[j + 1] + lr + r[j + n] + ur)) * inv);
                g[j] = Math.fround((sg[j] + a * (g[j + 1] + lg + g[j + n] + ug)) * inv);
                b[j] = Math.fround((sb[j] + a * (b[j + 1] + lb + b[j + n] + ub)) * inv);
            }
            if (row < n * (n - 1)) {
                let wr = r[row], wg = g[row], wb = b[row];
                for (let i = row + 1; i < row + n - 1; i++) {
                    wr = Math.fround((sr[i] + a * (r[i + 1] + wr + r[i + n] + r[i - n])) * inv);
                    wg = Math.fround((sg[i] + a * (g[i + 1] + wg + g[i + n] + g[i - n])) * inv);
                    wb = Math.fround((sb[i] + a * (b[i + 1] + wb + b[i + n] + b[i - n])) * inv);
                    r[i] = wr;
                    g[i] = wg;
                    b[i] = wb;
                }
            }
            this.set_bnd(0, r);
            this.set_bnd(0, g);
            this.set_bnd(0, b);
        }
    }

    _solvePressureFull(p, div) {
        const n = this.size, count = this._getSolverIterationsForField('pressure');
        for (let k = 0; k < count; k++) {
            let row = n;
            // Stagger the four rows by one column apiece. Short scalar
            // triangles lead in and out of each block. East and south are
            // still old, west and north already rounded to this iteration.
            for (; row < n * (n - 4); row += 4 * n) {
                const b = row + n, c = b + n, d = c + n;
                pressureCell(p, div, row + 1, n);
                pressureCell(p, div, row + 2, n);
                pressureCell(p, div, row + 3, n);
                pressureCell(p, div, b + 1, n);
                pressureCell(p, div, b + 2, n);
                pressureCell(p, div, c + 1, n);
                let wa = p[row + 3], wb = p[b + 2], wc = p[c + 1], wd = p[d];
                for (let i = row + 4; i < b - 1; i++) {
                    const j = i + n - 1, k = j + n - 1, l = k + n - 1;
                    wd = Math.fround((div[l] + (p[l + 1] + wd + p[l + n] + wc)) * 0.25);
                    wc = Math.fround((div[k] + (p[k + 1] + wc + p[k + n] + wb)) * 0.25);
                    wb = Math.fround((div[j] + (p[j + 1] + wb + p[j + n] + wa)) * 0.25);
                    wa = Math.fround((div[i] + (p[i + 1] + wa + p[i + n] + p[i - n])) * 0.25);
                    p[i] = wa;
                    p[j] = wb;
                    p[k] = wc;
                    p[l] = wd;
                }
                pressureCell(p, div, c - 2, n);
                pressureCell(p, div, d - 3, n);
                pressureCell(p, div, d - 2, n);
                pressureCell(p, div, d + n - 4, n);
                pressureCell(p, div, d + n - 3, n);
                pressureCell(p, div, d + n - 2, n);
            }
            for (; row < n * (n - 1); row += n) {
                let west = p[row];
                for (let i = row + 1; i < row + n - 1; i++) {
                    west = Math.fround((div[i] + (p[i + 1] + west + p[i + n] + p[i - n])) * 0.25);
                    p[i] = west;
                }
            }
            this.set_bnd(0, p);
        }
    }

    project(velocX_in_out, velocY_in_out, p_temp, div_temp, bounds = null) {
        if (this.periodic) return projectPeriodic(this, velocX_in_out, velocY_in_out, p_temp, div_temp);
        const N = this.size;
        const domain = this._compileDomain(bounds);

        for (let r = 0; r < domain._compiledRows.length; r++) {
            const [j, spans] = domain._compiledRows[r];
            for (let s = 0; s < spans.length; s++) {
                const span = spans[s];
                let idx = j * N + span[0];
                const rowEnd = j * N + span[1] + 1;
                while (idx < rowEnd) {
                    div_temp[idx] = -0.5 * (velocX_in_out[idx + 1] - velocX_in_out[idx - 1] + velocY_in_out[idx + N] - velocY_in_out[idx - N]) / this.referenceSize;
                    p_temp[idx] = 0;
                    idx++;
                }
            }
        }

        this.set_bnd(0, div_temp);
        this.set_bnd(0, p_temp);
        if (domain === this.fullDomain) this._solvePressureFull(p_temp, div_temp);
        else this.lin_solve(0, p_temp, div_temp, 1, 4, 'pressure', 0, 0, bounds);

        for (let r = 0; r < domain._compiledRows.length; r++) {
            const [j, spans] = domain._compiledRows[r];
            for (let s = 0; s < spans.length; s++) {
                const span = spans[s];
                let idx = j * N + span[0];
                const rowEnd = j * N + span[1] + 1;
                while (idx < rowEnd) {
                    velocX_in_out[idx] -= 0.5 * (p_temp[idx + 1] - p_temp[idx - 1]) * this.referenceSize;
                    velocY_in_out[idx] -= 0.5 * (p_temp[idx + N] - p_temp[idx - N]) * this.referenceSize;
                    idx++;
                }
            }
        }

        this.set_bnd(1, velocX_in_out);
        this.set_bnd(2, velocY_in_out);
    }

    // For a paired velocity pass, d_in is the X source and pairedY is the Y destination.
    advect(b, d_out, d_in, velocX_source, velocY_source, dt, bounds = null, pairedY = null) {
        if (this.periodic)
            return advectPeriodic(this, dt, velocX_source, velocY_source, d_in, d_out, velocY_source, pairedY);
        const N = this.size;
        const domain = this._compileDomain(bounds);
        const dtx_scaled = dt * this.referenceSize;
        const dty_scaled = dt * this.referenceSize;

        for (let r = 0; r < domain._compiledRows.length; r++) {
            const [j_cell, spans] = domain._compiledRows[r];
            for (let s = 0; s < spans.length; s++) {
                const span = spans[s];
                let current_idx = j_cell * N + span[0];
                const rowEnd = j_cell * N + span[1] + 1;

                for (let i_cell = span[0]; current_idx < rowEnd; i_cell++, current_idx++) {
                    let x = i_cell - (dtx_scaled * velocX_source[current_idx]);
                    let y = j_cell - (dty_scaled * velocY_source[current_idx]);

                    let i0, i1, j0, j1;
                    if (this.useWrapping) {
                        x = (x % N + N) % N;
                        y = (y % N + N) % N;
                        i0 = Math.floor(x);
                        j0 = Math.floor(y);
                        i1 = (i0 + 1) % N;
                        j1 = (j0 + 1) % N;
                    } else {
                        if (x < 0.5) x = 0.5;
                        else if (x > N - 1.5) x = N - 1.5;
                        i0 = Math.floor(x);
                        i1 = i0 + 1;

                        if (y < 0.5) y = 0.5;
                        else if (y > N - 1.5) y = N - 1.5;
                        j0 = Math.floor(y);
                        j1 = j0 + 1;
                    }

                    const s1 = x - i0;
                    const s0 = 1.0 - s1;
                    const t1 = y - j0;
                    const t0 = 1.0 - t1;

                    const idx00 = i0 + j0 * N;
                    const idx01 = i0 + j1 * N;
                    const idx10 = i1 + j0 * N;
                    const idx11 = i1 + j1 * N;

                    d_out[current_idx] = s0 * (t0 * d_in[idx00] + t1 * d_in[idx01]) +
                                         s1 * (t0 * d_in[idx10] + t1 * d_in[idx11]);
                    // Both velocity components follow the same trajectory.
                    if (pairedY) {
                        pairedY[current_idx] = s0 * (t0 * velocY_source[idx00] + t1 * velocY_source[idx01]) +
                                               s1 * (t0 * velocY_source[idx10] + t1 * velocY_source[idx11]);
                    }
                }
            }
        }

        this.set_bnd(b, d_out);
        if (pairedY) this.set_bnd(2, pairedY);
    }

    advectDensityRGB(bounds = null) {
        if (this.periodic)
            return advectPeriodic(this, this.dt, this.Vx, this.Vy, this.densityR0, this.densityR,
                this.densityG0, this.densityG, this.densityB0, this.densityB);
        const N = this.size;
        const domain = this._compileDomain(bounds);
        const dtx_scaled = this.dt * this.referenceSize;
        const dty_scaled = this.dt * this.referenceSize;

        const rOut = this.densityR;
        const gOut = this.densityG;
        const bOut = this.densityB;
        const rIn = this.densityR0;
        const gIn = this.densityG0;
        const bIn = this.densityB0;
        const vxSrc = this.Vx;
        const vySrc = this.Vy;

        for (let rr = 0; rr < domain._compiledRows.length; rr++) {
            const [j_cell, spans] = domain._compiledRows[rr];
            for (let s = 0; s < spans.length; s++) {
                const span = spans[s];
                let current_idx = j_cell * N + span[0];
                const rowEnd = j_cell * N + span[1] + 1;

                for (let i_cell = span[0]; current_idx < rowEnd; i_cell++, current_idx++) {
                    let x = i_cell - (dtx_scaled * vxSrc[current_idx]);
                    let y = j_cell - (dty_scaled * vySrc[current_idx]);

                    let i0, i1, j0, j1;
                    if (this.useWrapping) {
                        x = (x % N + N) % N;
                        y = (y % N + N) % N;
                        i0 = Math.floor(x);
                        j0 = Math.floor(y);
                        i1 = (i0 + 1) % N;
                        j1 = (j0 + 1) % N;
                    } else {
                        if (x < 0.5) x = 0.5;
                        else if (x > N - 1.5) x = N - 1.5;
                        i0 = Math.floor(x);
                        i1 = i0 + 1;

                        if (y < 0.5) y = 0.5;
                        else if (y > N - 1.5) y = N - 1.5;
                        j0 = Math.floor(y);
                        j1 = j0 + 1;
                    }

                    const s1 = x - i0;
                    const s0 = 1.0 - s1;
                    const t1 = y - j0;
                    const t0 = 1.0 - t1;

                    const idx00 = i0 + j0 * N;
                    const idx01 = i0 + j1 * N;
                    const idx10 = i1 + j0 * N;
                    const idx11 = i1 + j1 * N;

                    rOut[current_idx] = s0 * (t0 * rIn[idx00] + t1 * rIn[idx01]) + s1 * (t0 * rIn[idx10] + t1 * rIn[idx11]);
                    gOut[current_idx] = s0 * (t0 * gIn[idx00] + t1 * gIn[idx01]) + s1 * (t0 * gIn[idx10] + t1 * gIn[idx11]);
                    bOut[current_idx] = s0 * (t0 * bIn[idx00] + t1 * bIn[idx01]) + s1 * (t0 * bIn[idx10] + t1 * bIn[idx11]);
                }
            }
        }

        this.set_bnd(0, rOut);
        this.set_bnd(0, gOut);
        this.set_bnd(0, bOut);
    }

    set_bnd(b, x_arr) {
        if (this.periodic) return;
        const N = this.size;
        const NMinus1 = N - 1;
        const NMinus2 = N - 2;

        const sanitizeBoundary = (value) => {
            if (b === 1 || b === 2) return this._clampVelocityComponent(value);
            return this._finiteOrZero(value);
        };

        if (this.useWrapping) {
            for (let i = 1; i < NMinus1; i++) {
                x_arr[i] = sanitizeBoundary(x_arr[i + NMinus2 * N]);
                x_arr[i + NMinus1 * N] = sanitizeBoundary(x_arr[i + N]);
            }
            for (let j = 1; j < NMinus1; j++) {
                const row = j * N;
                x_arr[row] = sanitizeBoundary(x_arr[row + NMinus2]);
                x_arr[row + NMinus1] = sanitizeBoundary(x_arr[row + 1]);
            }

            x_arr[0] = sanitizeBoundary(0.5 * (x_arr[1] + x_arr[N]));
            x_arr[NMinus1 * N] = sanitizeBoundary(0.5 * (x_arr[NMinus1 * N + 1] + x_arr[NMinus2 * N]));
            x_arr[NMinus1] = sanitizeBoundary(0.5 * (x_arr[NMinus2] + x_arr[NMinus1 + N]));
            x_arr[N * N - 1] = sanitizeBoundary(0.5 * (x_arr[N * N - 2] + x_arr[N * (NMinus1 - 1) + NMinus1]));
            return;
        }

        const invertY = b === 2;
        const invertX = b === 1;

        for (let i = 1; i < NMinus1; i++) {
            x_arr[i] = sanitizeBoundary(invertY ? -x_arr[i + N] : x_arr[i + N]);
            const bottomIdx = i + NMinus1 * N;
            x_arr[bottomIdx] = sanitizeBoundary(invertY ? -x_arr[i + NMinus2 * N] : x_arr[i + NMinus2 * N]);
        }
        for (let j = 1; j < NMinus1; j++) {
            const row = j * N;
            x_arr[row] = sanitizeBoundary(invertX ? -x_arr[row + 1] : x_arr[row + 1]);
            const rightIdx = row + NMinus1;
            x_arr[rightIdx] = sanitizeBoundary(invertX ? -x_arr[row + NMinus2] : x_arr[row + NMinus2]);
        }

        x_arr[0] = sanitizeBoundary(0.5 * (x_arr[1] + x_arr[N]));
        x_arr[NMinus1] = sanitizeBoundary(0.5 * (x_arr[NMinus2] + x_arr[NMinus1 + N]));
        x_arr[NMinus1 * N] = sanitizeBoundary(0.5 * (x_arr[NMinus1 * N + 1] + x_arr[NMinus2 * N]));
        x_arr[N * N - 1] = sanitizeBoundary(0.5 * (x_arr[N * N - 2] + x_arr[N * (NMinus1 - 1) + NMinus1]));
    }

    /**
     * Build a sparse cell-domain from active tiles (row -> merged [x0,x1] spans).
     */
    _buildSparseDomainFromTiles(tileMap) {
        if (!tileMap) return null;
        const hasTracker = Number.isFinite(tileMap.count) && tileMap.active;
        if (hasTracker && tileMap.count <= 0) return null;
        if (!hasTracker && tileMap.size === 0) return null;

        const maxCell = this.size - 2;
        const pad = Math.max(1, this.activeTileSize);

        const buckets = this._domainRowBuckets;
        const touchedRows = this._domainTouchedRows;
        let touchedCount = 0;

        const pushSpanForRow = (y, x0, x1) => {
            const list = buckets[y];
            if (list.length === 0) touchedRows[touchedCount++] = y;
            list.push([x0, x1]);
        };

        if (hasTracker) {
            for (let i = 0; i < tileMap.count; i++) {
                const key = tileMap.active[i];
                const tx = this._tileTx(key);
                const ty = this._tileTy(key);

                const x0 = Math.max(1, (tx * this.activeTileSize) - pad);
                const x1 = Math.min(maxCell, ((tx + 1) * this.activeTileSize) + pad);
                const y0 = Math.max(1, (ty * this.activeTileSize) - pad);
                const y1 = Math.min(maxCell, ((ty + 1) * this.activeTileSize) + pad);

                for (let y = y0; y <= y1; y++) pushSpanForRow(y, x0, x1);
            }
        } else {
            for (const key of tileMap.keys()) {
                let tx;
                let ty;
                if (typeof key === 'string') {
                    const parts = key.split(':');
                    if (parts.length !== 2) continue;
                    tx = Math.floor(Number(parts[0]));
                    ty = Math.floor(Number(parts[1]));
                    if (!Number.isFinite(tx) || !Number.isFinite(ty)) continue;
                } else {
                    tx = this._tileTx(Number(key));
                    ty = this._tileTy(Number(key));
                }

                const x0 = Math.max(1, (tx * this.activeTileSize) - pad);
                const x1 = Math.min(maxCell, ((tx + 1) * this.activeTileSize) + pad);
                const y0 = Math.max(1, (ty * this.activeTileSize) - pad);
                const y1 = Math.min(maxCell, ((ty + 1) * this.activeTileSize) + pad);

                for (let y = y0; y <= y1; y++) pushSpanForRow(y, x0, x1);
            }
        }

        if (touchedCount === 0) return null;

        let xMin = Infinity;
        let yMin = Infinity;
        let xMax = -Infinity;
        let yMax = -Infinity;
        const rowSpans = new Map();

        for (let i = 0; i < touchedCount; i++) {
            const y = touchedRows[i];
            const spans = buckets[y];
            spans.sort((a, b) => a[0] - b[0]);
            const merged = [];
            for (const span of spans) {
                const last = merged[merged.length - 1];
                if (!last || span[0] > (last[1] + 1)) merged.push([span[0], span[1]]);
                else last[1] = Math.max(last[1], span[1]);
            }
            rowSpans.set(y, merged);
            if (y < yMin) yMin = y;
            if (y > yMax) yMax = y;
            for (const [sx, ex] of merged) {
                if (sx < xMin) xMin = sx;
                if (ex > xMax) xMax = ex;
            }
            spans.length = 0; // reuse bucket next call
        }

        this._domainTouchedCount = touchedCount;

        if (!Number.isFinite(xMin) || !Number.isFinite(yMin) || !Number.isFinite(xMax) || !Number.isFinite(yMax)) {
            return null;
        }

        return { rowSpans, xMin, yMin, xMax, yMax };
    }

    _mergeDomains(a, b) {
        if (!a) return b || null;
        if (!b) return a || null;
        const rows = new Map();

        const pushSpans = (domain) => {
            for (const [y, spans] of domain.rowSpans.entries()) {
                const list = rows.get(y) || [];
                for (const s of spans) list.push([s[0], s[1]]);
                rows.set(y, list);
            }
        };
        pushSpans(this._normalizeDomain(a));
        pushSpans(this._normalizeDomain(b));

        const mergedDomain = { rowSpans: new Map(), xMin: Infinity, yMin: Infinity, xMax: -Infinity, yMax: -Infinity };
        for (const [y, spans] of rows.entries()) {
            spans.sort((s1, s2) => s1[0] - s2[0]);
            const merged = [];
            for (const span of spans) {
                const last = merged[merged.length - 1];
                if (!last || span[0] > (last[1] + 1)) merged.push([span[0], span[1]]);
                else last[1] = Math.max(last[1], span[1]);
            }
            mergedDomain.rowSpans.set(y, merged);
            mergedDomain.yMin = Math.min(mergedDomain.yMin, y);
            mergedDomain.yMax = Math.max(mergedDomain.yMax, y);
            for (const [sx, ex] of merged) {
                mergedDomain.xMin = Math.min(mergedDomain.xMin, sx);
                mergedDomain.xMax = Math.max(mergedDomain.xMax, ex);
            }
        }
        return mergedDomain;
    }

    _expandTileMap(tileMap, haloTiles = 1) {
        const halo = Math.max(0, Math.floor(Number(haloTiles) || 0));
        if (!tileMap) return tileMap;
        if (halo <= 0) return tileMap;

        const active = [];
        const mark = new Uint8Array(this.totalActiveTiles);

        const pushExpanded = (tileId) => {
            const tx = this._tileTx(tileId);
            const ty = this._tileTy(tileId);
            for (let oy = -halo; oy <= halo; oy++) {
                for (let ox = -halo; ox <= halo; ox++) {
                    const nx = Math.max(0, Math.min(this.activeTileCols - 1, tx + ox));
                    const ny = Math.max(0, Math.min(this.activeTileRows - 1, ty + oy));
                    const id = this._tileKey(nx, ny);
                    if (mark[id] === 0) {
                        mark[id] = 1;
                        active.push(id);
                    }
                }
            }
        };

        if (Number.isFinite(tileMap.count) && tileMap.active) {
            for (let i = 0; i < tileMap.count; i++) pushExpanded(tileMap.active[i]);
        } else if (typeof tileMap.keys === 'function') {
            for (const key of tileMap.keys()) pushExpanded(Number(key));
        }

        return { count: active.length, active };
    }

    _subtractTileMaps(source, exclude) {
        const active = [];
        if (!source) return { count: 0, active };

        if (Number.isFinite(source.count) && source.active) {
            for (let i = 0; i < source.count; i++) {
                const key = source.active[i];
                if (exclude && Number.isFinite(exclude.count) && exclude.ttl && exclude.ttl[key] > 0) continue;
                active.push(key);
            }
        } else if (typeof source.keys === 'function') {
            for (const key of source.keys()) {
                const k = Number(key);
                if (exclude && Number.isFinite(exclude.count) && exclude.ttl && exclude.ttl[k] > 0) continue;
                active.push(k);
            }
        }
        return { count: active.length, active };
    }

    _buildDeepEmptyTileMap(tier1Tiles, tier2Tiles) {
        const active = [];
        const tier1Ttl = tier1Tiles?.ttl;
        const tier2Mark = new Uint8Array(this.totalActiveTiles);

        if (tier2Tiles && Number.isFinite(tier2Tiles.count) && tier2Tiles.active) {
            for (let i = 0; i < tier2Tiles.count; i++) tier2Mark[tier2Tiles.active[i]] = 1;
        }

        for (let tileId = 0; tileId < this.totalActiveTiles; tileId++) {
            if (tier1Ttl && tier1Ttl[tileId] > 0) continue;
            if (tier2Mark[tileId] > 0) continue;
            active.push(tileId);
        }
        return { count: active.length, active };
    }

    step(worldTick = 0) {
        const tStart = Date.now();
        let t0 = Date.now();
        this.seedMomentumTilesFromVelocityField();
        const seedMomentumMs = Date.now() - t0;

        // A periodic solve is dense even for a legacy sparse configuration.
        const forceFullDomain = this.periodic || this.config.FLUID_FORCE_FULL_DOMAIN === true;
        let bounds = null;

        if (forceFullDomain) {
            bounds = this.fullDomain;
        } else {
            const momentumEvery = Math.max(1, Math.floor(Number(this.config.FLUID_MOMENTUM_ONLY_STEP_EVERY_N_TICKS) || 10));
            const emptyEvery = Math.max(1, Math.floor(Number(this.config.FLUID_EMPTY_STEP_EVERY_N_TICKS) || 24));
            const tick = Math.max(0, Math.floor(Number(worldTick) || 0));
            const allowMomentumSolve = (tick % momentumEvery) === 0;
            const allowEmptySolve = (tick % emptyEvery) === 0;

            // Build one active tile domain per tick, then compile spans once.
            const activeMark = new Uint8Array(this.totalActiveTiles);
            const activeTiles = [];
            const addActiveTile = (tileId) => {
                if (!Number.isFinite(tileId)) return;
                const id = Math.floor(tileId);
                if (id < 0 || id >= this.totalActiveTiles) return;
                if (activeMark[id] !== 0) return;
                activeMark[id] = 1;
                activeTiles.push(id);
            };

            for (let i = 0; i < this.carrierTiles.count; i++) addActiveTile(this.carrierTiles.active[i]);

            let expandedMomentumTiles = null;
            if (allowMomentumSolve || allowEmptySolve) {
                const momentumNonCarrierTiles = this._subtractTileMaps(this.momentumTiles, this.carrierTiles);
                expandedMomentumTiles = this._expandTileMap(momentumNonCarrierTiles, 1);
                if (allowMomentumSolve && expandedMomentumTiles && expandedMomentumTiles.count > 0) {
                    for (let i = 0; i < expandedMomentumTiles.count; i++) addActiveTile(expandedMomentumTiles.active[i]);
                }
            }

            if (allowEmptySolve) {
                const deepEmptyTiles = this._buildDeepEmptyTileMap(this.carrierTiles, expandedMomentumTiles || { count: 0, active: [] });
                for (let i = 0; i < deepEmptyTiles.count; i++) addActiveTile(deepEmptyTiles.active[i]);
            }

            bounds = this._buildSparseDomainFromTiles({ count: activeTiles.length, active: activeTiles });
        }

        if (!bounds) {
            this.lastStepPerf = {
                totalMs: Date.now() - tStart,
                seedMomentumMs,
                diffuseVelMs: 0,
                projectMs: 0,
                advectVelMs: 0,
                diffuseDensityMs: 0,
                advectDensityMs: 0,
                fadeMs: 0
            };
            this._finalizeActiveTileTelemetry();
            return;
        }

        this._solveDomain(bounds, tStart, seedMomentumMs);
        this._finalizeActiveTileTelemetry();
    }

    // Only the scalar settings, domain and numerical planes belong to the
    // solver. Tile lifetimes stay with the step that owns the body index.
    _solveDomain(bounds, tStart, seedMomentumMs) {
        bounds = this._compileDomain(bounds);
        const dense = bounds === this.fullDomain;

        let t0 = Date.now();
        if (dense && this.viscosityField && !this.periodic) this._diffuseVelocityFull();
        else {
            this.diffuse(1, this.Vx0, this.Vx, this.viscosity, this.dt, 'velX', bounds);
            this.diffuse(2, this.Vy0, this.Vy, this.viscosity, this.dt, 'velY', bounds);
        }
        // Fixed rock footprints remove momentum before pressure redirects
        // the surrounding water. The obstacle itself consumes no dye.
        const drag = this.config.REEF_DRAG && this.reefDrag;
        const land = this.land;
        if (drag || land) {
            for (let i = 0; i < this.Vx0.length; i++) {
                const rock = drag ? drag[i] : 0, ground = land ? land[i] : 0;
                if (!rock && !ground) continue;
                const keep = (1 - rock) * (1 - ground);
                this.Vx0[i] *= keep;
                this.Vy0[i] *= keep;
            }
        }
        const diffuseVelMs = Date.now() - t0;

        this.clampVelocityComponents(this.Vx0);
        this.clampVelocityComponents(this.Vy0);

        t0 = Date.now();
        this.project(this.Vx0, this.Vy0, this.Vx, this.Vy, bounds);
        let projectMs = Date.now() - t0;

        t0 = Date.now();
        this.advect(1, this.Vx, this.Vx0, this.Vx0, this.Vy0, this.dt, bounds, dense ? this.Vy : null);
        if (!dense) this.advect(2, this.Vy, this.Vy0, this.Vx0, this.Vy0, this.dt, bounds);
        const advectVelMs = Date.now() - t0;

        // Project the advected velocity. Before advection Vx/Vy still contain
        // pressure and divergence, and using Vx0/Vy0 as scratch erases the flow.
        t0 = Date.now();
        this.project(this.Vx, this.Vy, this.Vx0, this.Vy0, bounds);
        projectMs += Date.now() - t0;

        this.clampVelocityComponents(this.Vx);
        this.clampVelocityComponents(this.Vy);

        if (this.dyes === false) {
            this.lastStepPerf = {
                totalMs: Date.now() - tStart,
                seedMomentumMs, diffuseVelMs, projectMs, advectVelMs,
                diffuseDensityMs: 0, advectDensityMs: 0, fadeMs: 0
            };
            return;
        }
        t0 = Date.now();
        if (dense && !this.periodic) this._diffuseDyeFull();
        else {
            this.diffuse(0, this.densityR0, this.densityR, this.diffusion, this.dt, 'density', bounds);
            this.diffuse(0, this.densityG0, this.densityG, this.diffusion, this.dt, 'density', bounds);
            this.diffuse(0, this.densityB0, this.densityB, this.diffusion, this.dt, 'density', bounds);
        }
        const diffuseDensityMs = Date.now() - t0;

        t0 = Date.now();
        this.advectDensityRGB(bounds);
        const advectDensityMs = Date.now() - t0;

        t0 = Date.now();
        const fade = this.config.FLUID_FADE_RATE * 255 * this.dt;
        if (bounds) {
            this._forEachDomainSpan(bounds, (y, xStart, xEnd) => {
                let idx = y * this.size + xStart;
                const rowEnd = y * this.size + xEnd + 1;
                while (idx < rowEnd) {
                    this.densityR[idx] = Math.max(0, this.densityR[idx] - fade);
                    this.densityG[idx] = Math.max(0, this.densityG[idx] - fade);
                    this.densityB[idx] = Math.max(0, this.densityB[idx] - fade);
                    idx++;
                }
            });
        } else {
            for (let i = 0; i < this.densityR.length; i++) {
                this.densityR[i] = Math.max(0, this.densityR[i] - fade);
                this.densityG[i] = Math.max(0, this.densityG[i] - fade);
                this.densityB[i] = Math.max(0, this.densityB[i] - fade);
            }
        }
        const fadeMs = Date.now() - t0;

        this.lastStepPerf = {
            totalMs: Date.now() - tStart,
            seedMomentumMs,
            diffuseVelMs,
            projectMs,
            advectVelMs,
            diffuseDensityMs,
            advectDensityMs,
            fadeMs
        };
    }

    draw(ctxToDrawOn, viewportCanvasWidth, viewportCanvasHeight, viewOffsetXWorld, viewOffsetYWorld, currentZoom) {
        console.log("Drawing with CPU FluidField"); // Ensure this log is active
        const N = Math.round(this.size);
        if (N <= 0 || !Number.isFinite(N)) {
            console.error("FluidField.draw: Invalid N size:", N);
            return;
        }

        const worldCellWidth = this.config.WORLD_WIDTH / N;
        const worldCellHeight = this.config.WORLD_HEIGHT / N;

        const viewportWorldWidth = viewportCanvasWidth / currentZoom;
        const viewportWorldHeight = viewportCanvasHeight / currentZoom;

        const viewLeftWorld = viewOffsetXWorld;
        const viewTopWorld = viewOffsetYWorld;
        const viewRightWorld = viewOffsetXWorld + viewportWorldWidth;
        const viewBottomWorld = viewOffsetYWorld + viewportWorldHeight;

        const startCol = Math.max(0, Math.floor(viewLeftWorld / worldCellWidth));
        const endCol = Math.min(N - 1, Math.floor(viewRightWorld / worldCellWidth));
        const startRow = Math.max(0, Math.floor(viewTopWorld / worldCellHeight));
        const endRow = Math.min(N - 1, Math.floor(viewBottomWorld / worldCellHeight));

        if (startCol > endCol || startRow > endRow) return; // No visible cells

        for (let j = startRow; j <= endRow; j++) {
            for (let i = startCol; i <= endCol; i++) {
                const idx = this.IX(i, j);
                const rVal = Math.min(255, Math.max(0, Math.floor(this.densityR[idx])));
                const gVal = Math.min(255, Math.max(0, Math.floor(this.densityG[idx])));
                const bVal = Math.min(255, Math.max(0, Math.floor(this.densityB[idx])));
                const alphaVal = (rVal > 1 || gVal > 1 || bVal > 1) ? 0.4 : 0; // Original alpha for blocky rendering

                if (alphaVal > 0) {
                    const cellWorldX = i * worldCellWidth;
                    const cellWorldY = j * worldCellHeight;
                    ctxToDrawOn.fillStyle = `rgba(${rVal},${gVal},${bVal},${alphaVal.toFixed(2)})`;
                    ctxToDrawOn.fillRect(cellWorldX, cellWorldY, worldCellWidth, worldCellHeight);
                }
            }
        }
    }

    clear() {
        this.densityR.fill(0); this.densityG.fill(0); this.densityB.fill(0);
        this.densityR0.fill(0); this.densityG0.fill(0); this.densityB0.fill(0);
        this.Vx.fill(0); this.Vy.fill(0);
        this.Vx0.fill(0); this.Vy0.fill(0);
    }

    setViscosityField(field) {
        this.viscosityField = field;
    }
}
