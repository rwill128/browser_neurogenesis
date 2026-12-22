# Tidelands · checkpoint 457

Fresh browser and runner sessions open in **8× Tidelands**. Try 4× seed 1321 for a broken coast, or 4× seed 53 and follow #45 from the beginning. In **Ecosystem**, cycle through **Sea**, **Shore**, **Land** or **Watch planted feet**. Zoom in to see the three pads on a closed gripper. A planted foot can still slip. The controls also work in recordings.

## One body across the waterline

Every cell samples the ground beneath it, including across the world seam. A creature can pull against the beach while its tail swims. Sea means every cell is entirely in water. Land means every cell is on fully exposed ground. Everything in between counts as shore.

- Wet ground gradually weakens swimming, jet thrust and the pull of the current as the water gets shallower. Dry ground stops water flow and resists sliding. A powered, closed gripper can brace a limb against the ground unless it is already holding a rock. The maximum grip depends on exposure and local energy. The gait comes from joint contraction and grip timing.
- The first 176 founders in seed 1321 initially had no contractile links. Tidelands now gives each flexible founder link material a 38% chance of inheritable contraction in the 4–22% range. Repeated arms share their material. The draw is independent of birthplace and foot placement. Archipelago keeps its prior founder distribution.
- Chloroplasts compete for the same limited sunlight on both sides. Soil is richer near wet lowlands. Ambient plankton production diminishes through the shallows and stops at the waterline. Carcasses and prey can still feed land residents. Seeds can slide ashore and settle.
- Exposed cells pay up to 50% extra basal energy in proportion to exposed ground and the fraction of their surface left uncoated. A shell that has worn away in a fight also leaves the cell more vulnerable to drying out.

Only Tidelands enables `DRY_LAND` and requires rules 177 or later. The coastline stays fixed as regional climate and the submerged seabed change. Live views, saves and recordings derive island elevation from the world seed and dimensions.

## First three complete worlds

These 4× runs used adaptive rhythms, parallel WebGPU and 176 founders apiece. There was no restocking. Within each triple the counts are **sea / shore / land**.

| Seed | Start | Tick 18,000 | Births through tick 18,000 | Sea to land | Land to sea |
| --- | --- | --- | --- | ---: | ---: |
| 1321 | 134 / 35 / 7 | 275 / 170 / 40 | 728 / 315 / 48 | 7 | 0 |
| 4093 | 127 / 35 / 14 | 385 / 85 / 22 | 1,043 / 222 / 47 | 2 | 0 |
| 3396761542 | 126 / 37 / 13 | 110 / 94 / 22 | 306 / 263 / 76 | 1 | 0 |

A birth counts where the new body first appeared. A crossing requires the same living body to have been fully on one side and later fully on the other. Only three of the ten crossings had a planted foot at arrival. The counts alone cannot tell whether a creature walked, lost limbs or got pushed ashore.

Run from the repository root with Chrome, WebGPU and the sim-server development dependencies available. Each JSON line contains a census, interval birth and death counts, and any complete crossings observed tick by tick. Add `--record path.ngv` for a recording sampled at the census interval.

```sh
node scripts/survey-tidelands.mjs --seed 1321 --ticks 18000 --interval 1000
```

## What made them move?

**Seed 53, #45.** In isolated 360-tick tests of fully dry founders with both muscles and grips across seeds 1–60, 642 of 646 completed paired trials. Median displacement was 0.0076 world units. Of 40 that moved at least one unit, 26 also changed their grip pattern at least four times. The isolated trials preserved tissue costs and controller activity and omitted external contacts, growth and new food. All 642 controls with traction removed moved less than 6e-11 units.

We selected the strongest mover among those 26 and checked it in two full worlds. Over 600 ticks the same intact 12-cell founder moved 10.59 units with normal traction and less than 3e-12 units with only its own ground traction removed. Both could close their grips and pay for the action. This gait was present at birth. Whether selection favors it over generations remains open.

**Seed 4093, #212.** This animal last lay fully in water at tick 7,612. Aging and disconnection reduced it from 18 cells to two. Its only grip disappeared at 7,700. An impact from its offspring #512 at 8,176 nudged the remaining eye and attractor ashore by 8,187. Replaying from 7,600 without #212's grip traction gave the same result. Removing just the collision response between that pair from 8,176 onward left one cell partly wet at 8,360, the end of observation.

The next test is whether land-born descendants can return to the sea under their own power, and whether families on the two sides develop different anatomy and diets that improve survival in their home habitat. All three worlds started with residents on both sides. The 171 dry births establish reproduction on land, leaving successful colonization and long-term specialization unresolved.
