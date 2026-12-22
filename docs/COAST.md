# Can a feeding ground keep its inhabitants?

Checkpoint 455 adds broken reefs and rotating flow to new Archipelago worlds. It also follows one surprising episode in an older world. A creature with four photosynthetic cells and no mouths used the bearing from its food eye in a way that helped it get back onto a productive bank.

## Watching the water

Choose **Currents**. Longer arrows mean faster flow, with the longest band starting at eight world units per second. **Find eddy** checks for rotation in at least seven of eight directions around a point. **Find shelter** looks just outside a fixed rock for a patch where the surrounding speed map averages more than twice the local reading. The search checks the displayed frame, favors occupied sites and cycles through distinct locations. It works in live and recorded worlds with directional water samples. Older recordings without those samples keep the speed map. At continental scales, small loops can fall between samples.

In a new 4× Archipelago, try seed 1321. Near (1294, 1122), water turns inside a broken arc and plankton collects between the stones. Some animals pass through and others gather nearby. Clear the arrows or switch to Natural to watch their bodies.

## What changed in rules 177

- Initial seabed contours and a separate random stream determine sites. Up to 72% of existing fixed rocks move into uneven arcs with gaps. Rejected placements stay clear of existing bodies and stones. Drifting rocks, founder positions, starting plankton and the population's random stream are preserved. Real rock collisions, shadows and grips still apply.
- Water loses momentum across each fixed rock, tapering out to 1.85 radii. The pressure solve then redirects flow. This is a porous obstacle model. Some water can cross a rock. Bodies and loose particles still encounter solid collision geometry.
- Nearby current sources give up some of their straight push to drive circulation. A discrete curl gives opposing tangential forces with zero net push and zero discrete divergence before fluid integration. There is no attraction to a center. Some sites have no driver. The current slider and the original current clocks still apply.
- Terrain can change under a reef. Loading reconstructs sources from the initial relief and resistance from the saved rocks. Earlier worlds keep their rules. No added light, food, replenishment of living animals, change to propulsion or instruction to stay on a bank.

### How local is the effect?

Mean water speeds in world units per second, sampled every 100 ticks through 6,000 in full 4× worlds. Each pair uses the same tiles, excluding centers inside any rock in either world. Cores are within 0.6 local radii. Distant water is at least three radii from every site.

| Seed | Rules and current | Whole ocean | Core | Distant | Rotation |
| --- | --- | ---: | ---: | ---: | ---: |
| 1321 | 176 at 65 | 49.48 | 49.86 | 48.36 | 0.145 |
| 1321 | 177 at 65 | 27.33 | 11.06 | 29.00 | 0.633 |
| 3396761542 | 176 at 65 | 50.31 | 50.09 | 49.83 | 0.133 |
| 3396761542 | 177 at 65 | 27.63 | 18.96 | 27.67 | 0.597 |
| 1321 | 176 at 28 | 27.27 | 27.18 | 26.59 | 0.159 |
| 1321 | 177 at 65, paired with 28 | 27.32 | 11.06 | 28.98 | 0.633 |

The default change slowed distant water by 40–44% too. To separate shelter from overall slowing, I calibrated the old slider on seed 1321 to match the new mean speed. Cores were still 59% slower in the new world. Rotation is the absolute sum of tangential velocity divided by summed speed in a ring 0.25–0.6 radii out, averaged over six driven sites and 60 frames. It approaches one for consistent rotation and zero for uniform through-flow. Nearby samples are correlated. The calibration applies only to this seed, size and window.

## Food stayed longer, but much of it expired

Three 4× seeds, Adaptive rhythms, 12,000 ticks each. Rates count departures per 1,000 ticks spent on any major bank, summed over organisms or loose plankton. A return can lead to another departure. The [interval counts](cove-census.csv) cover 2,000 ticks per row. Living and Bank 2 are end counts. The other measures exclude open water.

| Seed | Rules | Organism exits | Grain exits | Removed by feeding | World population |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1321 | 176 | 0.413 | 3.004 | 36.8% | 312 |
| 1321 | 177 | 0.108 | 0.820 | 10.3% | 188 |
| 2015 | 176 | 0.249 | 2.187 | 36.1% | 173 |
| 2015 | 177 | 0.102 | 0.563 | 9.2% | 217 |
| 3396761542 | 176 | 0.161 | 3.137 | 49.2% | 249 |
| 3396761542 | 177 | 0.159 | 1.242 | 18.3% | 153 |

The feeding column divides final removals by mouth or filter by all final removals and expiries on a bank. A grain can be partly eaten and then expire. A filter can hold food for later. Tracking starts when a loose grain is first seen after a step, so same-step creation and consumption are absent. Slower departure can coexist with fewer encounters, more deaths and lower recruitment.

## Bank 2, two different experiments

**Replay from tick 36,000.** I started with the same 52 residents in the [earlier 8× world](BANK-2.md), seed 3396761542. I changed only resistance across existing fixed rocks. No rocks moved and no rotating drivers were introduced.

| Water physics | 38,000 | 40,000 | 44,000 | 48,000 | Departures |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original | 42 | 14 | 1 | 0 | 104 |
| Reef drag | 56 | 54 | 29 | 67 | 59 |

