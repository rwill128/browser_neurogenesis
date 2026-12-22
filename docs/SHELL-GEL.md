# Seeing a fang wear through a cell

Checkpoint 456 keeps rules 177. It changes how the Natural view shows living shell and how the inspector explains a hit. It leaves the damage, repair and feeding calculations in place.

## What to watch

Find a bite in Natural view. Watch the gel between the colored organ and the outside of the body. Blue extends through this gel wherever the cell has built a coating. Thin layers leave more of the animal’s own color visible. The organ stays recognizable. Thickness is easiest to judge by comparing two sides of the same cell after the flash fades. **Organism → Living shell** gives the separate inherited hardness.

- The struck cell flashes blue on a block. A fang can use up the last of a patch and still take nothing. The little shield reports that outcome.
- Orange marks recent wear. A bare patch loses its blue, even if the opposite side stays coated. The gap turns with the tissue. The cell can spend local energy on repairs after 24 ticks without further wear.
- Coral on the victim and mint at the fang mean energy moved. Four short copper arcs show a separate contraction that costs energy and restricts subsequent exchange. It relaxes with time.

The gel follows the compressed membrane in WebGL2. Canvas uses a narrower circular wash. Both use the existing 32 angular samples and, where recorded, the current mean across the last cut. An older, narrow cut elsewhere can be smoothed over by its sector average. The flash shows the latest contact on each body. At whole-world zoom the tint fades out and the existing contact marks remain. Diagnostic maps retain their own colors.

## Two recorded fights

Both runs used 4× Archipelago with adaptive rhythms, WebGPU, parallel flow and two drift workers. Neither encounter was staged. Repeating the runs with the additional sharpness reading reproduced all 307 and 38 logged strikes respectively through the end of the clips. The local films in `artifacts/armor456/` show each recording under the renderer from `a68f3f79` and the updated renderer with matched cameras.

| Seed and interval | Fang → target | Observed contacts |
| --- | --- | --- |
| 1321, ticks 5,500–5,760 | #240 cell 3 → #271 cell 2, chloroplast | 27 blocks before the first withdrawal of 0.02765 at 5,714. The next three contacts were blocked. |
| 3396761542, ticks 1,560–1,670 | #170 cell 10 → #66 cell 6, swimmer | Ten blocks within the clip, then 10.26 and 11.64 withdrawn at 1,634 and 1,635. The pair had fought earlier. |

The leaf recording samples even ticks. The counts include strikes on odd ticks. At 5,714 the leaf still averaged about 8.4% coating across the cell after the hit. The actual contact arc went from 4.04% to zero. The fang delivered 0.003052 units of work against 0.002827 needed there. The replay inspector reported 107.9% and a transfer rounded to 0.03. These encounters illustrate local wear. They do not estimate how often armor succeeds across the population.

## Why the work threshold moved

The solver already accounts for fouling and edge wear. The inspector used to assume a clean, sharp edge. It could say a bite cleared a patch that was visibly still coated. The inspector, opposite-side comparison and analysis scripts now use the sharpness **at impact**, before the pass changes the edge.

For a cutting fang, multiply the local thickness by 0.015, the contact diameter and (1 + 3 × hardness), then divide by sharpness. Sharpness equals (1 − fouling) × (1 − edge wear). At zero the fang cannot cut. Only work above the threshold can draw reserves. In older recordings that permit dull edges but lack this reading the panel reports measured wear and omits the calculated threshold.

## Checks

The hardware test in `node-harness/tests/armorGel.test.mjs` probes both sides of a leaf in WebGL2 and Canvas at 5 and 20 pixel radii. It checks the green core, bare and coated gel, a directional cut, a cut narrower than a sector, and an unchanged diet map. Run it with `BASIN_TEST_WEBGPU=1 node --test node-harness/tests/armorGel.test.mjs` with Chrome and playwright-core available.

A local WebGL2 timing check replayed 20 samples at 1280 × 800 in alternating order, ten batches per renderer after warmup, with a pixel readback after each batch. Median milliseconds per frame before and after were 0.61 → 0.61 at 100%, 0.43 → 0.40 at 240% and 0.44 → 0.44 at 1350%. This measures drawing one recorded scene. It excludes simulation, decoding and UI updates.
