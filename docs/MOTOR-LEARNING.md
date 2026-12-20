# Learning to rest a motor

In an 8× Archipelago at tick 2,412, swimmer 5 on #145 pushed water to the right. Just before the draw its brain had a **40.0%** chance of asking for zero effort. With only its final motor connections and biases restored to their genetic values, that chance was **6.5%**. In this instance both commands were active. Their headings differed by 67.5 degrees.

![Organism 145 at tick 2412 with its swimmer highlighted. Blue shows the genetic motor projection and gold the live projection.](images/idle-chance.jpg)

Choose an animal with a swimmer or jet. In **Organism → Water impulses**, select the cell. The compass shows the commands from the same random draw. The bars below it show the probabilities *before* that draw. Both readings use the same current neural state and sensory history. The blue comparison restores only the final layer. On a descendant, the difference can include acquired changes passed along by a parent. A comparable command is unavailable during a hold or a remap. Films without the probabilities omit the bars.

This animal was a founder in seed 4093. From ticks 2,400 through 2,580 it gave 94 idle commands in 181 fresh decisions. The live mean probability of resting was 47.2%, compared with 7.9% for the genetic projection. We chose it for the large difference. It gained no energy from particles or seeds during that interval. Neither the comparison nor the absence of a meal establishes whether resting helped.

## Why change the learner?

On a resting jet, a draw of −0.1 and one of −2 produce the same zero effort, no directional thrust and the same internal feedback. Previously, rewarding those two draws could make the next motor commands differ. The same issue occurs with an unexcited contractile spring and with draws on a given side of a grip switch.

Rules 112 use the probability of the command in both recurrent training and links from sensory history. The organism can learn to rest. Each positive effort still has its own value. A weak stroke can cost energy or produce internal feedback even when it barely moves water. The switch to this calculation changes neither the sampler nor the energy reward, physics, timing or policy inheritance. Earlier saves retain their training rules.

For a normal draw X = μ + σZ, let c = −μ/σ. For an on command, the conditional mean of Z is φ(c) divided by the upper tail probability at c. For off, it is −φ(c) divided by the lower tail probability. The conditional mean of Z² − 1 equals c times the conditional mean of Z on either side. Squaring the averaged Z would lose the within-command variance. The [calculation](../sim-server/public/full-sim/js/classes/motorScore.mjs) uses stable tail ratios for rare actions. Both learning paths retain their previous scaling and discount. The raw samples remain available for inspection.

## Does hidden variation still change the world?

The [paired audit](../scripts/audit-motor-scores.mjs) changes only the learner’s copy of the first ten ticks of eligible samples, moving each by half a standard deviation farther into the same command. Each pair shares initial conditions and rules. Positions and reserves matched on every tick through 10. The audit checks that the altered records have cleared before hashing the entire simulation, including the water and neural state.

| 8× Archipelago | Records changed per comparison | R111 at tick 120 | R112 at tick 120 |
| --- | ---: | --- | --- |
| 4093 | 7,173 | Diverged | Identical |
| 6101 | 7,241 | Diverged | Identical |
| 8123 | 7,126 | Diverged | Identical |

In each arm 700 animals had at least one changed value. These opening windows contained idle jets and swimmers and both grip states. No idle muscle commands occurred. A separate fixture covers the spring case.

## Can a brain learn from delayed consequences?

One grip output received a paired sensory cue every four ticks for 3,600 ticks. An artificial energy payment of +1 or −1 followed at the specified delay. The correct sign varied by controller and cue. We tested both cue signs from each of 128 held-out states per brain and measured expected accuracy with learning disabled. Each column compares the same 96 initial brains and noise streams under both rules. The second group used another 96 starts. Uncertainty is one paired standard error in percentage points, computed across brains.

We reran the [corrected probe](../node-harness/delayedCredit.mjs) with fresh sensory memory and all mixed sensory connections intact. Both signs now use exactly the same preceding state. Only the randomly chosen sign advances the test sequence.

| Delay in ticks | Starts 1700–1795, R111 → R112 | Change | Starts 3100–3195, R111 → R112 | Change |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 99.00% → 99.85% | +0.85 ± 0.18 | 97.63% → 98.77% | +1.14 ± 0.84 |
| 10 | 90.07% → 94.91% | +4.84 ± 0.94 | 87.99% → 93.12% | +5.13 ± 0.97 |
| 30 | 77.97% → 86.25% | +8.28 ± 1.29 | 80.17% → 84.32% | +4.15 ± 1.01 |
| 60 | 64.05% → 72.38% | +8.33 ± 2.18 | 65.94% → 71.08% | +5.14 ± 1.55 |
| 120 | 55.60% → 60.45% | +4.85 ± 1.78 | 51.26% → 56.04% | +4.78 ± 2.42 |

Scores on the untrained child projection did not always increase. For a one-tick delay in the first group they went from 67.57% to 66.26%. The grip exercise isolates learning from delayed feedback. Ordinary basins receive none of those task cues or payments.

## What happened in open water?

All six 8× native WebGPU worlds began with 704 founders. At 2,400 ticks the three older worlds matched the archived R111 checkpoint hashes.

| Seed | Living R111 → R112 | Births including sprouts | Gross loose-food energy |
| --- | ---: | ---: | ---: |
| 4093 | 82 → 83 | 62 → 62 | 22,334 → 29,241 |
| 6101 | 116 → 110 | 76 → 79 | 40,505 → 47,220 |
| 8123 | 111 → 101 | 79 → 64 | 45,938 → 40,151 |

Gross loose-food intake rose 7.2% across the three worlds. It includes detritus and intake by animals that died. Births fell from 217 to 205 and the living count from 309 to 294. Sprouts went from 12 to 6. Of births with 600 ticks of follow-up, 134/143 and 125/138 survived that long. Seed 8123 accounts for the pooled decline in births. These totals provide no evidence that an individual learned to seek food. Compare earlier and later policies in the same encounter, and enroll animals before observing a meal.

A separate 8× timing run used seed 4093 and native WebGPU without rendering, after 60 warm-up ticks. Over 240 measured ticks per pass, R111 ran at 80.0 and 79.1 ticks/s on the two outside passes. R112 ran at 79.8 and 76.2 on the inside passes. The pooled time per cell was 2.08 and 2.12 microseconds respectively. The short runs include slightly different populations and cannot isolate a small performance effect.

## Reproduce

Run from the repository root with the native flow dependency installed. Each invocation writes its report to standard output.

```sh
for seed in 4093 6101 8123; do
  node scripts/audit-motor-scores.mjs --scale 8 --seed "$seed" --ticks 120 --native-gpu
  for rules in 111 112; do
    node scripts/audit-surfaces.mjs --scale 8 --seed "$seed" --rules "$rules" --ticks 2400 --every 600 --native-gpu
  done
done
for start in 1700 3100; do
  for rules in 111 112; do
    node node-harness/delayedCredit.mjs --rules "$rules" --start "$start" --seeds 96 --ticks 3600 --delays 1,10,30,60,120 --json
  done
done
```
