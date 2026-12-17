# Where to work

The static web root is [sim-server/public](sim-server/public/). Use the root [README](README.md) for the launch instructions. The optional simulation server has a separate package manifest.

| Change | Editable source | First check |
| --- | --- | --- |
| Observatory habitats, founders, observations and presentation | [observatory](sim-server/public/observatory/) | `node --test node-harness/tests/observatory*.test.mjs` |
| Shared world updates, initialization, snapshots and randomness | [full-sim/js/engine](sim-server/public/full-sim/js/engine/) | `node node-harness/test-legacy-track.mjs` |
| Creature physiology, brain, springs, CPU fluid and particles | [full-sim/js/classes](sim-server/public/full-sim/js/classes/) | `node node-harness/test-legacy-track.mjs` |
| Classic launcher and controls | [full-sim](sim-server/public/full-sim/) | `node --test node-harness/tests/uiDomBindings.test.mjs` |
| Standalone GPU, mesh and interaction experiments | [gpu-lab.js](sim-server/public/gpu-lab.js), [mesh-lab.js](sim-server/public/mesh-lab.js), [interaction-lab.js](sim-server/public/interaction-lab.js), [runtime-solvers](sim-server/public/runtime-solvers/) | `node node-harness/test-gpu-track.mjs` |
| Shape compiler and exchange format | [field-to-structure-core.js](sim-server/public/field-to-structure-core.js), [creature-spec.js](sim-server/public/creature-spec.js) | `node --test node-harness/tests/creatureSpec*.test.mjs node-harness/tests/fieldToStructureCompiler.test.mjs` |

## Boundaries

- The classic view and Observatory share the same engine. Each entry point sets its own runtime configuration. The root [js](js/) tree preserves older imports via [relative re-exports](LEGACY_CODE_LOCATION.md).
- The standalone labs have their own solver and geometry formats. A passing lab test alone says nothing about an evolving population or the browser's graphics driver.
- The [Node harness](node-harness/README.md) runs seeded scenarios. The app and lab test commands discover complementary file sets. Run both with `node --test node-harness/tests/*.test.mjs` from the repository root.
- [scripts/build-lab-pages.mjs](scripts/build-lab-pages.mjs) creates `dist/labs` for static hosting. Each build replaces the contents of `dist/labs`.
