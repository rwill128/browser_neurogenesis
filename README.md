# Browser Neurogenesis

Watch a population of soft-bodied organisms evolve in moving water. Follow a family, change the light over a colony and see whether the descendants live on sunlight, drifting food or other organisms.

![Tidal Basin in the Observatory, captured in Chrome](docs/images/observatory.jpg)

## Start a world

On macOS with Python 3, double-click **Start Neurogenesis.command**. Leave its Terminal window open while you play. Press Control-C there to stop the server.

From any platform with Python 3, run this from the repository root and open [the Observatory](http://127.0.0.1:8000/observatory/).

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory sim-server/public
```

The simulator runs in the browser. Chrome with hardware acceleration supports the tested WebGPU and WebGL2 paths. The field guide shows the active backends. CPU fluid and a simpler Canvas display are available when hardware acceleration is unavailable.

## Try this first

1. Click a family in **Top lineages** to follow a living member. Look at its energy sources, inherited changes and recent ancestors. A ring marks a birth. A flash marks a meal.
2. Return to **Ecosystem**. Choose **Light** from the **Natural** menu and paint **Shade** across a colony. Use **Feed** to add food elsewhere, then **Stir** to move it.
3. Click **Population** to see how the energy mix changes. Switch the map to **Diet** to see what each survivor has lived on. The chart covers recent intake across the ecosystem. The map uses each individual's lifetime intake.
4. Open the habitat menu to try **Twilight Reef** or **Fast Channel**. Restarting replaces the population. Choose **Repeatable CPU run** for comparisons with the same seed and inputs.

Drag to pan, scroll or pinch to zoom, and press **0** to fit the basin. **Space** pauses, **.** steps one tick and **1–4** select Inspect, Stir, Feed and Shade.

Every world starts with 58 founders. Reproduction, mutation and death determine what happens next. A lineage counts descendants of one founder. A cell mix counts inherited cell roles regardless of shape. One family can contain many mixes. Extinction is possible.

## Project map

- [Observatory](sim-server/public/observatory/) contains the habitats, rendering, WebGPU fluid solver, instruments and controls.
- [Shared engine](sim-server/public/full-sim/js/) contains the organism classes, neural control, reproduction, physics and world stepping used by both browser views and the [Node harness](node-harness/README.md).
- **Environment → Research tools** opens the classic simulation, GPU lab, mesh lab and interaction lab. The [optional simulation server](sim-server/) is separate from the browser-only Observatory.
- [Design, comparisons and measurements](docs/OBSERVATORY.md) explains the model and its limits. [Workstreams](WORKSTREAMS.md) maps changes to source files and tests.

## Reproduce a run

Use Node.js 22.12 or newer. These checks need no installed packages.

```sh
node --test node-harness/tests/*.test.mjs
node node-harness/replayBasin.mjs --seed 1321 --steps 1200
node node-harness/replayBasin.mjs --seed 1321 --steps 1200 --light 24
```

Each replay runs twice and compares checkpoints. For browser checks, install Chrome and the server package's development dependencies. The static Pages build replaces only the contents of `dist/labs`.

```sh
npm ci --prefix sim-server --ignore-scripts
node scripts/build-lab-pages.mjs
node scripts/check-observatory.mjs
node scripts/bench-flow.mjs
node scripts/bench-world.mjs
```

## Build one offline file

This optional build inlines the simulator, styles and artwork in `dist/Neurogenesis.html`. Open it directly in a browser. The separate research apps are available in the server and Pages versions.

```sh
npx --yes esbuild@0.25.12 sim-server/public/observatory/app.mjs --bundle --target=es2022 --format=iife | node scripts/build-offline.mjs
```
