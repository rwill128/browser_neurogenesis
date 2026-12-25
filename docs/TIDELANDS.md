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

## What keeps an animal in a habitat?

In a new Adaptive rhythms or Genetic rhythms world, use **Find an organism → Movement and contact**. Pick a direction for light, ground or depth. You can combine them. For example, look for an animal steering toward more light and deeper water at the same time. In **Organism → Inherited rhythm → Habitat steering**, each row shows what it sensed, its goal, its inherited weight and the direction it requested. The orange double arrow on the animal shows the combined habitat request. The actual motion also depends on other priorities, anatomy, currents and contact.

### Inheritance and movement

Rules 217 give each preference an independent switch, target and weight. A founder has a one-in-three chance to express each sense. Any combination can occur. A dormant preference can still mutate or pass through pollen into a seed. Earlier saves keep their original steering.

| Signal | What the animal senses | Initial goals |
| --- | --- | --- |
| Light | Ambient light including the light control, local climate and reef shadows, before other collectors compete for it. | Shade through full sun, with more goals near the extremes. |
| Dry ground | Ground fraction at the animal's center. In Tidelands, the coastline grades from open water to fully dry ground. | 20% open water, 20% fully dry, 60% distributed across the shore. |
| Depth | The depth of the seabed below the animal, only where ground cover is below 50%. | Uniform from shallows to deep water. |

Each fresh movement decision samples the center and eight directions at distances of 12 and 48 units. All motors use the same reading. The near samples weigh three times as much as the distant ones. The animal cannot locate a distant island from uniform water. A swimmer looking for shallows cannot use dry land as a zero-depth sample.

A response fades as the animal nears its target or loses local contrast. The three weighted directions add together. Opposing directions can cancel, and the result uses at most one stroke. Its magnitude sets the share used for habitat. Neighbor spacing takes its share of what remains. Food, prey and the ordinary rhythm divide the balance. The older depth reflexes, neural corrections and nozzle offsets still apply. No extra force holds an animal in place.

### Three full-world replays

We selected three encounters after watching 4× Tidelands 1321. Each animal expressed just one habitat preference. For its comparison we suppressed only that animal's habitat contribution starting at the first tick listed. The paired runs checked the initial position, energy, population and steering request. The table gives the range of readings during the last 120 ticks.

| Animal | Ticks | Preference | Starting value | Active | Muted |
| --- | ---: | ---: | ---: | ---: | ---: |
| #7 | 1–941 | 71.3% light | 33.7% | 67.8–72.5% | 34.3–34.6% |
| #72 | 1–641 | 74.9% ground | 0% | 74.5–77.0% | 0% |
| #169 | 361–1,001 | 30.4% depth | 95.4% | 29.1–31.2% | 97.0–97.1% |

For #7, prey and light pointed more than 90 degrees apart on 870 of 941 decisions. The animal still reached the brighter patch. #169 had no food or prey steering requests during its replay. Its original depth reflexes and ordinary movements remained active in both runs.

### Tradeoffs in isolation

In 4× Tidelands 6101, we placed selected bodies on existing slopes and set their preferences. The same predator faced the same prey 50 units farther offshore. Both animals could move freely. Over 240 ticks the predator sensed the prey on every decision.

| Preferred depth | Depth weight | Prey steering | Final depth | Gross bite intake |
| ---: | ---: | --- | ---: | ---: |
| 20% | 20% | On | 91.2% | 134.95 |
| 20% | 80% | On | 22.0% | 0 |
| 20% | 20% | Muted | 24.1% | 0 |

A separate swimmer seeking 75% light swam into shade, ate a 60-energy seed, then returned to 72% light at tick 340. Raising just the light weight from 20% to 80% left the seed intact. An amphibious animal starting on the beach finished at 3.8%, 50.4% or 100% ground when given respective goals of 0%, 50% and 100%.

### How often did steering bring animals closer to their goals?

For seeds 1321, 6101 and 221, we ran 4× Tidelands for 600 ticks twice. One run muted all habitat requests. For each preference, we included every starting animal that sampled that field in both runs during ticks 481–600. We averaged absolute error over those decisions for each animal, then across animals. A creature can count in more than one row. Error is in percentage points. Closer and farther require a change of more than one point.

