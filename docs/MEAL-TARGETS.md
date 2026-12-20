# Did feedback from one meal change the next catch?

[Replay #763 under all 15 combinations of currents and motor draws](grain-763.html). Switch from **Original draws** to **Set A** with no pulse. The animal catches the grain either way under the new draws. A separate [live observation](PARTICLE-REPLAY.md) follows food that an eye actually saw.

**Two of 97 animals caught a nearby grain only when the preceding meal counted toward learning.** Seventeen caught the chosen grain either way, 78 missed either way and none caught it only with that reward removed. A change in interception can come from movement of the animal, the water or both. These two cases alone give little evidence for a general ability to pursue food.

## Choose the grain before changing feedback

We used the three rules 134, 8× Archipelagos from the [group experiment](MEAL-COHORT.md). At tick 3,600, 234 living animals had a mobile mouth, a mobile jet or swimmer, a recurrent controller with outputs, chemical receptors and an energy-change reward. We included all 97 that received loose food during ticks 3,601–3,840. The other 137 never triggered the test.

At the end of each animal’s first paid tick, before its controller could learn from that meal, the [replay](../scripts/replay-meal-target.mjs) chose **one other particle**. It searched live plankton and detritus for the least positive edge-to-edge gap to any living mouth, accounting for wraparound and both radii. It excluded every grain that overlapped any mouth or had already touched this animal’s mouth since the save, including unpaid contact. Ties follow particle order, then cell order. No sighting, future bite or motor change was required. There were 96 plankton choices and one scrap of detritus. The median opening gap was 9.83 world units.

The target is an observer’s choice. The animal receives no identity, label or cue from this procedure. Each branch keeps the actual particle object through drift, partial bites and changes to the particle array. We check the exact opening coordinates, radius, random walk key, age, array position and nearest mouth on replay. A lost particle is never replaced. Prior contact before the save is unknown.

Each animal got its own complete alternate world. At the next settlement we withheld only that animal’s first paid tick of loose income from its scalar reward. The actual meal, energy, sensory inputs, prior experience and original forecast stayed intact. Subsequent training and interactions continued. All 97 settlements matched the original controller, pending action and layout. This changes a learning signal, including its effect on later predictions. It does not isolate a specific synapse or sensory channel.

## What happened over the next 120 ticks?

Each entry shows ordinary feedback first and withheld feedback second. A catch requires a positive payment to the chosen animal from that exact grain. Gross loose intake includes all other loose food in the same 120 ticks and excludes the original payment tick.

| Seed | Tested / eligible | Touched | Caught | Finished by another | Chosen grain income | All loose income |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 3911 | 20 / 40 | 8 / 7 | 8 / 7 | 2 / 1 | 432.10 / 350.34 | 2,191.69 / 1,990.41 |
| 6727 | 37 / 110 | 5 / 4 | 5 / 4 | 7 / 7 | 231.12 / 178.03 | 2,080.14 / 1,961.19 |
| 8219 | 40 / 84 | 7 / 7 | 6 / 6 | 5 / 5 | 232.53 / 232.51 | 2,067.32 / 2,088.49 |
| Total | 97 / 234 | 20 / 18 | 19 / 17 | 14 / 13 | 895.76 / 760.89 | 6,339.15 / 6,040.10 |

Two grains expired in each treatment. All 97 animals survived this short window in both branches. In seed 8219, #366 touched its grain with full reserves at tick 3,623 and took nothing in either branch. Contact comes from the feeding pass. An overlap visible at a completed tick can clear before that pass.

We measured closure as the opening gap minus the smallest sampled gap down to zero, including the first contact and completed ticks until payment or loss. Feedback increased closure by more than 0.1 units in six pairs and decreased it by that much in four. **Median paired differences in closure and total loose income were both zero.** Animals shared water and sometimes the same grain. The withheld totals combine individual forks and cannot describe a single population.

Of 13,642 fresh jet or swimmer commands paired by tick and tissue port, all had matching exploration draws. In 87 animals the body-relative effort vector changed at least once, in 76 by at least 0.05. Only nine of the 19 ordinary catches followed a changed command on an earlier tick. Two occurred on the first changed tick and eight preceded any change. These measurements leave other effectors and water motion in play.

At 30 ticks, the grain’s net displacement exceeded the opening mouth’s in 75 of 79 ordinary cases where both remained available for comparison. This comparison omits early losses and measures distance moved in any direction. It cannot separate background current from water displaced by the animals.

## Two different interceptions

**Seed 3911, #763.** After receiving 49.68 at tick 3,689, the nearest untouched plankton was 8.24 units away. We observed no eye selecting this grain in either branch. Fresh thrust first differed at tick 3,699. In ordinary water after 30 ticks, mouth 4 had advanced just 0.30 units along the opening direction while the grain moved 4.85 units toward it on that axis. At tick 3,762 the mouth received 81.76. Without that earlier reward the closest sampled gap was 0.397. Other meals narrowed the difference in all loose income to 282.41 versus 273.53.

**Seed 6727, #835.** At tick 3,605 the first meal paid 57.54. The new grain was 3.81 units from mouth 6. An eye selected it before enrollment and again at tick 3,606. Fresh thrust first differed at tick 3,612. After 30 ticks, the grain had moved 14.84 units in ordinary water and the original mouth had moved 1.77. At tick 3,722 mouth 10 received 53.09. The alternate missed by 0.477 through tick 3,725. Total loose income was 158.55 versus 105.53. We selected these examples after examining the catches. A later encounter or another exploration draw could change either outcome.

## Would the same meal help again?

We repeated both changed catches using five sets of motor draws in each of three flows. Both copies began with the same prior history, first meal and selected grain. The [motor key](../scripts/meal-motor-keys.mjs) changed only fresh draws by the chosen animal after selection. Held commands stayed held. The [water pulse](../scripts/current-pulse.mjs) applied a single periodic shear of either sign immediately after selection, or left the current alone.

| Animal | Ordinary reward alone caught it | Withheld reward alone caught it | Both caught it | Both missed |
| --- | ---: | ---: | ---: | ---: |
| #763 | 1 | 0 | 2 | 12 |
| #835 | 1 | 0 | 4 | 10 |

**Only the original draws and original water gave different catch outcomes in either animal.** In the other 28 pairs, a reward could still change the timing of a catch. For example, in set A with positive shear, #835 ate at 3,725 with ordinary feedback and 3,700 with that one reward removed. These are repeated comparisons of two selected histories. They show how easily a single successful interception can disappear.

In the [interactive replay](grain-763.html) the lenses show the two surfaces at payment, before the grain vanishes. The body and graph use completed ticks. In set D with no pulse, the alternate animal came within 0.024 units of the grain without collecting any of it. A small gap is a poor substitute for a receipt.

## Reproduce

Follow the [native setup](HEADLESS.md) and the [opening save recipe](MEAL-COHORT.md#reproduce) for each seed. Each observed ordinary run matched the independent tick-4,200 digest in that table. Omit `--expect` to run an additional control locally.

```sh
seed=3911
node scripts/replay-meal-target.mjs --native-gpu --resume "$seed.ngz" \
  --window 240 --ticks 120 --through 4200 > "$seed.targets.json"
node scripts/replay-meal-target.mjs --native-gpu --resume 3911.ngz \
  --window 89 --ticks 120 --id 763 --film > 763.json
node scripts/replay-meal-target.mjs --native-gpu --resume 6727.ngz \
  --window 5 --ticks 120 --id 835 --motor-key 0 --pulse-rms=10 --film > 835-A-positive.json
node --test node-harness/tests/replayMealTarget.test.mjs
```

The output includes the opening roster, exclusions, totals and paired records. In each pair, `target` describes selection, `ordinary` and `without` record the two encounters, and `comparison` measures fresh propulsion. Each branch’s `first` is the original meal and settlement. Its `firstPayment` is the chosen particle’s first payment. Film samples start at the completed selection tick. Cells are arrays of type, x, y and radius. Links are zero-based. Reported mouth numbers are one-based at the indicated tick.

For a single animal, `--motor-key 0` changes only its future exploration draws during follow-up. A signed water pulse such as `--pulse-rms=-10` applies one periodic shear immediately after selection. Both changes apply equally in the two branches. The primary comparison across 97 animals used the original draws and currents.

To reproduce the variations, omit the key for the original draws or use 0, 2654439680, 123456789 and 2147483647 for A through D. For each key omit the pulse or set it to 10 or −10.
