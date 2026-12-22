# Archipelago

Choose **Archipelago** in the habitat menu or pass `--habitat archipelago` to the runner. The default is [Tidelands](TIDELANDS.md). For a quicker run, choose **4×** in the habitat menu. The seed and water dimensions fix the initial terrain. For a 40× world, use the [linked viewer](HEADLESS.md#very-large-worlds). The camera opens wide. Scroll in, choose a body, and press **0** to return to the whole sea. To return to the earlier build, use [stable checkpoint 214](https://github.com/rwill128/browser_neurogenesis/tree/stable-2026-12-18-observatory-214).

Under **Natural**, zoom in on an animal and select it. [Living shell](LIVING-SURFACES.md) explains blue rims, copper marks and the inherited tradeoff between protection and feeding in new worlds.

## Where light and food diverge

Start an 8× Archipelago with seed 1321 and choose **Light & food** from the map menu. A link ending in `?size=8&habitat=archipelago&seed=1321&layer=light-food&paused=1` opens that view. Move over a bank to sample a 100 × 100 square or tap it with Inspect to zoom in. Compare with **Diet** to see what the residents have actually relied on over their lifetimes.

| Water in the overview | Sunlight | Loose food |
| --- | --- | --- |
| Gold | Bright | Scarce |
| Turquoise | Dim | Abundant |
| Pale | Bright | Abundant |
| Dark blue | Dim | Scarce |

The map smooths adjoining samples. The outlined square reports the actual number of particles there, including detritus, and the area-weighted mean of the displayed light. A partly eaten particle counts once. From rules 117 choose [Energy](FOOD-STOCK.md) to see how much food is left before digestion. Seeds and pollen are separate. In close-up the background dims to keep the bodies visible. **Nutrients** shows the substrate that influences upkeep, plankton energy at formation and reproduction. It cannot tell you how many drifting particles are present.

**Top lifetime source** counts the organisms whose centers lie inside this same square. Each gets one vote for its largest source of gross intake so far, including energy gained elsewhere. Eating includes particles, detritus and seeds. Prey counts direct predation. Exact positive ties favor sunlight, then eating, matching the Diet layer. Individuals with zero intake have their own count. A sun-fed animal in dim water may have drifted in recently. Follow it over time before interpreting the reading as local success.

New Archipelago worlds under rules 103 have independent patterns of water clarity and incoming plankton. Either can vary within a bank. The two inputs still share the geography. Relief limits illumination, while plankton production requires nutrient supply and ends at 82% depth. Currents can carry particles farther. Shade from rocks or the brush affects the actual light without turning down plankton production. Direct reproduction still requires nutrients. Seeds also need light to germinate, so the darkest shelves can support a family without being suitable for its seeds.

The clear-water reference plane still identifies banks for the crossing survey. The clarity pattern filters light on initialization and every recovery step, including when a ridge rises. Reloading reconstructs this pattern from the geography seed and keeps the actual depleted and shaded fields. Older worlds keep their original supply rules. The comparison layer can read existing recordings.

For a crossing into deep water and back, [follow #713 and compare offshore births with uninterrupted residence](DEPTH-AND-DEFENSE.md#crossing-settling-and-reproducing). A low light reading alone cannot distinguish a deep strait from a shaded bank.

### Two families in the same sea

These views come from the same native WebGPU run at tick 9,600. The on-screen squares show the selected area at that instant. The measurements below use fixed squares over the preceding 600 ticks.

| [Four arms in dim water](images/food-shelf.png) | [Three arms on a bright shoal](images/light-shelf.png) |
| --- | --- |
| ![Organism 922 near its child with 30 food particles and 2% light](images/food-shelf.png) | ![Organism 1471 on a shelf with 94% light and no food particles](images/light-shelf.png) |

At (2800, 2300), the water averaged 1.8% light. Organism #922 and its child #1584 accounted for all 822 ticks of residence. They gained 999.23 energy from eating and 9.63 from light, with no seed intake or predation. The child was born here at tick 9,378. Its grandparent #727 had a neuron at a site where both descendants had a mouth. Neither needed a neural decision to eat on contact. In a further 250 ticks, #1584 consumed two ordinary particles and #922 consumed one.

At (400, 3100), the water averaged 95.4% light. There were no particles at any of the 50 samples. Organism #1471 and its child #1597 were born here. Each carried three photosynthetic sites and no mouths. Together they gained 1,187.73 energy from light over the same interval and none from eating or predation. These examples establish local reproduction with contrasting energy sources. They do not isolate a benefit of learning or of any particular mutation.

### Comparing releases

We ran the full 8× Archipelago on native WebGPU for 6,000 ticks each with seeds 1321, 7319 and 2015 under rules 102 and 103. Each pair started with matching bodies, reserves, rocks, currents and seabed. The new source uses twice as many candidate positions so local rates can exceed the old peak. Each attempt has a dedicated random stream. Rejecting one candidate leaves later positions and particle properties intact. The realized amount of food varies between worlds.

We divided each run into ten 600-tick windows. The table counts 100 × 100 squares in each window, so a persistent patch appears more than once. Each row draws from 3,760 square observations across three worlds. For this descriptive comparison we chose the following extremes after inspecting the first maps. Dim patches had under 15% light and over 15 non-detritus particles per 10,000 shallow units. Bright patches had over 50% light and fewer than five. All other combinations were left out of the table.

| Rules and conditions | Square observations | Direct births | Sprouts | Main share of gross intake |
| --- | ---: | ---: | ---: | --- |
| 102 · dim, food-rich | 0 | 0 | 0 | No observations |
| 103 · dim, food-rich | 562 | 32 | 0 | 87.5% eating |
| 102 · bright, food-poor | 87 | 8 | 0 | 92.6% light |
| 103 · bright, food-poor | 674 | 144 | 23 | 96.5% light |

Dim, food-rich squares had 12, 19 and 1 direct births respectively. At 16×, seed 7319, another run reached 732 residents at tick 4,200, with 18 direct births in those conditions. Residents can deplete the very food used to classify a patch. A location's current density, a body's gross intake and a lasting evolutionary advantage are different measurements.

Reproduce the 8× measurements with the [optional native bindings](HEADLESS.md#node-with-dawn). For each output, use the per-square records in `boxes`, skipping tick zero. The default summary groups use broader cuts than the extremes in the table.

```sh
for rules in 102 103; do
  for seed in 1321 7319 2015; do
    node scripts/audit-food-light.mjs --rules "$rules" --scale 8 --seed "$seed" \
      --ticks 6000 --every 600 --boxes --native-gpu > "shelf-$rules-$seed.jsonl"
  done
done
```

The [audit](../scripts/audit-food-light.mjs) samples depth, incident light and food every 12 ticks. At least half the area of a square must be at depth 0.45 or shallower. Means use the shallow portion. Intake is attributed each tick at the previous body center, including the last tick of life. Eating can include detritus and seed intake. Light is gross production before storage limits. Birthplaces use the new child's center. A body's cells can reach outside its center's square.

### Do these communities persist?

Two additional 8× oceans ran to tick 6,000 with those same cutoffs. In seed 7919 the dim, food-rich squares had 21 direct births and one sprout. In seed 424242 there were 130 such square observations with no births at all. The latter world still had 51 direct births and three sprouts in bright, food-poor squares. Distinct resource patterns do not guarantee settlement.

We continued seed 1321 from tick 9,600 to 19,200. Dim, food-rich water had nine direct births, two sprouts and 22 deaths over that interval. Eating supplied 33.2% of gross intake there, compared with 54.8% from sunlight and 12.0% from predation. At the end, six residents occupied these squares, against 229 in bright, food-poor water. The center of a body in a dim square can still have photosynthetic tissue in brighter water. A square's light and plankton measurements are averages over 600 ticks.

Another family spread near the edge of a bank. Among the eight living descendants traced to #1822 at tick 19,200, seven had gained energy entirely by eating. The eighth had just been born. [Replay the choices of three generations](LEARNING-REPLAY.md) to see how movement and feeding diverged in the same ocean.

## Deep straits and short local crossings

Try **8×, seed 7319** in a new Archipelago. From rules 94, shallow sites rise in groups. Each group can have nearby feeding grounds, narrow ridges and several independent banks. Other sites stay submerged. Their currents and regional names remain. Choose **Depth** to see the gaps, then **Ecosystem → Life in the water → Pollen and seed crossings** to see where offspring actually established. The smaller **4×, seed 1321** still has four large banks and a changing ridge. Its shortest chain connecting all rich patches needs a hop of about 456 world units, up from 267. A wide gap at this size can still be crossable.

On the 8× example, the large-bank count fell from 21 to 10. Banks 1, 7 and 8 are separated from the other seven by a strait too wide for a [floating seed](SEED-TRAVEL.md#crossing-deep-water) under the initial light settings. A conservative estimate gives at least 978 exposure units against a capacity of 600. This is a bound on travel through the water. An adult carrying its genes across, pollen, a rock moving a seed or a change to the light settings would be different routes.

For that estimate, raise all ridges to their maximum possible heights at once, allow free relaunch from even the smallest potentially bright patch (light at least 0.08), and ignore speed and resource constraints. For each of twelve thresholds from 1/12 to 1, grant free travel through cells with lower exposure. Measure the shortest gaps between the remaining connected sets using closed cell rectangles and both wraparound joins. Averaging the twelve minimum exposed lengths gives a lower bound on the integrated dose. With the grouped terrain this test separated at least one group in 23 of 24 sampled 8× starts and six of six 12× starts. These are fixed examples. A failed bound leaves the question open.

In full WebGPU runs of 8× seed 7319 at tick 6,000, 1,289 of 3,388 sprouts in rules 93 had crossed banks as seeds. Under rules 94, 15 of 680 had done so and five of those had reproduced. By tick 12,000 there were 165 arrivals via seed among 2,875 sprouts. The survey counts journeys between distinct starting banks, including close neighbors within one group. This comparison combines different terrain and flotation. It does not estimate the effect of either change alone.

## Passages that open and close

In a new Archipelago from rules 80 onward, go to **Ecosystem → Regions → Seabed change**. Each button visits a place whose depth differs most from the start. The white mark is the original depth, the colored dot is the current depth and the shallow end is on the right. The locations can change as different ridges rise and subside. **Depth** shows the floor. **Light** and **Nutrients** show the actual conditions organisms encounter.

![The western passage opens and closes before the eastern one opens on the same 4× map](images/changing-passages.png)

In the earlier rules 80 recording at 4×, seed 1321, banks 1 and 3 have a continuous supply route at every sampled tick from 36,000 through 84,000. It is absent at 96,000. The eastern route between 2 and 4 opens later, by 240,000. In this figure the numbers mark fixed points inside the initial large banks. A gold path requires nutrients of at least 0.58 and light times nutrients of at least 0.067 at each step, with four-neighbor connectivity. The charts show the strongest bottleneck obtainable at that nutrient floor. Samples are 12,000 ticks apart. These are undepleted supply fields. They show a potential route, without measuring traffic or guaranteeing that a particular organism can survive it.

Each ridge has its own sequence of heights and a time between successive targets of 40,000–96,000 ticks. The slope eases into and out of each change. Every 240 ticks the engine updates the affected tiles. A bank surface remains in place under a receding ridge. The new depth changes sunlight, nutrient recovery and ambient plankton production. Consumed nutrients and player shade persist and recover gradually. Water viscosity, current sources, region boundaries and survey names stay fixed. Bodies, pollen and seeds still encounter the full physical simulation everywhere.

This is a model of gradual changes in relief. It has no sediment transport or tectonic solver. The geography seed and tick determine the terrain independently of the organisms. A save retains the starting supply maps and actual local conditions. On load the engine reconstructs the current relief and recovery targets. Earlier worlds and other habitats retain fixed terrain.

## Following pollen and seeds across the water

From rules 83, [seed travel and dormancy](SEED-TRAVEL.md) have separate clocks. The inspector shows inherited seed traits and actual journeys. The Ecosystem panel distinguishes seeds afloat from those waiting on the bed.

Open **Ecosystem → Life in the water → Pollen and seed crossings**. New Archipelago worlds from rules 81 start counting at tick zero. On a live save from rules 78–80, choose **Start tracking crossings**. The tick at the top marks the start of observation. The survey survives saving, loading and recording. A recording can only show events counted during its original run.

Named regions cover the whole map. A boundary can pass through a dense colony. The second column of rates compares substantial banks on the initial supply map, defined below. It keeps those outlines fixed as the seabed rises and falls. Sites on connecting ridges and in open water may fall outside all banks. Each fraction shows its own denominator, which excludes unknown comparisons. The total at left includes every observed event of that kind.

- **Pollinations** compare pollen release and contact for grains that produced a seed.
- **First landings** compare seed formation with first settlement. A seed can move again or die without sprouting.
- **Sprouts** count births with an observed destination and enough information for at least one comparison. Pollen qualifies when it crossed to another area and the sprout is outside the release area. A seed qualifies when the sprout is outside the area where the seed formed. A sprout can appear under both routes and counts once in the combined rate.
- **Left offspring** counts arrivals that later became a parent of at least one child born in that receiving area. Either parent qualifies. A resting seed or drifting pollen can produce that child after the parent dies. Recent arrivals have had less time to reproduce.

Each event enters at its own tick. A seed already in the water when observation began can land and sprout during the survey. An excursion and return between recorded sites can go undetected. A child at the destination is evidence of local reproduction. Sustained settlement takes more generations to establish.

For example, a survey of a running 4× Archipelago, seed 1321, began at tick 18,000. By tick 21,600 five of 1,211 pollinations and five of 1,195 first landings crossed named region boundaries. Four of 238 sprouts arrived in another region, two via pollen and two via seed. All four had offspring there. None of the 236 sprouts with a known bank comparison crossed between the original large banks. Calling all four a transfer between islands would overstate the evidence.

## Find living arrivals

In **Pollen and seed crossings**, choose **Via seed**, **Via pollen** or **Had offspring**. Each button opens **Find an organism** and searches the whole world. **Add condition** requires both observations on one living animal at the selected tick. Try a seed crossing together with **Inherited a copied arm**, or a pollen crossing together with **Arrival with local offspring**. The optional region checkbox uses the current location. Open **Seed journey** in the organism inspector to see the numbered banks.

A bank is a large connected patch of favorable water on the initial map. A rich patch smaller than the survey threshold can still sustain life. A seed crossing compares launch with germination, even if a rock moved it after first landing. Pollen must have reached a different bank at contact and the resulting child must sprout away from the release bank. Either or both legs can qualify. A shift from the contact point to the receiving cell's center alone earns no credit.

Only sprouts admitted after the survey started qualify. A living arrival earns **Had offspring** once a direct child is born or germinates on its destination bank, including offspring through pollen. That child may later move away or die. The historical table also retains dead parents, including those with a child that sprouted after the parent's death. Original saves with surveys can reconstruct individual crossings. Earlier recordings contain only totals and omit these controls.

In the 12× Archipelago, seed 7319, rules 88, native WebGPU, the survey followed 47 large banks. At tick 7,800 the cumulative and current observations differed substantially.

| Observation | Since tick zero | Among 7,053 living |
| --- | ---: | ---: |
| Sprouted across banks via seed | 2,405 | 900 |
| Sprouted across banks via pollen | 0 | 0 |
| Arrived and had a child on the receiving bank | 701 | 235 |

The survey could compare banks for 8,519 of 9,332 sprouts. Crossings in this one run say little about other worlds or later mixing. At tick 3,258, #6965 had sprouted on bank 1 from a seed launched on bank 8, carrying the arm copied in #5006. All five sampled locations were in Open channel 16. The same animal had a child on bank 1 by tick 3,768. A named-region search would have missed this trip.

## Small islands

Open **Ecosystem → Regions → Small islands** in a surveyed Archipelago. The list includes occupied patches of rich water smaller than 40,000 square units on the original resource map. S1 is the largest of these patches. **Visit** frames the original outline even across an edge of the world. Choose a dot, a family member or a resident in the list, then **Follow**. The resident's profile links back to the island. Existing saves with a survey can rebuild the map. Earlier recordings lack the outlines and omit the controls.

Each dot marks an organism whose center is on the patch at the selected tick. A gold ring means the organism sprouted on this same island after a documented pollen or seed crossing from another known patch. Each resident counts once, even if both legs apply. A germination elsewhere followed by swimming here does not count. The position between germination and now is unknown. The small-island view uses the receipts of living residents, including any that predate a late survey start.

Lines connect a resident parent to a resident child through either parent. Mint highlights a longest unbroken chain present together. All members must be on the patch in that sample. The chain can shorten when a parent dies or leaves, even if many descendants survive. These connections alone cannot show where the family was born or prove that it remained here continuously.

The 12× Archipelago, seed 7319, rules 88, native WebGPU at tick 7,800 had 47 large banks and 31 smaller patches. Of the latter, 14 held 59 residents, 44 with a recorded seed arrival on their current patch. Three contrasting cases were visible at once.

| Island | Initial area | Current residents | Verified arrivals among them | Median age in ticks |
| --- | ---: | ---: | ---: | ---: |
| S1 | 39,130 | 11 | 4 | 1,061 |
| S2 | 37,383 | 15 | 15 | 47 |
| S16 | 5,013 | 5 | 4 | 740 |

- **S1.** At tick 6,000 the island held ten organisms, including #12003 → #13798 → #15830 → #18291. None of the ten were present at tick 7,800, when #18291's direct child #20573 and grandchild #26327 lived there. Another family had three generations together, #19721 → #22612 → #28452. The first sprouted after its seed traveled 869.65 units from bank 6. Its two direct children were born at ticks 6,724 and 7,191. It contributed pollen to #29295, which sprouted at tick 7,804.
- **S2.** Fourteen residents had sprouted in the preceding 107 ticks. For #29101, launch from bank 5 was at tick 3,423, first landing at 6,246 and germination at 7,772 on the 96th attempt. A pulse of arrivals is a different observation from a long-lived colony.
- **S16.** One small island straddles the north and south boundaries. Its edges meet in the local map and in the camera.

The same four-neighbor flood fill ranks all patches by descending area and then by first raster cell. Large bank IDs, historical counts and eligibility stay unchanged. The inspector transmits occupied island outlines as horizontal spans and resident slots with verified sources. It adds no state to the simulation archive. The 7,053-body frame above required 6,793 bytes of additional JSON before compression. The island panel can read the existing parent IDs and centers without constructing any recorded bodies' meshes.

## A smaller world with separate colonies

Rules 78 place more, smaller banks in the same area. Each bank’s long radius is limited to 52% of the distance to its closest neighbour before warping. Submerged ridges are narrower and lower. Currents, plankton, light and nutrient availability act across the whole world. No bank boundary stops a swimmer or determines whether a child can be born.

In a screen of 40 seeds at 4×, the number of substantial banks rose from an average of 2.63 to 5.15. Seven earlier maps had just one. The revised maps ranged from three to six. The largest contiguous bank accounted for 65% of productive area on average before the change and 34% afterwards. These are measurements of geography. They do not establish coexistence.

For this comparison a bank is a four-neighbour component of the undepleted field where nutrients are at least 0.58 and light times nutrients is at least 0.13614. We counted components of at least 40,000 square world units. The measured fraction of the water meeting these thresholds fell from 27.8% to 18.4%. Neither threshold is an organism rule.

| 4×, seed 1321, native WebGPU | At launch | At tick 2,000 | Living centers on major banks at tick 2,000 |
| --- | ---: | ---: | --- |
| Tidal Basin | 704 | 1,807 | 1,792 |
| Original Archipelago | 176 | 394 | 375 |
| Revised Archipelago | 176 | 140 | 22, 65, 32, 13 |

At tick 6,000 the revised run had 205 living animals, 930 births and 901 deaths. Three of the four banks still had residents. No animal was seen on two different major banks in the 100-tick samples. With seed 7319, three such transitions occurred by tick 5,000. Sampling can miss short visits and records movement separately from successful reproduction. Populations can increase, crash or disappear. No population ceiling or artificial replacement was added.

![Four colonies with broad stretches of dark water between them at tick 2,510](images/archipelago-4x.jpg)

Chrome, 4× Archipelago, seed 1321. At tick 2,510 there were 174 living organisms after 305 births and 307 deaths. The initial population was 176. In a separate recording of the same starting conditions, population reached 234 at tick 3,830. Ten ticks were computed for each recorded frame.

### A family on the far side

In the 4× run with seed 7319, #337 was seen on bank 4 at tick 2,500 and bank 2 at tick 2,600. Five generations followed on bank 2 through #420, #480, #540, #698 and #756. A second migrant from bank 4, #606, appeared in deep water at tick 4,200. At tick 5,000, 90 of bank 2’s 97 residents traced to local ancestors and seven to bank 4. In this sampled pedigree, the two groups had yet to interbreed. A successful crossing, a surviving family and a cross between resident and incoming populations are three distinct observations.

## Earlier recordings

The following observations and images come from rules 77. Saved worlds resume with their original bank layout, currents and regional history. Starting a fresh world with the same seed under rules 78 generates different geography.

| At launch | After 2,300 ticks |
| --- | --- |
| ![Organisms scattered throughout the banks and deep water](images/archipelago-start.jpg) | ![Dense colonies on separate banks with open water between them](images/archipelago-2300.jpg) |

## What separates two populations?

The bottom rises into irregular banks. Some neighbours share a narrow submerged ridge. Others have long stretches of deep water between them. Compare **Depth** with **Light** and **Nutrients**. Two shelves with similar daylight can have very different nutrient supply. Watch **Abundance** for actual settlement and **Diet** for what residents have taken in. The regions used for administrative counts can each span several banks or part of a single bank.

The water stays continuous. Light falls with depth, nutrient supply varies independently around that broad gradient, and the deep floor receives very little of either. Both the opening scatter of food and later passive input depend on local baseline supply. The actual nutrient field can be depleted by residents and recover toward that baseline. Dead tissue, food carried by the current, a manually fed patch, pollen and floating seeds can all reach dark water.

Archipelago starts 11 organisms per 600 × 440 units of water. The original habitats start 44. Initial individuals can land in poor water. No boundary turns them back, gives them a bonus, or removes them. Body plans, sensors, learning, movement, light capture, feeding, reproduction, mutation and cell aging use the same rules as the stable reference. The new habitat requires rules 77. Older saves retain their original rules.

## From open water to local populations

One 8× native WebGPU run, seed 1321. Observations use each living body's center. The last column counts centers in water where the original light was at most 0.10 and nutrient supply below 0.30. Keeping that definition fixed avoids reclassifying a once-rich bank after a large colony consumes its nutrients.

| Tick | Living | Births to date | Deaths to date | Living in very poor water |
| ---: | ---: | ---: | ---: | ---: |
| 0 | 704 | 0 | 0 | 354 |
| 600 | 620 | 378 | 462 | 1 |
| 1,200 | 1,395 | 1,270 | 579 | 0 |
| 1,800 | 2,517 | 2,772 | 959 | 2 |
| 2,300 | 3,606 | 4,487 | 1,585 | 4 |

The return to four occupants matters. Becoming empty does not close the water to later travel. The counts alone cannot distinguish residents who moved out from those that died.

## A crossing inside a single region

Organism #1368 moved between two banks within **Deep basin 15**. At tick 900 it was near (1710, 2630). By tick 1,100 its center passed through water with baseline light 0.048 and nutrients 0.550. At tick 1,200 it held 30.2 energy out of 275. By tick 1,300 it had recovered to 175.3 near (1818, 2473). Its direct offspring #2164 was alive on the destination bank at tick 1,400 and remained there through tick 1,700. Both had taken in energy from photosynthesis alone at those observations.

Replaying with measurements at every tick located a deeper trough. The center reached baseline light 0.0225 at tick 1,135. Energy fell to 22.906 of 275 (8.33%) at tick 1,174. The first direct birth on the other side came at tick 1,307. Replaying from the earlier save reproduced the original complete states at ticks 1,200 and 1,800.

![A bank crossing with the measured reserve and light along the route](images/archipelago-passage.jpg)

### What entered the next generation?

At tick 1,698, #2164 released pollen. At tick 1,747 it reached #2772, whose recorded ancestors were on the destination bank. The seed landed at tick 1,892 and germinated as #4405 at tick 2,090. The two paths can be traced independently of any family name.

| Contribution | Recorded descent |
| --- | --- |
| From the first bank | #320 and #509 → #944 → #1368 → #2164 |
| On the destination bank | #204 → #751 → #1143 → #1552 → #2071 → #2772 |

At tick 2,400, #4405 still had all nine cell roles from #2772’s frame. It had received 392 matched neural parameters from #2164. The offspring had made 30 of its own learning updates.

One developmental trait can be followed across four transmissions. The same growth site and its preference for [reusing a previous support](DEVELOPMENT-TIMING.md) (0.6821) appear in #320 → #944 → #1368 → #2164 → #4405. The site in #2772’s program had a value of 0.1951. At tick 2,400, #4405 had yet to grow a new cell.

### What became of the instruction?

At tick 2,433, #4405 had two direct offspring. Both grew a jet using this site before their parent did. One, #5665, lacked the original jet in its inherited frame. Its own offspring #6972 also started without a jet. Both developed working ones. The instruction leaves the type of cell open. The observation does not establish that either organism compensated for a missing organ.

| Individual | Jet in inherited frame | New jet formed | Sample with measured discharge |
| --- | --- | ---: | ---: |
| #5664, child | Yes | 2,580 | 2,700 |
| #5665, child | No | 2,729 | 2,900 |
| #6972, child of #5665 | No | 2,800 | 2,900 |
| #4405, parent | Yes | 2,867 | 3,000 |

![The growth site and jet across three generations](images/archipelago-jet.jpg)

Build times come from cell ages. In #4405, the new jet used two supports from the other parent's frame, a chloroplast and the original jet. At tick 3,000, the original jet was idle. The new one, cell 10, discharged at 9.83° clockwise from right. In the inspector, restoring only that motor’s output weights and biases to their innate values while holding neural state and noise fixed gives 19.77°. The difference measures steering of the exhaust. The body’s direction also depends on existing motion, other organs, water and contacts.

A one-step reconstruction using the archived forces and strains puts that distinction in context. The measured motor command gives a center-of-mass travel direction of 283.95°. Restoring this single motor’s output rows gives 283.78°. Switching off its thrust gives 293.20°. These are conditional estimates for 1/60 of a second. Earlier velocities were reconstructed from the saved motion and surrounding forces, including a pull from #5664’s attractor. The reconstructed final coordinates match the save to within 10⁻⁹ world units. Later trajectories could diverge.

### Two siblings, different organs

At tick 3,136, #5665 produced #8462 and #8463. The same growth site formed a tip on an eye in both siblings. The inherited eye had the same identity in both frames and its connection to a fang set the axis for growth. One grew a jet there, the other a swimmer. By tick 3,500, the latter also had two other swimmers, both firing. The two individuals differed in other respects too, including a change in the site's anchor preference in #8462. This comparison cannot isolate the effect of that change.

![Siblings at the same age and magnification, showing a jet and a swimmer grown from corresponding eyes](images/archipelago-siblings.jpg)

This is one documented exchange of inherited traits after a crossing. Current, body motion and chance can all contribute. The evidence does not establish navigation, an advantage from the inherited parameters, local adaptation or a gene flow rate. A longer study could track how often descendants persist after moving between banks and how that varies with conditions along the route.

## How far can an organ reach?

Choose **Ecosystem → Find an organism → Extended branch**. Open a match. A green line in the living drawing runs from a fork to a free tip. The measurement gives their straight-line separation in world units and in the animal's median cell diameters. Compare the drawing alongside it to see what was already in the inherited plan. **Active tip on extended branch** requires a sighting, feeding or water impulse at the tip itself.

![An eye extension shared across generations, an animal growing a long branch and a feeding fang at the end of two newly grown eyes](images/archipelago-limbs.png)

The 8× Archipelago recording with seed 1321 continued past tick 8,300. Each row counts living animals once per column. An animal can have several branches.

| Tick | Living | Extended branch | Three links or more | Active tip |
| ---: | ---: | ---: | ---: | ---: |
| 0 | 704 | 0 | 0 | 0 |
| 3,600 | 5,218 | 245 | 58 | 46 |
| 7,700 | 6,996 | 283 | 73 | 39 |
| 8,300 | 7,092 | 307 | 69 | 41 |

At tick 7,700 the 39 active examples included 22 eye sightings, 15 water impulses and two feeding tips. Try these IDs in the recording.

* **#26538 and #28354** were parent and offspring. Both carried the same three-link eye extension in their plans. Both tips reported a target in each of seven observations from tick 7,300 to 7,900. The intervening ticks remain unknown.
* **#25498** grew two eyes and a fang on an existing eye. The branch reached 22.2 units. The fang registered intake at tick 7,700. The exchange log paired this animal with #23590 for a total of 33.69 energy over 60 ticks. That total can cover several bites.
* **#30135** grew from 37.5 to 60.5 units across between ticks 7,600 and 8,300. Over the whole population, median span fell from 24.0 at launch to 19.2 at tick 8,300. Span is the greatest sum of the separation between two cell centers and their two radii.

The finder walks a free tip back through two-link cells to the first fork. At least two links must contribute, with none accounting for more than 70% of the chain length. Fork-to-tip reach must be at least 2.5 median cell diameters. Along that axis the outer edge of the tip must project 1.5 diameters past the other cells, excluding the branch. This measurement depends on the observed pose. A folded branch can drop out and a collision can stretch one into view. Loops, unbranched bodies and single long links fall outside this particular count. The filter changes no simulation rules.

## How connected is the water?

For an example of the sensitivity to physiology, group neighbouring field cells along their four sides. Start with nutrients of at least 0.58, the local requirement for direct reproduction. Then require light times nutrients of at least 0.13614. This second threshold approximates the median resting energy balance for a sample of 1,492 light-dependent residents from an earlier world. It omits motion, reserves, other diets, depletion and the spatial extent of a body. Neither threshold controls movement.

| Fresh 24× world | Area meeting nutrient test | Largest connected share of that area | Area meeting both tests | Largest connected share of that area |
| --- | ---: | ---: | ---: | ---: |
| Seed 1321 | 36.8% | 25.4% | 31.0% | 6.5% |
| Seed 7319 | 36.3% | 32.0% | 29.9% | 10.2% |

A compact 4× map can still have one connected shelf. Vary the seed, size and physiological assumptions. The useful question is which gaps specific organisms actually cross and whether those descendants persist.

## Separate check on lifespans and broods

From rules 96, [Life history](LIFE-HISTORY.md) compares decision ticks and neural updates at first offspring with the same animal today. It includes a 4× example of two related animals growing their first controller at very different ages.

An earlier 4× Tidal Basin replay (CPU, seed 7319, rules 70) matched its archived states at ticks 450, 900 and 2,400. This is a baseline for future comparisons. Its rates may differ from Archipelago.

* Of 2,314 successful direct reproductive events, 2,066 admitted one child and 248 admitted two. A parent could reproduce several times. The inherited target, the number admitted in one event and lifetime reproductive success are different quantities.
* Among all 662 individuals born in ticks 1–600, the median lifespan was 1,472 ticks. At a common follow-up of 1,800 ticks, 61 were alive. By that age 309 had no direct offspring. Of those, 92 had a germinated offspring through pollen or seed.
* Across the full study, 248 of 679 germinations occurred after at least one parent had died, including 61 after both parents had died. Counting only children born during a parent’s life would miss part of its contribution.
* Of 561 completed lives that reached direct reproductive maturity, 296 ended at energy depletion and 265 ended when the last cell expired. The latter group had a median 95.6% of remaining capacity on its last living tick. Each of those bodies was then down to one cell. Its small remaining capacity matters when interpreting the percentage.

These observations motivate comparisons across lineages and environments before changing aging, fertility or mutation.

## Replay the study

With the [native WebGPU runner](HEADLESS.md), use a fresh output directory and inspect the resulting recordings in **Worlds**. A 100-tick interval can miss a short excursion or an entire life. A saved state lets you rerun an interval with closer sampling. Matching a seed alone does not guarantee identical results across GPU implementations.

```sh
node scripts/run-world.mjs --native-gpu --habitat archipelago --scale 8 --seed 1321 \
  --out ./runs --ticks 8300 --checkpoint-every 600 --keep 0 \
  --review-every 100 --review-samples 6 --review-keep 0 --no-stdin
```

In the measured run, restoring tick 600 and stepping through tick 1,200 reproduced all 232,099,024 uncompressed checkpoint bytes. GPU publication counts and the observation window for recent exchanges restart with the viewer session.