| Preference | Animals | Mean error muted | Mean error active | Closer | Farther | Little change |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Light | 138 | 44.7 | 33.8 | 55 | 14 | 69 |
| Dry ground | 130 | 46.0 | 40.3 | 23 | 10 | 97 |
| Water depth | 117 | 42.1 | 35.9 | 44 | 7 | 66 |

For 63 of the 97 with little change in ground error, neither run showed a shoreline signal in 600 ticks. We counted any center reading between 1% and 99% ground or a difference of over one percentage point between the center and any nearby sample. A distant shore can remain undiscovered. This comparison includes indirect effects from other animals changing course. It measures short-term habitat matching among animals with readings in both runs. It cannot establish a survival or reproductive advantage.

### Reproduce the observations

Run these from the repository root with Chrome and WebGPU. The return script takes a seed, an individual ID and the first and last ticks to observe.

```sh
node scripts/habitat-return.mjs 1321 7 1 941
node scripts/habitat-return.mjs 1321 72 1 641
node scripts/habitat-return.mjs 1321 169 361 1001
node scripts/habitat-survey.mjs
BASIN_TEST_WEBGPU=1 node --test node-harness/tests/habitat*.test.mjs
```

## When will an omnivore switch targets?

Start a new Adaptive rhythms or Genetic rhythms world under rules 218. In **Find an organism → Movement and contact**, select **Weighing food against prey**. Pause and follow a match. Under **Organism → Inherited rhythm → Food and prey steering**, the bar shows how the animal divides its feeding signals. The white mark shows its inherited baseline. **Preference reversed from baseline** finds cases where the current conditions put the other signal ahead. A reversal here compares two weights at the same moment. It takes observations at different times to see an individual switch.

A working mouth and a feeding fang must both have a nonzero steering response and sense a target. The animal uses its existing nearest food and eligible prey cell within 96 units. Edible seeds compete with particles and remains. Thorns provide no prey signal. Kin protection still applies. With one target the corresponding signal works as before.

Four traits can mutate and pass to offspring independently. A creature needs no brain to use them.

| Inherited response | What changes the split |
| --- | --- |
| Base bias | The relative strengths of the two steering responses set the starting odds. A bias tilts those odds toward food or prey. |
| Hunger | As usable energy falls below half capacity, some animals give more weight to prey, others to food. The response reverses above half capacity. |
| Relative value | Compare a particle's stock or a seed's provision adjusted for digestion with the reserve of the sensed prey cell. The response can favor the richer or poorer target. |
| Exposure | Thin or depleted coating on the sensed cell can encourage or discourage a chase. The signal uses the average coating around that cell. The actual strike can still meet a protected side. |

Both value readings use the same scale. Divide the available energy by that amount plus 62, then round to the nearest eighth. A standard grain gives a reading of 0.5. The readings come from the start of the turn. Only physical contact can transfer energy, and an earlier feeder can get there first.

Each response has a signed strength between −1 and 1. For prey relative to food, the controller multiplies the original steering odds by `exp(2 × shift)`. The shift is the base bias plus the three signed responses multiplied respectively by `2 × hunger − 1`, `prey value − food value` and `2 × exposure − 1`. The white mark uses only the base bias and the original odds.

Habitat and neighbor spacing keep their shares of the stroke. The remaining steering can go to food, prey and ordinary motion. When the two feeding directions cancel, the underlying rhythm can use the difference. Each response retains its own approach, avoidance, crossing and lead angles. A stronger prey signal can therefore make an animal steer away from prey. Check the arrows and the actual path.

### Did the animal turn?

In a controlled 4× Tidelands trial, a three-footed walker from seed 22 faced a grain to its left and an animal to its right. Both copies of #19 walked 2.25 units toward prey in the first 24 ticks. At that point the control had about 34% reserves. We refilled the other copy to 85%. Over the next 40 ticks the control moved 6.00 units toward prey and the refilled copy moved 9.65 toward the grain. Neither reached its target. In separate water trials with #83 from seed 111, changing only the grain's stock or only the target's shell reversed swimming direction. These trials set the response genes and isolated the two animals to test the mechanism.

