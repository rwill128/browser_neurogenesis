# Can a mouth change where the animal goes next?

[Watch #744 at the second grain](fringe-744.html). In the ordinary world, a mouth collects 23.12 energy from plankton at tick 6,187. In the other world, the corresponding grain passes just outside the same mouth. Its closest measured gap was 0.107 world units. Both copies could sense and eat plankton. Only one still used changes in the signal from its mouth’s fringe in the short, learned pathway to the motors.

The replay opens at that contact. Try **−1 tick** to see the approach. The mouth was cell 5 when the test began. An earlier cell fell away at 6,181, moving the mouth to position 4. The label **Mouth 4 (was 5)** follows the original tissue through the change.

## Try it on another animal

Select an animal, open **Run an experiment → Two futures** and choose a signal under **Mute one sensory history**. The list reflects the animal’s current wiring. Open the inspector’s **Sensory history** to compare individual signals on a command without starting an experiment.

- **Mouth fringe** responds to nearby plankton and remains, including particles just outside the mouth.
- **Mouth intake** and **Fang intake** measure energy just received by those organs. A mouth collects loose food. A fang bites living tissue. Either can digest a compatible seed, so a reading alone cannot tell the brain what it ate.
- **Contact** reports touch. **Pressure** covers impact strength and direction. **Food trace** includes the local chemical signal and its change. **Membrane exchange** measures the potential for nutrient exchange. **Water flow** covers motion along and across the body.

The gold ring marks the strongest normalized signal in that group before muting. The arrow shows the requested thrust of the jet or swimmer whose new command changed most. The largest signal need not have the most influence. Several receptors can contribute. The second view follows the corresponding motor when sampled. A gap means no matching fresh request was recorded.

**One decision** repeats the ordinary draw with the same recurrent state and random sample. The inspector and replay withhold the selected changes after normalization and recompute combinations. Compare the whole thrust vector, including direction. A 5% shift means its tip moved at least 0.05 on a scale with maximum requested effort 1. No threshold changes the simulation.

**The second world** applies the change at each decision. It keeps the raw readings, recurrent processing, adaptation and physical organs. Learning continues with the new inputs and earlier credit can still settle. Later motor commands, encounters and water can diverge. An animal can collect food by drifting in either world. The graph tracks live prey in the fang test and loose food in the other tests. The ledger separates seeds, light and the other source of food.

## A strong turn can lead to the same meal

In [the recording of #97](fringe-97.html), step to +1. A grain was 0.424 units beyond mouth 12. Swimmer 2 requested 99.5% effort at 286°. With fringe history muted it requested 89.5% at 196°. Both mouths collected 30.87 energy at +2. A second payment came at +44 in the ordinary world and +43 in the other. The two 120-tick totals agreed to within 0.001.

At +3, withholding just the preceding mouth intake on the ordinary draw would turn that swimmer from 178° to 148°. Withholding the remaining fringe response instead would turn it to 203°. The two signals can push a decision in opposite directions.

[Watch fang 5 on #809](intake-809.html). The coral silhouette is its own offspring, #897. At tick 5,051 the fang took 8.83 energy from cell 4. At 5,052 jet 4 requested 7.30% effort. The same draw without fang intake history requested 33.08%. The copy muted since 5,049 actually requested 33.29%. The animal took another 4.46 energy in the ordinary world. The full 120-tick prey totals differed by less than 0.005. Only the highest-paying strike per tick is drawn, or the first blocked contact when none paid.

These examples were selected after screening. The relevant direct connections had zero weight when received and nonzero weight at the decision. [Three paired runs](feeding-cue-examples.jsonl) show that acquired weights contributed to motor commands. They establish neither purposeful pursuit nor a reproductive advantage.

## What happened without selecting for a meal?

At tick 6,000 in each of three rules 139 Archipelagos at 8×, we took the first two eligible animals in numeric order per signal, or fewer when unavailable. Each needed the relevant wiring, a recurrent controller, at least 10 units of storage space and a mobile jet or swimmer. The food trace comparison also required a mouth. Eligibility used no future observations.

| Signal withheld | Pairs | At least one thrust change of 5% | Intake differed by at least 1 energy |
| --- | ---: | ---: | ---: |
| Mouth fringe | 5 | 1 | 1 |
| Mouth intake | 5 | 1 | 1 |
| Fang intake | 4 | 0 | 0 |
| Food trace | 6 | 6 | 2 |

[These 20 comparisons](history-cue-trials.jsonl) cover 15 distinct animals. The intake column uses live prey for fang history and loose food otherwise. The ordinary animal took more in all four differences above the reporting threshold. None of the four fang subjects took prey in either copy. They offered little opportunity to test the effect of feeding feedback. Some signals decayed almost to zero. A nonzero reading counts as a muted sample even if it has no measurable effect. Every ordinary 300-tick world matched an uninstrumented continuation down to the saved bytes, including when the subject died earlier.

## Does an early lead last?

We revisited the largest differences, restored all signals after tick 6,300, and ran for another 300 ticks. Values are cumulative energy from loose food since tick 6,000.

| Animal | History muted for the first 300 ticks | At 6,300 | At 6,600 |
| --- | --- | ---: | ---: |
| #744 | None | 60.43 | 132.11 |
| #744 | Mouth fringe | 14.59 | 14.59 |
| #744 | Mouth intake | 37.69 | 188.61 |
| #852 | None | 38.49 | 38.49 |
| #852 | Food trace | 0 | 0 |

Mouth intake looked beneficial at the first cutoff. The copy without it caught the corresponding third grain at 6,310, 21 ticks later than ordinary, and later overtook the original. Withholding fringe history on tick 6,187 alone left that tick’s meal intact but a different animal took the third grain. The dramatic command change at the second grain cannot explain its capture by itself.

[Watch #852](trace-852.html). Mouth 6 took a grain at 6,164 that was already present when the copies split. In the muted world its closest gap was 1.07 units. Animal #918 ate that grain in three transfers beginning at 6,417. Muting only the first 60 ticks also cost #852 the meal. Muting only the later 240 allowed it to eat at 6,165.

[All twelve follow-ups](feeding-cue-windows.jsonl) include the early and late windows. Gaps are sampled at the subject’s feeding pass before withdrawal. Negative values mean geometric overlap. The pass can still fail to pay. Within each world we track the particle object. Across #744’s runs the second and third grains formed after the split with matching walk keys, initial positions, radii and arrival ticks. Their energy could differ as local conditions changed. The follow-ups were selected after seeing the outcomes. Related animals, repeated subjects and shared worlds limit inference. A convincing test of learned food seeking still needs independent encounters and a control for what the animal inherited.

## Reproduce

Use [native WebGPU](../README.md#reproduce-a-run) and the [rules 139 census saves](SENSORY-FAMILIES.md#reproduce). The directory argument contains the original simulation saves.

```sh
node scripts/compare-history-cues.mjs artifacts/senses/runs
node scripts/replay-feeding-cues.mjs artifacts/senses/runs
node scripts/follow-feeding-cues.mjs artifacts/senses/runs
```

The four interactive recordings came from Chrome with WebGPU. Their final feeding totals matched the native runs exactly. All 363 ordinary position and reserve samples in the three short trials matched independent continuations. The new observations do not change rules or checkpoint formats.

On an Apple M5 Max with native WebGPU, four alternating rounds after warmup took a mean 701 ms for 120 ticks of the #97 world without recording and 681 ms recording its ordinary history. Paired differences ranged from −7.5% to +2.2%. This small shared-machine test could not resolve a recording cost. It excludes restore, digest, drawing and encoding. A complete experiment needs two restores and two continuations.
