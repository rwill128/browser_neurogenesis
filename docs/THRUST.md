# How much does propulsion change where a creature ends up?

Checkpoint 479 starts new worlds on rules 195. Older saves keep their original controls. Open **Organism → Inherited rhythm** on a body with swimmers or jets to see the stroke sweep, jet push offset where applicable and response to recent motion.

[Replay two 600-tick recordings](thrust.html) in a browser. Slide through the same founder in three full Tidelands worlds, sampled every three ticks. The view isolates the selected body and draws its actual joints, cell positions and motor impulses. The other bodies, shoreline, fluid and food still participated. Arrow lengths are for visibility. The same spatial scale applies across each row.

- Seed 1322, #52 has four swimmers and five jets. Its endpoint moved from 61.6 to 272.0 units away. Blocking its outlets under the new controls left it 41.8 units from the start. Look at the loop near the end.
- Seed 1321, #72 has six jets. It went the other way, ending 62.2 units away instead of 77.7. Motor spending fell from 112.7 to 28.3. Blocking the jets left 15.5 units of displacement.

These examples show different outcomes. The population measurements below include less active animals too.

## Withholding one animal's propulsion

I selected eight founders per 4× Tidelands seed from those that delivered a jet or swimmer push in the first 120 ticks under rules 194. I replayed each animal in a separate world with only its own recoil and wakes withheld after motor billing. Its sensory and learning loops, muscles, other tissue, carried momentum, currents and collisions stayed active. Later decisions and costs can diverge. Each pair stops at the last tick both animals were alive or tick 600. In each version 23 of 24 pairs reached tick 600.

| Mean across the same 24 | Earlier | Earlier, blocked | New | New, blocked |
|---|---:|---:|---:|---:|
| Distance from start | 42.51 | 17.93 | 46.34 | 20.59 |
| Path length | 86.00 | 23.26 | 90.95 | 26.98 |
| Swimmer and jet cost | 10.67 | 11.71 | 10.43 | 11.96 |

Blocking propulsion cut mean displacement by 58% under the earlier controls and 56% under the new ones. In the new runs, 22 finished farther away with thrust, including 13 of the 14 starting in deep water. Blocking a stroke also changes what happens next. The remaining distance cannot be assigned entirely to currents. This sample describes early movers and excludes those that never fired.

## Why a lot of effort can go nowhere

The same command angle pointed a swimmer's push and a jet's exhaust in the same direction. These organs then pushed the animal in opposite directions. A wide sweep could also undo a preceding stroke. Across 24,932 observations of a body using both motor types on one tick, only 34% of the summed impulse magnitudes survived vector addition. Reversing the jet vectors in that calculation gave 82%. Those numbers describe the geometry of the old impulses, before changing any trajectory.

In the [post-meal release](DEEP-PASSAGE.md) of #142, that animal covered 117.0 units in 1,200 ticks and ended only 11.5 from its release point. Closing its outlets left a path of 14.9 and displacement of 13.5. Omitting incoming water velocity for that animal alone still gave 8.4 units of displacement with thrust and 8.0 without. A diagnostic forcing a straight sweep and reversing the exhaust reached 272.8 units for almost the same motor cost. The nearest bank began 396.4 units away. The release and direction overrides were experiments.

## What can evolve

- In adaptive and genetic rhythms, a common aim now describes the push. A heritable jet offset can align it with a swimmer, cant it or reverse it. Actual strokes still depend on phase, organ position, available power and the water.
- Sweep ranges from zero to ±180°. The inherited fraction is squared before scaling. This gives more genetic resolution near a straight stroke and leaves large sweeps available.
- A second inherited value ranges from −2 to +2. The controller adds that multiple of the measured velocity, divided by `sqrt(0.05² + speed²)`, to a unit aim and reads the new angle. Stationary bodies and exact cancellation retain their aim. The measurement includes passive drift. Eyes and learned corrections still steer afterward.
- A separate random stream seeds the two new fractions with `0.5 + 0.5 × (2u − 1)⁵` for uniform `u`. This deliberately favors aligned motors and weak responses at founding. A broad uniform response made strong braking common. Each locus can come from either parent and mutates independently. The angle wraps, while the response saturates. The earlier eleven founder values are unchanged.
- The change supplies no target, course, extra drive, free energy or automatic correction toward prey. The spring solver, water coupling and cost of a given stroke are unchanged. Pure neural controllers retain their own outputs.

## Testing beyond the examples

All six CPU worlds used 4× Tidelands and adaptive rhythms. Counts include every founder with a jet or swimmer, including silent and stranded bodies, through tick 600 or their last live sample. Center of mobile mass is unwrapped across map seams. Growth, loss and posture can move that center. Each diameter is twice the opening maximum distance from this center to a cell's outer edge.

| Group | Motor bodies | Mean displacement, earlier → new | Median displacement | Mean motor cost |
|---|---:|---:|---:|---:|
| Seeds 1321, 1322, 1323 | 302 | 38.33 → 45.94 | 19.84 → 25.50 | 13.40 → 13.24 |
| Both motor types | 59 | 27.87 → 55.26 | 11.67 → 24.20 | 24.63 → 25.96 |
| At least one feeding fang | 86 | 46.70 → 54.54 | 23.67 → 37.32 | 13.56 → 12.07 |
| Additional seeds 4093, 502223776, 2302696150 | 305 | 39.84 → 47.21 | 18.52 → 23.68 | 14.14 → 14.39 |
| Both motor types | 54 | 39.65 → 57.82 | 27.80 → 34.27 | 16.73 → 15.79 |
| At least one feeding fang | 91 | 27.93 → 32.53 | 10.30 → 15.44 | 9.88 → 9.80 |

