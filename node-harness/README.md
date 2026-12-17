# Node Harness

The harness runs the [shared simulation engine](../sim-server/public/full-sim/js/) directly. Use Node.js 22 or newer from the repository root. The unit suite and scenario runner need no installed packages. FFmpeg is optional for video export.

The command-line scenarios use the preset's Node configuration. They can differ from the classic browser's startup configuration and from Observatory habitats. Compare runs with the same scenario, seed, time step and settings.

## Replay an Observatory habitat

```bash
node node-harness/replayBasin.mjs --habitat basin --seed 1321 --steps 1200
node node-harness/replayBasin.mjs --habitat basin --seed 1321 --steps 1200 --light 24
```

Choose `basin`, `twilight` or `rapids`. This runs the actual habitat twice on the CPU. It checks population accounting every tick, then compares lineage, cell positions, energy, food, light and fluid at checkpoints. Extinction can be a valid outcome. WebGPU readbacks depend on frame timing, so this command deliberately uses the synchronous solver.

The `roots` column counts surviving founding lines. The `mixes` column counts distinct inherited cell-role combinations, ignoring geometry and order. The optional `--light` setting overrides sunlight from the first tick (0–200 percent). Compare those two commands to isolate light while holding food supply and currents constant. The intake column gives the cumulative percentages of energy from light, food and prey, including organisms that have since died. The in-app graph shows recent intake instead.

## 1) Batch run a scenario to timeline JSON

```bash
node node-harness/runScenario.mjs \
  --scenario micro_one_creature_100 \
  --seed 23 \
  --steps 180 \
  --dt 0.001 \
  --out ./artifacts
```

Outputs JSON under `./artifacts`.
Also writes instability-death JSONL (`*-instability-deaths.jsonl`) with one record per removed unstable body,
including current physiology + hereditary blueprint snapshots for offline parameter mining.

Run payload includes:
- `spawnTelemetry` (`totalReproductionBirths`, `totalFloorSpawns`) to separate mutation/reproduction activity from floor-refill churn.
- `reproductionTelemetry` per-run totals (`attemptedParents`, `successfulBirths`, suppression counters like `suppressedByEnergy`, `suppressedByCooldown`, `suppressedByResources`, `suppressedByDensity`, `suppressedByFertilityRoll`, `suppressedByPlacementOrOther`).

Default stepping is now **browser-like for ecology telemetry**:
- reproduction enabled,
- creature/particle floor maintenance enabled,
- emitters enabled.

Use overrides when you need strict no-replenish runs:
```bash
node node-harness/runScenario.mjs \
  --scenario micro_stability \
  --allowReproduction false \
  --maintainCreatureFloor false \
  --maintainParticleFloor false \
  --applyEmitters false
```

You can also explicitly control floor/ceiling for reproduction headroom:
`--creatureFloor`, `--creatureCeiling`, `--particleFloor`, `--particleCeiling`.

Distributed-compute foundation toggles (serial for now):
- `--creatureExecutionMode legacy_reverse|islands_deterministic|islands_shuffled`
- `--creatureIslandNeighborRadiusCells <n>` (optional override)
- `--creatureShuffleWithinIsland true|false` (only for shuffled mode)

> Engine selection is removed: this harness always runs the real simulation code path.

## 2) Render timeline JSON into frames/video

```bash
node node-harness/renderTimelineFrames.mjs \
  --input ./artifacts/micro_one_creature_100-seed23-steps180.json \
  --out ./artifacts/frames-micro-one-real

ffmpeg -y -framerate 12 \
  -i ./artifacts/frames-micro-one-real/frame-%05d.ppm \
  -c:v libx264 -pix_fmt yuv420p \
  ./artifacts/micro_one_creature_100-real-seed23-steps180.mp4
```

## 3) Interactive CLI mode (step/play/rewind/query)

```bash
node node-harness/simCli.mjs --scenario micro_one_creature_100 --seed 23 --dt 0.001
```

Key commands:

- `step [n]` / `forward [n]`
- `play [hz] [batch]`
- `pause`
- `back [n]` (deterministic rewind via replay)
- `goto <tick>`
- `snapshot full [--out path]`
- `snapshot rect <x> <y> <w> <h> [--out path]`
- `snapshot creature <id> [--out path]`
- `snapshot fluid [x y w h] [--out path]`
- `save <path>`
- `load <path>`
- `set scenario <name>`
- `set dt <value>`
- `set world <w> <h>`
- `set creatures <n>`
- `set particles <n>`

