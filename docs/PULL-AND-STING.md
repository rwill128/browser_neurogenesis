# A wash, a pull and an injured eye

Open **Field guide → Did the pull lead to an injury?** Press Replay, then try **Skip one pull** and jump to **Later**. These are 420 recorded ticks from a 12× Archipelago. The panels share a clock and scale. Each magnifier follows a different part of the encounter.

![The attractor pulls both cells in the original run. At tick 18,744 the neighbor's thorn wounds eye 2. In the adjacent replay the same eye has lost no energy.](images/pull-and-sting.png)

At tick 18,482, #4270 was anchored to a rock by neuron 8. #5473 already had a working attractor. The animals had no living grip with each other. On the next tick, emitter 7 on #4270 gripped and started washing chloroplast 7 on #5473. Over 17 consecutive washes, activity measured immediately after each wash reached 100% from an opening 81.48%. The emitter paid 0.475 energy. No energy flowed between them through the pores.

The pair let go at 18,558. Attractor 6 on #5473 kept pulling. Repulsor 3 on #4270 began pushing back intermittently at 18,606. Thorn 19 on #4270 struck eye 2 on #5473 at 18,744. The eye lost 29.58 energy and the thorn gained none. The two later gripped again and the same emitter washed a swimmer.

## Does either force matter?

We resumed the whole world eight times. One series withheld pulls by attractor 6 on #4270 starting at 18,483. The other withheld pushes by repulsor 3 on #5473 starting at 18,606. All other interactions remained active, including each cell's field on any different partner. The tissues still chose their commands and paid for them. Bills can diverge after motion changes. Each series ended at 19,082.

| Force studied | Change | Force applications to partner | Ticks gripped | First damaging thorn hit | Hits | Energy lost to thorn |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Pull | None | 580 | 141 | 18,744 | 1 | 29.58 |
| Pull | Omit first | 533 | 200 | 18,856 | 17 | 52.19 |
| Pull | Omit all | 0 | 238 | None | 0 | 0 |
| Pull | Omit one elsewhere | 580 | 141 | 18,744 | 1 | 29.58 |
| Push | None | 254 | 66 | 18,744 | 1 | 29.58 |
| Push | Omit first | 279 | 26 | 18,744 | 1 | 29.59 |
| Push | Omit all | 0 | 114 | 18,740 | 15 | 67.27 |
| Push | Omit one elsewhere | 241 | 63 | 18,744 | 1 | 29.58 |

The push series has a shorter observation window. Omitting all pushes cost the eye 55.88 over 14 hits and a chloroplast 11.39 in another hit. All other recorded losses were from the eye. The disjoint controls omit the first nonzero force in solver order between two other animals at the intervention tick. The pull control produced identical observations for 450 ticks. The push control first diverged after 24 ticks yet still reproduced the original injury.

In the original at the end of the hit tick the eye and thorn centers were 4.49 units apart. They were **closer**, 3.93 units apart, with the pull blocked. The winding paths, loading and contact angles matter. A still frame cannot tell you whether a thorn did work. The purple symbol marks the tissue and the red ring marks measured injury. The panels omit the weapon's projection and show end-of-step poses. Their positions are rounded to the nearest 1/512 world unit.

The evidence supports a role for attraction in this encounter. It cannot tell us whether an attractor usually helps its owner, whether this one evolved to seek the other animal, or whether washing was beneficial. The interventions were selected after seeing the injury. The runs include all the changes in neighbors, releases, water and movement caused by that intervention.

## Repeat the comparison

Start with the [rules 168 archive](GRIP-COHORTS.md#repeat-the-observations) for 1339. Use a new directory, Chrome with hardware WebGPU and three helpers.

```sh
d=artifacts/pull-study
mkdir -p "$d"
node scripts/clasp-evolution.mjs "$d/start-18482" 12 1339 18482 3000 artifacts/cohort-1339/start/tick-18000.ngz --rules=168
save="$d/start-18482/tick-18482.ngz"
node scripts/field-trial.mjs "$save" 5473 6 4270 0 600 "$d/poses" --poses
node scripts/field-trial.mjs "$save" 4270 3 5473 123 477 "$d/push"
node scripts/make-pull-plate.mjs "$save" "$d/poses" "$d/plate.json"
cmp "$d/plate.json" sim-server/public/observatory/pullPlate.json
PULL_REPLAY="$d" node --test node-harness/tests/{fieldForces,pullPlate}.test.mjs
```

The capture includes all 36 material cells and 39 springs of the pair. Repeating the four pull runs with pose capture off reproduced every other recorded field over all 2,400 steps. A separate unrestricted continuation matched the full world at tick 21,000, SHA-256 `46e1e7f8aefe61b019fb5f77ca7776225175e978804338b8eaeecd45ba3d794d` before compression. All 288 samples of the independent movie agreed with the corresponding live link records, including frames with no link.
