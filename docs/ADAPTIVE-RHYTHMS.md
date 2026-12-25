# When does a brain help?

From rules 149, eyes can also develop [chemical receptors](DYE-CHEMISTRY.md) with their own inherited and learned responses to the water.

Select **Start a world → Behavior → Adaptive rhythms** or open the Observatory with `?controller=adaptive`. This mode lets neurons evolve alongside the inherited steering responses. In an earlier 8× Archipelago run with 704 animals on seed 1321, 333 had no neural cells, 96 had neural tissue with no active circuit and 275 could use their brains to change movement.

Choose **Ecosystem → Find an organism → Adaptive rhythms**. Follow an animal with an **Active brain**, then one with **No neural cells**. Both can move if they have working motors. The first can adjust its inherited movements as it gains experience. **Rhythm alone** also finds animals with unused neural tissue. **Updated through learning** and **Inherited learned changes** describe an animal's history and can remain true after it loses its brain.

## Read one decision

**Organism → Brain influence** separates the inherited limit from measured changes to motor commands. For example, in an earlier adaptive run, offspring #706 inherited a limit of 91.4%. Across its first 290 neural decisions its mean adjustment was 24.9%. One neuron was alive and the animal had received learned changes from a parent.

A 100% limit allows a change of up to one drive unit and half a turn in either direction. The mean uses absolute changes as a fraction of those full ranges. It averages drive and steering when a new steering command is available and measures drive alone otherwise. This includes exploration. The motor can still saturate, rest between strokes or push against a rock. Check the actual motion in the water before drawing conclusions about the value of a decision.

Pause an animal and try **Two futures** in **Organism**.

- **Mute brain adjustments** suppresses changes to new commands on one copy. The rhythm, direct sensory responses, current commands, neural upkeep and learning rules continue.
- **Freeze new learning** keeps everything the brain had learned through the pause. Sensing, recurrent memory and exploration continue while new weight changes are blocked.

Both experiments leave the live world alone. Compare food intake, travel and energy over the same number of ticks. A change in course alone says little about whether learning paid off.

## What can evolve

The [inherited rhythm](GENETIC-RHYTHMS.md) sets motor timing, strength and direction. A separate set of mutations can change all of the following.

- **Anatomy.** The starting body plan can contain zero, one or several neurons. Neural cells can appear through mutation or growth and disappear with injury or aging. Each living neuron supports two recurrent units, up to four units per animal. Losing the last neuron leaves the rhythm intact. New tissue starts with the animal's birth weights.
- **Expression and influence.** An inherited switch permits neural control. A continuous limit bounds how strongly it can change effort and steering. Neurons have a maintenance cost even when silent. An enabled circuit adds a fraction of that cost equal to the limit. No tissue, an off switch or a zero limit bypasses the recurrent computation.
- **Wiring and plasticity.** Each unit combines its own recent activity with reserves, contact, the separate [signals from each eye](EYE-RESPONSES.md), eye illumination, rhythm phase and recent energy feedback. The input connections evolve. The two output connections per unit and six direct connections per eye can also change during life. Plasticity controls the size of exploration and learning steps.
- **Transmission.** An inherited fraction of the learned offsets can pass to offspring. Pollen carries the offsets present on release, even if the donor dies. Each inherited circuit unit takes its offsets from the same parent as its wiring. A dormant seed can carry these changes without running the network. Activation, reward history and eligibility traces start fresh.

The circuit runs once when at least one motor needs a fresh command. The next decision compares the intervening net energy change per tick with a running average, accounting separately for energy transferred to offspring and invested in growth. A decaying trace links changes in that outcome to recent exploration. Only a sampled steering output earns new steering credit. No target labels, desired direction or special reward for finding food enter the update. Light, chance meals and unrelated costs can still be mistaken for consequences of a movement.

## Twelve matched worlds under rules 147

Each 4× Archipelago ran four times for 2,400 ticks with three helpers. Complete opening states matched within each seed before interventions. The controls keep brain upkeep and apply to offspring as well. The transmission control suppresses learned offsets at reproduction while allowing inherited wiring, mutation and learning. Freezing from birth also prevents an initial population with no learned changes from generating offsets to pass on.

| Run | Births | Living at tick 2,400 | Seeds with more / equal / fewer births in the ordinary run |
| --- | ---: | ---: | --- |
| Ordinary | 406 | 668 | — |
| Learning frozen | 396 | 665 | 6 / 0 / 6 |
| Adjustments muted | 398 | 669 | 6 / 1 / 5 |
| Learned changes withheld from offspring | 407 | 674 | 3 / 4 / 5 |

In ordinary runs, 279 survivors had an active circuit and 286 had no neurons. Among single-parent births, five children started with neurons where their parents had started without them, six showed the reverse and 32 inherited a different influence limit. Across all births 198 received a nonzero learned offset. This counts receipt even if a circuit never used that offset.

The comparison gives **no consistent reproductive advantage for learning**. The deepest generation reached was four. Test older populations and count survival and feeding after the energetic cost of movement, especially in dim, particle-rich regions. A short rise in the number of neurons, a weight update or a high influence limit cannot answer that question.

[All 240 observations](data/adaptive-trials.csv) include a sample every 600 ticks. Counts of births, deaths, inherited changes and parent–child differences accumulate. Samples and updates sum the histories of animals alive at the observation. Mean correction weights each of their neural decisions equally. Mean limit includes only animals with active circuits.

Run from the repository root with the same Chrome and WebGPU setup as the [single-world tests](SINGLE-WORLD.md).

```sh
for seed in 1321 6113 8053 1 2 3 4 5 6 7 8 9
do
  node scripts/bench-adaptive.mjs --seed "$seed" --scale 4 --ticks 2400 > "trial-$seed.json"
done
```

## One world on three helpers

A paired 8× opening run on Apple Metal 3 in Chrome measured 94.34 ticks/s with the standard WebGPU solver and 105.56 with one water worker and two food workers. All 37,097,820 uncompressed checkpoint bytes matched at tick 600. This single timing excludes rendering. Mature worlds, smaller runs and other hardware can show different results. Extra workers require more memory.

```sh
node scripts/bench-single-world.mjs --controller adaptive --scale 8 --seed 1321 --warmup 120 --ticks 480 --block 6 --modes w2
```

The standalone bundle and browsers without shared memory use the regular solver. **Start a world** also offers **Genetic rhythms** and **Neural network**. A loaded file keeps the controller it was saved with. The browser and command-line runner default to Genetic rhythms. Pass `--controller adaptive` for a new adaptive run. The low-level engine keeps its historical neural fallback for unmarked saves and existing experiments.
