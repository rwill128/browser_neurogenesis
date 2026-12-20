# Is the food coming closer?

**Two similar mouth readings can precede very different outcomes.** In the 8× Archipelago with seed 4517, mouth 6 of #791 felt its signal rise from 0.151 to 0.342 at tick 3,389. The food was 0.601 units from the mouth edge. Four ticks later that grain supplied 43.33 energy. At tick 3,395, the same mouth felt another grain 0.608 units away. This time the signal had fallen from 0.338 to 0.334. Mouth 6 missed it. At tick 3,431 the very same grain reached mouth 2 of #791. Over four readings its signal rose from 0.176 to 0.473, 0.765 and finally 1. Mouth 2 received 23.67 energy at tick 3,434.

[Watch three recorded encounters at mouth 10 of #736](motion-736.html). Try the two nearly equal readings in B. The grain is approaching in one and already leaving in the other. [How the new brain uses this information](MOUTH-OUTLOOK.md) describes the separate experiment in rules 136.

## What the change predicted

We followed three rules 135 worlds from tick 2,400 to 4,200. The observer read each mouth's actual input before movement in recurrent controllers with an active fringe forecast. It used wrapped distances to check each positive signal and followed the physical mouth and grain by object identity. The controller received no identity or outcome information. A payment means any positive loose food receipt, including a partial bite, by that mouth from that grain.

We compared rising and falling partial readings with at least 10 units of reserve room and 12 full ticks of follow-up. Each comparison matched world, current signal in bands of 0.1, and room of 10 to under 50 or at least 50. Each group of matches contributed the smaller of its two counts to each direction. Tied sources were excluded. Counts below are readings in groups with both directions. Rates use the matched weights.

| Comparison | Rising / falling readings | Paid this tick, rising / falling | Paid by 12 ticks later, rising / falling |
|---|---:|---:|---:|
| All eligible readings | 5,920 / 1,670 | 4.29% / 0.36% | 56.63% / 6.29% |
| One intact grain, one mouth signaling | 2,786 / 1,246 | 1.48% / 0.19% | 38.47% / 1.69% |
| Also match the exact mouth | 1,363 / 849 | 0.36% / 0.27% | 25.65% / 1.99% |
| Same mouth, signal bands of 0.025 | 605 / 479 | 0.35% / 0.24% | 31.06% / 2.71% |

The last three rows require the same grain on the previous tick, uninterrupted controller and input layout, one grain in that mouth's fringe and no other mouth signaling now. Before matching, center distances shrank in 2,805 of 2,806 rises and grew in all 1,250 falls. In the exception, mouth 12 of #530 in seed 9109 grew enough to extend its reach as the grain receded at tick 2,662.

A saturated signal hides motion. Of 6,548 repeat readings of one on the same grain with full follow-up, 3,421 approached and 3,127 receded. A grain had shrunk since the previous reading in 2,650 of these. The strongest mouth also changed in 526 of 16,001 consecutive positive whole-animal comparisons, counting the first mouth in a tie.

## How many approaches missed?

Repeated readings can count the same payment many times. Taking only the first qualifying one-grain observation for each mouth and grain, before matching, 707 of 1,208 rises paid by 12 ticks later. Just 59 paid on the observation tick. Another 14 paid later in the run. Of the rest, 216 grains expired, 85 were finished by another animal and 74 by another mouth of the same animal. The animal died first in 14 cases and 98 remained unresolved at the cutoff. Of 87 falls, none paid within 12 ticks and two paid later.

This measures relative motion, including passive drift. It does not show deliberate pursuit, a benefit from learning, or how much the next motor choice could change the meal. Different mouths can follow the same grain. The timing suggests testing whether a change at one mouth helps predict later feeding separately from predicting immediate reward.

## Reproduce

Use native WebGPU from the repository root. All three observed worlds matched their independently continued tick 4,200 digests. Use `--expect HASH` to check a known endpoint.

```sh
for seed in 4517 7433 9109; do
  node scripts/audit-surfaces.mjs --native-gpu --rules 135 --scale 8 \
    --seed "$seed" --ticks 2400 --save "$seed.ngz"
  node scripts/audit-mouth-motion.mjs --resume "$seed.ngz" --native-gpu \
    --ticks 1800 --horizon 12 --details > "$seed.motion.json"
done
node --test node-harness/tests/auditMouthMotion.test.mjs
```

Concatenate the three `rows` arrays and pass them to the script's exported `motionSummary`. The table uses `matched`, `clean`, `byMouth` and `fine`. In each, `paid` is immediate and `later` includes that tick. In individual rows, `paid` is the lag or null. Filter `firstPair && complete` for the final counts.