The last three seeds were held back when choosing the starting distribution. Their means improved in all three worlds. Of 305 motor bodies, 209 fired under the earlier rules and 213 under the new ones. Survivors went from 295 to 296. In each 60-tick window, sum one animal's impulse vectors and take the magnitude. Pooled across windows and animals, that retained 47.1% of the sum of individual push magnitudes before and 67.5% after. Over the full observation the corresponding values were 26.7% and 38.6%. The number ending at least two starting diameters away rose from 57 to 75. Requiring displacement to also reach 75% of path length reduced those counts to 39 and 49. Among the 91 fanged animals, the stricter count stayed at eight. These are checks on initial accessibility. Evolutionary persistence requires tracking descendants.

## Does the extra reach help hunters?

In paired 1,200-tick releases into dark water, each of the first three seeds contributed 32 fanged founders selected by reserve fraction. The same subjects started at the same sites under both versions. Median maximum displacement during an uninterrupted deep visit with a fang increased from 35.4 to 42.9. Fewer arrived at a major feeding ground, 7 versus 11, and only one drew energy from prey on arrival, down from four. Survivors fell from 91 to 86. The releases use the center of all cells and the [previous passage definitions](DEEP-PASSAGE.md). They test reach from open water. They cannot measure how often a natural hunter sets out.

Separate, unassisted 4× Tidelands worlds ran for 18,000 ticks each in Chrome with WebGPU and three workers. The three seeds are 1321, 1322 and 1323. Gross prey intake as a share of light, loose food and prey changed from 0.152% to 0.203% pooled, rising in two worlds and falling in the third. Births with a living primary parent that had ever fed on prey fell from 66 of 2,267 to 53 of 2,458. Births where that parent had drawn more from prey than from food and light combined went from zero to one.

At 9,000 ticks, trips between distinct major banks via deep water fell from three to one. By 18,000 the new worlds had three crossings across 443 entries into deep water from a bank. Twelve of those entries followed some prey intake, four ended in a return and none ended on a different bank. A bank is a fixed reference area, and a crossing can be passive. These rare events do not establish a trend.

### Did #371 chase its prey?

In seed 1321, #371 was born to #299 at tick 7,283 with two swimmers and a jet. Starting from birth, I compared it with the same animal in a second Chrome run, blocking only its own jets and swimmers. The paired observations stop at tick 9,000.

| Event | Ordinary | Thrust blocked |
|---|---:|---:|
| First energy from #257 | 7,539 | 7,539 |
| First motor push or withheld attempt | 7,702 | 7,702 |
| Birth of #416 | 7,995 | 7,995 |
| Last observed transfer from #257 | 8,648 | 8,144 |
| Energy taken from #257 | 594.44 | 430.63 |
| Distance from birth, center of all cells | 32.30 | 22.39 |

#371 had already started feeding 163 ticks before its first push. In the ordinary run, 588 individual transfers came from just one other animal. The extra intake appeared after contact. A longer span of feeding can include interruptions. The two worlds diverge once motion changes, so the comparison alone cannot show that the animal deliberately held on. Next, measure encounters with a second distinct victim, travel between meals and births after those encounters under matched sensory controls.

## Repeating the comparisons

Run these from the repository root. The CPU survey prints one JSON object per invocation. For the second run on each seed, pass its eight earlier IDs to avoid selecting different individuals after the change. The Chrome script prints one row per interval. Intake and birth counts are per interval. Travel and the optional subject history accumulate from the start.

```sh
node scripts/survey-thrust.mjs --rules 194 --count 8 --seed 1321
node scripts/survey-thrust.mjs --rules 195 --seed 1321 --ids 7,35,105,57,94,54,92,121
node scripts/survey-thrust.mjs --rules 194 --count 8 --seed 1322
node scripts/survey-thrust.mjs --rules 195 --seed 1322 --ids 123,0,66,7,171,120,104,15
node scripts/survey-thrust.mjs --rules 194 --count 8 --seed 1323
node scripts/survey-thrust.mjs --rules 195 --seed 1323 --ids 29,16,57,39,134,149,163,23
for rules in 194 195
do
  for seed in 4093 502223776 2302696150
  do
    node scripts/survey-thrust.mjs --rules "$rules" --seed "$seed" --count 0
  done
done
for seed in 1321 1322 1323
do
  node scripts/check-deep-passage.mjs --rules 194,195 --seed "$seed"
  node scripts/survey-predation.mjs --rules 194 --seed "$seed" --habitat tidelands --travel
  node scripts/survey-predation.mjs --rules 195 --seed "$seed" --habitat tidelands --travel
done
node scripts/survey-predation.mjs --rules 195 --habitat tidelands --seed 1321 --ticks 9000 --follow 371
node scripts/survey-predation.mjs --rules 195 --habitat tidelands --seed 1321 --ticks 9000 --follow 371 --block
```

A separate save regression surfaced at tick 620 of the adaptive seed 1321 test. A healed injury left an invisible field position in the live body that could not be restored from a save. From rules 195 the second injury appends the repair plan in the same position on both continuations. The old ordering remains for earlier rules.
