# Can a swimmer find the shallows?

[Watch #423 and its two offspring](depth-return.html). Each pair of panels begins at the same saved instant. The right panel turns off one animal’s steering response to the depth difference across its body. You can watch a parent make a sharp turn and give birth. Its two children later experienced quite different consequences from the same steering response.

## What the body can sense

Start a new genetic or adaptive world and open **Organism → Inherited rhythm → Depth cues**. Rules 197 add five independently mutable traits to both controllers. The signs, strengths and memory times are inherited through direct birth or pollen. Newborns start with no previous depth reading. Older saves continue using their original rules. The full neural controller keeps its separate local depth inputs and optional temporal comparison.

- **Depth trend** compares mean depth under the attached cells with a fading memory of earlier readings. A deepening path produces a positive signal. Shallowing produces a negative one. One gene controls the effect on effort and another changes stroke sweep. The inherited memory time ranges from 4 to 64 ticks.
- **Depth gradient** measures which side of the living body is over deeper water. The inspector arrow points that way on the map. One gene controls how strongly this direction biases aim, with negative values favoring the shallower side. Another changes effort in opposite directions across the body. A one-cell animal or a body over uniform terrain has no directional reading.
- Jets and swimmers combine these cues with inherited rhythm, momentum, vision, touch and any neural adjustments. A contractile spring senses its side at its midpoint. A segmented animal can vary the pace of its bending joints at their pivots. Propulsion, muscle tension and mechanical work retain their usual costs.

The depth map supplies only the occupied tiles. The spatial signal uses the covariance of position with depth, divided by the root mean square distance to the center. Its length falls smoothly toward zero for weak contrasts. For a signal of magnitude x the normalized strength is x / √(x² + k²), with k of 0.05 for the spatial signal and 0.08 for the trend. The latter retains the sign. A body holds the last observation between samples. Elapsed ticks determine the decay of memory. The first sample gives a zero trend. A shift in terrain or a change in body shape can also change a reading.

## A return that changed reproduction

In Tidelands seed 1323, #423 was a ninth-generation animal with seven photosynthetic cells, three swimmers, a jet and no neurons. Its inherited steering coefficient was −1.557. At tick 16,399 its center reached 85.4% depth. The table covers the next 540 ticks. Each test changed only #423 during motor decisions. Other animals, food, currents, terrain, energy costs, held commands and inheritance remained active. Different routes can lead to different effort and interactions.

| Response during the replay | First shallow tick after start | Energy from light | Movement cost | Direct births |
| --- | ---: | ---: | ---: | ---: |
| Original | 89 | 470.65 | 40.19 | 2 |
| Gradient steering off | None | 32.13 | 71.19 | 0 |
| Gradient steering reversed | None | 2.35 | 68.92 | 0 |
| Both trend responses off | 88 | 501.37 | 56.71 | 0 |
| All four new responses off | None | 24.67 | 70.60 | 0 |

The uninterrupted world and the restored original agreed on the first arrival at tick 16,488 and the births of #536 and #537 at tick 16,757. The parent’s gradient steering coefficient was already present in founder #172. This shows an inherited mechanism that helped one descendant in a particular encounter. It leaves open how frequently natural selection favors it. The cases were selected after observing successful returns.

- **#536** entered deep water at tick 17,404. With normal steering it spent 43 of the following 540 ticks in shallow water and then went offshore. With gradient steering disabled it never arrived.
- **#537** entered deep water at tick 17,446. Both replays reached the shore. With gradient steering disabled it collected 413 energy from light, compared with 68 in the original. A swimmer can pass through shallow water into productive terrain too quickly for a sustained water visit to register.
- **#276 in seed 1322** inherited a different response to deepening water from its parent #244. Its effort coefficient changed from +0.00064 to −0.16329. Replacing just that coefficient with the parent's value at tick 5,986 delayed first arrival by 8 ticks and reduced light income from 64.56 to 41.96 over 540 ticks. Conversely, in #267, restoring the earlier ancestral value in place of +0.31499 at tick 5,687 **increased** light income from 158.20 to 171.08 over 660 ticks. The route and outcome depend on the body and its circumstances.

## What happened in unassisted worlds

Three independent 4× adaptive Tidelands worlds ran for 18,000 ticks each with WebGPU and three workers. The observer recorded every animal from birth. This survey counts descendants with a jet, swimmer, contractile spring or bending muscle during a deep visit. The center had to reach 82% depth. A sustained return requires 30 consecutive ticks at 47% depth or less with ground cover below half. A round trip additionally requires a previous 30-tick stay in shallow water and a continuous 30-tick deep interval. Each column counts individuals once.

| Seed | Descendants born | Seen deep with motors | Sustained return | Round trip | Reproduced after return |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1321 | 768 | 67 | 8 | 5 | 3 |
| 1322 | 836 | 64 | 27 | 13 | 9 |
| 1323 | 428 | 55 | 15 | 8 | 4 |
| Total | 2,032 | 186 | 50 | 26 | 16 |

Twenty-two of the 186 were still alive without a confirmed return at the cutoff. The reproduction count requires admitted offspring. For pollen and seeds, the relevant parental contribution must also follow the return. Of 47 returners observable for another 600 ticks, 39 were still alive 600 ticks later. Only one had a child within that short window.

Related animals often share geography. A single parental branch accounted for 24 of the 27 returns in seed 1322. In four selected returners there (#244, #267, #276 and #315), turning off both new cues still allowed all four to return. The survey alone cannot separate swimming, current drift, collisions or moving terrain. A useful next test would select animals **before** departure, across unrelated groups and multiple coastlines, and follow all matched continuations through reproduction.

## Reproduce the measurements

Use Chrome with hardware WebGPU and Playwright Core. The survey refuses to replace an existing records file. The replay command can either make a save with `--save` or reuse it with `--resume`. Substitute `--from 17404 --id 536` or `--from 17446 --id 537` with a distinct save name for the two offspring.

```sh
for seed in 1321 1322 1323
do
  node scripts/survey-depth-return.mjs --seed "$seed" --rules 197 --ticks 18000 --interval 1800 --records "$seed.json" > "$seed.log"
done
node scripts/replay-depth-return.mjs --seed 1323 --from 16399 --id 423 --ticks 540 --record --save 423.gz > 423.json
node scripts/replay-depth-return.mjs --seed 1322 --from 5986 --id 276 --ticks 540 --record --save 276.gz --arms live,prior-drive --priorDrive 0.0006408442777698919 > 276.json
```

Recheck identities, starting positions and arrival ticks when changing machines. Small solver differences can accumulate over a long run. The recorder samples the body mesh every three ticks and checks the actual center every tick. The map in the replay shows opening bathymetry. A short throughput check alternated rules 196, 197, 197 and 196 on seed 1323 using the same hardware setup. After 200 warmup ticks, the next 900 averaged 165.9 ticks/s under 196 and 164.5 under 197. Final populations were 156 and 151. This is an early-world check with diverging populations.
