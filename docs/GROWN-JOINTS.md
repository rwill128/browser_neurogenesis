# When an arm folds back on itself

[Play the four recordings](grown-joints.html). The joint close-up lines up the first rod in both copies. Switch to **Whole body** to see how much else moves. The diamond at the end of the dashed line shows where the fully grown tip would sit at its resting angle and length. Each dot on the bend chart follows the selected frame.

[![Swimmer 16 overlaps the cell at the other end of its joint in the original arm. In the comparison it reaches nearly its full span.](images/grown-joints.jpg)](grown-joints.html)

In ordinary new worlds, try **Ecosystem → Find an organism → Elastic joint**. Select a row under **Elastic joints** to follow it as the organism moves. Blue marks the resting direction and gold the actual orientation. The stiffness there is the full angular spring coefficient, which also depends on the lengths of the rods.

## What changed

A creature can inherit both a turn and a resistance to bending. Previously, half the starting draws for joints built during life became exactly zero. Those hinges had no angular spring or angular damping. In 614 of 1,232 starting animals, even a carefully patterned pair of new rods could fold freely at their meeting point.

From rules 144, one draw between zero and one sets that resistance directly. The old mapping was `max(0, 2u − 1)`. The new one is `u`. This raises the mean starting value from 0.25 to 0.5. The allele belongs to the growth program. It applies to new cells attached by one rod, including tips built by a stroke. A two-rod brace already constrains its own angle. Inherited birth anatomy, spring lengths, muscle control, clearance, energy costs and all subsequent random draws at founding stay the same. Old saves keep their rules. Mutation can still yield a free hinge, although none of the observed new joints in the four runs under 144 had exactly zero resistance.

## One joint at a time

Each pair starts one tick before the selected cell emerges in a rules 143 Archipelago at 4×. The comparison changes the material expressed at that one joint to the value the same founder draws under 144. Its genome, every earlier joint and every other animal start unchanged. Full physics, brain updates, feeding and water continue in both copies. Any later differences can include feedback through the rest of the animal and its neighbors. Each original copy matched the checkpoint digest of a separate uninterrupted run.

| Cell at the tip | Seed | Tick shown | Original span | Changed span | Unloaded span | Loose food energy over the recording, original → changed |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| #142 swimmer | 1321 | 1,090 | 1.73 | 11.95 | 11.91 | 133.27 → 133.27 |
| #47 mouth | 8053 | 1,444 | 12.93 | 16.38 | 16.55 | 543.46 → 630.81 |
| #132 eye | 8053 | 1,370 | 2.37 | 2.80 | 10.17 | 202.46 → 202.84 |
| #85 jet | 8053 | 2,464 | 3.00 | 6.72 | 17.48 | 0 → 0 |

These are selected cases. The opening tick shows the largest increase in span after maturation in each pair. The original swimmer in #142 actually overlaps its first support by 0.54 units. More resistance still let #85 fold by over 130°. The energy column counts loose intake by the **whole animal** from the emergence step through the end. Other mouths and changes in the food’s path can contribute. These experiments tell us little about whether a particular animal learned to use its arm.

## What happened across the ocean

Every new single-rod attachment was followed from emergence for 240 consecutive samples beginning at full growth. The three cells were tracked by identity. The planned span comes from the chosen support, the two unloaded rod lengths and the signed resting angle recorded at construction. The observed span is the distance between the two outer cell centers. Compression of either rod also affects it. Peak bend is the largest absolute deviation from rest during those 240 ticks.

| Seed and scale | Complete joints | Median peak bend | Span ever below 75% of plan | Births through 6,500 | Living at 6,500 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1321 · 4× | 282 → 347 | 20.0° → 10.0° | 31 → 9 | 288 → 280 | 199 → 186 |
| 6113 · 8× | 247 → 280 | 27.4° → 17.2° | 32 → 23 | 280 → 299 | 189 → 209 |
| 8053 · 4× | 87 → 73 | 28.3° → 12.0° | 13 → 8 | 90 → 80 | 62 → 55 |
| 9461 · 4× | 54 → 40 | 22.1° → 16.7° | 5 → 0 | 63 → 44 | 15 → 8 |

Each arrow compares rules 143 → 144. Of 750 → 828 attachments, 42 → 41 lost their owner or one of the three cells early and 38 → 47 ran out of observation time. Of the remaining 670 → 740, the fraction falling below three quarters of planned span went from **12.1% to 5.4%**. The median of each animal’s own median peak bend fell from 24.5° across 205 animals to 17.3° across 217. It fell in each world separately as well. The same animal can contribute several joints, and the two worlds diverge as soon as forces change.

This helped some animals keep their shape during movement. The count alive with at least two connected inherited arms went from 239 to 220. Later-grown branches can exist on unmarked frames, and the count excludes them. The results give no evidence of a general survival advantage or an increase in the number of elaborate body plans. Keep following both the growth attempts that fail and the animals that never attempt a build.

## Performance and reproduction

Three native WebGPU runs per rule set started with 704 animals in the 8× world with seed 6113. We alternated ten-tick blocks, reversing the order of each pair and each repeat. After a 60-tick warmup we timed 540 steps per run including GPU completion. Each version reproduced the same final digest across its three runs and had 170 animals at tick 600. Mean step time was 16.55 → 15.99 ms, median 15.50 → 15.09 ms, and 95th percentile 29.35 → 27.74 ms. The measurements include diverging bodies and machine load. Treat the small difference as timing noise.

[Per-run counts and final digests](data/grown-joints.csv) include all paid cells that emerged, including braces, under events. The grown column counts those still present at the end. The recorder samples every third tick plus key poses, without interpolating the mesh. It checks the captions against the actual measurements before writing the file. Other devices can produce different trajectories.

With [native WebGPU](HEADLESS.md) installed, run from the repository root.

```sh
node --test node-harness/tests/grownJoints.test.mjs
node scripts/replay-grown-joints.mjs
for rules in 143 144; do
  for seed in 1321 6113 8053 9461; do
    scale=4
    if [ "$seed" = 6113 ]; then scale=8; fi
    node scripts/audit-grown-joints.mjs --native-gpu --rules "$rules" --scale "$scale" --seed "$seed"
  done
done
```

Add `--events` to inspect each cell and organism. Use `--expect` with a final digest to check the trajectory. Free joints have no angular spring to inspect later, so the observer records the chosen reference at the instant the bud emerges.