In an intact world with seed 1321, #7 gave prey #6 a 13% share at tick 1 and 83% at tick 1,113. Several readings changed. We replayed the same opening through tick 586, then changed only #7's response genes in two controls. All three kept its original base bias.

| Replay | Prey share at tick 587 | Distance between body centers at tick 706 |
| --- | ---: | ---: |
| Original | 65.7% | 83.42 |
| Hunger response muted | 58.6% | 83.43 |
| Hunger, value and exposure muted | 31.1% | 83.58 |

Food and prey together used 19% of #7's steering at tick 587. After 120 ticks, the original and fixed-response positions differed by just 0.76 units. Neither the mouth nor the fang collected energy in any replay.

### How often did a target pay out?

We ran three 4× Tidelands worlds in Chrome with WebGPU, Adaptive rhythms and population floors off for 5,400 ticks each. We left all response genes untouched. A strong preference means one signal had over 60% of the split and the pair used at least 10% of total steering. A switch requires both strong preferences at different times in the same animal.

| Seed | Sensed both | Reversed from baseline at least once | Switched over time | Food paid / observations | Prey paid / observations |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1321 | 57 | 40 | 4 | 279 / 1,154 | 20 / 509 |
| 6101 | 77 | 51 | 19 | 157 / 649 | 53 / 871 |
| 221 | 25 | 13 | 6 | 49 / 357 | 34 / 435 |
| Total | 159 | 104 | 29 | 485 / 2,160 | 107 / 1,815 |

For each animal we sampled the first strong preference with a full 60 ticks left, then waited 60 ticks before taking another sample. Credit required a positive transfer from the specific grain, seed or prey organism in that window. Of those payments, 249 food and 33 prey transfers occurred on the decision tick. An animal could change targets during the window or be carried into contact. Repeated observations of one animal are correlated. These rates describe encounters and cannot establish a fitness advantage.

Run from the repository root with Chrome and WebGPU. The replay takes a world seed, an organism ID and the first and last ticks.

```sh
node scripts/appetite-survey.mjs 5400 1321 6101 221
node scripts/appetite-replay.mjs 1321 7 587 706
BASIN_TEST_WEBGPU=1 node --test node-harness/tests/appetite*.test.mjs node-harness/tests/tidelandFlow.test.mjs
```

## Where did the prey attempts end?

Under rules 218 we replayed the same 1,815 observations in the three worlds above. A feeding fang reached a prey cell in 129 windows. Of those, 107 yielded energy within the original 60 ticks. The **5.9%** denominator includes animals steering away, animals too far apart to meet and animals already in contact. Each row below classifies each window by its furthest outcome with the original target. Several fangs, repeated hits and withdrawals through an embedded tooth still count as one success.

| Seed | No contact | Contact without a feeding strike | Link or thorn guard only | Cell reached, no intake | Fed | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1321 | 301 | 187 | 1 | 0 | 20 | 509 |
| 6101 | 674 | 136 | 3 | 5 | 53 | 871 |
| 221 | 227 | 152 | 5 | 17 | 34 | 435 |
| All | 1,202 | 475 | 9 | 22 | 107 | 1,815 |

Contact includes swept cell and strut collisions, maintained grips and resolved weapon contact in either direction. A fang can reach tissue before the bodies collide. For each window we also checked every feeding fang against every target cell at each strike pose, across world seams.

- **Out of position.** In 306 of the 475 contact windows without a feeding strike, even the maximum reach of any feeding fang fell short of every target cell. In 30 there was no usable support axis in range. In 131 the projected tooth missed even at full extension with its current bearing. Six fell short at the actual extension. In the remaining two, kin recognition withheld a strike. These geometric checks ignore obstructions. The solver still resolves the first physical obstruction.
- **Structure in the way.** Seven windows reached only a connecting segment. Those versions could damage the strand without drawing from either end. Two hit a guarding thorn. In seed 1321, #97 took 35.00 energy from #159 at tick 1,717. The same fang pressed against a link from ticks 1,763 through 1,829 without drawing energy. It fed again at tick 1,861.
- **No room for a meal.** In 19 of the 22 unpaid cell windows, the fang penetrated but the attacker had no remaining intake capacity at any of the 148 penetrating strikes. The simultaneous feeding budget prevents the cost of pressing a fang from opening extra room in that pass. Fourteen of those windows came from just two pairs in seed 221.
- **Other failures.** Coating stopped two otherwise viable transfers. In the last window, #173 touched #226 on tick 1,718 in seed 221 while the surfaces were separating faster than the socket could press. The same pair fed 114 ticks after the original decision.