With drag, 142 direct births, 27 sprouts and 12 arrivals offset 107 local deaths and 59 departures. At 48,000, eating led lifetime intake for 47 of 67 residents. Only one of the original 52 remained on the bank. Over the window, eating supplied 74.4% of local intake after subtracting sunlight overflow. Small changes in this world have changed whether the colony ultimately disappears. One successful replay cannot predict persistence across seeds.

**Starting from zero.** In the full new rules the same bank held 103 residents at 36,000 and 127 at 48,000. At the latter census, 105 led with sunlight, 21 with eating and one with prey. This is a separately evolved population. Six of eleven banks were occupied at 48,000 and the world had 571 living animals. Counts and lifetime diets alone cannot establish distinct, self-sustaining ecosystems.

## What brought them back?

In the drag-only replay, eight animals returned a total of twelve times. For each, I replayed its first departure with its own jet and swimmer output blocked after payment until return. Muscles, other animals, sensing and currents kept running. In separate runs I reversed the bearing of visible eye targets by 180° during controller sampling, preserving detection and range. Each trial matched the original exit tick, position, energy and water sample. Entries are ticks away. Death means the animal died offshore before its first return.

| Animal | Exit tick | Ordinary | Thrust blocked | Bearing reversed |
| --- | ---: | ---: | ---: | ---: |
| #2916 | 37,327 | 81 | 81, no thrust | — |
| #2751 | 37,839 | 84 | Death | Death |
| #3024 | 38,738 | 266 | 53 | — |
| #2687 | 38,744 | 97 | Death | 116 |
| #3035 | 38,947 | 644 | Death | Death |
| #3059 | 41,279 | 209 | Death | 209, no sightings |
| #3213 | 41,544 | 42 | 42, no thrust | — |
| #3276 | 42,523 | 397 | Death | 378 |

The two cases where reversing sight prevented return prompted two more controls. Freezing new neural weight updates after exit kept earlier learning and recurrent memory. Silencing the neural contribution preserved the inherited rhythm and sensory pathways.

- **#2751** returned in 168 ticks with learning frozen and 76 with neural output silenced. Under ordinary vision its first return lasted only six ticks. It returned twice more and eventually depleted at 39,108, 462 ticks later than with reversed sight. Its food eye could have been tracking individual particles, with movement back to the shelf as a side effect.
- **#3035** returned in 644 ticks in both controls. Neither suppression hook encountered a change to suppress. Turning the eye signal around was consequential even without a measurable neural contribution.

These cases were selected because they returned. They establish effects of particular motor outputs and eye bearings in specific encounters. They cannot establish a general advantage of learning or a learned map of home. Test unfamiliar current directions and animals that failed to return, including equal-size disturbances to the original course.

## Feeding while attached

Across the full new 8× run, stationary grips coincided with 470 positive filter transfers and 4,678 of 420,916 absorbed filter energy (1.11%). Repeated partial transfers from one particle count separately. Filter intake can come from earlier catches. The longest uninterrupted single gripper on one rock lasted 4,022 ticks.

Two isolated continuations suppressed only the observed animal's grasp during reef contact resolution. Commands, actuation expenses and collisions still ran. #1224 caught the same grain in either case. From ticks 12,500 to 13,500, #1589 held rock #50 for 706 consecutive ticks across two grippers, switching at 13,208. With grip it filtered 329 energy and received 1,586 total particle energy. Without grip it filtered 399 and received 1,577 total. Both versions reproduced once. Gripping and feeding really coincided, but neither case demonstrates better filtration from anchoring.

## Reproduction and performance

Run from the repository root with hardware WebGPU in Chrome and Playwright available. Each survey runs in isolation with one water worker and two drift workers. The bank replay uses the earlier regional survey checkpoint. Exit trials use one animal per disposable run.

```sh
node scripts/survey-shelter.mjs --seed 1321 --scale 4 --rules 176 --ticks 12000
node scripts/survey-shelter.mjs --seed 1321 --scale 4 --rules 177 --ticks 12000
node scripts/survey-shelter.mjs --seed 3396761542 --scale 8 --ticks 48000 --record coves.ngv
save=artifacts/regions452/176-3396761542-8-36000.ngz
node scripts/replay-bank.mjs "$save" --bank 2 --until 48000 --treatment reef-drag
for trial in block-thrust reverse-sight freeze-learning silence-neural
do
  node scripts/replay-bank.mjs "$save" --bank 2 --until 39000 --treatment reef-drag --exit-id 2751 --trial "$trial"
done
```

The fixed drag map is computed once. WebGPU reads it alongside viscosity in the existing diffusion pass. CPU and worker paths perform the same operation before projection. On this Mac, four sequential 8× runs in order 176, 177, 177, 176 gave 78.8, 76.7, 77.7 and 79.1 ticks/s. The 95th-percentile tick costs were 16.6, 16.8, 16.7 and 16.5 ms. I timed ticks 101–450 without rendering or census work, with around 6,000 live cells. These are short whole-world timings, including slightly different populations.
