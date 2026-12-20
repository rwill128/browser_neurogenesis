# What a joint can tell a cell

In one R136 Archipelago, fangs were often stretched or compressed when they struck. **Much of that deformation was already present.** For 475 strike onsets with a preceding observation of the same endpoint, 55.8% had a link at least 1% away from its resting length one tick earlier. At the strike that share was 55.2%. A second measurement, velocity along a joint, picked up both impacts and ordinary movement.

This is an offline measurement. The [probe](../scripts/audit-joint-strain.mjs) adds no sensory channel, fitness term or physical response.

## What reaches the controller

[Brain.js](../sim-server/public/full-sim/js/classes/Brain.js) gives the recurrent network one signed input per spring, `tanh(length / restLength − 1)`. Positive means stretch, negative means compression. [Active muscles](../sim-server/public/full-sim/js/classes/muscles.mjs) add tension while leaving that unloaded length in place. Even a strongly contracting muscle can have a small length signal if surrounding tissue holds it still.

The [policy layout](../sim-server/public/full-sim/js/classes/neuralInheritance.mjs) identifies each spring by its two endpoint origins and roles. Memory can combine successive readings. There is no dedicated strain-rate input or direct strain family in the [temporal pathways](../sim-server/public/full-sim/js/classes/temporal.mjs). Cells also report [local contact and pressure](../sim-server/public/full-sim/js/classes/organSenses.mjs), including directional pressure on non-eye tissue. The measurements below are possible local summaries of incident springs. The animal receives the individual spring inputs.

## What happened in the water

Seed 9241, 8×, native WebGPU, ticks 2,401–4,200. All 4,152,457 spring inputs across 266,799 controller calls matched the formula exactly. Each also matched the strain at the previous completed pose, including the opening checkpoint. The observer counted 3,422,236 living cell-ticks and no isolated cells.

For each cell the probe takes the largest absolute reading on any incident link, separately for each column. A cell can be in several rows. The percentages use only available readings, so a newly formed edge cannot count as a quiet change.

| Cell at the end of the tick | Cell-ticks | Strain ≥1% | Length change ≥0.1% | Axial speed ≥0.1% |
|---|---:|---:|---:|---:|
| All linked cells | 3,422,236 | 40.2% | 52.2% | 72.9% |
| Striking fang | 1,080 | 65.4% | 73.6% | 94.9% |
| Fang outside a recorded strike | 194,394 | 41.1% | 53.0% | 69.3% |
| Struck cell | 1,080 | 45.9% | 58.4% | 91.2% |
| Jet or swimmer delivering an impulse | 247,704 | 67.2% | 74.9% | 97.8% |
| Attached to a spring under active tension | 114,742 | 83.5% | 88.0% | 91.8% |
| Moving during three quiet ticks | 276,242 | 5.6% | 11.4% | 22.5% |

The [strike callback](../sim-server/public/full-sim/js/classes/livingSurface.mjs) covers 1,080 loaded strikes with a positive potential transfer. Of these, 581 paid. A tooth can still press when no energy could transfer, for example against an empty cell or when the attacker is full. Those contacts fall outside this definition. Onset means a recorded strike after one tick without a recorded strike on that particular cell. The same cell can appear repeatedly.

Quiet requires moving at over 0.01 world units per tick by mass-weighted velocity, with no observed propulsion, positive muscle tension, fixed or grabbing tissue, active attraction or repulsion, feeding contact, recorded strike, impact load or reef contact anywhere on that body for three ticks. Water, stored momentum and elastic recoil can still move it. Of 275,549 such cell-ticks with a continuing link, 31,488 showed a length change of at least 0.1%.

## Why separate speed from stretch?

Both quantities use fractions of resting length per tick. Length change compares successive completed poses of the same spring with the same physical endpoints and resting length. The observer follows object identity through reindexing, uses the body's continuous image across periodic seams and discards differences across gaps or replacement. Axial speed projects the two endpoints' relative Verlet displacement onto the current link direction. A collapsed link has no usable axis.

A [tooth reaction](../sim-server/public/full-sim/js/engine/toothLoad.mjs) changes the stored velocities immediately. A length difference can follow later. On rigid links 71.9% of observations crossed the speed threshold, yet just 1.4% crossed the length-change threshold. On flexible links under active tension the corresponding shares were 79.3% and 75.4%. At tick 3,607, the struck cell 13 of #798 showed an incident axial speed of 8.44% of resting length per tick, while all its incident lengths were within numerical roundoff of rest. Its prior speed was already 6.69%.

A future test could compare signed changes in actual length on surviving flexible joints with what a controller already learns from successive strains. The thresholds here are descriptive. These repeated observations from one world cannot establish the cause of a movement, learned use of a signal or an advantage to its bearer.

## Reproduce

Use the [native setup](HEADLESS.md) and an empty working directory with `ROOT` pointing to this repository.

```sh
node "$ROOT/scripts/audit-surfaces.mjs" --native-gpu --rules 136 --scale 8 --seed 9241 \
  --ticks 2400 --every 600 --save 9241.ngz
node "$ROOT/scripts/audit-joint-strain.mjs" --native-gpu --resume 9241.ngz --ticks 1800 \
  --expect 52cd1a25547036740db39df9c86b85017e763b38ca964d0de1db2425ce10d239 > strain.json
node --test "$ROOT/node-harness/tests/auditJointStrain.test.mjs"
```

The ending digest matched the ordinary [cohort continuation](MOUTH-OUTLOOK.md) on the original backend. For a CPU checkpoint omit `--native-gpu` and use a matching CPU reference digest or omit `--expect`. The JSON stores per-spring observations under `links` and per-cell observations under `local`. For each measure divide `above` or `sum` by its own `n` for the threshold fraction or mean absolute magnitude. A zero denominator means no measurement. `following` counts continuing links above the speed threshold on the preceding tick, how many changed length in that direction and how many crossed the change threshold in either direction.