### Starting apart

The prey component pointed toward the target in 1,261 observations. We measured its projection along the bearing from the sensing fang to the sampled cell, before blending other motion. Of those, 802 had no contact on the first tick. Over that window, 142 touched, 32 reached a prey cell with a feeding fang and 21 obtained energy. The farthest of those 21 started 17.33 units from fang center to cell center, out of a sensing range of 96. This does not establish which animal closed the gap or how much the current helped.

Of the original 107 successes, 85 involved pairs in contact on the opening tick. For the 1,668 observations with 300 ticks available, 98 paid in the first 60 ticks and another 91 first paid in the next 240. Extended windows can overlap and a later meal can follow a different decision. The full sample contains 80 actors and 257 directed pairs.

### Reproduce the contact counts

Run from the repository root with Chrome and WebGPU. The observer checks first-tick and later payments against the ordinary survey ledger. Event times in the contact rows are offsets from the decision tick, including zero.

```sh
node scripts/appetite-survey.mjs --contacts 5400 1321 6101 221 > encounters.jsonl
node scripts/report-prey-contacts.mjs encounters.jsonl
node --test node-harness/tests/preyContacts.test.mjs
```

## Feeding through links and steering a fang

Checkpoint 518 enables rules 219 for new worlds. The rules travel with the save. Only a feeding fang can draw a meal from an exposed link. The same first obstruction, kin protection, coating wear and physical recoil apply. An intact coating stops withdrawal. When the surface opens, the fang can keep drinking during stationary contact. A thorn can wound and inject venom.

A link has no separate store. At fraction t along the strand, use (1 − t) of the first endpoint’s accessible reserves and t of the second’s. Each contribution reflects the pores at that end. Use the seated fang’s quarter-share rate scaled by the link’s ordinary conductance, remaining fibers before the strike, fang activity and dye-modified suction. Limit the result to local supply, the prey’s opening budget and the attacker’s opening intake room. Debit each end in proportion to its contribution. A severing stroke can take a final meal. Subsequent strikes cannot feed through that break. Watch bite identifies a **Link bite** and the coral arcs follow the actual point of contact.

For a direct comparison, replay 4× Tidelands seed 1321 with rules 218 through tick 1,762. In a private run, change only the FangPass rules from tick 1,763 onward. Through tick 1,829 the original #97 took zero energy from #159 in 67 ticks of link contact. With the change, the same fang took 2.47 on its first hit and 77.31 across 62 paid link hits. The world's trajectory changes after the first transfer. A fresh 219 world also yielded a link meal from that pair, on a different schedule.

### Four inherited responses

Adaptive and genetic rhythms draw four independent traits. Each can mutate or come from either parent. Only the preference for retaining a target passes to offspring. An animal’s last sighting stays with that individual through save and load.

- **Interception** blends the previous fixed lead with the lateral drift of the sensed cell relative to the hunter. The estimate looks ahead up to 90 ticks, fading as the tooth comes within reach. Approach, sidestep and retreat retain their inherited signs.
- **Turning** spends part of the prey component of the stroke on rotation about the body center. The mounting angle and the sensed direction set the error. Current spin damps the response. Opposing motors can push in different directions. Swimmers, jets and feet still need a usable lever, power and the right medium. The closer-range socket bends separately.
- **Target fidelity** can favor a previously sensed animal up to twice as far away as the nearest eligible alternative. The animal must remain detectable within 96 units. Any working fang can sample it again.
- **Grip response** can tighten or relax actual muscles according to their direction along the connected path from an adhesive grip to a working fang. The grip must be holding another animal. A folded limb can reverse the response. Muscle work, grip failure and ordinary collisions still decide the result. Other habitats now allow the same initial muscle variation as Tidelands.

### Three worlds and individual replays

4× Tidelands, adaptive rhythms, 5,400 ticks per seed, population floors off, WebGPU water and three workers. The same survey follows the first selected prey for 60 ticks after a mixed decision that strongly favors prey. Repeated hits count once per window. The numbers include decisions made during existing contact. Different rules change the animals present in later windows.

