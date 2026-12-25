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

## Can feet steer toward a meal?

Yes. Adaptive and Genetic rhythms send the combined steering request to feet as well as water motors. A foot can turn toward a sensed grain or another animal's cell. Contact with the ground, closing a grip, local energy and pad speed determine how much of the request becomes a push. A feeding fang can aim its jaw separately while the feet carry the body forward. The separate Neural controller issues its own motor commands.

Two naturally generated founders in 4× Tidelands, Adaptive rhythms, rules 213, each had two feet and no swimmer, jet or neuron. Both had chloroplasts. These examples were chosen after observing catches. They show that the inherited responses can work. They cannot tell us how often this strategy evolves or whether either family could live from hunting alone.

| Seed and animal | Observation interval | Normal intake from target | Intake with target steering removed from movement | Intake with prey jaw aiming removed |
| --- | --- | ---: | ---: | ---: |
| 1321, #83 | 136–276 | 123.25 | 0 | — |
| 134, #13 | 0–300 | 174.42 | 0 | 0 |

**Grain.** #83 started at the shore. By tick 136 it was entirely on land. At tick 137 mouth 7 sensed a stationary grain across a gap of 22.92 units beyond its feeding reach. It caught that grain at tick 258 after spending 5.06 on foot work. Ignoring only that grain's steering signal left an 18.31-unit gap just before the ordinary catch. Other grains and the actual feeding reflex were still available.

**Prey.** #13 pursued #163. Both animals stayed entirely on land. By the first small energy transfer at tick 227, #13 had advanced 72.81 units along the initial target bearing and spent 21.12 on foot work. It took the first large bite at tick 267. Its cumulative foot cost reached 31.44 by tick 300. With prey steering removed from the feet it traveled about one unit. With prey steering intact and jaw aiming removed, it reached the other animal but earned nothing from it. All intake figures are gross, before upkeep, injury and other costs.

Replay both encounters from the repository root. The tests check terrain every tick, locomotor anatomy, matched initial signals, travel and energy from the specific food source. The WebGPU version runs Chrome with parallel flow and drift. The CPU version uses the same two seeds.

```sh
BASIN_TEST_WEBGPU=1 node --test node-harness/tests/landPursuit.test.mjs
BASIN_TEST_LAND=1 node --test node-harness/tests/landPursuit.test.mjs
node scripts/food-course.mjs --rules 213 --seed 1321 --census
```

The old mouth census excluded foot-only bodies. At the opening of seed 1321, this omitted 29 of the 75 animals with both a mouth and a locomotor cell, including 21 with an enabled positive approach response. The revised census describes anatomy across all terrain. A submerged foot still has no traction. Meal history counts commanded effort, and Land motion reports the actual foot push.

## Can a mouth follow an edible seed?

In new rhythm worlds from rules 215, **Ecosystem → Watch pursuit** labels a seed target with **→ Seed**. Gold brackets show what the mouth is following. The mint arrow shows its steering contribution. An eye can be looking at something else.

A working mouth can sample the closest loose particle or digestible seed within 96 units. Each new motor command compares distances across all working mouths. Any positive digestion rate qualifies, so even a poorly matched coat can distract an animal from a richer meal. Newly released seeds are protected from their parent until separation. A seed can drift, land, germinate or be eaten before the next command. Only direct contact can transfer energy from a seed. A feeding fringe or a feeding joint can still collect loose particles but cannot reach out and open a seed.

### Did steering change the meal?

I followed two encounters in a normal 4× Tidelands run, world seed 1321. In a second run I muted the hunter's steering response to that exact seed from the stated decision onward. The mouth could still digest it. All other senses, movement, competition and costs stayed active. The comparison checks that the animal, mouth, seed, starting positions and initial command match.

| Hunter | Seed at decision | Decision tick | First bite with steering | First bite muted | Energy with steering | Energy muted | Through tick |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| #216 | Settled | 2,532 | 2,652 | 2,722 | 428.28 | 189.35 | 2,800 |
| #183 | Drifting | 3,816 | 3,835 | None | 99.38 | 0 | 3,950 |

The numbers count gross energy from that one seed. #216 still fed through a different mouth in the muted replay. These examples were selected after observing successful meals. They show how steering changed two encounters. They do not estimate average fitness or the frequency of seed specialization.

