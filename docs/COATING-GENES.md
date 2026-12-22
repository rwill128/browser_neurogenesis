# Coating on individual cells

From rules 180, each distinct starting site has a one-in-eight chance of a positive coating target. Most starting sites stay bare. The thickness range, mutation, inheritance, construction and repair costs are unchanged. On exposed ground the coating also reduces [water loss](TIDELANDS.md).

## Example from checkpoint 459

The following observations use rules 179 in 4× Tidelands with seed 502223776. Follow #44, open **Organism → Living shell** and select the first chloroplast. A pale ring follows it as it moves. The blue in its outer gel shows the protective coating it has actually built. Cells 4 and 5 are also chloroplasts and stay bare. A cell can lose protection on the side struck by a fang while keeping its opposite side intact.

**Target** is the inherited thickness. **Now** is the mean across the cell’s surface. **Cost** is the energy to build from bare tissue to the target at the current size. A cell that has already built its shell has paid this cost as it grew. A damaged cell pays only to replace lost material.

## What a cell pays

For a cell of radius r and shared material hardness h, adding mean thickness d costs d × r² × (5 + 4h) / 4. The cell spends its local energy, which also reduces the organism's total reserve. Coating grows more slowly under low power. Repairs wait for 24 ticks without wear. Intact coating has no recurring energy charge.

The larger tradeoff can be reduced intake. Mean thickness t reduces that node's sunlight collection by 28% × t. It reduces the rate of particle, seed and fang feeding by up to 30% × t. For #44 at tick 600, cell 1's 78.36% shell cost about 3.57 energy to build at its current radius and reduced its potential light harvest by 21.94%. Its other two chloroplasts avoided both costs.

## Inheritance

Earlier worlds derive a target from two body traits and the current link count. They retain those rules on load. From rules 179 each site inherits its own target from zero to one. The old body fields remain in the file for compatibility and no longer drive thickness. Material hardness still comes from the body. Adding or losing a joint does not change a surviving cell's target.

Under rules 179 each distinct starting site had a one-in-four chance of being bare. The remaining draws favor thin films. Corresponding sites on repeated arms start alike. They can mutate independently after duplication or pollen exchange. A site gets a mutation opportunity at one third of the configured mutation rate. Most changes move the target by up to 0.24, one in ten can span the full range. Endpoints are clamped. A descendant inherits the recipe. New and regrown tissue starts bare.

In this Tidelands run, all three of #44's chloroplasts had three links. The fourth cell changed from a zero target to 3.56% in its child #206. Its grandchild #224 retained that change at tick 6,000. The other branch through #226 and #296 kept the original three values. Of 347 births without pollen, 51 changed exactly one target among sites with matching origins. New or lost sites are excluded from this comparison.

## Two comparisons at tick 12,000

Each run used the full 4× world, Adaptive rhythms, WebGPU and three workers. Mixed counts require a cell with zero target and no material, and another with both a positive target and material. The denominator is living multicellular bodies. A difference between two positive targets alone does not qualify.

| Habitat and seed | Rules | Mixed | Build and repair / gross intake | Potential light lost | Prey / gross intake |
| --- | ---: | ---: | ---: | ---: | ---: |
| Tidelands 502223776 | 178 | 0/304 | 1.05% | 9.92% | 0.24% |
| Tidelands 502223776 | 179 | 177/186 | 0.72% | 4.62% | 0.14% |
| Archipelago 4093 | 178 | 0/394 | 0.66% | 4.16% | 1.17% |
| Archipelago 4093 | 179 | 374/422 | 0.95% | 4.01% | 0.51% |

The energy measurements use cumulative gross intake including animals that died. Diagnostic runs isolated payments for deposited material from other tissue maintenance. Potential light lost compares the same cells at their actual illumination and activity before and after the thickness factor, before storage limits. The four diagnostic runs matched the ordinary runs at each 600-tick census.

In Tidelands 120 of 182 living bodies with both tissue groups had thinner coating on their own photosynthetic nodes than elsewhere. In Archipelago 344 of 397 did. Starting designs, shared ancestry and different population trajectories can all contribute. The new starting distribution also changes mean protection. The lower prey share in both runs warrants more trials before drawing conclusions about selection for armor or a change in hunting success.

## Verification

Run from the repository root.

```sh
node --test node-harness/tests/{coatTarget,coatStorage,surfaceView,liveViewer}.test.mjs
node scripts/survey-predation.mjs --habitat tidelands --scale 4 --seed 502223776 --rules 179 --ticks 12000
```

The second command requires Chrome with hardware WebGPU and playwright-core. It measures prey intake and contacts. Local captures and the detailed coating measurements are in artifacts/coat459, including reproduction steps under measure/README.md. The clip shows the first 192 ticks, sampling every second tick at 12 frames per second.