| Seed | Prey windows | Fed | Final population |
| --- | ---: | ---: | ---: |
| 1321 | 402 | 9 | 227 |
| 6101 | 536 | 68 | 421 |
| 221 | 528 | 100 | 466 |

Of 1,466 windows, 177 yielded energy (12.1%, previously 5.9%). Cells alone supplied 141, links alone 7, and both supplied 29. Of 968 approaches without opening contact, 62 paid within 60 ticks. Only two of the 384 starting at least 24 units away paid that quickly. Of the 897 directed starts with a full 300 ticks of follow-up, 133 yielded a meal. The longer windows overlap, with only 73 distinct first payments by pair and tick. The spread across seeds and 115 successes with opening contact limit what the pooled rate tells us about hunting.

In the broader pursuit survey, seed 6101’s generation-two #230 first sensed #273 at tick 2,507, 95.75 units away. By tick 2,745 the hunter’s center had moved 43.22 units along that initial bearing. The angle from the fang’s neutral mount to the selected cell fell from 146° to 12°. That same fang took 93.48 energy from that same cell. The target also moved.

Each comparison starts from tick 2,506 and changes one signal on #230 only. The 320 ticks of intake include later hits on #273.

| Replay | First payment tick | Energy from #273 |
| --- | ---: | ---: |
| Normal | 2,745 | 173.08 |
| No prey steering at the motors | None | 0 |
| No body turning response | 2,752 | 194.26 |
| Previous fixed lead only | 2,739 | 195.57 |
| No preference for the last target | 2,745 | 173.08 |

This animal needed directional pursuit to catch up in that interval. Turning advanced its first bite by seven ticks but lowered total intake. The same seed’s #71 took 136.97 from #18 over 240 ticks after tick 175. Suppressing turning still let #71 approach closer by body center, yet yielded zero energy. A separate 600-tick CPU comparison in seed 1467904446 saw 11 target switches with fidelity versus 33 without. A controlled grip in the jaw test pulled the target into reach. Wild grip effects varied, including an encounter where both versions missed. None of these observations establishes sustained selection for hunting.

Following the family through tick 5,400, #230 had inherited all four pursuit traits unchanged from #184 and #120. Founder #120 received no predation energy. Of #184’s 572.21 energy taken from live prey, 194.47 came through links. For #230 it was 195.17 out of 450.86. Both had three direct offspring observed. This count uses the reproducing parent's ID and does not include pollen-only parentage. Other diets can still contribute to reproduction.

In a private replay, a fang contact observer marked #230’s link hits. The existing meal-forfeit control discarded those receipts alone, leaving recoil and prey withdrawals in place. The first loss occurred at tick 2,877, after the chase above. By tick 5,400 the replayed #230 had taken 360.15 from cells and produced four offspring. Removing link income changed subsequent encounters, including those of its parent. The extra gross income in the original run did not produce more offspring in this comparison.

In two alternating pairs of fresh 4× adaptive WebGPU runs of seed 6101, with three workers and drawing off, the 900 ticks after a 300-tick warmup ran at 104.8 and 105.6 ticks/s under 218 and 111.7 and 116.6 under 219. Both averaged about 180 animals. All four recorded zero removals due to unstable physics. The populations diverge and the sample is too small to infer a speedup.

### Reproduce the new measurements

Use the repository root and hardware WebGPU. For the full cohort, repeat the pursuit survey with seeds 1321 and 221. The angle samples in individual replays give tick, sensed animal, fang index, signed mount error in radians and signed turning response.

```sh
node scripts/appetite-survey.mjs --contacts --rules=219 5400 1321 6101 221 > encounters219.jsonl
node scripts/report-prey-contacts.mjs encounters219.jsonl
node scripts/prey-course.mjs --rules 219 --no-floors --seed 6101 --ticks 5400
for mode in normal no-thrust no-turn no-intercept no-memory; do
  node scripts/prey-course.mjs --rules 219 --no-floors --seed 6101 --id 230 --target 273 --at 2506 --ticks 320 --mode "$mode" > "230-$mode.json"
done
```