Run the same comparisons with Chrome and WebGPU. The last two arguments set the first decision to intercept and the last tick to observe.

```sh
node scripts/seed-pursuit.mjs 1321 216 2532 2800
node scripts/seed-pursuit.mjs 1321 183 3816 3950
BASIN_TEST_WEBGPU=1 node --test node-harness/tests/seedPursuit.test.mjs
```

The last command isolates a walker and a swimmer in separate tests. Each gets a closer resistant seed and a farther edible one, with other animals and food dots removed. Both must reach and eat from the compatible seed within 180 ticks while the matched control gets nothing. The controls still sense both surroundings and food. Only the seed steering contribution is muted.

## How close will two animals get?

Start a new Adaptive rhythms or Genetic rhythms world under rules 216. Under **Find an organism → Movement and contact**, combine a steering direction with **Responding to similar tissue** or **Responding to different tissue**. Select a match. The facing lilac arcs mark the two cells in the last decision and the arrow shows what spacing alone contributed. In **Organism → Inherited rhythm**, white marks the measured gap and lilac marks the preferred gap. The animal may move the other way if a stronger signal, momentum or the current carries it there.

Four traits can mutate or pass between parents independently, including while the response is switched off.

| Trait | Effect |
| --- | --- |
| Neighbor sensing | About half the founders start with it enabled. It works without eyes or a brain. |
| Tissue preference | Consider only similar neighbors or only different ones. |
| Preferred gap | Aim for 0–72 world units between cell edges. Approach from farther away and back off when closer. |
| Steering share | Reserve 0–100% of the stroke for spacing when a match exists. Food, prey and ordinary movement share the rest. With no match they get the entire stroke. |

The nearest eligible neighbor within 96 units wins. The search measures from a powered cell to a neighbor's cell at the start of the tick, including across the world seam. It can sense through rock. The comparison uses inherited hardness, fringe, mucus, toxin, resistance, sensitivity, chemoreception and renewal. A root mean square difference of at most 0.08 counts as similar. Parenthood, wounds and current armor do not enter this comparison.

The steering request fades smoothly to zero at the preferred gap. A swimmer, a jet or a foot must still do the work, spend energy and contend with contact and drag. A closer eligible neighbor can take priority at the next decision.

### A parent and offspring in 4× Tidelands

Over the first 4,800 ticks of seed 1321, 103 distinct animals responded to similar tissue and 72 to different tissue. These counts include any animal that issued a spacing command during the interval, even if it later died.

At tick 2,405, with 167 animals alive, #248 sensed its parent #194 just 3.18 units away. Their tissue matched. #248 preferred 64.38 units and allocated 84% of its steering to spacing. We replayed the encounter through tick 3,182, muting only #248's response to #194 in the second run. Both runs sampled the same pair on 778 decisions.

| Response | Gap over the last 120 ticks | Final gap | Ticks within one unit of the preference |
| --- | ---: | ---: | ---: |
| Intact | 64.02–64.30 | 64.26 | 222 |
| Muted | 14.30–16.02 | 15.95 | 0 |

This encounter was selected after watching the run. It demonstrates an effect on movement. Whether spacing benefits a lineage over many generations remains open.

### Controlled walkers

In 4× Tidelands 6101, we isolated #40 and #42 on dry ground with 32 units between them. With full steering devoted to spacing, #40 reached 8.03 units when it preferred 8 and 56.02 when it preferred 56. With an edible seed between them and the preference held at 56, changing just the share changed the outcome. At 20% #40 ate the seed at tick 99. At 80% it backed away and left the seed untouched.

Two mobile walkers, #40 and #161, settled near 22 units when both preferred 22. With preferences of 8 and 56 one followed as the other retreated. They traveled 52 and 62 units in 170 ticks. The preferences were set for this test. Neither animal received a chase instruction.

Reproduce the full-world comparison and the isolated gap, food and paired walking tests with Chrome and WebGPU.

```sh
node scripts/neighbor-spacing.mjs 1321 248 194 2405 3182
BASIN_TEST_WEBGPU=1 node --test node-harness/tests/spacing*.test.mjs
```