## 4) Parity regression (browser-like vs headless real)

```bash
node node-harness/parityRegression.mjs \
  --scenario micro_one_creature_100 \
  --seed 23 \
  --steps 120 \
  --checkpointEvery 10
```

The script compares population, structural counts, energy and fluid aggregates at checkpoints. One path calls the real browser step adapter with inert DOM callbacks. The second uses the headless step function. Both use the same spawn margin, ecology options and CPU fluid field. This check does not exercise WebGPU.

## 5) Save/load regression (headless + browser-like real paths)

```bash
node node-harness/saveLoadRegression.mjs \
  --scenario micro_one_creature_100 \
  --seed 23 \
  --beforeSteps 30 \
  --afterSteps 60 \
  --runtime both
```

This validates end-to-end `save -> load -> continue` determinism across both
headless-real and browser-like-real runners.

## 6) Browser-default soak runner (repro without a live browser)

```bash
node node-harness/browserDefaultSoak.mjs \
  --seed 41 \
  --steps 20000 \
  --dt 0.01 \
  --logEvery 500 \
  --logFile /tmp/browser-default-soak/seed41.log \
  --set GROWTH_ENERGY_COST_SCALAR=1.4 \
  --set REPRO_RESOURCE_MIN_NUTRIENT=0.7 \
  --out /tmp/browser-default-soak
```

What it does:
- applies index.html-like defaults (world/population/particle emission)
- allows ad-hoc config tuning via repeated `--set KEY=VALUE`
- writes live progress to stdout and optional `--logFile`
- runs real shared-core stepping in node (with reproduction + floor maintenance)
- catches crashes and writes both a crash report and full snapshot for replay
- writes periodic checkpoints + final report even on successful runs
- renders a **last-frame screenshot artifact** (PNG when ffmpeg exists, otherwise PPM fallback)
- includes growth/RL continuity telemetry in reports (`growthEvents`, `growthEnergySpent`, `rlTopologyResets`, etc.)
- includes reproduction-control telemetry (`reproductionSuppressedByDensity`, `reproductionSuppressedByResources`, resource debits)
- includes node diversity telemetry (`nodeTypeCounts`, richness, shannon entropy/evenness)
- streams instability-death JSONL records (`*-instability-deaths.jsonl`) with physics-vs-nonphysics reasons,
  current physiology shape, hereditary blueprint, and heritable parameters

Detached run pattern:
```bash
nohup node node-harness/browserDefaultSoak.mjs \
  --seed 41 --steps 60000 --dt 0.01 \
  --logEvery 1000 \
  --logFile /tmp/browser-default-soak/seed41.log \
  --out /tmp/browser-default-soak \
  > /tmp/browser-default-soak/seed41.stdout 2>&1 &
```

## 7) Unit tests

Run everything:
```bash
node --test node-harness/tests/*.test.mjs
```

Run the solver, GPU Lab, Mesh Lab and interaction tests.
```bash
node node-harness/test-gpu-track.mjs
```

Run the shared engine, Observatory and classic UI tests using the historical command name.
```bash
node node-harness/test-legacy-track.mjs
```

The two track commands discover complementary sets using [test-track.mjs](test-track.mjs). The regression suite runs the mini scenario watchdog with `--no-write` to avoid changing the published scenario list or local report history.

## 8) Fluid reference captures

The two JSON baselines in [fixtures](fixtures/) record the browser's CPU shadow field, including damped boundaries and capped body-to-fluid impulses. The regular tests replay those scenarios in Node with the same tolerances as the original references. These fixtures do not test graphics hardware.

To inspect a fresh capture, serve the repository root over HTTP, open the `node-harness/fixtures/` directory in a browser and run this in the browser console. Review changes before replacing any baseline.

```js
const { runFluidReference } = await import('./fluidBodyScenarios.mjs');
for (const filename of ['gpuFluidBodyCoupling.browserRef.json', 'gpuFluidBodyCoupling.scaledBoundary.browserRef.json']) {
  const fixture = await (await fetch(filename)).json();
  console.log(filename, JSON.stringify({ ...fixture, ...runFluidReference(fixture) }, null, 2));
}
```
