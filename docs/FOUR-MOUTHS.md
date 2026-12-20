# Four mouths in deep water

[Follow three generations and choose which mouth to block](four-mouths.html). The recording opens offline in a current browser. Select **First child** to see the sharp drop in the green reserve curve. At that moment #989 transferred 429 energy to #1165.

This family lived in the 8× Archipelago with seed 5417 under rules 128. #870 came from the shelf. The tenth cell of its body plan was its sole neuron. In #989 the same inherited site produced a fourth mouth. The 11 cell identities, radii and 19 spring endpoint pairs matched across that birth. Other inherited traits changed too.

## Was the fourth mouth necessary?

**Both births still happened without food from that mouth.** Across all five runs the whole population continued from the same tick 5,560 save through tick 9,600. In each altered run one mouth on #989 could touch a particle but could take nothing from it. The particle remained available, even to the same animal's other mouths. Seed feeding and all descendants kept their ordinary rules.

| Mouth blocked | Food taken by that mouth in the original | Total loose food taken by #989 in this run | Objects recovered by its other mouths | Death tick | Descendants born by 9,600 |
| --- | ---: | ---: | ---: | ---: | ---: |
| None | — | 1,589.94 | — | 8,412 | 2 |
| 10, the new mouth | 275.17 | 1,520.97 | 3 of 4 | 8,376 | 2 |
| 1 | 284.52 | 1,764.71 | 2 of 6 | 8,798 | 0 |
| 5 | 703.54 | 1,242.54 | 0 of 13 | 8,861 | 0 |
| 7 | 326.72 | 1,492.61 | 2 of 10 | 8,578 | 0 |

The first missed meal for mouth 10 was a scrap at tick 6,188. The other mouths later took 206.20 from three of the four objects that touched the blocked mouth. Each object counts once, including contacts at full reserve. Lifetime intake fell by 68.97. Births still happened at ticks 7,050 and 7,638. The animal lived 36 fewer ticks.

Blocking any older mouth had a different outcome. All three versions lived longer, and none had a descendant enter the population during the trial. The runs without mouth 1 or 7 each recorded an offspring transfer of 381.54, matching this animal's seed allocation. Dormant seeds could still sprout later. Longer life alone would give a misleading picture of reproductive success here.

## What ended this branch?

All three animals spent their entire lives offshore, at depth 0.82 or greater. None had a working neuron or paid to propel itself. They ate particles as they drifted. This case offers no evidence of learned food seeking.

| First 865 ticks after birth | Mean number of loose particles within 52 units | Loose food eaten, energy | Base upkeep including coating |
| --- | ---: | ---: | ---: |
| #989 | 7.81 | 800.80 | 239.05 |
| #1165 | 4.51 | 920.21 | 265.64 |
| #1248 | 1.13 | 150.04 | 575.87 |

The distance count measures the surroundings at the start of each step. A mouth still had to touch the food. During their overlapping lives all three experienced water with low dissolved nutrients, which raised the cost of maintaining tissue. #989 went its last 1,104 ticks without another meal.

The grandchild touched five distinct food objects and took 150.04 of the 152.34 energy available at first contact. Even counting every bit of that stock, its initial 429 reserve and 14.04 of sunlight would bring its lifetime total to only 595.38 before expenses. It needed 979 in reserve to attempt a direct birth. That bound applies only to the encounters observed before its death. A longer life could have brought other opportunities.

We chose this family because it reproduced twice offshore. These trials measure the effect of blocking one route to food in that history. Paths, costs, encounters and reproductive investments can all change afterward. Restoring the ancestral neuron would be a separate experiment. We do not know how common this outcome is.

## Reproduce the comparisons

Use native WebGPU on the same backend. The [replay tool](../scripts/replay-mouth-uptake.mjs) checks that every run starts with the same saved state, that the ordinary replay matches an independent run, and that each first blocked meal matches the ordinary pre-transfer contact. Omit the expected digest to run the independent continuation locally.

```sh
node scripts/audit-surfaces.mjs --rules 128 --seed 5417 --scale 8 --native-gpu --ticks 5560 --save born.ngz
node scripts/replay-mouth-uptake.mjs --resume born.ngz --id 989 --ticks 4040 --cells 10,5,7,1 --native-gpu \
  --expect 0d9234fb27279c2c24dfa1dba618884b5f6351d9d092c42b447e94d274695f23
node --test node-harness/tests/replayMouthUptake.test.mjs
```

The map shows a 224 × 224 window at (1120, 788). It samples 166 actual poses through tick 8,640 and blends the recorded nutrient tiles for display. The comparison table uses the longer observation window. For live animals in new worlds see [Food & reserves](FOOD-AND-RESERVES.md).
