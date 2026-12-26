# Browser Neurogenesis development brief

The project aims to make evolution compelling to watch and investigate in enormous, active worlds. The question guiding development is how behavior, anatomy and ecology shape each other over generations. A release or a passing benchmark is a checkpoint in this work.

## GPU first

Build and test new simulation features in the resident WebGPU world. Keep the worker version available for older saves and reference behavior. Keep all bodies, contacts, fluid, growth and inheritance on the GPU throughout playback. The host can initialize the world, submit commands and handle controls. Read back summaries on request and reserve full state transfers for files and explicit diagnostics.

Measure each new mechanic in a small controlled case and in a populated 32× world. Compare speed on matched saved states, then track how births, deaths, body sizes and resource use change the workload over generations. Report living organisms, active cells, simulated ticks/s and displayed frames/s separately. Check storage pressure and count blocked births. Repeat ecological claims across habitats, seeds and controls with restocking disabled.

## What the simulation must make possible

- **Scale.** Keep the whole population alive and interacting, including outside the camera. Measure real occupancy, simulated time per second, throughput, memory, tail latency and movement between regions. Separate the number of live organisms from available space.
- **Learning.** Give individuals sensory input, internal state, a choice of motor outputs and the ability to learn across sequences of actions. Make neural capacity inheritable and metabolically costly. Allow a portion of acquired behavior to transfer to offspring independently of inherited anatomy and lifetime state. Compare against frozen and nontransmitting controls using the same seeds and trials. Changing weights alone is insufficient evidence.
- **Open-ended morphology.** Let a developmental program grow and remodel physical structures throughout life. Compare juvenile, mature and aging forms. Sensor placement, thrust, stiffness, feeding geometry and grip should matter physically. Do not assign a hunting strategy to a jaw, or a preferred behavior to an organ.
- **A physical world.** Include fixed and drifting obstacles, shelter, current, attachment and release. Show what happens when a body actually pushes against or clings to a surface.
- **Reproduction and dispersal.** Explore pollen-like carriers, compatibility, two-parent recombination, drifting dormant propagules and germination. Trace both parental contributions, distance carried by water, survival to germination and the success of new colonies. Keep the cost of reproduction and the risks of dispersal visible.
- **Observation.** Make the dynamics legible at continent, colony and individual scale. Follow individuals and descendants, compare anatomy and learned behavior, and record real runs. Distinguish illustrative detail, inherited potential, measured behavior and controlled experimental results.

## Half-size GPU worlds · checkpoint 556

Open **Body plans & size → Half size** to start with half-scale anatomy. Both launchers show both choices. GPU world setup already supported the size flag, but some new anatomical edits used fixed world distances. Brace length, branch clearance, shaft splitting, growth and repair margins now follow creature size. The camera can zoom twice as far into a half-size world. A GPU save can switch the viewer between sizes after validation without rescaling living bodies. [Matched views and a 12,000-tick run](docs/CREATURE-SIZE.md).

## GPU seeds · checkpoint 555

GPU parents can now release a paid, independently stored embryo or give birth directly. Dispersal probability, buoyancy, dormancy, current response, coat and mouth compatibility are heritable. A seed retains its developmental plan, mutations and remaining energy through parent death, arena expansion and save/load. No expiry or metabolic drain. Mouths sense compatible seeds every tick. Feeding and opening resolve every eight ticks, so a brief contact can be missed. Pollen and two-parent reproduction remain separate work.

Pause → **Population → Find seed** to browse by distance, read the last sprouting check and mark a seed for playback. [Watch #220 sprout](docs/images/gpu-seed-sprout.mp4) and see [the two 24,000-tick runs and compatibility checks](docs/GPU-SEEDS.md). In the 4× Tidelands repeat, 489 of 785 dormant seeds lacked opening space. Each seed reserves a full body plan. Measure the cost of that backlog over longer runs and track actual habitat transitions and reproduction after arrival. Distance alone cannot establish colonization.

## GPU creature selection · checkpoint 554

Open **Body plans** or the habitat menu in the GPU preview to choose Worms, Radial, Bilateral, Freeform or any combination. Setup suspends playback. Cancel keeps the current world and selection. Start replaces the world and stores the settings in its URL. The mix controls the starting population only. Descendants can change shape and the GPU still runs without restocking.

Pause and open **Population → Find an organism**. A starting plan identifies the shape of the original ancestor. Feeding groups count the organs alive at the paused tick, so a creature with unused fangs can still appear in a fang group. Use the arrows to cycle matches and Escape to return. Switching groups reuses the cell browser’s paused snapshot.

In Chrome on Archipelago seed 1467904446, a 4× worms-only start produced 176 segmented bodies. With only Worms and Radial selected at 32×, all 11,264 organisms matched the selection (5,587 segmented and 5,677 radial, 155,332 living cells). Browsing both plans, fangs with gut cells, mouths only and all organisms used one GPU buffer mapping after the census. These are initial counts, before selection or reproduction.

## Chloroplast junctions · checkpoint 553

This replaces the conversion curve from checkpoint 551. A living chloroplast gets 1%, 3%, 6%, 10%, 15% or 21% for one through six directly connected living chloroplasts. Each further neighbor closes half the remaining gap to 30%. Green dye and self-shading are unchanged.

At tick 6,000 in 4× Tidelands with seed 1321, 32 of 3,735 chloroplasts had at least six neighbors on 14 organisms. The corresponding Archipelago run had none left among 2,296. Track whether these high-degree cells persist across generations. [Examples, measurements and the current curve](docs/GPU-LEAF-LINKS.md)

## Distributed food vents · checkpoint 552

GPU food vents release grains across a patch up to 288 units wide. Each pulse samples open, dark seabed tiles around its original center. The source keeps its existing energy, timing and initial velocity. Reopening a compatible save preserves particles already moving.

Across four paired starts, the busiest 36-unit radius held 21.6% of nearby food, down from 36.9%. The share of mouth carriers right at the center fell from 13.6% to 7.7%. The densest groups shrank in Archipelago and grew in Tidelands, where more mouth carriers lived near the vents. Watch for sustained colonies and current-driven clusters in longer runs. [Video and measurements](docs/GPU-FOOD-VENTS.md)

## Connected chloroplasts · checkpoint 551

Living chloroplasts in GPU worlds convert their own sunlight more efficiently when directly joined to other chloroplasts. The first neighbor adds 8%, the second adds another 4% and further increments halve toward a total of 16%. Existing competition for light still favors spreading out. At close range look for a green stripe along a link. Pause and select **Chloroplasts** in **Live cell types** to see the separate contributions from links and dye.

In four paired 4× worlds at tick 6,000 the share of chloroplasts with a living chloroplast neighbor went from 53.5% to 55.5%. Most of the difference came from one Tidelands start. Track the area covered by connected leaves and the reproductive success of their descendants before drawing conclusions about shape. [Examples, controls and performance](docs/GPU-LEAF-LINKS.md)

## Articulated limbs · checkpoint 550

Resident GPU bodies can grow swivels and telescoping links. Each limb follows the living mesh as it grows, retracts and repairs. Fangs aim at visible surfaces on a selected animal, mouths track particles and protective tips can face threats. The motors use real spring forces and paid work. Pause and select **Swivels** in **Live cell types** or **Find extensible links**. GPU save format 6 retains active motor state.

In 54 controlled encounters combined movement increased kills from 4 to 22 and grains reached from 7 to 34. Aggressive forward movement made the test shield worse. Four 12,000-tick worlds produced new articulated branches including paired thorns, an eight-swivel predator and a mobile mouth. The matched replays show no consistent hunting advantage in crowded populations. The 32× rendered benchmark went from 61.7 to 58.5 ticks/s. Next isolate evolved limbs in repeated encounters, distinguish braced from freely swinging supports and reduce the 136 MiB of added storage in that benchmark. [Video, examples, controls and measurements](docs/GPU-JOINTS.md)

## Wider channels · checkpoint 549

New resident GPU worlds add deep water between habitats while keeping the original tile size, sunlight, food sources and founding population. At 4× the physical map is now 2,700 × 1,980. Supported saves keep their geometry. Use `createResidentBasin` for new GPU worlds and `wide:false` for matched controls.

Across 16 maps the median nearest gap between shallow patches grew from 106 to 132 units. In the two 12,000-tick comparisons, overall density fell in Tidelands and rose in Archipelago. Track local crowding separately from map area in future runs. The rendered 32× comparison went from 68.8 to 63.2 ticks/s. [Maps, measurements and save behavior](docs/GPU-SPACING.md)

## Hunger and digestive tissue · checkpoint 548

GPU hunters stop at an inherited amount of raw prey per living digestive cell. Each gut stores 120 and processes up to 0.3 per tick. Touching a rock or foreign tissue costs that gut up to 10% of its local energy capacity per tick. [Watch the rock encounter and compare the saved worlds](docs/GPU-HUNTING.md#hunger-and-exposed-guts).

After 24,000 ticks, 21 of 453 animals with both fangs and guts had multiple guts, compared with 127 of 746 in the replay without contact damage. In the full run another 910 animals had fangs without a living gut. Only 57 of those had a gut in their plan. Check whether gutless fangs still deter competitors and compare exposed and sheltered organs within related families across seeds. Check whether contact damage makes additional digestive cells too costly before changing the rates.

## Whole prey · checkpoint 547

A clean fang hit on an exposed cell or penetrable link now swallows the whole organism. In this version its remaining reserves, provisions and undigested prey went into an unlimited raw store. Processing still takes living digestive cells. [Watch one strike and compare runs](docs/GPU-HUNTING.md#whole-prey).

The 4× Tidelands continuation ended with 1,631 animals against 4,343 under the previous rules. One predator held over 267,000 units of raw prey. In a fresh run #6160 funded two births using only fangs, but mixed feeding plans still dominated. Track excess kills by animals with no digestive tissue or a backlog larger than they can use, and whether specialists can sustain several generations.

## Expanding GPU worlds · checkpoint 546

The resident GPU allocator grows organism, cell and link storage during playback. Pause and expand **GPU storage** to see reservations, including cells still to grow. The [4× Tidelands run](docs/GPU-GROWTH.md) reached a peak of 4,696 with no storage refusals over 240,000 ticks. The former limit was 1,232. The number of living cells stabilized earlier than the number of organisms. Check whether the decline in inherited body size comes from changes within successful populations or shifts in which populations dominate.

## Green dye and scent · checkpoint 545

A heritable switch on each chloroplast releases green dye. Leaves sharing a plume convert their share of light more efficiently. Working fangs sample its gradient and can steer toward stronger dye, toward weaker dye or ignore it. In a paused GPU world, browse Chloroplasts or Fangs to inspect these traits.

[The four-way test](docs/GPU-GREEN.md) isolated scent from ordinary prey detection. Only the swimmer following stronger dye reached and bit the plant. The next question is whether that changes lifetime feeding and reproduction for naturally occurring hunters. Fresh 32× throughput fell about 1.6% in the paired run. Existing GPU files open with clear water and emission off.

## Food vents and offshore births · checkpoint 544

GPU parents and offspring can now reproduce at any depth. The normal energy, material and placement checks still apply. Deep water remains dark. Isolated vents emit edible particles that drift with the currents. Pause and click **Find food vent** to watch one.

[Six successive offshore births](docs/GPU-FOOD-VENTS.md) occurred in a Tidelands family whose parents had mouths and lacked living chloroplasts and fangs at each birth. At tick 4,800 the same seed had 143 offshore births with vents versus 71 without. Both runs later filled the GPU body slots. Track residence between births and capacity pressure before drawing conclusions about long-term specialization.

## Predators choose prey · checkpoint 543

GPU predators now inherit tastes for feeding organs and a target profile of eight surface genes. They can decline incidental bites as well as change targets. Each hunter learns separately from captures, lunge costs and injuries. Pause and browse **Live cell types → Fangs** to compare inherited preferences and learned changes.

[Replaying #1916892](docs/GPU-HUNTING.md#how-predators-choose-prey) exposed a tradeoff. Reversing one preference left it with 17 cells instead of four, but it took less than half as much prey. In the older 32× Archipelago the dominant families received initial weights favoring fanged prey. Keep the distinction between assigned genes on import and preferences actually selected over generations. The next useful comparison is lifetime reproduction with and without a bias against fangs in related hunters starting near the same prey. Leave spare body slots for that test. Both 4× Tidelands trials ran out of slots.

## Mouths can steer away from fangs · checkpoint 542

GPU mouth carriers can inherit a response to working fangs. The switch, sensing distance and maximum share of steering vary independently. The same stroke also has to serve feeding, hunting, habitat, spacing and rhythm. Pause and choose **Live cell types → Mouths** to see each animal's settings. Older saves initialize the three genes consistently within each ancestral line.

[Two replays of #1905998](docs/GPU-HUNTING.md#mouths-that-sense-fangs) show how one animal got past a predator with its body intact, then lost tissue later. In a separate 256-tick comparison from the same 32× save, 234 of 1,029 opening responders had fewer cells with inherited settings versus 321 with avoidance switched off across the population. The evidence concerns a short escape window. Compare missed meals, work and reproduction over multiple generations before changing the weights or fang strength. The 32× median remained about 31 ticks/s in both builds.

## Fangs remove connected tissue · checkpoint 541

A clean fang strike can now eat its target and the edible cells one spring away. The surviving piece keeps the inherited plan, including missing cells. [Watch a swimmer and mouth disappear in one tick](docs/GPU-HUNTING.md#losing-a-limb-to-a-fang). The record separates the cells bitten directly, neighbors taken and fragments shed. The GPU resolves contested withdrawals and checks connectivity only on bodies that lost tissue. The archive layout stays unchanged.

In the 32× Archipelago at tick 924,413, the starting specialist predators took about three times as much raw food per paid contact, but their total intake fell slightly. Other specialists supplied 67.8% of their haul. In two longer replays the world had more organisms but fewer live fangs than at checkpoint 540. Track disarmament and feeding between close relatives separately from successful attacks on chloroplast carriers. Test other saves before changing weapon strength again.

## Blue armor on predators · checkpoint 540

Blue plates can grow on any tissue in a GPU hatch plan and persist through diet changes. At a disposable poison tip a plate can split the stem, keeping the dose outermost. A direct poison stem still needs a chloroplast or plate. The mutation setting, armor costs, weapon rules and archive layout are unchanged. Existing GPU saves use the new rules for future offspring.

[Two 32× observations](docs/GPU-BODY-PLANS.md#armored-predators) include a six-plate predator and its offspring, and a four-plate specialist born after reopening the chloroplast-rich save. Both runs used unmodified mutation settings. Controlled nursery tests separately exercise repeated plates on fangs, a closed ring, a change from chloroplasts to fangs under existing plates, and the repair anchor and net construction charge before and after a violet stem split. Measure whether protection improves lifetime reproduction enough to compensate for the extra mass and obstructed attacks.

## Live cell types · checkpoint 539

Pause the GPU world and open [Live cell types](docs/GPU-HUNTING.md#live-cell-types). The GPU counts each living node by its primary tissue and each organism once per tissue present. The summary now transfers 312 bytes in one read on pause. Selecting a row requests one snapshot of body records, positions, live flags and roles. Every type shares the resulting index until the world changes. Playback and save format are unchanged.

In Chrome WebGPU, independent counts from the renderer's cell identities matched every row on opening the 32× Archipelago save at 431,660 (185,280 live cells) and after 769 more ticks (177,529 live cells in this run). The nine browsing lists matched the organism counts, from 9,880 bodies with digestive cells to one with poison. GPU tests cover all 15 roles, dormant tissue, repeated organs, save and restore, and cycling between types without reloading geometry. All 110 tests passed with hardware WebGPU enabled.

## Dedicated GPU armor · checkpoint 538

[The same chloroplast chain before and after removal](docs/GPU-BODY-PLANS.md#blue-armor) shows the loss of the rechargeable blue coating. New populations and older GPU saves have no ordinary cell coating, repair bill, attack protection, land discount or feeding penalties. Dedicated plates, blue links, ordinary link wear and violet poison remain. The CPU reference still uses its original surface rules.

Chrome WebGPU opened two 32× Archipelago saves from seed 1467904446. At tick 64,193 the number of coated cells fell from 36,847 to zero among 245,295 active cells. At 431,660 it fell from 78,986 to zero among 185,280 cells. Six sampled organisms per save retained their position bounds, organ sequences and liquid totals. After 768 more ticks the latter world held 10,822 organisms, 176,934 cells, six blue plates, one violet gland and zero coatings. No births were blocked by capacity. The short rendered run reached 48 ticks/s with one draw submitted per six ticks. It tests migration and playability. Check longer runs for shifts in photosynthesis, predation and land survival.

## Predators digest their catch · checkpoint 537

GPU fangs collect raw prey into a shared 160-unit store. Each living digestive cell can convert 0.6 per tick. Empty stores skip the tissue scan. Pause and choose **Find fang feeders** to see the raw store, working capacity and actual conversion. Gold sacs fill with stored prey and brighten during digestion. New populations and imports from version 2 trade about one in six hatch fangs for a gut if there are at least two. Version 3 saves preserve the organs and raw store exactly. Offspring can mutate either way and start empty.

[Recorded organisms and the control trial](docs/GPU-HUNTING.md#digestive-cells) show a nine-fang parent and its eight-fang child processing 1.8 and 2.4 per tick. In the older 32× Archipelago 670 surviving specialists born during the continuation took prey and reproduced. In fresh 4× Tidelands, three of five specialists digested food but none reproduced. Both arms filled the arena. Check establishment with ample capacity across fresh seeds and distinguish collecting, converting and paying for offspring. The near-disappearance of bodies with over 90% fangs after import includes the initial conversion itself.

## Fang upkeep in the GPU world · checkpoint 536

Pause and choose **Find fang feeders** to see the fang fraction and maintenance multiplier. Above two-thirds of active, energy-storing tissue the cost of maintaining each fang rises quadratically. Fang-to-fang joints remain possible. Existing GPU archives adopt the new cost on load. [The comparison and two surviving designs](docs/GPU-HUNTING.md#fang-upkeep) cover the Archipelago saved at tick 431,660.

After 2,496 ticks the old build held 3,431 animals with over 90% fangs and the new build held 2,203. A separate 9,600-tick run with the new rule ended with 10,845 organisms, 170,256 active cells and zero births blocked by capacity. Among surviving animals born during that run, 806 had fangs as their sole feeding organ, gained energy from biting and reproduced. Specialist numbers were still falling. Track that decline, the rarity of mouth specialists and the prospects for lower fang fractions across seeds before raising costs further.

## Violet poison in the GPU world · checkpoint 535

Pause and choose **Find violet poison**. A tip and its stem share a lethal dose. A fang hit opens a physical gap until the defender has the time, energy and space to replace the lost part. The GPU tracks tip hits, stem hits and unique deaths since opening. [Rules and an evolved specimen](docs/GPU-BODY-PLANS.md#violet-poison) show the first 32× results.

A 6,144-tick continuation of the Archipelago at tick 431,660 recorded 109 poison deaths. Of 36 surviving carriers, 14 had reproduced and 16 also had fangs. The next balance question is whether the energy bill and exposed gap give prey a sustainable defense or favor mixed feeders that also hunt. Compare paired worlds across seeds before adjusting prices or fang mechanics.

## Blue armor in the GPU world · checkpoint 534

Pause a GPU world and choose **Find blue armor** to cycle through living examples and compare the birth plans of relatives. [Blue armor](docs/GPU-BODY-PLANS.md#blue-armor) can grow from a chloroplast, branch and join nearby plates. Its immunity is local to the physical discs and spans. Fang damage, reach and costs are unchanged.

In a 6,144-tick continuation of a predator-rich 32× world, 29 of 12,841 survivors had plates. Six had reproduced. Twenty-two also had fangs. Watch whether defense benefits plants, mixed feeders or both across longer runs. Count incoming wounds and births in comparable unarmored siblings before inferring a selective advantage. The closed ring has been verified under controlled selection only.

## Selective thorn damage · checkpoint 533

[Thorn impacts](docs/GPU-HUNTING.md#what-a-thorn-can-hurt) now injure exposed mouths and fangs only. Other contacts transfer momentum and stop the point without consuming coating. The response follows the inherited organ when a mutation switches its role, even at dormant sites. The GPU rebuilds the response from the plan and socket table when opening an older save. It uses four bytes per reserved cell and no additional per-tick pass.

Twelve paired replays restored a 32× Archipelago at tick 64,193 before each 48-tick block. There were 17,930 living bodies and 245,295 cells. Alternating which build ran first, with a 3,442 × 1,794 overview rendered every four ticks, median cost was 27.81 ms/tick on 532 and 27.40 on 533. The median within-pair difference was −0.09 ms/tick. Timing varied more than that difference. The long-term effect on grazing and predation remains open.

## Feeding and reproduction at 32× · checkpoint 532

At this checkpoint the [32× GPU Archipelago](http://127.0.0.1:8754/observatory/?gpu=resident&size=32&habitat=archipelago&seed=1467904446&speed=4) counted living bodies and living parents by their complete inherited feeding plans, including dormant parts. The census then returned 160 bytes. Checkpoint 539 retained these research counters and changed the panel to show living cells.

[The 32× study](docs/GPU-HUNTING.md#feeding-at-32) found four generations of parents funded by bites in a world with no fang-only founders. Next, measure which energy sources actually sustain the large mixed group, whether that changes between islands, and whether active approach earns more than chance contact. Keep those measurements off the playback path.

## Measuring performance at checkpoint 531

[Matched GPU replays](docs/GPU-HUNTING.md#isolating-the-cost-at-checkpoint-531) restore the same population and physical state before timing each build. Use a comparison like this alongside natural evolution runs when deciding what a feature costs. The GPU now builds a short list of recent bite marks before drawing them. At 32× the full draw cost about 0.300 ms per simulated tick over hiding the flashes. The new draw cost about 0.023 ms in the paired replay. Keep checking actual time per tick as the population grows.

## Fang feeding and reproduction at checkpoint 530

[Open GPU Tidelands](http://127.0.0.1:8754/observatory/?gpu=resident&size=4&habitat=tidelands&seed=1321&speed=4). Pause and choose **Find fang feeders**. Use the arrows to look through living animals. A mint flash marks actual income. The finder checks the entire plan for mouths and chloroplasts, including dormant organs. Meal times start over when a save opens.

[The feeding study](docs/GPU-HUNTING.md) follows five pairs of GPU worlds. Fang-only specialists appeared by mutation and reproduced for up to 12 consecutive generations. Revoking the transfer while retaining physical damage prevented specialist reproduction in all five controls. In two of the runs, the specialists produced children but no grandchildren. Most gross income in the two strongest replays involved animals that also bit the attacker. Separate net transfer between unrelated groups from feeding among relatives, and measure active approach before crediting pursuit. Preserve the whole-body budget, atomic prey debits and paid nursery provisions when optimizing.

## GPU contact and growth at checkpoint 529

The resident GPU world is the development priority from here. Keep the evolving state and all simulation steps on the device. Use the host for setup, submitting work, controls, saves and explicit observation. Keep the full worker simulator available for existing worlds and comparisons.

[Open the 4× GPU Archipelago](http://127.0.0.1:8754/observatory/?gpu=resident&size=4&habitat=archipelago&seed=1467904446&speed=4) or [open 32×](http://127.0.0.1:8754/observatory/?gpu=resident&size=32&habitat=archipelago&seed=1467904446&speed=4). [Checkpoint 529](docs/GPU-CONTACTS.md) checks for crossed shafts after movement and tests growing limbs and hatchlings against existing tissue. GPU saves from checkpoint 528 remain usable.

Replaying two crowded saves reduced the mean number of crossed pairs per tick by 96% and 97%. Brief recrossings remain frequent. Follow up on repeated contacts, feeding and clearance near reefs. Rendered 4× held 240 ticks/s. Early 32× throughput fell from 99.5 to 94.5 ticks/s. A new 4× Tidelands run hit the body capacity again. Examine allocation and active work per live cell before scaling storage further.

## Evolving new body plans on the GPU

[Checkpoint 528](docs/GPU-BODY-PLANS.md) gives each birth a private, editable mesh. A change can divide a shaft, attach a new organ or a connected pair, repeat across matching positions, extend an earlier branch, move a tip or prune a group. [Open the 4× GPU world](http://127.0.0.1:8754/observatory/?gpu=resident&size=4&seed=1467904446&habitat=archipelago&speed=4), pause and choose **Find added parts**. The diagrams compare birth plans at the same scale. GPU saves from this checkpoint use version 2.

At tick 24,576 the saved Archipelago contained 27 distinct living hatch graphs absent from every opening plan and scheduled stage. Tidelands contained 52. The zero-mutation control produced none. Tidelands reached storage capacity, and a novel graph alone says little about its evolutionary value. Measure persistence with more storage and across independent runs. Original hatch cells and bend programs remain protected. A future operator should be able to change which ancestral parts remain essential without stranding scheduled buds.

## GPU growth, inheritance and reproduction at checkpoint 527

Checkpoint 527 extends the resident WebGPU preview. [Open the 4× Archipelago](http://127.0.0.1:8754/observatory/?gpu=resident&size=4&seed=1467904446&habitat=archipelago&speed=4) or [open 32×](http://127.0.0.1:8754/observatory/?gpu=resident&size=32&seed=1467904446&habitat=archipelago&speed=4). From the ordinary Observatory, use **Worlds** and **Open GPU preview in a new tab**. White rings mark tissue grown after birth. Pause to inspect turnover, save or open a GPU world. To resume a `.basin-gpu` file, start the same preview with matching seed, habitat, world size, body settings and simulator layout. The GPU file and the ordinary simulator's saves use different formats.

### What happens to a body

The initial compiler calls the simulator's scheduled growth constructors on private copies of real body plans. It preserves the attachment point, reference axis and selected tissue for each bud. A dormant organ occupies storage and contributes no contact, food intake, motion or metabolic capacity. Every eight ticks the GPU checks age, reserves and clearance in the moving body's current joint frame. A scheduled set grows together. A blocked set can retry. Growth consumes the construction price and redistributes the remaining energy. A drained terminal bud struck through its coating can be lost and rebuilt at a cost. Core tissue and arbitrary severed branches do not yet regenerate.

A parent must wait out its inherited interval and fund the hatchling, link construction and reproductive overhead. Offshore depth limits and nursery nutrient charges apply. Packed food can pay a mineral shortfall. The GPU tests rotated hatch poses, reserves the site and allocates a body, cells and springs before charging the parent. A hatchling starts with its inherited core. The child's future buds, movement, sensory preferences, feeding, attack, surface and metabolism data remain available after its parent's space is reused. Lifetime identity is distinct from a reusable slot. There is no population floor in the GPU preview.

The mutation setting controls the chance that a birth varies. At the default 10%, a variant changes its developmental tempo and reproduction timing, can change the length and stiffness of future growth, and can silence or reactivate a terminal growth stage. Other loci can vary independently, including steering, sensory switches, fang angle and strength. The mutation count reports offspring marked for variation, once per birth. Descendants can transmit those changes. They still draw their tissue roles and possible connectivity from the compiled programs. They cannot yet invent arbitrary new joints, roles or developmental instructions. Birth is direct, one child at a time.

### Rendered measurements

Chrome 159 on Apple Metal, seed 1467904446, full overview at 3,442 × 1,794 pixels. Each run requested 240 ticks/s and started timing after at least 250 completed ticks. Demographics include warmup and work already queued when paused. The larger worlds have shorter measurement windows. Independent checks scanned the actual live cells and links, verified finite state and checked the population balance. No timed run mapped a buffer, copied state to a readback buffer or wrote a buffer from JavaScript. Moving the camera can write its view uniform.

| Habitat | Timed ticks | Ticks/s | Frames/s | Start → end | Births | Deaths | Max gen | Cells grown | Cells regrown |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Archipelago 4× | 12,000 | 240.0 | 60.0 | 176 → 754 | 1,298 | 720 | 10 | 3,104 | 389 |
| Archipelago 8× | 1,452 | 240.0 | 60.0 | 704 → 730 | 81 | 55 | 2 | 1,358 | 16 |
| Archipelago 16× | 1,452 | 240.0 | 60.0 | 2,816 → 2,895 | 305 | 226 | 2 | 5,952 | 79 |
| Archipelago 32× | 1,452 | 97.7 | 24.4 | 11,264 → 11,640 | 1,282 | 906 | 3 | 24,379 | 344 |
| Tidelands 8× | 2,200 | 240.0 | 60.0 | 704 → 972 | 446 | 178 | 3 | 3,247 | 65 |

No birth was blocked by storage in those five measurement windows. The 4× run reached generation 10 by tick 12,256. Of the 3,104 new cells, 2,521 developed on descendants. The 32× run ended at tick 1,712 with 169,127 living cells and 189,329 active springs. Its 278,799,400-byte diagnostic snapshot crossed the 268,435,456-byte device limit for one buffer, so the diagnostic submits two copies at one queue boundary before mapping either result.

Population and anatomy vary across runs because multiple simultaneous claims can settle in different orders. These measurements demonstrate multigenerational turnover and throughput. They do not establish stable diversity or a sustained balance between predation, feeding and photosynthesis.

### Implementation and checks

Most passes work in parallel by cell, link or creature. Prey sensing distributes search bins across 32 lanes per hunter. Neighbor spacing and habitat observations use 64 lanes per creature. The collision grid has a head per spatial tile and uncapped cell chains. One GPU invocation settles the compact batch of competing site and storage requests. Independent passes then initialize new meshes, rebase local references and reset transient state. Death returns ranges to a body stack and two allocation bitmaps. Large requests that exceed available contiguous storage leave smaller requests eligible. The finite arenas can still fragment or fill. The pause panel reports blocked attempts, which may include multiple retries by one parent.

In an early 4× trial the 528-slot arena filled. At tick 12,258 there were 20,929 blocked attempts. The later build reserves 1,232 slots and 20,250 possible cells on this seed. Near tick 6,000 the combined prey and preference passes took about 10.45 ms per tick in a diagnostic run. After distributing queries over GPU lanes and replacing hashed bins with direct tile lookup, another run measured 0.49 ms with more live cells. Those are short GPU timestamp samples from separate runs. The table uses normal frame completion times.

Controlled checks cover an unfunded whorl, paid growth, offshore and mineral-poor nurseries, no charges when full, a grandchild reusing its grandparent's slot, transmission of changed traits, and saved state before the first tick and after several generations. The dynamic run checks every allocated body, cell and link against ownership and allocator tables at intervals. Saving reads back the simulation in chunks while paused. Loading verifies the configuration, buffer layout and checksums before replacing storage. Loading needs enough host memory to hold the verified file.

```sh
node scripts/bench-resident-gpu.mjs 4 12000
node scripts/bench-resident-gpu.mjs 8 1450
node scripts/bench-resident-gpu.mjs 16 1450
node scripts/bench-resident-gpu.mjs 32 1450
node scripts/bench-resident-gpu.mjs 8 2200 tidelands
node scripts/check-gpu-elastic.mjs
BASIN_TEST_WEBGPU=1 node --test --test-concurrency=1 node-harness/tests/{gpuArchive,gpuContacts,gpuFood,gpuLife,gpuLifecycle,gpuMotion,gpuPreferences,gpuPreview,gpuPursuit}.test.mjs
```

### Open questions

The worker simulator remains the default. Seed and pollen reproduction, neural learning, dyes, senescence, the full damage and grip model, free-form growth and most history tools still belong to that simulator. GPU placement checks disks and fixed reefs. Connecting spans can still cross between clear endpoints. Development adds a complete set on a funded visit, without the gradual tissue expansion of the full model. Longer multi-seed runs should measure selection, spatial isolation, capacity pressure and the frequency of new traits that persist.

## Historical GPU baseline before growth and reproduction


Checkpoint 526 added **Open GPU preview in a new tab** to the new-world dialog. [Replay the 4× Archipelago setup locally](http://127.0.0.1:8754/observatory/?gpu=resident&size=4&seed=1467904446&habitat=archipelago&speed=4). This is a new run from the selected seed and body plans. An existing simulation can stay open. Play, pause, step, restart, drag and zoom work. Exit preview starts the same seed in the ordinary simulator.

### What the measurements mean

Chrome 159 on Apple Metal, a 3,442 × 1,794 pixel canvas and seed 1467904446. The viewer was aimed at the entire world with rendering on. Each row measures at least 600 completed ticks after a 250-tick warmup. The 4× row is a longer repeat with 4,200 timed ticks. The speed control requests 240 ticks/s.

| Habitat | Starting bodies | Starting cells | Springs | Ticks/s | Rendered frames/s |
| --- | ---: | ---: | ---: | ---: | ---: |
| Archipelago 4× | 176 | 2,255 | 2,603 | 240.0 | 60.0 |
| Archipelago 8× | 704 | 8,859 | 10,057 | 240.0 | 60.0 |
| Archipelago 16× | 2,816 | 35,689 | 40,881 | 215.6 | 26.9 |
| Archipelago 32× | 11,264 | 143,115 | 163,132 | 99.2 | 24.8 |
| Tidelands 8× | 704 | 8,863 | 10,136 | 240.0 | 60.0 |

Only the initial anatomy is allocated. Organisms can die. At tick 4,457 the longer 4× run had 100 survivors. A separate 600-tick sample had 175 of 176 still alive at tick 854 and ran at 239.9 ticks/s. The full simulation grew to 183 bodies and 2,582 cells with eight births and one death by tick 850. Its reference benchmark with phase tracing measured 147.3 ticks/s before this change and 133.7 on a later run. Two interleaved runs each without phase tracing returned 109.1 and 109.1 on the old build, 113.8 and 114.4 on this build, with identical final hashes. System load varies. There is no established speedup for the complete ecosystem.

### Where state lives

The browser initializes real basin meshes, tissue and inherited rhythms once. Each GPU workgroup integrates one body, gathering incident spring loads, bending moments and active flexor forces at the same pose. Adaptive subdivisions use the existing mass and stiffness bound. Rigid rods are projected in body order. A separate hash covers the whole torus for swept cell, strand and rock contacts. The contact solver accumulates corrections in fixed point over four projection passes. Fang recoil, withdrawals and coating wear settle against the common contact pose. Spatial bins also support prey choice and spacing.

The same GPU velocity field receives wakes and drives the ordinary pressure and solute kernels. Light competition uses four bilinear reservoir claims per photosynthetic cell. Cells pay upkeep from local reserves and exchange energy through the current spring geometry. Mouths compete for individual particles. Food, prey, neighbour and habitat signals drive genetically timed swimmers, jets and feet. Pressure, storage, circulation, nutrient recovery and light and plankton epochs advance even outside the view.

JavaScript schedules bounded command batches and waits for completion notifications to limit queue depth. A stationary camera made zero GPU buffer writes, readback copies or maps between warmup and pause. The renderer reads the living buffers directly. A compute pass compacts visible food into an indirect draw list. Changing the camera updates its small uniform. A single diagnostic mapping after pause checks the clock against submissions and inspects positions, strains, water, food and reserves. Hidden tabs are still subject to animation-frame throttling.

### Scope and remaining work

The ordinary worker-backed simulation stays the default. The preview does not implement birth, growth, mutation, seeds, tissue loss, regeneration, brain activity, dyes, lifespan senescence, live inspection, saves or full historical accounting. Reef positions and bed geometry are fixed. Sensor depth tuning and fang deployment are simplified. It lacks full grip, venom, link feeding, shelter currents and same-body folding responses. Competition order and fixed-point accumulation may change trajectories. This path cannot be used to judge evolutionary success. Extending it to evolution requires live allocation and retirement of cells, edges, body ranges, sensor records and kin data together, with energy and topology checks before publishing a new mesh.

The control suite compares 18 elastic samples with CPU integration across 1–3 subdivisions, moving muscles, double seams, drained tissue and a loaded chain. Maximum RMS position error was 0.00027 world units. The largest individual difference was 0.0061. A sustained jet chain previously exceeded seven times rest length. Motor cooldowns and the original sixfold emergency guard are now included. A deliberately released 9× stretch still diverges during folding. The controlled guard trial uses a 6.25× load. None of these short comparisons proves long-term parity.

Reproduce locally with hardware Chrome.

```sh
node scripts/bench-resident-gpu.mjs 4 4200
node scripts/bench-resident-gpu.mjs 8 1200 tidelands
node scripts/bench-resident-gpu.mjs 16
node scripts/bench-resident-gpu.mjs 32
node scripts/check-gpu-elastic.mjs
BASIN_TEST_WEBGPU=1 node --test --test-concurrency=1 node-harness/tests/{gpuContacts,gpuFood,gpuLife,gpuPreferences,gpuPreview,gpuPursuit}.test.mjs
node scripts/bench-rendering.mjs --fresh --dpr 2 --warm 250 --ticks 600 --order on --phases
```

## Mutation strength and body plan continuity at 10%

Checkpoint 525 starts every new habitat at **10% mutation strength** under rules 223, including Fast Channel. The slider scales mutation probabilities and the size of changes to quantitative traits. It leaves two-parent recombination, growth and lifetime learning alone. Saves keep the stored setting. Restore habitat settings uses the preset for the world's own rules.

Run `node scripts/compare-mutation-defaults.mjs --low-mutation` to repeat the paired comparison across 32 seeds of 4× Tidelands with Genetic rhythms and three body plans. Eyes, dyes and field organs were disabled. Each pair started from matching founder anatomy. Among 1,740 parents with a direct first offspring at both settings, 534 offspring matched their parent's blueprint at 75% (30.7%) and 1,482 at 10% (85.2%). The number of matches increased in all 32 pairs. A match here requires exact cell roles, relative positions, radii and joint endpoints. The test provides favorable conditions and makes parents ready to reproduce. It excludes pollen crosses. It does not measure behavior, the mature body after growth, or survival over many generations.

A second comparison ran seed 1467904446 in 4× Tidelands under rules 222 and 223 with the same features and the population floor off. Each started with 176 organisms. Here parents had to reproduce on their own. At each tick, store the inherited plan for each new ID and compare it with the stored parent's plan for single-parent births. Count all living copies of each distinct plan at tick 2,400, including two-parent offspring.

| Mutation strength | Single-parent births matching the parent | Largest group sharing a plan | Distinct living plans | Population |
|---|---:|---:|---:|---:|
| 75% | 51 of 139 | 4 | 219 | 271 |
| 10% | 130 of 146 | 13 | 154 | 288 |

The longest uninterrupted chain of copies spanned two births at 75% and three at 10%. Both worlds reached generation three. This is early evidence for greater continuity in one environment. Check longer runs for loss of functional diversity and for lineages that still acquire useful innovations.

## Attractors and repulsors

[Checkpoint 524](docs/OPTIONAL-FIELD-ORGANS.md) makes these organs opt-in for new worlds. Use **Attractors & repulsors**, `fieldOrgans=1` or `--field-organs` to allow them. Saved worlds keep their original settings. New worlds with the organs enabled apply both ends of a force together using the opening positions.

The rendered 4× Archipelago default reached 100.78 and 120.81 ticks/s early and 43.95 ticks/s in a later instrumented window. Skipping force searches had no consistent speed advantage in a matched replay. Worker changes moved coating, muscle work, circulation and shared nutrient settlement off the coordinator for eligible bodies. Body turns and births alone still took 6.41 ms per tick in the later window. See [the individual runs](docs/FIELD-ORGAN-RUNS.csv) for counts and hashes.

## Body plan and dye experiments

[Checkpoint 523](docs/PLAN-AND-DYE-TRIALS.md) starts browser and runner worlds with segmented, radial and bilateral plans. Freeform and dyes are opt-in. Use the new-world choices in Environment, or start a closed trial with the population floor unchecked. Saves keep their original settings. Keep reporting tiny living bodies and tiny inherited plans separately.

In 4× Archipelago with rendering, the young default averaged 106 ticks/s and the later instrumented run reached 53.56. Disabling dyes saved a median 0.153 ms in a matched water step. A GPU spring pass beat JavaScript when batched on the device but lost when crossing back each pass. Prioritize resident multi-step physics, shared contact resolution, packet cost and continuous validation of energy and stability. Keep the current full solver as a control.

Two unassisted 6,000-tick runs retained all three plans. Only five of 1,028 survivors got a majority of lifetime intake from prey. Of 133 first qualifying chases, 14 paid from the selected target in 120 ticks and 105 had neither a recorded strike nor an observed cell overlap. Compare closing speed and body orientation with matched sensory interventions before changing the payoff. Run past climate changes across more seeds before making claims about long-term diversity.

## Worker steering and rendered performance

[Checkpoint 522](docs/WORKER-STEERING.md) puts sensory decisions and motor commands on the same workers as metabolism and spring physics in the default Genetic rhythms world. At 4× Archipelago, seed 1467904446, workers issued commands for about 90% of sampled cells. All current and legacy benchmark runs matched the previous build's final saves for their windows. The median with rendering on rose from 71.93 to 74.63 ticks/s at ticks 2,170–2,770 and from 108.04 to 112.55 for the younger population. Individual timings overlap. Keep comparing alternating builds in the same session. [Checkpoint 521](docs/RENDERED-ARCHIPELAGO.md) reached 76.16 ticks/s in an earlier session under different load.

At 240 ticks/s each tick has 4.17 ms. The main measured window still takes 13.40 ms. Preparing movement got cheaper, but applying the worker results during body turns consumed much of the saving. Focus next on the cost of copying activated channels, reserving energy and publishing contact geometry per body. Keep a single decision and withdrawal per turn through misses, injuries and births. Track both small and dense worlds, including the overnight save. Active partner-dependent grips, optical or neural controllers and incompatible observers still have local work.

## Genetic rhythms by default

Checkpoint 520 introduces rules 221. A fresh browser tab, headless run or recording now starts with **Genetic rhythms**. Choose **Adaptive rhythms** to allow an evolving neural adjustment to inherited motion, or **Neural network** for the original controller. Eyes remain independently selectable. Old saves keep both the controller and the tissues possible under their own rules. Explicit historical film commands and the low-level engine fallback for unmarked archives and experiments retain their prior defaults.

Earlier genetic worlds reserved a neuron in every founder to match the original neural experiments. They spent energy maintaining that cell even though they never ran its neural controller. New genetic worlds use those sites for other tissue. Mutation, development, population floor arrivals, embryos and pollen use the same pool. Validate the pool as well as the living cells on load. Eye-free and neuron-free profiles can have the same number of growth weights, so the packed representation checks the actual tissue order.

### How much does inherited steering override the brain?

In Adaptive rhythms, a brain can add to drive before each motor applies its local rhythm and touch response. On a fresh propulsive command, food and prey steering combine with spacing and habitat preferences. The resulting `course.keep` multiplies the ordinary stroke, including its neural drive contribution. A value of zero removes that whole vector. A neural turn still rotates the combined request afterward. Grips and muscles have their own command paths.

Observed 600 ticks per world in 4× Tidelands on CPU with population floors on, eyes off and rules 221. Count one decision per animal per tick when its first thrust organ samples a fresh command. For the table below, require both a nonzero food or prey steering vector before spacing and habitat mixing, and an active brain output. Read `course.keep` after both preference mixes and the magnitude of `change.turn` in `applyGeneticMotion`.

| Seed | Qualifying commands | Less than half the stroke retained | None retained | Neural turn over 5° |
| --- | ---: | ---: | ---: | ---: |
| 1321 | 10,924 | 10,152 | 1,026 | 9,159 |
| 1322 | 9,853 | 9,281 | 948 | 7,513 |
| 1323 | 6,703 | 6,521 | 138 | 5,969 |

Across 27,480 such commands the mean multiplier was 0.139. The neural turn exceeded 5° on 82.4% of them. These are command adjustments, including exploration. A requested turn can fail to move the body. These counts cannot tell whether learning improved fitness.

Three Genetic rhythms worlds with the same settings recorded 74,204 commands with a food or prey vector, zero neural corrections, zero learning updates and zero neural maintenance. The tissue pools produce different founders. Avoid comparing raw catches as a measure of learning.

## Optional eyes

Checkpoint 519 introduces rules 220. New worlds exclude eye cells by default. Check **Allow eyes** beside **Behavior**, use `?eyes=1` or pass `--eyes` to the headless runner or recorder. The choice follows a world through saves, recovery, local process handoff and recordings. Earlier worlds retain their eye pool. The switch covers founders, population floor arrivals, mutation and later growth, including staged and repeated structures. With eyes off, the workers still index food for mouths while skipping the optical search and the copy of tissue positions it needs.

Adaptive and Genetic rhythms can steer from a mouth or fang up to 96 units away in darkness. The Neural network controller lacks that inherited steering path. An eye can see up to 52 units and can drive a response without a feeding organ. Separate eyes can specialize, feed separate learning channels, and carry dye receptors. Excluding eyes leaves dye chemistry, contact, direct pursuit and habitat cues intact.

In Chrome with parallel WebGPU, 4× Tidelands, Adaptive rhythms, seed 1321 and floors on, the eyeless run had 176 founders, 52 births and zero eyes across 1,800 ticks. Of 71 organisms with a nonzero food steering command, 69 issued one pointing at least partly toward their target. For prey it was 46 of 53. Twenty-one organisms drew energy from prey. These are counts of unique participants. They do not measure successful pursuit from range. Enabling eyes gave 126 founder eyes and 163 eyes alive at the end. Switching the tissue pool changes founder draws, so comparing the two populations cannot isolate the value of vision.

In that enabled run, four attackers had eyes at their first paid bite. Run `node scripts/replay-fang-vision.mjs` to repeat these four comparisons. For each, restore the world 120 ticks before that bite and follow the next 240 ticks. Silence the focal animal’s optical push alone, or blank its optical targets after the ordinary search, keeping eye tissue, costs, dye sensing and direct pursuit intact. Repeat the untreated control. Both controls matched exactly. Removing only the push left all four meals unchanged. Blanking the images left first contact payments on the same ticks but changed some totals.

| Attacker and prey | First payment | Energy with sight | With blank optical targets |
| --- | ---: | ---: | ---: |
| #63 → #67 | 812 | 222.38 | 222.38 |
| #33 → #59 | 849 | 329.34 | 323.32 |
| #18 → #161 | 1,078 | 30.874 | 30.866 |
| #149 → #20 | 1,327 | 80.18 | 94.44 |

#63 received no optical images during the trial. This sample selects successful feeders and covers just one seed. It cannot estimate missed opportunities, survival, reproduction or whether the energy recovered pays for the eyes.

## Feeding through a segment

Checkpoint 518 introduces rules 219. A feeding fang can now tap the reserves flowing through a bare connection. Biting nearer one end draws more from that cell at equal supply. The same supply, intake limits and kin recognition apply on the second bite. An intact coating still blocks the meal. Watch bite marks the struck point on the moving link. In the original #97 and #159 encounter, enabling link feeding only at the start of the 67-tick dry spell took the intake for that interval from zero to 77.31 energy.

The four inherited responses cover interception of lateral movement, turning the body using available foot or water thrust, staying with a detectable target, and drawing or relaxing a gripped limb through living muscle. Open water can start with contractile links too. In Tidelands seed 6101, generation-two #230 approached from 95.75 units and turned a fang around to feed. That animal needed prey-directed propulsion in the replay. Removing the body turn delayed the first bite seven ticks and actually increased intake over 320 ticks. Its parent #184 and grandparent #120 shared the same four preferences. [Contact accounting, controlled replays and limitations](docs/TIDELANDS.md#feeding-through-links-and-steering-a-fang).

The next question is which arrangements of motors, grips and attack surfaces turn distant approaches into enough net energy to leave more descendants. Follow independent families across multiple climate cycles. Compare the same animal with and without each signal, including the cases where aiming costs it a meal. Separate changes in inherited control from different encounters or growth in the same family.

## Where feeding attempts ended

Checkpoint 517 traces the 1,815 prey-favoring observations from checkpoint 516 without changing rules or balance. The observer runs only in a private survey. In 1,202 windows the pair never touched. In 475 they touched without a feeding fang striking the target. Nine more hit only a structural defense or a link. A feeding fang reached a prey cell in 129 windows and obtained energy in 107. In the other 22, the attacker had no room at the point of penetration in 19, coating blocked two and the surfaces were separating in one. [Counts by seed, scope and replay commands](docs/TIDELANDS.md#where-did-the-prey-attempts-end).

The next question is whether an animal can bring a usable feeding edge to a moving cell across a gap. Start with pairs separated on the first tick, check the direction of the original command, and compare pursuit with the same motion cue muted. Measure reduction in the gap to the fang, alignment at contact, useful work, net intake and cost. Among animals already in contact, investigate whether gripping near the jaw helps align a bite or pins the wrong surface against the target.

## How omnivores choose between meals

Checkpoint 516 introduces rules 218 for new worlds. A mixed feeder can inherit a bias toward food or prey and three independent responses to hunger, relative meal value and the target cell's shell. Each can evolve in either direction. Both signals divide the steering left after habitat and spacing. Existing single-target movement, bite mechanics and older saves keep their rules. The finder and inspector compare the inherited split with the last mixed command.

In three 4× Tidelands runs of 5,400 ticks each with population floors off, 29 of 159 mixed responders favored each option strongly at different times. The walker in a paired trial reversed direction after a refill. In the intact population, #7's large change in weighting produced only a small change in its path. [Trials, sampling criteria and replay commands](docs/TIDELANDS.md#when-will-an-omnivore-switch-targets).

The main uncertainty is whether these priorities improve feeding and reproduction. In 1,815 observations that favored prey, 107 obtained energy from that organism within 60 ticks, including 33 on the first tick. Compare matched encounters starting outside bite range, separate approach from successful penetration and track net energy and offspring with the three responses active or muted. Keep the inherited base bias in both groups.

## Browsing encounters

Checkpoint 515 adds previous and next controls for food pursuits, prey chases, bites, grips, splits and chemical contacts under Population. The camera controls also cycle through Sea, Shore, Land, foot pushes and ground grips. Each list starts with its existing first choice. After selection, surviving matches keep their relative order. The viewer appends arrivals and leaves the camera alone when a match ends. Pause to compare examples without advancing time.

The existing population scan now retains all qualifying approaches. A live frame or a new recording carries four numbers per additional pursuit or chase. Old recordings contain only their original top approach in each category. Pairs count once even with reciprocal attacks or several grips. For splits the inspector can show only the latest event per surviving animal. The simulation rules and world saves are unchanged.

In a private Chrome session with WebGPU, 4× Tidelands seed 1321 had 11 pursuits, 10 chases, five biting pairs and five gripping pairs at tick 1,178. The camera labels matched the selections through a complete cycle in each list. Separate samples had two chemical contacts at tick 1,005 and three split survivors at tick 4,704. A three-frame CPU recording of the same seed opened in Chrome with 13 pursuits and 11 chases at tick 70. Going backward from the first match selected the last without advancing the recording.

## Habitat preferences

[Checkpoint 514](docs/TIDELANDS.md#what-keeps-an-animal-in-a-habitat) adds independent preferences for sunlight, ground and water depth in new rhythm worlds under rules 217. Each has its own switch, target and weight. The combined correction uses part of one stroke. Other steering keeps the rest. The older depth reflexes and neural correction still operate.

In three paired 4× Tidelands runs, the average distance from the preferred value fell for each field in every world. The weakest result was ground cover. For 97 of 130 matched animals, steering changed their average error by at most one percentage point. Of those 97, 63 never sensed a shoreline in either run. Check propulsion and competing signals in the remaining 34. Test residence and offspring over climate cycles before drawing conclusions about adaptation.

## Neighbor spacing

[Checkpoint 513](docs/TIDELANDS.md#how-close-will-two-animals-get) gives new rhythm worlds four independently inherited traits in rules 216. An animal can respond to similar or different tissue, aim for a gap between cell edges and devote part of its steering to maintaining that gap. The same movement budget has to cover food, prey and ordinary motion. Older saves keep their original rules.

In 4× Tidelands 1321, #248 opened a 3.2-unit gap to its parent #194 and stayed near its preferred 64.4 units. Muting only that response left them 15.9 units apart. Controlled walkers with conflicting preferences kept moving together. Check whether this lasts through changes of neighbor, whether it affects feeding or survival, and which preferences spread among descendants in independent worlds. Keep introductions from population floors separate from births.

## Seed pursuit

[Checkpoint 512](docs/TIDELANDS.md#can-a-mouth-follow-an-edible-seed) extends the existing food steering gene to compatible seeds in rules 215. The coordinator reuses the contact bins and the same wrapped search bounds as loose food. It samples the opening positions before competing mouths settle intake. Only the contact pass can draw from a seed. The viewer tracks the selected seed by identity through drift and landing.

In 4× Tidelands 1321, 22 individuals targeted seeds within 4,800 ticks. Replaying two meals with only the steering response to that seed muted reduced intake in both. A longer survey should count missed opportunities, motor costs and reproductive outcomes across worlds. Earlier saves keep particle-only steering.

## Feeding along joints

Checkpoint 511 retires the [separate net between mouths](docs/FILTER-MEMBRANES.md). New worlds from rules 214 skip its construction, upkeep, drag, capture and contact tests. A joint can still feed, carry armor, photosynthesize or grow barbs. Keep mucus and tip fouling independent of net formation. Worlds saved under rules 152–213 retain the dynamics and inspector readings. Neither renderer draws the mesh.

In 4× Tidelands 1321, 53 organisms started nets by tick 128 under rules 213 and zero did under 214. Both runs had 129 organisms with feeding links on tick one. At tick 128, #134 retained all 13 cells and 15 springs in both. Over 1,200 ticks with WebGPU and workers, 68 distinct organisms fed through joints. The finder matched the live population at all 50 samples. All 178 living organisms reloaded with no nets. Check the longer-term food balance separately.

## Hunting on land

[Checkpoint 510](docs/TIDELANDS.md#can-feet-steer-toward-a-meal) checks two dry pursuits in unmodified 4× worlds. A forager reached a grain using its feet. A fang hunter needed both prey steering and jaw aiming to feed. Meal observations now include foot commands and the census separates foot-only, water-only and mixed motor anatomy. The existing movement rules stay in force. Test how often this pays across unrelated descendants before drawing conclusions about specialization.

## Inherited growth sequences

[Checkpoint 509](docs/INHERITED-GROWTH.md) lets a growth site specify when, where and what to grow on corresponding branches. Find living examples under **Ecosystem → Find an organism → Development** and select a step under **Organism → Development**. The audit compares repeated construction under controlled conditions. The live trace follows actual expression down a family with introductions off by default. The open question is whether those sequences help descendants survive and reproduce across habitats.

## Optional population floor

[Checkpoint 506](docs/POPULATION-FLOOR.md) adds a per-world switch under Environment for segmented, radial, bilateral and freeform plans. As of checkpoint 507, new browser and command-line worlds start at 10 per plan. Saves keep their own setting. Use `--no-floor` for a closed run from the command line. Direct experiments remain closed by default. The setting and total introductions survive saving and background handoff. Report introductions separately when measuring persistence, reproduction or recolonization. In a 4× removal test five introductions and five seed germinations restored ten worms. One newcomer reproduced.

## Pursuit by feeding fangs

[Checkpoint 508](docs/PREY-STEERING.md#holding-a-turn-between-decisions) keeps each fang’s requested angle until its next decision. Four paired worlds gained prey share under rules 212. All four also lost more energy to self-wounds. In two, outside prey still failed to pay the aggregate fang bill. Check clearance through the actual moving body before changing damage. Compare distinct prey per owner, costs per fang tick and births across multiple generations. The new `scripts/fang-encounters.mjs` reads the weapon audits.

[Checkpoint 505](docs/PREY-STEERING.md#how-much-a-bite-can-reach) allows a successful feeding bite to draw from directly connected cells. In seed 502223776, prey steering benefited both #85 and its offspring #178 in separate replays. By tick 9,000 two parents in this family drew most of their energy from prey outside their immediate family. No such parent appeared in seed 1321. Track that stricter measure and total fang exposure in longer runs.

[Checkpoint 504](docs/PREY-STEERING.md) adds inherited prey sensing, paid jaw aiming and Watch chase. In separate replays, swimmer #40 and jet #81 both missed a meal when their prey steering was silenced. Only #81 needed the new jaw response. The 3,600-tick advantage in gross prey share disappeared by 9,000 ticks in both longer runs. The follow-up tested how much energy a wound can supply.

## Half-size creatures

[Checkpoint 503](docs/CREATURE-SIZE.md) adds **Creature size → Half size** when starting a world. Normal remains the default. Both use the same solver. The smaller cells and joints let a 4× Tidelands world span twice as many body lengths in each direction. All three pairs had fewer births and more deaths at half size by tick 3,600. In seed 1321 the half-size population recovered from 138 to 476 by tick 12,000. Early throughput with rendering on was similar at both sizes.

Watch the effect on mouth contact, light capture and joint strain before making this the default or applying any changes to energy costs. The option is independent of map size and follows the world through saves, local handoff and playback.

## Food returns after steering

[Checkpoint 502](docs/MOUTH-RETURNS.md#steering-with-three-grains) sets fresh Tidelands food to three grains under rules 208. Old saves keep their original stock and motor rules. In three 4× Tidelands worlds over ticks 12,000–24,000, mouth cells earned 1.20 times the gross income per chloroplast cell. The median world was at 1.28. Of 10,683 births, 3,442 had primary parents earning most of their income through mouths and 4,040 through chloroplasts. Descendants made 3,228 paid approaches under the stricter definition. [The census](docs/FOOD-STEERING.md#which-descendants-have-the-equipment) distinguishes inheritance from use. Check returns on unseen seeds and over longer windows before tuning further.

The Node suite passed 4,626 tests with 50 skipped. The separate Chrome WebGPU group passed 55 with one native backend skip. The 4× Archipelago benchmark used seed 1467904446, a tick-1,800 save, 120 warm ticks and 420 measured ticks, rendering at device pixel ratio 2 with five workers. Three runs took the same 207 animals to 219 with matching final save hashes and no physics removals. Throughput was 77.58, 84.01 and 72.63 ticks/s. The new world differs from checkpoint 499, so this is a new baseline. Measure search time and movement command preparation against a matched replay before attributing any slowdown.

## Inherited steering toward moving food

[Checkpoint 501](docs/FOOD-STEERING.md) gives mouth-bearing bodies a separate food signal. The inherited response can lead a moving grain, back away or cross its path. An animal still needs propulsion or footing. Follow a live approach with **Ecosystem → Watch pursuit**. The gold brackets mark the food, the mint arrow the mouth's command. Opening genes favor approach, so successful swimming alone cannot establish selection or learning.

The generation-eight swimmer 3489 in Tidelands seed 502223776 caught two scraps without eyes or neurons at ticks 24,143 and 24,196. Silencing the corresponding signal in separate replays prevented each catch. The first scrap paid only 0.45 against 9.70 spent on movement before contact. Check whether animals can use an estimate of remaining food when choosing between targets. For prey, test the same bearing and velocity inputs with the actual fang in reach, measuring paid bites and self-injury. Preserve independent eye responses.

## Mouths and chloroplasts in Tidelands

[Checkpoint 500](docs/MOUTH-RETURNS.md) lets the inherited fringe catch loose food. Rules 205 introduced food on land and four grains per fresh Tidelands particle. On three matched 4× seeds the ratio of mouth to chloroplast income per living cell rose from 0.23 to 0.98 in ticks 12,000–18,000. Across six seeds it was 0.88 and fell to 0.72 in the next 6,000 ticks.

## Keeping shared state on creature workers

[Checkpoint 499](docs/WORKER-SYNCHRONIZATION.md) retains mesh, water and lighting buffers, carries energy counters across consecutive accepted turns and reuses pose checks until another organism can affect the body. Late budgets fell from 4.56% to 3.84%. The 4× Archipelago replay with rendering on reached a median of 108.14 ticks/s against 109.53 for 498 in the same session. Total throughput rose 2.11% and 499 won 43 of 60 matched intervals. That leaves about 5.08 ms to remove from a typical tick to reach 240 ticks/s. Preparing movement commands still takes about a tenth of the coordinator's active CPU samples. Test moving inherited rhythms to the worker that pays for and integrates the body, including a late-turn control for memory, muscle phase and random draws.

## Worker geometry through feeding, collision preparation and stability checks

[Checkpoint 498](docs/WORKER-GEOMETRY.md) uses the worker's solved body to search for food along cells and springs, compute the center and swept bounds and check stability. The coordinator pays meals in order from live stock. On the rendered 4× Archipelago replay the median moved from 127.29 to 128.23 ticks/s, 53.4% of 240. Each build won 30 of 60 matched intervals, so the overall change is within ordinary variation. The viewer reused 92.25% of checked worker bounding boxes but only 42.92% of pair lookups when the collision search finished in time. Motion setup, ordered turns and contacts alone still took 4.32 ms a tick. Measure which growing, loaded or late bodies force the most repeat work before changing the worker partition.

## Shared spatial grids and particle storage

[Checkpoint 497](docs/RESIDENT-GRIDS.md) keeps particle rows and ordered food and tissue lists in shared memory. On the rendered 4× Archipelago replay, the median rose from 103.16 to 105.59 ticks/s, 44% of 240. Alternating 40-tick intervals favored 497 in 42 of 60 pairs with a median gain of 1.87%. Both versions produced the same save. The new `--phases` benchmark measured 0.81 ms for sight preparation, particle packing and contact indexing together. Motion setup, ordered body turns, births and contacts still took 5.32 ms against a total budget of 4.17 ms. Measure how much of each solved mesh can stay with its worker through feeding and stability checks while resolving competing claims in order.

## Worker collision detection and food searches

[Checkpoint 496](docs/WORKER-COLLISIONS.md) reuses the worker mesh for swept cell and spring contacts and shares food indexing between sight and feeding. The 4× Archipelago viewer reached a median 102.32 ticks/s against 102.53 on 495. Pooled throughput fell from 95.09 to 81.67. Alternating the two builds every 40 ticks favored 496 in 49 of 60 matched blocks, with a median gain of 3.59%. Keep both measurements. Every replay produced the same final save. The remaining gap to 240 ticks/s is larger than the entire time spent preparing frames. Profile persistent particle storage and shared spatial buckets next.

## Persistent creature workers

[Checkpoint 495](docs/WORKER-BODIES.md) assigns each eligible body to a stable worker for metabolism, muscle activation, propulsion and spring physics. On the 4× Archipelago replay with rendering enabled, the median was 97.7 ticks/s against 97.5 for 494. All 16 runs matched at tick 2,770. Large swings in elapsed time made the speed difference inconclusive. The 240 ticks/s target requires a 4.17 ms tick. Profile the coordinator's per-cell copying, validation, spatial searches and contact resolution next. Keep the late-worker, force-target and save/reload checks when moving more state.

## Persistent worker metabolism

[Checkpoint 494](docs/WORKER-METABOLISM.md) keeps membrane and recycling parameters, predicted recycled stock and tissue resistance on workers. Workers supplied 92% of cell upkeep calculations in the 4× Archipelago replay. Rendering on, 494 averaged 127.0 ticks/s and 493 averaged 127.7 in the same session. The simulation alone reached 160.3 ticks/s. All sixteen rendered trials ended with matching saves. The next experiment should assign local reserves, motor costs and spring integration to one worker per body and measure the cost of reconciling shared interactions.

## Parallel movement and sunlight in the 189-organism replay

[Checkpoint 493](docs/ARCHIPELAGO-PERFORMANCE.md) carries external forces into worker physics, solves bodies in the order the world needs them and schedules sunlight by the number of collectors. On the 4× Archipelago reconstruction, workers finished the spring solve for 80% of cell updates, up from 59%. The viewer advanced from 117 to 123 ticks/s. The simulation alone reached 152 ticks/s. The target remains 240. Keep timing the viewer and the solver separately.

## Keep private simulations from slowing down the live world

[Checkpoint 492](docs/HEADLESS-CHROME.md) ties a private Chrome instance to the life of its simulation runner on macOS and Linux. After closing abandoned test browsers, the same visible Archipelago replay went from 67 to 101 ticks/s on this machine. Check for competing work before tuning the biology. The remaining cost includes the movement and metabolism of 2,618 cells in this 189-organism save.

## Does a sighting help an animal catch prey?

[Checkpoint 491](docs/PREY-PURSUIT.md) gives each eye an independent inherited push along and across its sight line in fresh Adaptive and Genetic rhythm worlds. See **Organism → Eye responses**. The three generations in checkpoint 490 fed on extended relatives. Every identifiable direct victim shared ancestor #55, and their original paths are unknown.

In four 4× Tidelands worlds under rules 204, #263 followed another animal but lost it. #633 kept close enough to take 73.23 energy in 300 ticks. Removing only the new push from sightings of that individual eliminated that meal. Two unrelated meals by sibling #434 survived the same intervention. Of 223 unrelated feeding pairs on completed lives, 29 involved prior sight, up from 13 of 263. All eight animals covering fang costs from previously seen unrelated prey came from one world. Overall prey share fell from 0.590% to 0.430%. Check whether repeated attempts pay for the propulsion and sensory tissue too, across independent families and habitats.

## Can one animal afford multiple feeding fangs?

[Checkpoint 490](docs/FANG-ECONOMY.md) lowers feeding fang base upkeep in fresh rules 203 worlds. Each fang pays 10% of an ordinary cell's rate plus a charge for its actual extension and inherited reach. **Organism → Fang mechanics** quotes the next step. Earlier saves retain their original prices.

In four pairs of 4× Tidelands runs, 51 of 734 animals that maintained multiple feeding fangs over their lives covered all their fangs' tracked costs and self-injury from prey outside the immediate family, up from 7 of 548. In seed 1321, #289, its child #420 and grandchild #590 each did so. All three still took much more energy from light. No animal getting most of its intake from prey reproduced. The share of fang owners that ever fed outside their family barely moved. Investigate the approach to prey and repeated contact in those families, including siblings that carried fangs but never used them.

## Do feeding fangs earn their upkeep?

[Checkpoint 489](docs/FANG-RETURNS.md) measured four seeds for 18,000 ticks each under rules 201 and 202. In the new worlds, 1,310 of 2,506 fangs on completed lives never had a foreign cell within maximum reach. Of the 454 that made actual tissue contact, 434 fed. Only 74 covered tracked running costs and self-injury with live prey. Counting seeds raised that to 92. Founder #33 in seed 17 paid for four fangs. The conspicuous attacker #225 took 204 from prey while inflicting 4,106 in self-injury.

Fresh worlds let thorns intercept extended fangs and spare their own tissue and kin. A working organ can carry a shorter dry point. Dedicated spines have cheaper basal upkeep. Look under **Fangs and defense → Projected surface thorn** and watch for ivory sparks. In four paired replays, one defender lost less energy to the attacker, another lost more and two lost none in either version. Interceptions clustered in a single world. Keep tracking opportunities, paid meals and reproductive outcomes separately before adjusting attack strength.

## What do thorns return to the owner?

[Checkpoint 488](docs/THORN-RETURNS.md) measures rules 201 without changing ordinary play. In four 4× Tidelands runs, 457 of 2,254 thorns on completed lives reached another animal’s cells. Once in contact, 82% of encounters drew energy. Just four points produced enough debris eaten by their own animal to cover tracked running costs. The six-armed #253 paid 632 energy for its 18 thorn cells and none ever reached another animal’s cells. Only one of four worlds saw the share of owners increase.

Judge viability by what owners keep and pass on. Measure the cost of the entire cell as well as the extra cost of a point. In five incoming fang encounters the thorns never reduced intake. In four the attacker’s nearest cell was outside maximum reach. Test actual interception and cheaper protrusions separately. Compare self-wounds, harm to close relatives, avoided feeding, survival and offspring before making stronger hits the default. Rerun this accounting for feeding fangs too. Only 124 of 2,820 covered tracked running costs from live prey.

## When a branch forks again

[Checkpoint 487](docs/SHAFT-FORKS.md) adds recursive shaft forks in fresh rules 201 worlds. A link can divide and sprout a new organ on one or both sides. One change can repeat through radial, mirrored or segmented limbs. Earlier saves keep their rules. Use **Find an organism → Body plan → Nested forks** to look for living offshoots that have branched again.

Eight 4× Tidelands worlds produced 99 new fork mutations among 6,790 births. One nested fork appeared. In seed 42, #453 inherited a single fork, split its lateral and expressed [two working jets](docs/shaft-jets.svg). It died without offspring. In seed 17, [#253's six matching junctions](docs/shaft-lineage.svg) persisted as twelve thorns became mouths. In #573 the six side mouths took 631 of 1,547 particle energy units acquired by its inherited mouth cells. All six fed. Compare the same bodies with transfer through only those tips suppressed before drawing conclusions about their fitness. Check tissue budgets and space on surviving offshoots before raising mutation rates.

## Can an animal pull another into a bite?

[Checkpoint 486](docs/JAW-GRIPS.md) added inherited reach, reversible socket rotation and a signed local touch response on contractile links. These are the default in new rules 200 worlds. Preserve existing saves under their own rules. The field guide and Fang mechanics diagram show the linkage. No cell recognizes a jaw or chooses a victim for these movements.

In six 4× Tidelands worlds, 60 of 1,184 grips by a fang bearer coincided with later feeding on the same animal. Only five involved a switchable gripper. A physical test pulled food into reach. In seed 17, #220's adhesive foot held a swimmer that another cell bit. Disabling the foot's muscle response delayed feeding by 100 ticks, releasing the bond by only six. The strongest two-fang case was a ninth-generation animal feeding on its parent. Restoring the ancestral turn setting changed intake very little.

Next compare repeated attempts on unrelated moving prey with sibling or parent contacts. Measure the direction and magnitude of the actual grip impulse relative to each fang and losses through leaky grips. Separate capture, retention and feeding. A mutation that benefits one encounter must also help the animal leave descendants before calling it an evolved hunting advantage.

## What happens when a traveler meets prey?

[Checkpoint 485](docs/ARRIVAL-CONTACTS.md) replayed all 84 deep crossings from the island survey. Of 39 visits with a feeding fang after arrival, 23 involved a collision or grip while armed. In 20 of those visits the animal had just one fang and no foreign cell ever came within its maximum reach. All 20 were in seed 1322. [Compare a meal, a blocked strike and a miss](docs/arrival-contacts.svg).

The earlier center-based count misses a boundary encounter. #912 drew 40.5 energy from a resident before its center crossed, then the victim's coating stopped 19 strikes. Test whether gripping and feeding surfaces can evolve positions that let them work together. Track self-injury, receipts from residents and offspring, and the fate of the same branches away from this one channel. The simulation rules are unchanged.

## Do predators colonize other islands?

[Checkpoint 484](docs/ISLAND-HUNTS.md) followed 10,167 animals across three 4× Tidelands worlds for 36,000 ticks each under rules 199. Two animals took live prey before leaving a major feeding ground and reached another through deep water. Only #2675 fed on live prey at the destination and subsequently reproduced. Its victim there was its own grandchild. Sunlight supplied about 96% of its measured intake.

Five descendants still lived on the destination bank at the end. Check how often immigrants encounter resident prey, whether grips help them stay in contact, and how much of the crossing comes from drift. A successful crossing alone says little about navigation. This checkpoint changes observation tools only.

## What kills mouth-feeders offshore?

[Checkpoint 483](docs/SHELF-EXITS.md) starts new worlds on rules 199. Poor nutrient supply and a pressure mismatch used to compound the cost of running every cell on the slope. The cost now eases earlier, and drifting plankton spoils more slowly in deep water. [Compare eight departures from matched saves](docs/shelf-exits.svg). In a separate fresh run, #4 ate enough to return to shallow water. Most of its plankton intake came from grains that would have expired.

In three 4× Tidelands worlds per version, 5 of 8 departing animals without photosynthetic cells or links survived the next 1,200 ticks under each version. Check longer runs for successful crossings followed by reproduction, and for growth of dense photosynthetic colonies on the inner shelf. Seed 1322 reached 279 animals instead of 151 at tick 6,000.

## A foot can push against land

[Checkpoint 482](docs/FEET.md) adds a foot cell to new Tidelands worlds on rules 198. Use **Ecosystem → Watch feet push** to follow the amber pads. [Replay seven animals from matched saves](docs/feet.html). #161 pushed into the sea. #183, a four-cell descendant, traveled 36.0 units across dry land and 2.5 with its foot force removed.

In three 9,000-tick worlds, 155 of 780 descendants used feet. Only two moved a body span within four seconds with an unchanged set of cells on firm ground. Compare parent and offspring travel at matched ground contact, and check whether a successful trip improves feeding or reproduction.

## Steering at the edge of a shelf

[Checkpoint 481](docs/DEPTH-SENSE.md) starts new worlds on rules 197. Genetic and adaptive rhythms can respond to a change in depth over time and a difference in depth across living cells. [Replay #423 and its offspring](docs/depth-return.html) from the same saved moments with and without gradient steering. #423 returned and reproduced only with the original settings among five continuations. Its steering response can be traced to founder #172. One child collected more light with that steering disabled.

In three unassisted 18,000-tick worlds, 50 of 186 motor-bearing descendants seen deep made sustained returns and 16 reproduced afterward. Many successes clustered in one family. Select future trials before departure, include failures and test unrelated animals across different slopes. Measure changes in the frequency and reproductive success of new mutations separately from the survival of an existing response.

## Conserving energy offshore

[Checkpoint 480](docs/DEPTH-DRIVE.md) starts fresh worlds on rules 196. Depth can change the effort of jets, swimmers and contractile springs. Its sign and strength are inherited. Adaptive and neural circuits can also learn from depth. See [two recorded comparisons](docs/depth-drive.html) from 4× Tidelands seed 1323. #97 conserved energy without a brain. #126 spent more offshore, reached the shallows and collected 265 energy through photosynthetic links.

The three unassisted 18,000-tick worlds still showed no crossing between major banks after feeding on prey. Test whether an animal can steer back to shallows by sensing a change in depth, and whether the same response helps its offspring. Compare it with controls that preserve motor effort but remove the directional information. Keep the distinction between movement costs, survival, arrival and reproduction.

## How much do animals propel themselves?

[Checkpoint 479](docs/THRUST.md) starts fresh worlds on rules 195. Jets and swimmers can inherit compatible directions, a narrow or sweeping stroke and a response to recent motion. [Replay two recorded bodies](docs/thrust.html) with earlier steering, new steering and individual thrust blocked. In three additional Tidelands seeds, 75 of 305 motor-bearing founders finished at least two body diameters away after up to 600 ticks, up from 57. Mean motor cost rose 1.8%.

Getting somewhere useful remains difficult. In three 18,000-tick runs, none of the three crossings between major banks followed a prey meal. #371 drew energy from another animal before its first push. Blocking its motors shortened the span of feeding on that victim. Next, separate how often an animal finds a second victim from how much it draws from the first one. Compare the same individuals with visual steering interrupted, with recoil withheld and with both intact.

## Deep water and travel between feeding grounds

[Checkpoint 478](docs/DEEP-PASSAGE.md) starts fresh worlds on rules 194. Living tissue pays less for nutrient scarcity offshore. Depth still affects pressure tolerance and every animal still needs energy. At 82% depth, harvestable light reaches zero. Direct births, pollen release and reception, and seed germination require shallower sites. Old saves retain their rules.

On the same dark-water release, 31 of 32 animals with feeding fangs survived 1,200 ticks instead of 2. Across three unassisted Tidelands runs of 9,000 ticks each, three trips connected different major banks through deep water. None of those travelers had eaten prey before departure into the deep. Prey still supplied only 0.15% of intake over 18,000 ticks. Compare actual thrust to current drift after a meal before changing reserves again. Look for another meal and successful reproduction following a crossing.

## Resident physics for moving bodies

[Checkpoint 477](docs/RESIDENT-MESHES.md) keeps each eligible spring mesh on its worker across ticks. The worker can start with the previous pose and take new jet, swimmer, foot and muscle commands. Shared energy and dye are still settled once. Active angular muscles can spend the energy available at the pivot. Worlds remain on rules 193. Earlier decisions can change a trajectory.

Across two Chrome comparisons with display packets every other tick, fresh 8× Tidelands went from 30.24 to 32.53 ticks/s. The overnight 4× save went from 10.57 to 10.40 despite raising the fraction of physics on workers from 41% to 84%. The live viewer also ran slower on that save in both orders, with one particularly slow pair. Measure the crowded case separately. Fewer than one in a hundred body updates there actually discharged a jet or swimmer. Profile the energy budget and maintenance of contact bounds next.

## Mouths and barbs on the same segment

[Checkpoint 476](docs/MOUTH-LINKS.md) starts fresh worlds on rules 193. In Tidelands seed 1321, #213 inherited two barbed links between emitters and gained mouths on both. Blocking only one segment at tick 2,407 removed 40.26 energy from that meal. In three 4× runs through tick 4,800, 124 descendants fed through segments. Eight used strengths absent from the starting bodies and plans.

For longer runs, track how frequently repeated surfaces persist, where folding exposes them and whether their costs pay off in surviving offspring. Separate new expression from inherited founder material and repeated bites from separate particles. Check whether sustained contact makes barbs too dominant. The overnight rules 187 world already had barbs on 72% of its links.

## Parallel physics and energy collection

[Checkpoint 475](docs/PARALLEL-CREATURES.md) keeps rules 192 and existing saves. The two drift workers integrate eligible spring meshes, one also calculates sunlight competition and shade, and the WebGPU water worker handles tissue dye transport. All bodies still update each tick. In the overnight 4× Tidelands replay, workers supplied 40.6% of integrated cell steps and almost all solar payouts. In fresh 8× Tidelands they supplied about 1% of integrated cell steps. Larger animals, actuators and active contacts often still need the world thread.

Use five-tick alternating blocks to compare builds under changing machine load. The viewer showed long stalls even with a fixed population trajectory. Measure frame preparation and time in the body pass separately. Do not assume a large number of worker results implies a large throughput gain. The next physics experiment should reuse worker-owned state over multiple steps and include powered bodies. Keep corrections for a new grip, contact or cut local to the affected mesh. The restored-world benchmark now supports `--allow-divergence` and reports the final ecosystem alongside timings.

## How population changes the cost of a tick

[Checkpoint 474](docs/CROWDED-TIDELANDS.md) keeps rules 192. On a copy of the 3,903-organism Tidelands save, the simulation advanced from 9.74 to 10.47 ticks/s with a full display packet every second tick. The same test on fresh 8× Tidelands went from 35.27 to 36.41 ticks/s. All paired final saves matched. The live 8× viewer advanced faster but drew slightly fewer frames per second.

Dye movement was unusually expensive in the mature ecosystem. The solver now shares color classifications across neighboring tissue and stores active flows in reusable tables. Small bodies have cheaper self-contact and passive water updates. Continue profiling energy collection and spring integration on both young and old worlds. Use `--sequential` with the restored-world benchmark when loading two large worlds together would strain memory.

## When a fang spares a relative

[Checkpoint 473](docs/FANG-KIN.md) adds rules 192. Each feeding fang can inherit **Spare kin**. The switch covers its own tissue, parents, offspring, siblings and close matches across eight inherited surface traits. It works on dormant seeds too. Under **Fangs and defense** the finder can locate carriers or a live fang that withheld contact against an immediate relative in the last 60 ticks.

In one replay, switching only the parent's cell 17 prevented it from taking 236.54 energy from its offspring. Both copies of the offspring survived to tick 4,800. The bitten one had two living children and the protected one had one. Across three 7,200-tick world seeds the inherited treatment reduced aggregate self-injury but had fewer repeat feeders than the control with recognition disabled. Follow reproduction over more generations and measure access to prey outside the immediate family before attributing a fitness advantage to restraint.

## Steering and self-injury

[Checkpoint 472](docs/LOCAL-MOTOR-RESPONSES.md) adds rules 191. Jets, swimmers, muscles and feeding fangs in rhythm worlds can evolve different responses to particles and other creatures in view. A fang can adjust a stroke when its owner's tissue is in the way. Look under **Water impulses** or inspect a fang to see the last command these inputs changed. Old worlds retain their rules.

In three matched 4× Tidelands runs, 12 individuals fed on two or more distinct victims outside their immediate family, compared with 10 when both new inputs were muted. Four repeat feeders in each group had a child that also fed outside its immediate family. Self-injury still cost more energy than fangs collected. Track the time between first sight, alignment, penetration and withdrawal, and follow descendants in older colonies before drawing conclusions about selection for hunting.

## When a fang actually feeds

[Checkpoint 471](docs/FANG-DEPLOYMENT.md) introduces rules 190. A feeding fang can now inherit a different resting command from the body's locomotion. The old coupling could keep every fang closed in 37 of 142 carriers without eyes or active neural control in the overnight world. Of 41 newborns with fangs in a continuation, only #137667 fed on the dominant three-cell green plans in its first 1,800 ticks. It fed on two neighbors and had a child.

The three fresh paired trials found no sustained prey specialist in either version. In each, self-inflicted fang losses exceeded prey gains across the population. Follow the descendants of mixed feeders through a dense colony and out the other side. Measure whether the attacker can make a second contact, avoid its own limbs, and raise offspring that also feed. Separate changes in encounter rate from improvements in energy gained per encounter. Keep recoil, real wounds and the availability of alternative diets in the comparison.

## When a reduced body can regain a spine

[Checkpoint 470](docs/OVERNIGHT-DIVERSITY.md) introduces rules 189. In a 4× Tidelands save at generation 197, 3,013 of 3,903 animals inherited just three cells. Two or three chloroplasts were associated with higher early survival. A remnant of an older body plan could block a new axis. A regulatory mutation can now extend one or two remaining centers along an existing chain. No new tissue is supplied by this edit. Existing saves keep their rules.

In a 2,700-tick trial, 12 of 16 direct offspring that rebuilt a spine used a muscle. Most were still three cells long. The next test is whether a lineage can keep and use an extra section or pair of limbs after crowding, across changes in sunlight and plankton. Compare equal-age descendants across regions and multiple worlds. The offline census now reads Adaptive and Genetic rhythms saves and reports inherited size, chloroplast counts, spinal continuity and lost tissue by region.

## Where eyes and motors develop

[Checkpoint 469](docs/SEGMENTED-BODIES.md#where-eyes-and-motors-appear) introduces rules 188. Segmented founders draw organs from the same pool along the entire spine and limbs. The two ends can specialize independently. In 4× Tidelands seed 1321, a single change converted three pairs of chloroplasts to eyes. The next generation kept five of those six eyes. Across 64 seeds, fewer segmented founders started with eyes overall. Check whether particular arrangements persist and which end actually leads during swimming, controlling for the starting availability of each tissue.

## Spinal muscles and larger bodies

[Checkpoint 468](docs/SPINAL-MUSCLES.md) introduces rules 187. New worlds allow 48 cells, 40 spine sections and a second joint along a row of paired limbs. Under **Find an organism**, choose **Active spine muscles** and compare local rhythm, muscle effort and bending in the segmented body diagram. In 4× Tidelands seed 502223776, #402 developed a wave from front to back. Swapping one inherited timing value between #402 and its parent changed how far each could swim in a controlled tank. The next question is whether that propulsion pays for itself through feeding, habitat retention or successful reproduction across multiple lineages. Separate the effect of changing the muscles from the effect of changing water resistance on every link.

## Segmented bodies and paired limbs

[Checkpoint 467](docs/SEGMENTED-BODIES.md) adds rules 186. In new worlds, look for **Paired limbs along spine** in the body plan filters. In 4× Tidelands seed 502223776, one direct line started with eight cells, added a pair at the tail, then six pairs along the trunk. Fourteen repulsors became mouths together in generation nine. The tenth generation inherited them. The tracked branch died out by tick 19,301 while other segmented animals persisted. Test how feeding, folding, exposure and active movement affect survival across seeds. Compare the same material budget in different arrangements before changing upkeep. The former 24-cell cap limited further growth in some successful lines.

## Mutation strength and body plan continuity

Checkpoint 466 introduces rules 185. The default mutation strength drops from 80% to 75%, and Fast Channel drops from 125% to 120%. Saved settings and historical launches keep their previous values. Recombination, growth and learning are unchanged.

Run `node scripts/compare-mutation-defaults.mjs` to compare first direct offspring from matched founders in 32 pairs of 4× Tidelands worlds. The test supplies energy and favorable conditions for a single round of births and excludes pollen. Of 4,134 parents that reproduced at both settings, 1,197 offspring matched the parent's cell roles, relative positions, radii and joint endpoints at 80%, versus 1,316 at 75% (29.0% versus 31.8%). Exact matches increased in 23 seeds, fell in seven and tied in two. This measures one generation. Follow surviving branches over many generations to assess whether distinctive forms persist while new ones still emerge.

## Attracting and repelling dye

[Checkpoint 465](docs/DYE-TRANSPORT.md) introduces rules 184. Cells can evolve separate strengths and directions for six colors. Look for recent movement in **Find an organism → Dye movement**. In 4× Tidelands seed 1321, #108 drew blue to eight repeated tips. At tick 12,000 ten live cells had evolved more than one response each. In a separate cyan challenge, repulsion preserved more fang function, but a neighboring cell can receive the displaced dye. Compare offspring and dose in matched descendants across seeds before concluding the response confers a fitness advantage. Measure transport cost again in dense late worlds.

## Living connections

[Checkpoint 464](docs/LIVING-LINKS.md) introduces rules 183. A mutation can open a single gap or close a whole perimeter across the same arm sites. Preserve physical contact, visible local damage and the cost of building and maintaining these tissues. At tick 4,752 in 4× Tidelands seed 1321, #276 had a complete ring where #237 had six separate arms. By tick 24,000, 56 animals had intact rings and 36 shared one set of seven inherited sites. Only one ring remained at tick 12,000 in 8× seed 1322. Test the relative contributions of light capture, survival under attack and inherited background before adjusting costs. Track self-injury separately. Measure the overhead of connection mechanics and move more work to the existing parallel passes without changing the physical model.

## Inherited organ patterns

[Checkpoint 463](docs/ARM-PATTERNS.md) introduces rules 182. Symmetry should carry organ placement as well as geometry. Keep independent plans and let a locus leave or rejoin a repeated row. New Tidelands worlds include mirrored and two- through eight-arm plans, including forks. Watch actual descendants using Matching arm tissues and Repeated thorns. In seed 502223776 the same prong on four forks became a fang at birth. Neither of two 4× runs retained a complete matched thorn row at tick 24,000. Investigate how selection, breakage and local edits affect persistence before changing costs or mutation rates.

## Larger browser worlds and creature updates

[Checkpoint 462](docs/CREATURE-PERFORMANCE.md) adds experimental 32× Tidelands and Archipelago in Chrome. Keep 8× as the default. Prioritize throughput and viable evolution over reproducing the previous rule set. Change sensor timing explicitly and keep actual feeding, contact, energy and inheritance local to the simulation. Compare the amount of living tissue as well as ticks per second. Fewer surviving organisms can make a slower algorithm look faster. The next large opportunity is keeping more physical state resident on workers across ticks so they can own a substantial part of integration. Measure the cost of moving cells across worker boundaries, especially when a large body straddles a boundary or grips another animal. Check peak heap during sustained 32× population growth and reloads before removing the experimental label.

## Preparing the world and the live map in parallel

[Checkpoint 461](docs/TIDELANDS-PERFORMANCE.md) keeps rules 180. Idle organs avoid redundant work, drift workers sample the shore beneath each cell and WebGPU prepares live maps alongside the creature geometry. With the same number of display packets, 8× and 12× Tidelands ran 11.4% and 18.0% faster respectively. Compare simulation-only runs separately. The paired benchmark now accepts `--parallel --pack-every N` to require identical packet counts as well as matching final save bytes.

## Tidelands and starting armor

Checkpoint 460 opens fresh sessions in [8× Tidelands](docs/TIDELANDS.md). Under rules 180 the chance that a distinct starting site builds [coating](docs/COATING-GENES.md) falls from three in four to one in eight. Repeated arms still share an initial draw. Descendants retain the full thickness range. Existing worlds keep their habitat and rules. In later observations distinguish protection against drying on land from protection against bites and thorns.

## Coating on individual cells

[Checkpoint 459](docs/COATING-GENES.md) gives each node an inherited coating target. Select a cell in **Organism → Living shell** to locate it on the animal and compare its thickness with its construction cost. At tick 12,000 in Tidelands 502223776, 177 of 186 multicellular organisms had both bare and coated cells. One of #44’s bare chloroplasts acquired a 3.56% target in #206 that persisted in #224. Prey supplied a smaller share of intake in both 4× comparisons. Follow up by separating opportunities to encounter prey, which tissues meet the fang and what those bites yield.

## Feeding with a braced fang

[Checkpoint 458](docs/BITE-PRESSURE.md) lets fangs spend local energy to push through a coating and continue feeding while lodged. Three Archipelago runs saw a larger share of intake from prey. Tidelands barely changed. Of 1,890 births with enough follow-up in the two 4× Archipelagos, only four drew most of their intake from animals for a full 600-tick interval. The two that also reproduced in the measured age range both fed on a parent. Next measure the approach to a second victim outside the immediate family, including failed contacts, counterbites and the energy spent getting there.

## Life along the shore

[Checkpoint 457](docs/TIDELANDS.md) adds Tidelands as an optional habitat. A body can swim and grip dry ground at the same time. Three 4× worlds recorded 171 births on land through tick 18,000 and ten complete crossings from sea to land, with none in reverse. A selected founder crawled 10.59 units with traction and stayed put without it. Another creature was pushed ashore by its offspring. Measure return trips, successful descendants after arrival and local adaptation across the shore before drawing conclusions about separate ecosystems.

## Visible shell and fang wear

[Checkpoint 456](docs/SHELL-GEL.md) shows the surviving coating in the outer gel. In two recorded 4× Archipelago encounters a leaf blocked 27 hits before a small loss and a swimmer blocked ten within the clip before losing 21.9 energy in two hits. The inspector uses fang sharpness at impact. Rules 177 and the energy budget are unchanged. Keep the local gap visible when adding more tissue effects.

## Rocky coves and return trips

[Checkpoint 455](docs/COAST.md) introduces reef drag and circulating water in new rules 177 Archipelagos. Use **Currents → Find eddy** or **Find shelter**. Three paired 4× runs retained more plankton, but more of it expired. Replaying the same 52 Bank 2 residents with only fixed-rock drag left 67 at tick 48,000, including 47 led by eating. In a fresh 8× world with the full changes, sunlight led for 105 of 127 there. Reversing eye bearings prevented two observed returns. In one of them, inherited motion still worked with neural output silenced. Test displaced animals and failed returns across unfamiliar flows before claiming learned navigation. Measure food delivered past a stationary filter and mixing between banks, especially given the offshore slowdown. Preserve the existing solar budget.

## Deep water and sunlight sharing

[Checkpoint 454](docs/DEPTH-AND-SUNLIGHT.md) measures income and upkeep along the shelf, slope and deep ocean. In three Archipelago replays, deep-water basic costs were 2.6–5.6 times the combined intake from light, eating and prey. The Organism panel now separates competition among the body's leaves, competition from neighbors and cast shadows. Rules 176 already reward spreading leaves. Test the effect of sampling position on that advantage before changing the solar budget.

## Why Bank 2 emptied

[Checkpoint 453](docs/BANK-2.md) follows the particle feeders across the edge of Bank 2. Eastward flow, fewer meals after departure and insufficient local replacement explain the observed decline. A one-step perturbation changed whether the bank emptied entirely. On the three persistent banks, 77 of 97 light-led survivors still had mouths. Compare actual intake and crossings alongside lifetime labels before changing the energy budget. The next comparison should measure retention in sheltered and exposed habitats across seeds. The replay tools leave rules 176 unchanged.

## Regional climate and recolonization

[Checkpoint 452](docs/REGIONAL-CLIMATE.md) staggers the sunlight and plankton cycles across continuous water. Rules 176 keep local sunlight competition. Track returns to named regions and large habitat banks independently. Two recorded returns to one bank began with a migrant and a visiting seed. The first parent to reproduce can be different from the first arrival. On [one 8× seed](docs/regional-climate.svg), three banks kept breeding through 72,000 ticks with different inherited forms but similar dependence on light. The bank with the strongest reliance on food disappeared by 44,500. A 4× world concentrated on one bank by 90,000. Compare more seeds and measure dietary turnover, repeated offspring and movement between banks before drawing conclusions about enduring diversity.

## Finite light and resource epochs

[Checkpoint 451](docs/RESOURCE-EPOCHS.md) puts a local limit on the solar energy nearby leaves can collect and alternates 12,000-tick shortages of sunlight and incoming plankton. A copy of a rules 174 save can start the new climate at its own clock. Loading normally preserves the old rules. In one matched 4× run the solar low had 75 living versus 154 with steady light. Most of the difference came from fewer births. A [183,000-tick run](docs/resource-epochs.svg) ended with 283 organisms, 252 in a single region. Track the risk to large bodies alongside bloom size, geographic spread and recovery. A rise in population during a food shortage can be entirely consistent with a light-supported community.

## Faster updates after contact and injury

[Checkpoint 450](docs/CONTACT-PERFORMANCE.md) preserves the sparse save format while keeping nectar, lodged fangs and regeneration on stable cell and body layouts. One rules 174 Archipelago had 81 different body layouts on restore and now has one. In paired Chrome WebGPU tests with three workers, the 12× world at tick 18,000 delivered 21.6–23.9% more ticks per second. Three newly seeded 8× runs gained 5.3–15.0%. All final checkpoint hashes matched. These measurements exclude drawing. With the full viewer and sidebar at 4× speed, the same save ran at 5.17 and 5.33 ticks/s, up from 4.16 and 4.27. Long gaps between frames remain. For future optimizations, compare both fresh and established worlds. A fresh seed found a second-injury save ordering difference that the late runs missed. Keep that regression test.

## Grazing and a sticky shield

[Checkpoint 449](docs/NECTAR.md) lets real mouths take the solar surplus that clings to individual leaves. Weapons get clogged by the same finite deposit. Rules 174 keep the amount in saves, recordings and the ordinary feeding signal. First meals and the reserve trail combine nonseed mouth foods. Lifetime intake and the last mouthful distinguish nectar, and particle-only experiments exclude it. The first three 12× Archipelagos had 69 grazers between them through tick 4,200. Count distinct partners and deduplicate repeat visits before inferring how common a relationship is. In a paired 4× replay one attacker did 33% less damage when sugar stuck to its thorn. Two grazing pairs kept the same number of children with or without uptake by that partner.

On parallel CPU water in early 8× Archipelagos, the mean of three per-seed tick times was 63.25 ms in the pre-fracture checkout, 67.97 ms in this build with rules 168, and 68.25 ms with rules 174. Seeds 1339, 1351, 1321, adaptive, 60 warmup and 180 measured steps per seed, rotating execution order. The last two shared engine modules. The new run was about 8% slower than the earlier checkout in that test. Separate VM and code layout effects from mechanics before attributing the slowdown. A tick-1,800 grazing checkpoint including 65 living nectar consumers reproduced through 24 further ticks with parallel and serial CPU water. Measure late populations separately.

## When cyan helps and when it backfires

[Checkpoint 448](docs/FRACTURES.md#when-a-gland-coats-a-weapon) adds direct wetting under rules 173. The same chemistry that protects against dissolved dye affects contact. Matched natural replays on two seeds gave opposite results. In a 1,250-tick survey of seed 49, 928 of 950 film deposits were self-strikes, many very small on one animal. Report foreign encounters separately and distinguish episodes from repeated contacts. Under rules 172 an attacker also lost its own fang in seed 1338, a Tidal Basin 4× run. #623 caught #177 at 498, broke supports at 526 and 540, and bought back its fang at 553. Allowing that one grip to slide free preserved both supports through tick 563.

## A barbed fang takes a branch

[Checkpoint 447](docs/FRACTURES.md#what-if-the-fang-slides-free) adds an undercut to feeding teeth under rules 172. A replay starting with the same tooth in the same wound shows #194 losing two thorns only when the head catches. A second case costs #25 its only jet. In both cases the ordinary release kept the limb in the paired replay. The tooth itself risks breaking off. No clock holds it in place.

In CPU Tidal Basin 4×, adaptive rhythms, seed 1321 through tick 440, occupied fang ticks went from 42 to 118 and longest engagement from seven to 23. For seed 1338 through tick 550, counts went from 50 to 144 and seven to 28. Six catches in each new run lasted at least ten ticks, versus none before. These are separate trajectories. Only the matched replays isolate a single encounter.

## A leaking gland and a lost mouth

[Checkpoint 446](docs/FRACTURES.md#a-violet-gland-ruptures) puts finite dye reservoirs in living emitters under rules 171. In 4× Basin, seed 1351, a single contact led to a puncture, a lodged tooth, a clasp and a lost mouth. The violet dye made very little difference to that encounter when isolated by replay. The cyan-blue spill at tick 976 affected six weapons on both sides. Try direct wetting with a matched water deposit and the same wound in both arms.

Twelvefold Archipelago at seed 1351 on hardware WebGPU reached 3,600 ticks with ten spills including four self-strikes, 73 entries, 47 loaded pull steps, 27 broken supports, 34 detached cells, seven buds and zero physics removals. The run finished with 395 living after 359 births and 1,548 deaths. Controller, habitat and rules matter. Browser and Node paths can diverge after a long run. Use CPU Node for the exact examples in the notes.

## A trapped tooth

[Checkpoint 445](docs/FRACTURES.md#a-fang-can-get-stuck) adds embedded feeding fangs and recognizable scraps from lost limbs under rules 170. In the seed 1321 paired run, preventing lodging let #112 take 6.26 more energy through tick 31. Saving on the penetrating strike and restoring preserved the subsequent full state through 350. Playback shows a fold of the wounded surface only while caught.

In 3,600 ticks of 12× Archipelago, seed 1351, hardware WebGPU, adaptive rhythms, 83 fangs lodged and 62 subsequent checks applied a pulling impulse. That is a count of impulses. One engagement can contribute several. Sixteen animals lost 31 cells, five began repairs and five remained alive. There were 380 births, 1,547 deaths, 417 survivors and zero recorded physics removals. In two short 4× Basin runs, none of 31 engagements persisted for more than eight subsequent checks. Test whether physical overhang and lateral resistance can make longer struggles possible. Avoid a mandatory duration or extra food for holding on.

## When the arm tears away

[Checkpoint 444](docs/FRACTURES.md) adds structural wounds, weakened circulation and pulling strength, tensile failure, edible branch fragments and sequential paid regrowth. New worlds use rules 169. Existing worlds keep the mechanics they started with. In seed 1338 a jet and an eye grew back in the same slots. We saved during the puncture, restored using a worker and checked the complete continuation. The 420-tick CPU and parallel water runs produced identical saves.

In a separate 12× Archipelago, seed 1351, adaptive rhythms, hardware WebGPU, 40 supports broke in 3,600 steps. Eighteen animals lost a total of 38 cells. Seven animals began replacing tissue, buying eleven buds. One strut was rebuilt. Seven of the eighteen animals were still alive at 3,600. The population fell from 1,584 to 439, with 398 births and zero recorded physics removals. Those counts do not establish an advantage for any shape. Check whether redundancy protects functioning tissue long enough to affect offspring, and whether detaching viable fragments could sustain independent animals without duplicating resources or learned state.

A three-way 8× CPU timing check used seed 1339, adaptive rhythms and a water helper. We rotated the order through all six permutations, warmed up for 60 ticks, and measured 300 ticks. The previous build averaged 64.53 ms per tick, this build with old rules averaged 65.29 and the new rules averaged 65.85. The corresponding 95th percentiles were 86.24, 88.04 and 86.34 ms. Other workloads overlapped. Treat this as a cost check during early settlement, with different trajectories once injuries start.

The application and lab runs passed 3,593 and 327 tests, with 37 skipped in the application run. The separate Chrome hardware run passed 43, with eight skipped. After the last changes to immature and repeated injuries the focused fracture, severing, rebuilding and display suites passed 21. Continue with physical tooth retention, recognizable scraps and chemical release on puncture. Keep the action visible without selecting either participant.

## When a nearby seed settles the search

Checkpoint 442 lets a food eye check the seed index before repeating a local particle search over its full radius. If the small search found no visible particle, a visible seed strictly inside that radius beats every remaining particle. A miss, a boundary tie or an obstruction still allows the original search. The periodic seam path and third-party callbacks keep their original scans. A rejected ray must leave optical output unchanged. The seed bins use positions after advection.

We measured complete 24× Archipelagos using WebGPU, adaptive rhythms and three helpers. Each comparison used 48 warmup ticks then alternating eight-tick blocks, repeated with the launch order reversed. Times are means in milliseconds per tick for the ordinary and changed versions. Other studies were running on the machine.

| Seed and start | Measured ticks per comparison | Ordinary first | Changed first | Reduction across orders |
| --- | ---: | ---: | ---: | ---: |
| 1341 at 21,000 | 224 | 451.10 → 442.32 | 424.37 → 421.33 | 1.35% |
| 1341 at 27,000 | 224 | 458.89 → 450.32 | 466.51 → 461.52 | 1.46% |
| 1342 at 6,000 | 160 | 105.11 → 104.37 | 105.31 → 105.51 | 0.25% |

The older worlds showed small savings in both orders. Treat the sparse result as inconclusive. The final saves matched in all six comparisons (804,833,597, 894,787,633 and 355,637,609 uncompressed bytes respectively). The 24-frame film of #41507 losing its tip also matched byte for byte. The main suite passed 3,899 with 32 skipped and the WebGPU suite passed 46 with five skipped.

Use `node scripts/bench-restored-worlds.mjs SAVE BEFORE AFTER --warmup 48 --ticks 224 --block 8 --parallel`, then exchange BEFORE and AFTER. The focused tests in `seedHint.test.mjs` include particle priority, thresholds, borrowed rock buffers, historical rules and the observed particle identity.

## When an attachment disappears

[Checkpoint 441](docs/BODY-SPLIT.md#when-a-branch-takes-a-grip-with-it) identifies the exact cells attached just before a body split. **See split** flags lost grips and the diagram keeps the old cell numbers, partner tissue, duration and energy in both directions. In 24× Archipelago 1341, an emitter expired at 25,795. Its still viable repulsor went with it, ending 1,946 ticks of contact with #28330. Live and recorded panels matched pixel for pixel. We checked the 24-frame film against a separate replay, sought across the loss six times, checked phone width and verified the main and hardware suites (3,891 and 46 passed, 32 and five skipped). No rule or save change.

[The nine descendants of #37689](docs/WASH-AND-FLOW.md#did-the-cleaners-descendants-use-it) never washed through 27,000. Seven gripped using working cleaning cells. In 27 attachments, all 7,439 opening surface readings were clear. Elsewhere in the same regions and 600-tick windows, 91,740 of 731,658 comparable readings found material. Both 3,000-tick replays matched the original saves at 24,000 and 27,000. Local encounters matter. Retain them in follow-up comparisons.

The 24× world reached 30,000 with 9,854 organisms in 84 regions. A second 24× run, 1342, includes the first 600 ticks of transfer records. Next compare the aftermath of real births with exchange briefly interrupted and count repeated opportunities separately from distinct parents. Benchmark the seed sight shortcut in both orders before shipping it.

## How much came off?

[Checkpoint 440](docs/WASH-AND-FLOW.md#did-cleaning-pay-for-itself) scales cyan rims and spray by the last stroke’s drop in surface load. The same two chloroplasts that appeared to wash equally at 23,720 now show four flecks and one fine fleck. The white chevrons sit beside the energy arrow. In a separate 24× comparison #37689 spent 1.406 washing #32784. That chloroplast earned 0.611 extra light in 30 ticks, while the cleaner ended 0.961 lower. Every cell position agreed in three 87-step replays. All 88 samples in each of two movies matched the recorded exchanges. In [another trial](docs/GRIP-TRIOS.md#did-47618-help-its-supplier) movement and food quickly complicated the comparison.

The live, recorded, reduced motion and phone checks passed. Main suite 3,888 passed with 32 skipped, hardware 46 with five skipped. No change to rule 168. The 24× run reached 9,788 organisms at 29,400. A profile from 27,000 put 12.74% of active main-thread samples in vision including callees. Test whether a nearby visible seed can settle an otherwise inconclusive search without scanning farther particles. Compare every field and the full continuation, preserving ties and seam behavior. Continue measuring the washing opportunities of #37689’s descendants and check how often pore direction reverses around reproduction.

## Tracking three animals through a birth

[Checkpoint 439](docs/GRIP-TRIOS.md#following-the-same-three) adds **Watch all three**. ID colors stay fixed as arrows reverse, a triangle becomes a chain or the viewer switches the inspected member. In a 24× world both grips on #30935 reversed during the birth of #36605. The parent’s two full cells fell to about 55% of their shares. The first began sending again eleven ticks later. In four separate replays around #47618, its direct supply from #45207 allowed it to move and wash. It died without either activity when only that route was closed.

All 537 transfers over 179 replayed steps and the arrow directions in 44 consecutive video frames matched the ledger. Chrome kept labels and zoom through switching and tracked a two-link chain on reverse seek. Also checked live on a 390 px screen. In 300 updates per mode on three recorded populations, camera and arrow commands took a median 0.045 ms for the trio and 0.055 ms for a pair. This excludes compositing and simulation. Main suite 3,885 passed, 32 skipped. Hardware 46 passed, five skipped. Rules remain 168.

Next show the scale of each actual wash. Check whether removing dye improves the supplier's light income enough to cover changes in what it sends. Continue direct observations at every cleaning-capable contact in #37689's family over 21,000 to 27,000 and measure the cost of sight in the newest 24× world.

## Seeing when a grip affects reproduction

[Checkpoint 438](docs/GRIP-SUPPLY.md#when-sharing-costs-a-chance-to-make-a-seed) shows **Receiving pollen** in live and newly recorded organism details. It uses the solver's clock, reserve minimum and separate seed price. Older observations omit the reading. At 14,740 in 24× Archipelago 1341, #23246 missed a pollen encounter after supplying #25181. Without that exchange it made a seed but #25181 died. The supplier had three offspring admitted in each branch by 18,000. The lift in survival for the recipient and the missed grain for the supplier answer different questions.

The ordinary 3,275-tick replay matched the original endpoint. Three samples per treatment agreed with separate observations, including after rewinding. Live desktop and narrow views agreed with the ordinary recording. Comparing 128 measured parallel GPU steps with 437 gave 360.35 and 356.14 ms per tick, p95 393.22 and 402.51, with the same 669,255,250 bytes by digest. Other jobs ran concurrently. No speed claim. The main suite passed 3,875 with 32 skipped. Hardware passed 46 with five skipped. After fixing an age mismatch in a growth preview, all 37 focused checks and the full main suite passed. Rules remain 168.

Keep the same three animals in view as the transfers change direction. Check what #47618 actually did with its supply and whether its washes improved #45207's ability to collect light. Track inherited cleaning sites across #37689's descendants, including whether they touched dirty cells.

## Following a transfer between suppliers

[Checkpoint 437](docs/GRIP-TRIOS.md) adds **Receiving from two linked suppliers now**, a **Between partners** diagram and direct camera tracking of the supplier pair. Wash arrows show the actual drop in surface load. Tiny strokes have a separate label and exact hover reading. Of observations of recipients with multiple suppliers, 7.86% in 24× 1341 and 5.04% and 9.70% in 12× 1338 and 1339 included a transfer between suppliers. The longest continuous trio in 1341 switched recipients ten times. Follow those three IDs through a change of direction.

The live and recorded panels agreed at ticks 23,705 and 23,720. The supplier connection disappeared at 23,876 and returned on reverse seek. The 8-sample capture and ordinary experimental fork both matched all 864,608,911 endpoint bytes by digest. The finder took a median 3.12 ms in 360 Node calls over three recorded populations of 9,509–9,586. The ordinary receiving filter took 3.05 ms. The main suite passed 3,868 tests with 32 skipped and hardware 46 with five skipped. All 38 focused checks passed after refining trace labels. Rules remain 168.

At 27,000 the 24× run had 9,738 living in 85 regions, median size ten and generation 24. Both suppliers were alive. #47618 had died without an admitted offspring. Finish the four pore comparisons from 23,623. A separate 14,725 comparison found that the energy crossing a swimmer saved #25181 while putting its supplier below a pollen threshold. Make that reproductive constraint observable.

## Smaller independent inspector groups

[Checkpoint 436](docs/REVIEW-TRAILS.md#inspecting-one-animal) brought the same seven-frame 24× recording to 501,032,982 bytes from the original 649,040,637. Every one of 57,501 inspections matched, including after reverse seeks. Lookup still reads one group from one frame. A current viewer is needed for new files. The network-disabled standalone app displayed the new recording, as well as the five embedded Field guide examples. The main suite passed 3,862 with 32 skipped, hardware 46 with five skipped. No rule change.

At 23,705–23,875 the archived transfers show two suppliers to #47618 exchanging energy on all 171 ticks. Make that third connection visible and check its endpoints against actual held cells when flow stops. Track how often the same arrangement appears in other regions and worlds. Continue the matched 14,725 and 23,623 experiments separately.

## Reversible maps and a working offline viewer

[Checkpoint 435](docs/REVIEW-TRAILS.md#smaller-water-and-region-maps) reduced seven independent 24× observations from 649.0 to 578.3 MB. Every displayed plane and all 57,501 inspectors matched. The median frame read took an extra 25 ms. The new viewer reads earlier maps. Older viewers cannot read the new maps. The offline build now embeds all five external Field guide examples outside the worker script. Previously, a missing URL base stopped startup before any world could open. With networking disabled, Chrome opened the 24× recording, sought in both directions and showed all five examples. The map build passed 3,860 tests with 32 skipped and 46 hardware tests with five skipped. After the offline fix, 47 focused checks passed with four skipped.

Rules remain 168. Private experiments moving opening chemistry to each animal's turn saved only 1–2% in one noisy 24× comparison at 18,000. Leave the simulation schedule unchanged pending stronger evidence. Keep individual recording frames independent while testing better compression of inspector groups. At 23,705–23,875, #47618's two suppliers also exchanged energy with each other. Check the three links in a replay from 23,623 and measure how closing each of #45207's routes affects the others. The 14,725 comparison is still running.

## A continuous wash and two more parents

[Checkpoint 434](docs/GRIP-SUPPLY.md#the-next-3000-ticks) keeps an uninterrupted wash moving in close views, with the dye actually removed on the current stroke. The new film matched all 96 observations at different magnification. All 78 focused tests passed. Rules remain 168. At 24,000 the 24× world had 9,630 animals in 88 regions, median size ten, generation 22. Four of the ten recipients selected at 21,000 survived and two produced five offspring. Follow #37689's three children and check whether #47618, with most of its supply from neighbors, persists. Verify the 14,725 fork and reduce the cost of a 649 MB seven-frame recording.

## What did the patch actually wash?

[Checkpoint 433](docs/GRIP-SUPPLY.md#when-the-patch-sits-idle) shows the cleaner's opening activity, the other cell's surface before and after the stroke and why a patch was idle. In 24× Archipelago 1341, #30802 removed every new trace of dye on #24486 for 65 filmed ticks. With closed pores it was inactive for all 65 and completely empty on ten. The earlier 30 attached ticks had a clean target in both runs. A bite now reports its own result even when energy passes through a pore at the same time.

Live and recorded readings agreed at four ticks and after seeking back through the seven-sample 24× recording. Its endpoint matched the benchmark’s full 743,107,959 bytes by digest. From 18,000 the three-worker comparison used 32 warmup ticks then eight 16-tick blocks in alternating order. Mean times were 358.87 ms before and 359.29 after. The 95th percentiles were 390.93 and 388.26. No drift batches missed. Other runs were active. The main suite passed 3,854 tests with 32 skipped, hardware 46 with five skipped and the final label checks 65. Rules remain 168. Continue the visual motion during sustained washes and verify the #25181 fork.

## Follow recipients after they leave the finder

[Checkpoint 432](docs/GRIP-SUPPLY.md#what-happened-to-recipients-over-the-next-3000-ticks) follows both parental roles in twelve 3,000-tick intervals across three Archipelagos. Only one of 29 selected animals survived to the next save. That animal, #25181, reproduced after shifting to light and predation. It had received 116.12 through its swimmer from #23246 by tick 15,000. Replay from 14,725 before their first grip. Among 17 similarly depleted direct births that had also received energy, none survived longer than the interval after #30802's selection. Low reserves matter when comparing outcomes. All 34 targeted checks passed. Rules remain 168.

## Does the cleaner live on transfers?

[Checkpoint 431](docs/GRIP-SUPPLY.md) adds **Net from grips exceeds light and meals** and shows the starting reserve alongside both lifetime sources. In the 24× browser, eight animals matched at 18,000. Only #30802 had washed a supplier during an encounter in which it received energy. Its chloroplast received energy 30 ticks before its first wash on reattachment. Closing the pores shortened its life by 195 ticks. Disabling washing prolonged it by 177. Neither member had a child during that interval. The [longer parent and child trial](docs/ONE-SEED.md#what-survived-to-tick-9000) found a flow reversal as the child funded a seed.

Both ordinary endpoints matched their independent saves. Both films matched all 96 sampled ticks including directional energy totals. Tracked bodies have stable outlines in crowds. The main suite passed 3,837 tests with 32 skipped, the hardware suite 46 with five skipped. Rules remain 168. A private address cache preserved the 24× save but averaged 264.00 versus 262.72 ms per tick in a single ordered comparison. Leave it out. Follow the full recipient cohorts across admissions and show the difference between an inactive patch and a clean target.

## Find eaters that took energy from one seed

[Checkpoint 430](docs/ONE-SEED.md#find-a-meal-in-your-own-world) adds **Ecosystem → Seeds eaten by 2+ organisms**. In a 24× Chrome replay, #6965 took 350.2 and #9124 took 116.8. The browser also found a different pair eating a partially depleted seed. Both cards agreed on desktop and mobile. Keyboard stepping now preserves focus while refreshing the portions. Rules remain 168. The main suite passed 3,832 tests with 32 skipped. The separate hardware suite passed 46 with five skipped.

At tick 18,000 eight living organisms in Archipelago 1341 had received more through grips, after subtracting exports, than they gathered from light, food and prey combined. Only four had lived for at least 600 ticks. Trace the actual suppliers and follow reproduction before drawing conclusions. A private food-eye worker preserved the measured saves but saved less than one percent in 24×. Keep the current search and measure repeated lookup costs separately.

## A cleaner and its parent divide a seed

[Checkpoint 429](docs/ONE-SEED.md) follows the actual seed and both mouths. Washing shifted 30.9451 energy of the meal to the parent. Its emitter appeared at tick 6,344 in the original encounter and was still absent at 6,513 without washing. Closing both energy connections also produced the emitter with a smaller meal. Test through 9,000 and give the viewer a way to find multiple animals feeding on the same seed.

## Do offspring take on the same roles?

[Checkpoint 428](docs/FAMILY-TRANSFERS.md) matches children by primary ancestry, admission region, time and mode of reproduction. Of 22 children of cleaners in comparable groups with two exchange partners in 1341, two cleaned while receiving from one neighbor and supplying another. The comparison gave 2.69 expected. Only four exposed children remained after matching inherited size and actual overlap of transfers. [The 1,239-tick pair replay](docs/SEVERAL-PARTNERS.md#through-tick-12000) found an additional admission only after blocking the entire attachment. Track individual particle consumption when a washed mouth competes with the cleaner.

## Step through a birth and two transfers

[Checkpoint 427](docs/BIRTH-FLOW.md#step-through-the-birth) adds **Who feeds whom after a birth?** to the Field guide. It shows 72 ticks and a separate comparison of the timing of the birth payment. #9124's two grips carried 144 transfers and no washes in this interval. Measure the earlier washing and the movement of #9037's swimmer with each connection independently closed. Test whether these roles recur among descendants with similar opportunities to meet.

## Energy changes direction when a parent reproduces

[Checkpoint 426](docs/BIRTH-FLOW.md) follows #6965 supplying #9124 while #9124 fed a third swimmer. The birth of #10673 reversed the first transfer. Delaying just the grant within that tick preserved its previous direction. In a further 3,000 ticks of the same 24× world, 44 of 53 comparable transfers reversed at a direct birth. Check whether the third animal's movement depends on either link and make this visible in the Field guide.

## One organism and three neighbors

[Checkpoint 425](docs/SEVERAL-PARTNERS.md) shows simultaneous transfers and cleaning in Living grips. Click a partner to follow that pair. Closing two outgoing connections on #15724 saved 0.081 of 17.510 energy over 84 ticks. The rest increased the amount of light lost at capacity. Test a less saturated chain through #9124 to #9037's swimmer, including the change of direction when #6965 reproduces.

## Reuse contact measurements

[Checkpoint 424](docs/CONTACT-SWEEPS.md) reuses integrated points with verified identity while finding disk and spring contacts. Eight matched comparisons across 12×, 16× and 24× worlds reduced mean tick time by 0.56–2.33% and matched the full final saves. Tail latency increased in one comparison. Profile the growing 24× world again. Test whether closing one of #15724's outgoing routes affects another recipient or changes light lost at capacity.

## Three generations of cleaning

[Checkpoint 423](docs/REPEATED-GRIPS.md) follows pairs whose birth parents met, excluding overlapping ancestry through either parent. The three-generation sequence in 1339 included a cleaner injuring its partner. Changing another pair's washing altered later reproductive outcomes. In 1341, 14 of 35 shared children admitted after a first grip in the observation windows had already been conceived. Follow #15724's two simultaneous energy transfers independently and account for its already fertilized seed with #15649.

## Find a living interaction across the whole world

[Checkpoint 422](docs/GRIP-COHORTS.md#find-a-wash-in-a-large-world) adds **Abundance → Living grips**. Pick a current energy donor or cleaner and follow its actual contact. At tick 12,000 in 24× Archipelago 1341, 2,071 of 6,318 organisms gripped a partner, 437 sent energy and 52 cleaned. The nearest wash cleared a fang. Compare the consequences for both parties. In particular, separate pre-existing seeds from later conceptions when counting shared offspring.

## A cleaner's thorn and its partner's eye

[Checkpoint 421](docs/PULL-AND-STING.md) adds **Did the pull lead to an injury?** to the Field guide. An emitter cleaned another animal's chloroplast. The animals released, then the cleaner's thorn hit its partner's eye. Omitting the partner's pulls after the fork prevented the wound. Skipping only the first pull led to 17 hits. Changing a distant force reproduced the first 450 ticks. Test the consequences for both sides across repeated family encounters, including offspring that reproduce.

## Can a fang reach its own eye?

[Checkpoint 420](docs/FANG-ANGLE.md#read-the-current-pose) puts a measured diagram of the fang and its immediate supports in the inspector. Three children shared an angle, yet by tick 21,000 one had a 0.08 gap, one had a 0.98 gap and one overlapped its eye by 0.32. The panel separates where a tooth can reach now from where it did damage earlier. Check both attachment changes and growth before attributing a wound to the angle alone.

## How often does a parent wash its offspring?

[Checkpoint 419](docs/GRIP-COHORTS.md) compares first grips in two mature 12× worlds and a growing 24× Archipelago. The frequency of washing offspring against similar local encounters varied in both directions. Repeated washes by related creatures remain compatible with shared anatomy and proximity. Follow both sides of recurring contacts, including any injury or unpaid cost. Use the per-block event digests for new continuations.

## Faster updates for depleted cells and buds

[Checkpoint 418](docs/CELL-POWER-LAYOUT.md) reserves two commonly added fields when a cell forms. Mean time per tick fell 2.98–5.28% in six paired 12× and 16× comparisons. Both launch orders reproduced identical final saves. Measure memory and startup on much larger worlds before extending the layout to rarer fields.

## What can a partner's energy power?

[Checkpoint 417](docs/WASH-AND-FLOW.md#a-childs-chloroplast-supplies-a-parents-jet) follows energy into a jet or swimmer and shows that cell's next push in the live inspector and recordings. In 170 ticks before the first wash a jet supplied by its owner's child delivered 5.17 times the total impulse it delivered with that pair's pores closed. The grip, water and motion all remained free to change. [Two other pairs](docs/WASH-RECOVERY.md#what-happened-to-the-four-animals) showed little lasting benefit from washing. Look for repeated effects across independent lines and compare similar opportunities to attach.

## Which sighting made the difference?

[Checkpoint 416](docs/FOOD-EYES.md#did-it-chase-that-meal) adds **Did it chase that meal?** to the Field guide. Compare two feeding passes side by side. The animal caught the grain with all 16 sightings of it hidden or reversed. Removing earlier sightings of other food diverted the grain before it reached the eye. Compare freely moving animals and examine the influence of each jet on the food's path before generalizing.

## Following a family through a long run

[Checkpoint 415](docs/GRIP-HISTORY.md#following-families-across-checkpoints) continues a complete research history across saves. Keep the history receipt with each save and the original log. Separate a new birth from an earlier fertilization. Match the opportunity to meet before comparing parental and other grips. At tick 24,000 in 12× world 1339, two continuations agreed byte for byte on all five new transfer records and the entire saved world.

## Inspect four recorded versions of the same fang

[Checkpoint 414](docs/FANG-ANGLE.md#compare-the-angles-in-the-field-guide) adds **Field guide → Turn a fang away from its own eye**. Scrub both recordings together and compare the eye's power at the same tick. Use an observed loss to mark injury. The tip can touch the eye for many ticks without taking energy. The four-world comparison covers one selected animal. Check longer follow-up and descendants separately.

## When an eye holds up the fang that keeps hitting it

[Checkpoint 413](docs/FANG-ANGLE.md) adds **Find an organism → Fangs and defense → Recent self-injury**. Follow the red ring with three rays. Inspect the last weapon, the injured cell and the withdrawal. In 375 ticks, #5035's fang drew energy from an eye 205 times. Turning that fang by either sign of 0.4 radians cut this to seven. The eye was also one of its supports. Measure deployment, reserve recovery, seed income, scavenging and descendants before drawing conclusions about which arrangement works best.

## Surplus energy travels through the same joints faster

[Checkpoint 412](docs/RESERVE-OVERFLOW.md) reuses the connections between living cells while several of them overflow in one settlement. Mean time per tick fell 1.25–2.19% in six paired 12× and 16× runs. All ending worlds matched byte for byte. Measure the cost of rebuilding connectivity again if growing, shedding and detached limbs change how often producers overflow.

## Can cleaning keep up with the water?

[Checkpoint 411](docs/WASH-RECOVERY.md) adds **Find an organism → Living grips → Washing a cell blocked by dye**. In the two 12× worlds at tick 18,000, 205 cells were blocked by dye and only two were being washed. One jet stayed disabled despite hundreds of payments. Two washes of a chloroplast helped it resume collecting light eight ticks earlier, long after the grip ended. Compare the timing of actual work with and without removal. Keep the wash cost separate from the cleaner's final energy, especially when it would otherwise be throwing away surplus light.

## Food sightings across four generations

[Checkpoint 410](docs/FOOD-EYES.md) reduces full tick time by 1.4–3.3% across six paired 12× and 16× trials. Every ending world matched, as did the four relatives' 3,750 eye samples, their motor observations and particle contacts. In eight further replays, reversing the food bearing changed commands and barely changed intake. Three animals began with living grips. The fourth produced a child only when its food signal was muted. None had living neurons. Compare free and attached animals across independent feeding patches before attributing meals to steering or learning.

## A fang paid to keep a chloroplast working

[Checkpoint 409](docs/FANG-EXCHANGE.md) adds **Living grips → Energy this tick**. Find cells that wash and send or receive energy on the same contact. The rings show local reserves after each wash and before transfer. In six matched replays of one contact, washing helped the chloroplast collect light. The much larger energy transfer kept it attached. The fang inherited a restriction on that transfer long before this branch had open pores there.

Both animals survived the observation window with no new offspring. Follow larger samples through reproduction before drawing conclusions about fitness. Keep the whole world active and check exact replay when improving eye searches in dense clusters.

## A cleaning eye and a chloroplast exchanged energy

[Checkpoint 408](docs/GRIP-EXCHANGE.md) adds **Field guide → Watch energy change direction in a grip**. At seed formation, the receiving cell became the sender. Washing brought the second reversal forward by 14 ticks. Both animals finished the grip with extra energy compared with gripping alone, yet the eye's owner kept more without washing. One example cannot establish a lineage benefit.

Two independent 12× worlds yielded 23 first observed grips with two-way washing. Matching time, region, recorded kin and tissue roles gave an expectation of 21.47. Only a few groups had enough variation to compare. Track the local reserves, wash cost and actual transfer at the same physical link. Investigate whether inherited pore and wash responses can limit losses, including cases where the cleaner pays and exports energy. Keep observing full worlds without adding reciprocity rewards.

## Two swimmers can inherit opposite reactions to contact

[Checkpoint 407](docs/TOUCH-RESPONSE.md) introduces a local touch bias at each body site in new rules 168 worlds. Use **Find an organism → Opposite touch responses** and inspect individual swimmers or jets in **Water impulses**. The dated reading compares the command with the same decision using a shared response or omitting that term. Old worlds keep their controller rules.

One missed stroke changed who #4418 gripped in a full-world replay. One split persisted through five sampled generations, though its weaker term nearly vanished. Two independent 12× worlds gave different reproductive outcomes. For the next study, separate the dye that allows cells to attach from the dye they wash away. Compare energy transfer, feeding and subsequent offspring with each interaction disabled independently.

## A jet slowed a drifting child

[Checkpoint 406](docs/JET-STROKE.md) follows the child after its parent’s thorn hit its jet. Choose **Jet fires** and **Jet paths** in the thorn replay. Contact silenced the first two ticks in the original before eight weakened strokes. With its jet the child moved 0.618 units over ten ticks. It moved 0.767 with the outlet blocked and 0.436 with motor capacity restored. These are measured displacements from three complete replays of the same wound. Rules stay at 167. Investigate whether different organs can inherit opposite reactions to local contact without prescribing any behavior.

## A grip delayed a puncture

[Checkpoint 405](docs/GRIP-THORN.md) adds live thorn feedback and a synchronized two-world replay to the Field guide. Choose **Does washing pay? → Archipelago 1340 → Watch this grip delay a thorn wound**. Blue fragments show coating loss and a coral burst shows a puncture that drained energy. Neither counts as a meal. The recorder keeps the two observations on separate clocks and discards marks when either original tissue disappears.

The child held its parent with one chloroplast while a different cell, its jet, took the hit. The grip altered the approach. Disabling just the pair’s pull and associated pressure brought the wound forward by 38 ticks. Suppressing only that pressure signal left it unchanged. The jet had 4% of power available one tick after the wound and full power again ten ticks later. The next study measures actual strokes. Simulation rules remain at 167.

## Who benefits from cleaning?

[Checkpoint 404](docs/WASH-LIGHT.md) adds **Field guide → Does washing pay?** Compare four actual replays of each of two pairs. Each switch permits one animal to spend energy to wash its partner. In a 12× world the animal that spent more on cleaning finished down 0.290 and its partner up 0.446 after 246 ticks. In a 16× world both gained light but filled their stores in every replay. The two later natural continuations reproduced the original world saves exactly. Follow-up admissions include a pre-existing seed. These examples cannot establish a reproductive advantage.

## Can one organ keep an arm alive?

[Checkpoint 403](docs/ORGAN-RENEWAL.md) introduces rules 167. Every cell can inherit a different adjustment to renewal. All founders start neutral. Coating, circulation, material and energy still constrain work. The finder requires measured work beyond the body’s base ceiling. Older saves keep their original behavior.

In [two full-world replays of #2074](docs/chloroplast-2074.html), one chloroplast held the arm for 258 extra ticks. The animal then grew a thorn where the other replay had already lost the arm and grown a fang elsewhere. Both ended with two cells. In #1688 the mouth worked slightly better but was disconnected at exactly the same tick. Across two 12× worlds there were 84 sampled transfers of an unchanged nonzero setting where the supplier had already paid for renewal and the child later did too. Avoid introducing a bonus for preserving any particular joint. The simultaneous experiment on 183 animals in four earlier worlds showed longer retention without a clear reproductive benefit.

Investigate what an attached cell can gain from receiving a wash. Check the exact light received before and after storage limits and who paid for the work. Compare both single directions, neither and ordinary cleaning. Distinguish injuries and energy exchanges from any wash effect.

## When both cells wash each other

[Checkpoint 402](docs/SEED-ROUTES.md) follows both payments on an individual grip and every seed the pair makes during a film. The Field guide traces one pollen release in three full 12× continuations. The seed ruptured in deep water in the original, sprouted briefly without cleaning, and produced a grandchild when the pair could not grip. Only the interaction between these two animals was disabled in either control. The offspring can differ genetically.

Across 1338 and 1339, 29 joint children came from pollen released after two-way washing. Ten more births followed earlier fertilizations. Of the 18 later children with a full 3,000 ticks to reproduce, six did. These counts alone cannot tell whether washing helped. Extend the histories to other regions and independent worlds. Measure opportunity to meet, kinship and surface compatibility.

## What keeps an arm attached?

[Checkpoint 401](docs/MAINTENANCE-CHOICES.md) puts each cell’s age, accumulated wear and wear limit next to its spring connections under **If one cell expired**. When two or more of the largest pieces tie, the drawing identifies the cell that decides the tie. Old recordings retain their one measured witness. There is no change to which cells live, what they cost or which offspring inherit the trait.

In the [three replays of #3252](docs/arm-3252.html), changing the upkeep of two equal-age attractors changed which arm survived. Keeping the arm with the fang let its swimmer push for another 577 ticks, yet its total intake was lower. Cell order decided this particular six-against-six split. Across ordinary 12× worlds 1337–39 it decided 296 of 2,160 splits in the final 3,000 ticks. Follow up with the complete four-world cohort. Keep isolated and simultaneous interventions separate. Check the seeds made by #2193 and #2389 individually, including seeds that outlast the next pollination. The movie previously tracked only the newest one.

## Do relatives clean each other?

[Checkpoint 400](docs/CLEANING-RELATIVES.md) adds **Parent and child washed each other** to the finder and shows the relationship on the cleaning card. The offline history now follows every paid direction and all births, including animals absent from later saves. In Archipelago 1339 through tick 18,000 there were 114 two-way pairs. Only 81 were still represented on the living roster. Eighteen of 19 close pairs descended entirely from #1055. The apparent excess of relatives reversed when this branch was excluded.

In five full continuations of #4337 and #4689, withholding only their cleaning preserved the exact order of all 1,649 cell contacts. With washing, the parent collected 51.46 more solar energy but lost 49.64 more at capacity. No extra offspring reproduced. Closing only the pores changed which cells met despite very little energy passing through them. The recorded links matched all 365 frames. Next, isolate #2193 and #2389 in 1338. Their chloroplasts washed one another before the pair formed a seed. Follow the offspring, distinguish time attached from material removed and keep the regional comparisons separate. Continue the matched cell maintenance experiments in parallel.

## What does a full tick cost with three workers?

[Checkpoint 399](docs/LARGE-WORLDS.md#three-workers-shadows-and-vision) collects shadow sources while indexing the same cells and uses live collision bounds to avoid unnecessary eye checks near a seam. Four paired 12× samples, each measured in both orders with three workers and WebGPU, used 1.4–3.35% less time. Every complete endpoint matched the previous version. Both timing tools accept **--parallel** and report missed particle predictions. The observer, controls and old rules are unchanged.

## What does cleaning do for the two animals?

[Checkpoint 398](docs/WASH-PARTNERS.md) records the last paid wash in each direction for four partners per animal. In new worlds, **Find an organism → Washed each other** finds pairs even after separation. **Living grips → Cleaning partners** shows which tissue paid, what it removed and how much the receiving tissue recovered. **Follow both** tracks the living pair.

In a 12× Archipelago, #3898 cleaned a fang on #3078. Later that fang cleaned a jet on #3898 while a different fang bit #3607. With identical commands and all three payments matched, the jet's first impulse was 1.68% stronger after cleaning. Neither animal had more offspring by 18,000 in the broader comparison. The two share ancestors. Across the whole world, 81 distinct pairs retained evidence of cleaning each other. Six full state comparisons against the previous rules matched after excluding the new observations and rules number.

Next, compare relatives with other animals that had similar chances to make contact. Investigate which structures #3078 lost and why. Measure the cost of building the shadow map and searching across world seams in restored worlds with parallel physics.

## Can one growth instruction make several working parts?

[Checkpoint 397](docs/GROWTH-RETURNS.md) lets the last growth instruction inherit a return to an earlier one. The sites take turns within the same time and energy budget. In new worlds use **Find an organism → Development → Final site points to an earlier site**. **Living cells by build** separates the survivors of each payment. Track shows the full history of represented groups.

Across four 12× Archipelagos at tick 18,000, 130 animals had actually returned and 40 later paid at the destination. In 1339 pollen from #2228 passed the program to #3078. Its first site made a thorn and emitter, then a chloroplast and two eyes, then a fang and repulsor. Its second site added a fang. Only that last fang survived to 18,000. #3389 used the same route to grow a swimmer and an eye. The same runs exposed two save errors involving a self-contacting newborn fang and a spring payment on a chart boundary. Both have replay checks.

## Can a branch inherit its starting joint?

[Checkpoint 396](docs/GROWTH-JOINTS.md) gives new worlds an optional starting joint and bend angle for a whole set of strokes. Use **Find an organism → Development → Matching joints for an enabled stroke** to inspect it. [Eight generations](docs/images/growth-descent.png) show a copy changing position and surviving after the original lost that preference. In two 12× worlds, the bodies paid for 0 and 11 builds from matching joints through tick 15,000. The same structure can be inherited long before the parent's own branch emerges.

Next, test the growth program itself. Across rules 163 seeds 1336 and 1337 at tick 18,000, 103 living bodies with a single pass through earlier growth instructions had made 122 calls at earlier sites and 202,237 at the last site. Compare revisiting old sites with spending the same maximum number of attempts consecutively. Keep explicit branches intact. Check what other tissue each build displaces and follow the new cells' actual work.

## Does a faster growth instruction make a different body?

[Checkpoint 395](docs/GROWTH-RATES.md) lets individual inherited growth instructions change their own rate. In new worlds, track a site under **Organism → Development** to see its multiplier, the current chance per funded attempt and, where possible, the factor in the parent who supplied it. Existing saves keep their old rules.

In three separate 12× worlds, doubling one reachable site's rate per resident left more mature tissue. The number of parents with a reproducing child increased in one world and decreased in two. In two unmodified R163 runs we saw 329 changed multipliers among new admissions from tick 3,000 to 9,000. Just 190 had a funded attempt, and 14 reached a decision that would have differed at the previous rate. Compare early and late opportunities when a second instruction displaces a loop. Separately, test whether a stroke can inherit a place on a moving joint and an angle relative to it. Keep the existing edge placement available.

The optional roll observer and rate inspector preserved the full R162 checkpoint in two interleaved Chrome WebGPU comparisons against 394. Seed 1336 took 73.04 → 72.54 ms/tick and 1337 took 61.60 → 61.69. Each started at tick 9,000 with 120 warmup and 320 measured ticks, alternating 20-tick blocks. Other experiments were running. These measurements check compatibility and overhead on an unchanged population.

## What did a wash change?

[Checkpoint 394](docs/response-inheritance.md#what-did-the-cleaning-change) displays bound dye on individual cells in close Natural and Dye views. Its height shows activity lost to dye. The current water and each tissue's exposure can differ. In 12× Archipelago 1337, #2972 restored a fang from 26% to full activity over 444 paid washes. With the exact same payments but the dye left on, it reached 34.5%. The fang never penetrated the cleaner in that window.

The [60,000-tick follow-up](docs/REGIONAL-FORMS.md#four-living-generations-at-tick-60000) shows two eight-cell forms with four generations alive. One is narrow with six chloroplasts. The other has two swimmers and twice as many mouths. Keep comparing inherited structure and real development at the same age. Investigate independent changes in the rate of each growth instruction and test whether a bent frame can support new branches on corresponding joints.

## How much does indexing shadows cost?

Checkpoint 393 visits the rows of a shadow directly when its whole footprint fits inside the world. Edge crossings and large shadows still use the periodic index. Projection, overlap, self-exclusion and light absorption are unchanged. In Chrome 159 on Apple Metal, each pair of timings alternated the order of 20 complete rebuilds at the opening pose of tick 18,001 after 20 warmup pairs.

| 12× world | Collectors | Previous median per rebuild | New median | Median paired reduction | Faster pairs |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1336 | 11,930 | 3.752 ms | 3.690 ms | 2.27% | 41/48 |
| 1337 | 7,625 | 2.131 ms | 1.797 ms | 13.98% | 46/48 |

Both use one warm pose. In 1337, a separate three-worker WebGPU replay from 15,000 through 18,000 matched every byte of the decompressed saved state. Treat total world throughput as unmeasured. A separate shortcut for empty food buckets had inconsistent results and was left out.

## Can a family keep using the same cleaning patch?

[Checkpoint 392](docs/response-inheritance.md) compares a working cell with the site its parent supplied. In **Organism → Living grips**, white rings mark the two cells. In the two 12× worlds through tick 18,000, 11 and 6 inherited sites washed different animals in both generations. Only 5 and 0 had a recorded parent wash before transmission. Long-lived families and long grips have more chances to appear in the saves.

In 1337 at tick 9,000, #2278 spent 0.022 cleaning a chloroplast. Its offspring #2972 spent 11.92 cleaning a fang. Replay each from the tick before the first payment. Check actual injury, energy intake, survival and reproduction against ineffective and absent washes. Continue the growth timing trials separately.

## Where do different bodies persist?

[Checkpoint 391](docs/REGIONAL-FORMS.md) adds **Ecosystem → Regions → Compare body shapes** and a shortcut from the A/B map. Keep a page and revisit the same regions later. Selecting a specimen in a recording returns to its exact tick. The [recording builder](docs/HEADLESS.md#build-a-recording-from-existing-checkpoints) accepts browser WebGPU saves via `--webgpu`. In 12× Archipelago 1333, the median body in channel 29 grew from 12 to 17 cells between 21,000 and 48,000. In channel 34 it went from seven to six.

Compare inherited development and paid construction with actual survival, including single cells. At 48,000 many young animals spent their entire first growth opportunity below the required reserves. Compare a limited pause until the reserve check passes with ordinary, equally delayed and randomly spaced attempts. Preserve the original number of attempts, charge construction in full, and track lost opportunities for later instructions. Check the two R162 worlds for transmitted grip traits and separate repeated use with third parties from direct contact with kin.

## Can two mouths on one body respond differently?

[Checkpoint 390](docs/GRIP-RESPONSES.md) gives each cell a heritable response to the direction of energy flow and another to its own supply while cleaning. Inspect **Living grips → Cell responses** in new R162 worlds. Both 12× studies replayed from 3,000 to 6,000 with identical saves. In #583, opening one mouth to receive energy increased its immediate reserves. The original later ate more food, survived longer and still left no recorded children by its last living tick.

Trace transmission and expression into later generations. Keep counts of actual grips separate from local transfers that would be possible under the same conditions. Examine what develops in different regions, including the frequent disappearance of growth opportunities before young organisms accumulate reserves.

## What does cleaning a weapon cost?

[Checkpoint 389](docs/WASHED-THORN.md) follows real grips in four 12× worlds. Of 794 cases with another grip after injury, the victim washed that same weapon in 192. In 140 it was hurt again afterward. Use **Watch cleaning** to follow the two actual cells. Ivory diamonds mark a thorn puncturing its cleaner. A matched replay of #6614 isolated an 11% stronger first puncture from removing dye. Release time and later injuries changed too. The [extended family follow-up](docs/SURPLUS.md) still includes dormant seeds.

Test whether cells can evolve different responses to their local energy and the direction of flow. Preserve separate prices for cleaning and transport. Compare ordinary transfers with immediate quotes, then replay the same physical pair under different responses before attributing a survival or reproductive benefit. Keep the older rules reproducible.

## Can the same growth instruction make different working structures?

[Checkpoint 388](docs/SHARED-SITE.md) compares living bodies and actual spring endpoints from a shared growth site. Choose **Added springs from a shared site** in the finder. In two 12× worlds, 52 of 60 inherited sites that kept their reach, matured a tip on one stem and had a candidate in range added a spring. Three of those programs arrived in pollen. The two longest repeated building chains each spanned three individuals. The #1672 jet support reduced excursion and changed encounters. Both controls admitted one extra child.

In ordinary world 1337 the supported mouth of #6614 gripped and cleaned the same thorn that had punctured it. Count exact weapons, injuries and chances to clean across worlds. Separate first wounds from older ongoing contacts, account for relatedness and keep the independent costs of washing and exchange visible. Isolate the effect of removing dye from a weapon. Continue the matched spring and cleaning follow-ups.

## Which connections grow back in the next generation?

[Checkpoint 387](docs/TIP-GROWTH.md) gives each growth site a mutable reach in new worlds (R161). A mature tip with one stem can build a second, passive spring if its reach, geometry and energy allow. Find **Tip with an added spring** and use **Trace tip spring** to pin the site. #1672 in 1334 at 2,400 has a jet-to-jet link and a thorn-to-mouth link from the same instruction. Neural controllers can learn from strain on these springs, including an inherited response specific to the matching connection.

Follow actual site purchases in independent 12× runs 1336 and 1337 through 18,000. Track the parent that supplied the program, including the pollen release clock. Separate direct transmission, physical opportunity, construction and use. Compare matched copies before attributing longevity, grips or offspring to the spring. The resulting analysis needs to retain cases where a connection reduced contact or a site disappeared. Continue the cleaner follow-up in parallel.

## Can a growing arm protect itself?

[Checkpoint 386](docs/BUD-SUPPORT.md) follows paid tip connections through growth, contact and loss. The four 12× trials compare ordinary growth, material expense and actual spring construction. Four of 125 matched tips outlived their first support in the spring run. Whole-world survival and reproduction varied across seeds. A second link saved #4271’s eye while changing which contacts it made. The private interventions leave current worlds unchanged. Next test inherited, mutable reach at each growth site and verify the learned strain inputs, saves and recordings.

[Holding the cost of each wash fixed](docs/SURPLUS.md#what-did-removing-the-dye-buy) isolated a gain of 4.64 light energy for #3593 during the first 181 strokes. #3973 sent 0.57 less energy and ended almost equally full. Both parents' longer-term outcomes still depend on pending seeds and later encounters. Continue the matched branches through tick 30,000.

## What does a wash accomplish?

[Checkpoint 385](docs/SURFACE-CHEMISTRY.md) adds a recorded example to **Field guide → See how cleaning works** and **Organism → Living grips**. Follow a real mouth across 42 ticks and compare it with its counterpart when washing costs the same but removes nothing. The mouth recovers, eats twice and briefly puts the parent ahead by nearly five energy. Two ticks later the parent has less storage and that advantage is almost gone. The image loads on demand. Desktop and 390 px Chrome checks covered direct and nested opening, scrubbing, playback and return to the original tick. The generator checks each pictured tick against the independent numerical replay.

[Following the cleaner in 1333](docs/SURPLUS.md#through-tick-18000) gave a very different result. The cleaner's only child reproduced twice in the original and in each disjoint control. The cleaner died much earlier and its child never reproduced in either focal suppression. The recipient survived the same time in all five arms. Its two reproducing children in the ordinary run came from seeds fertilized before the fork. The ordinary measurements repeated exactly. The two partners share ancestry. Keep costs, physical attachment and exposure distinct when testing why changing the interaction mattered.

## What happens when a limb loses its connection?

[Checkpoint 384](docs/BODY-SPLIT.md) adds **Ecosystem → See split**. Gold marks expiry, violet shows cells that broke away and mint shows the connected piece that stayed. The inspector preserves the actual mesh before compaction, including simultaneous losses. The viewer remembers 16 events for up to 240 ticks. Loading a world starts a new list. The observer changes no simulation rules.

A private three-way replay in each of four 12× worlds kept extra tissue in all four by placing a passive spring across a vulnerable joint. #4271 kept a working swimmer and a connection to #4755 that delivered 17.47 energy over 340 ticks. #4572 kept three cells but died 20 ticks earlier. Two other arms held together without collecting additional food. The intervention involved neither a metabolic price nor an inherited change. Test whether a tip can pay to make a second local connection as it finishes growing, with no access to age predictions or future splits. Compare against ordinary growth and the cost alone.

The four interleaved serial WebGPU measurements from 1333 at tick 15,000 ran at 8.77, 8.88, 9.18 and 9.38 ticks/s (previous, current, current, previous). Three helpers reached 9.62 ticks/s, 60 frames/s and 112 ms p95 snapshot time. All five had zero frame gaps above 100 ms. Other background runs were active. The timing range is too wide to resolve a small change. The viewer showed #4271’s split two steps after loading the separate rules 160 checkpoint at 15,618 on desktop and at 430 px. A controlled save digest was identical with and without the observer. Forward and backward recording tests and 480 film frames agreed on the measured anatomy.

## How much could a donor have kept?

[Checkpoint 383](docs/SURPLUS.md) adds discarded light and all-partner pore payments to **Organism → Food & reserves** in rules 160. Select a largest interval to follow it on the map. The Energy panel also distinguishes a direct birth threshold, the grant per child and local food shortages. Existing worlds keep their rules. The observation never changes available energy or what a controller sees.

Closing the pores between #3973 and #3593 left #3973 only 0.105 ahead after giving up a transfer of 19.892. It lost 19.691 more light. In another world the initially full donor kept most of the difference. Four generations of #3973’s family used one inherited fang to wash cells, all with recorded kinship. #3110 and #2814 in 1332 each produced a seed child with ordinary cleaning, neither with cleaning disabled. Neither child reproduced through tick 13,820. Finish the 1333 pair continuations from 12,470 to 18,000, comparing new admissions by conception date and checking the disjoint controls before claiming a lasting benefit.

The same 12× seed 1333 with rules 159 and 160 reproduced every decoded organism after excluding the new readings at 3,000, 6,000, 9,000 and 12,000. Other save frames agreed byte for byte apart from the header’s rules number. The 9,000 save grew 0.81%. Four-frame review seeks matched the live balances of #2086. At tick 9,000 under concurrent load the old and new viewers with WebGPU and no helpers measured 9.57 and 9.25 versus 9.62 and 9.65 ticks/s. A separate three-helper run gave 9.72. No speed claim. The main run passed 3,249 tests with 31 skipped. The separate hardware and recording run passed 41 with five skipped.

In seeds 1330–1333 at 18,000, 504 of the 511 living animals with four cells or fewer started larger. In the older 110,361-tick save, 3,043 of 3,098 three- or four-cell animals began that small. Separate inherited anatomy, growth, direct expiry and disconnection. Next compare a short supporting spring, a matched spring elsewhere and an unchanged animal before a worn cell expires. Preserve joints, muscles, true energy costs, nutrient gates and the rest of the world. Check whether connected tissue actually functions and whether the lineage persists. Keep experimental bodies out of normal saves.

## Who paid, who moved, who bit?

[Checkpoint 382](docs/CLEANING-AND-MOTION.md) pins the Watch cleaning labels to the two cells. Living grips explains what that tissue can do with greater activity. The pair recorder accepts `--bites` and keeps third-party attacks separate. In 1332, #2488 bit #2398 only in the no-wash replay from 6,629. #2067 attacked the opposite side of the very same cell in both. The paired films matched all 692 tooth contacts, all grip records and all five paid pair strikes in the measured interval.

In four selected encounters the first small motion change could be reproduced just by letting the cleaner’s controller see what it had spent for one decision. The result explains neither later bites nor whether learning helped. In independent world 1333 a fang both washed and sent energy to a relative’s chloroplast. With both sets of pores closed, allowing washing left the recipient 4.063 energy ahead over 160 ticks. No wash restored a completely inactive cell during the 500 ticks surveyed.

The #2722 and #2822 continuations through 12,207 have finished. Both lived longer without washing. #2722 had two reproducing children instead of one. #2822 still had one. Follow #3110 and #2814 separately through 13,820. Preserve the original comparison even if their offspring differ. Before adding any new social gene, check whether these effects persist outside relatives and when partners have similar opportunities. Compare energy already at capacity with energy that would otherwise have funded reproduction, movement or growth.

Rules remain at 159. Under changing concurrent load, 12× seed 1331 from tick 15,000 ran at 8.49, 9.62, 9.65 and 8.49 ticks/s in previous, current, current, previous order without helpers. Parallel 8× seed 1329 from 18,000 ran at 18.68 ticks/s with three helpers. All five averaged about 60 frames/s. These runs check responsiveness and do not establish a speed gain.

## What happens after they let go?

[Checkpoint 381](docs/RETURN-VISITS.md) adds **Living grips → Recent encounters → Follow both**. Track the same two IDs through release and reattachment. A single flowing connection identifies the cells. The selected animal’s inspector traces inherited positions to the parent that supplied them, including tracts copied into a pollen donor’s frame. The pedigree tool now tracks cleaning even when no energy came back.

In 1332 both jet children inherited the same patch. One used it. In 160 ticks #3110 and #2814 each washed a chloroplast on the other. Both finished with more energy than when we disabled cleaning between them. They share an ancestor. Check longer continuations before inferring a sustained benefit. Keep separate totals for admissions, fertilization after observed use and pollen release after observed use. Earlier pollen can carry a trait the donor has yet to use.

Across three 12× Archipelagos at 12,001–15,000, only 86 of 659 patches that actually washed anything cleaned multiple animals. At equal cost on the recorded opportunities, varying secretion with dye moved at most 0.30% of the original budget between partners across the two responses tested. Leave this experimental. In the earlier 1332 window #2398, #2488 and #3146 repeatedly cleaned fangs with jets. Test actual injuries and nutrition for both animals, including other victims. Keep the two ongoing 6,000-tick trials of the parent and offspring pairs distinct.

Rules stay at 159. The whole-world saves agreed after each instrumented run. The 12× viewer without helpers averaged 8.77 ticks/s before and 8.45 after under concurrent load. A separate 8× save with three helpers ran at 19.24 ticks/s. Repeat under quiet conditions before attributing a speed difference to this change. The return film matched all 276 frames of the measured contacts, including 101 with a single flowing path. Seeking backward and forward in the 11-frame review repeated the same cell identities.

## What can a washed cell do?

[Checkpoint 380](docs/WASH-RESPONSE.md) shows activity just before and after a wash. Follow the white arc at close range or open **Living grips** for the cost of consecutive washes on the same two cells. In a new 12× Archipelago, #2722 paid 0.497 energy to clear #2822’s chloroplast. It harvested about 4.5 extra energy over 79 ticks and sent none back. In two earlier worlds, 6,000-tick replays found no consistent reproductive payoff. Keep the recipient’s gain separate from the cleaner’s outcome.

The new replay controls test a local secretion response to bound dye. Against a single fang or a single chloroplast, simply reducing output to spend the same amount explained nearly all of the difference. Test whether the **same site meets different partners** often enough for conditional secretion to matter. Include contacts with zero payment, keep the cost comparisons and preserve unaltered controls. Follow #2722 and #2822 and their offspring beyond this encounter.

Viewer checks on a 12× save at tick 15,000 under concurrent load gave 8.28 and 7.94 ticks/s before, 8.34 and 7.94 after, with no helpers. A separate 8× save at 18,000 ran at 19.07 ticks/s with three helpers. No speed claim. Rules remain at 159. The paired film and live inspector after a restore agreed on all ten payments and activity readings. Seeking backward and forward in a recording reproduced the sampled readings.

## Do two parents treat each other differently?

[Checkpoint 379](docs/FAMILY-CONTACTS.md) follows the seed parent, pollen parent and living child across live views, replays and two simultaneous camera views. In **Find an organism → Living grips**, choose **Cleaning a co-parent now**. The family card can show when the seed formed, when it sprouted and whether a previous grip ended before the current encounter.

Co-parents in two 12× worlds touched somewhat more often than nearby comparison animals. After contact we saw no consistent difference in gripping. Only two co-parent pairs washed, both in 1330. Separate 6,000-tick trials of two-way exchange found adult survival shifted in opposite directions when we prevented attachment. Changing a different pair’s exchange also shifted descendant counts. Keep the controls for local effects separate from long-term outcomes. Next test whether a cell could use surface chemistry to vary what it spends on a wash independently of grip strength and pore flow. Compare with simply washing less.

## What happens to the cell that pays for a wash?

[Checkpoint 378](docs/WASHED-FANG.md) follows the physical cells. In **Ecosystem → Watch cleaning**, a washed fang can be seen biting its cleaner, or two cells washing one another. Click a label to inspect either animal without losing the pair. The markers follow the same cells across reindexing and disappear when either cell is lost.

In the 12× Archipelago with seed 1330, #4059 washed #3675’s fang. Four bites from that fang took 32.11 energy from the cleaner itself, compared with 24.46 when the cleaner paid but left the material in place. Swapping only the fang’s dye reversed the first bite difference. The two had already produced #4596 together. In 1331, two chloroplasts of #4231 and #4312 gained a little light from each other’s washes. Neither observation settles which descendants benefit. Use the new named wash replay to measure particular contacts separately from prospective first-encounter counts.

[Push and pull](docs/FIELD-FORCES.md) shows which cells an attractor or repulsor acted on, even when a separate grip connects the partners. Rules 159 make aging affect reach and force consistently with cost. Existing worlds retain their rules. In 8× seed 1329, withholding #937’s repulsor force on #1006 changed their positions and left the release tick unchanged. The observations and replay controls do not change the default controller, the parallel schedule or the scale.

Continue the 6,000-tick exchange controls from checkpoint 377 and both named wash studies. Preserve separate counts for older surviving children, new admissions from earlier seeds, new conceptions and offspring that reproduce. A disjoint exchange intervention in 1331 changed whether #3844 had a reproducing child even though its own first exchange and death tick matched. Long-horizon differences require controls for divergence elsewhere. Make it possible to see a living child shared by two interacting animals without relying on a common lineage name. Keep checking which events are missed when animals die or a contact lies outside the recording.

## What does cleaning cost, and can the recipient use a transfer?

[Checkpoint 377](docs/WASH-AND-FLOW.md) follows the two processes separately. Watch cleaning names the material that came off. A broken gold ring marks a wash that lifted a dye block. Select either animal to see which cells were involved and the cost of the latest wash. Water impulses now checks whether the available signals could ever start another jet or swimmer stroke. Rules remain at 158.

Two 12× Archipelagos, seeds 1330 and 1331, yielded 4,052 new attached pairs over ticks 12,001–15,000. Of 159 that cleaned, 75 exchanged no energy in that encounter during observation. All 13 pairs that sent energy both ways simultaneously shared a lineage root. Both measured replays matched the original decompressed saves exactly. In 1329, #2167’s swimmer could not start a stroke. With pores open it supplied neighbors through its springs. With pores closed it drew from them.

Continue the private 6,000-tick replays for #3898 and #4102 in 1330, and #3844 and #4586 in 1331. Compare intact, pair pores closed, an exchange blocked elsewhere and attachment prevented. Compare survival, admitted children and children that reproduce. Both pairs had the opportunity to exchange at multiple sites. Neither washed on the first observed visit. For a separate cleaning test, use paid ineffective strokes and compare the same physical tissue at matched opportunities to act.

The force audit found an inconsistency in attractors and repulsors near retirement. Their bills fall with age but applied strength and reach stay high. Address it in a new rules version after the matched studies. Keep replay of 158 exact and test held commands across all three controllers. The repulsor on #2232 was still young, so this cannot explain its encounter.

## What makes the same partner give and take at once?

[Checkpoint 376](docs/GRIP-ROUTES.md) follows #2232 and #2167 from their first collision. They sent energy in opposite directions through different cells on 2,483 of 3,530 ticks together. The finder separates simultaneous flow with one partner from a reversal over the life of one grip. The camera marks each path in the sender’s color. Films also show recent direct births. No changes to rules 158.

Both grips reversed at the birth of #2428. In a single-tick replay, delaying the parent’s debit until just after the exchange kept the same newborn but prevented both reversals. This accounts for the direction change on that tick. Only in the intact run did both partners have a child that reproduced, but an exchange intervention on a different local pair also changed the outcome. The partners share #900 as an ancestor outside their two short history windows.

The swimmer on #2167 received 529.25 and returned 1.22 through its own grip but produced no measured impulse. Checkpoint 377 follows its reserves through the surrounding springs. Follow those mechanisms over more lineages before introducing a new pressure. Preserve independent counterfactuals at fixed geometry and quantify performance in mature worlds.

## When does cleaning restore useful work?

[Checkpoint 375](docs/SURFACE-CHEMISTRY.md) adds **Watch sting** and **Watch cleaning** to Ecosystem. Follow actual venom binding and residue removal on the affected cells, including in recordings. One animal stung a chloroplast while cleaning a swimmer on the same partner. The assays now distinguish expressed thorns from dormant alleles. Rules and saved physics remain at 158.

Two 8× Archipelagos reached generation 17. None of 628 new first grips restored a completely inactive cell. Among 8,875 cleaning strokes including return visits, one restored a parent's mouth. Two bites yielded 4.89 energy. The same food overlapped a disabled mouth without being eaten when the cleaner paid but removed nothing. Losing another cell then reduced capacity from 500 to 400 and erased the reserve advantage. Longer comparisons of two other encounters found no consistent reproductive gain.

## Can the animal being cleaned exploit the connection?

[Checkpoint 374](docs/GRIP-CONFLICTS.md) starts fresh worlds on rules 158. Watch a wounded pair or find a cleaner that was bitten or punctured by the same partner. Count direct wounds separately from grip transfer and cleaning, with liquid bite income measured after packing provisions. Both cleaning surfaces now act from the same opening chemistry. Existing saves keep the prior order.

Two 8× prospective samples found 13 new pairs cleaning and receiving energy on the same tick among 1,327 eligible first grips. In 1327 the cleaner’s grandparent bit the cleaning emitter. With both services disabled the grip allowed three withdrawals totaling 31.11. With no grip only one bite landed for 18.79. In 1326 a swimmer stayed silent through 1,028 ticks of cleaning. Its only new child that later reproduced came from a seed already fertilized before the experiment. Unrelated interventions elsewhere could change long-term outcomes. Neither case establishes a general strategy.

Keep the independent 1328 and 1329 runs separate from these cases. Track the opportunity to meet, recent relatedness and whether cleaning actually restores work. Test both immediate chemical changes and the next opening when venom affects power. Compare the same cell and the same pose without the removal while preserving payment, plus a separate comparison without paying. Retain null results and report later reproductive outcomes separately.

The full suite passed 3,123 tests with 31 skips. Chrome WebGPU checks passed 41 with five skipped. A fresh 8× 4×-speed run on WebGPU with three helpers under shared load ran at 43.12 ticks/s, 60.09 frames/s and 18.88 ms p95 frame time. This is an early-world measurement. The older populations and machine load varied.

## What happened before a seed sprouted?

[Checkpoint 373](docs/PARENT-GRIPS.md) preserves an encounter between the two parents while their seed is dormant and after they die. Rules 157 add observation only. In the 8× world 1324, #2705 keeps the energy reversal and the seed journey that identifies its own pollen donor as the first eater. At tick 18,000, 21 of 209 living sprouts had parents attached at pollination. Five recorded a reversal. Do not treat this snapshot as the rate among all seeds.

## Which encounters turn into recurring relationships?

[Checkpoint 372](docs/GRIP-HISTORY.md) starts new worlds on rules 156. Inspect the latest four encounters and lifetime transfers even after separation. Existing saves keep their rules. In 8× seed 1325, #2454 and two children cleaned different jets with the same inherited swimmer while receiving energy. Three grandchildren touched others with the same swimmer but never gripped there. The jet initiated each of the three grips. Trace both sides of an encounter, including the ancestry of their individual working cells. Different recorded roots can carry the same inherited site.

In seed 1324 a shared seed sprouted after both parents died. Counting only credited offspring missed it. A replay beginning before first contact and one beginning during exchange gave different outcomes. Use the extended cohort observer to count pollination, pending seeds, actual admissions and children that later reproduce. Report pre-existing embryos separately. Select the next sample before reading outcomes. Test whether allowing a specific exchange changes immediate tissue function, later reproductive success and partner opportunity compared with similarly timed perturbations elsewhere. A single chaotic replay cannot prove adaptation.

## Do cleaning and exchange persist in descendants?

[Checkpoint 371](docs/LIVING-GRIPS.md) starts fresh worlds on rules 155. Living grips, inherited permeability, chemical matching, cleaning, reactive armor, wound debris and chloroplast shade all affect ordinary full-world runs. Watch #238 and #247 in 4× Archipelago seed 1322 at tick 4,800. One connection cleaned dye from a fang. A second carried energy from a thorn into a neuron. Starting before the first grip gave the same offspring counts with both services available and with no grip at all. The result depends on when the intervention starts.

In the fixed 19-pair comparison, 14 pairs had identical offspring counts with their pores open or closed. One parent produced one fewer child while its offspring produced one more. Do the same tests across older populations and multiple independent seeds. Count how often partners encounter one another, what tissue does the work, the cost in local reserves and which descendants reproduce. Distinguish the same inherited configuration persisting through generations from a chance meeting in one full patch. Keep separate interventions for attachment, exchange and cleaning. Do not reward a relationship by name.

## What do neighbors gain by staying together?

[Checkpoint 370](docs/CONTACT-ECOLOGY.md) adds an offline experiment and keeps ordinary worlds at rules 154. In 600 ticks of 8× Archipelago 1324, 1,241 pairs touched. Only 37 took energy through a fang or inflicted a thorn wound on one another. I let just #5952 and #5980 transfer energy through cells that collided. At the strongest setting, the first reversal came when #5952 reproduced. Its eye briefly received energy from a repulsor on #5980 even though #5952 was still fuller overall. All four trials ended with one offspring for #5952 and none for #5980. The reversal came from the local reserve gradient. We have no evidence of evolved cooperation.

Test a breakable grip between living surfaces separately from permeability. Include hostile use of the grip, failure to escape, a costly passenger, and actual transport or protection for both partners. Compare grip alone, permeability alone, both and neither before tuning them together. Also consider the fate of energy removed by thorns and the effect of living shade on connected and solitary bodies. No development path should receive a bonus for a particular shape or relationship.

## How does the same fang angle produce different motions?

[Checkpoint 369](docs/THORN-ANGLE.md) adds heritable angles relative to moving joints, fixed thorns and locally produced venom in rules 154. In 4× seed 1321, two offspring of #487 gained a second 134° fang mounted on the first. Watch #542 and compare #600 from tick 9,000. One pair came within 0.57 units during the first 600 ticks. The other stayed at least 4.57 units apart while exposed and functional. Neither pair captured food during the follow-up. In 1322 a backward thorn on a single long joint wounded a cell its straight control missed. A second animal stung its parent's fang, delaying recovery after the same mechanical wound.

Next, measure access to the gap. Track the closest approach of other cells, obstruction by the supporting tissue and what happens as prey enter and leave. Check whether phase and joint deformation predict a paid bite against the same animal with timing shifted. Track costs, offspring and alternative uses of long limbs. A small tip gap alone is weak evidence for a feeding advantage. Preserve inactive loci, control saves and both negative results.

The full suite passed 3,038 tests with 31 skipped. Chrome WebGPU and recording were exercised separately. A seeded CPU replay exposed a dormant embryo rejecting an inherited fang command when the world header was absent. Restoring the policy now uses the same retraction gene as the live controller to recognize rules 153 and later. The original 2,400-tick replay and both targeted seed regressions passed. With other long experiments running, one 8× browser sample on WebGPU with three helpers advanced 310 ticks at 36.36 ticks/s, 60.05 frames/s and 18.3 ms p95 frame time. Repeat on mature populations before drawing performance conclusions.

## Can living supports turn two teeth into a jaw?

[Checkpoint 368](docs/FANG-SUPPORT.md) applies fatigue from the solved recoil, lets fangs retract, charges local repair and permits self-wounds, self-cut filters and defensive toxin. At 14,629 in the 4× Archipelago on seed 1321, #1453 drew from #1237 through two teeth with very different supports. The contact normals were 134° apart but the teeth pointed only 45° apart. Its seed carried the same frame into another region with two fangs replaced by mouths.

Track actual tooth axes, reach and the motion of the bases before calling something a jaw. Separate contact pressure from active closure and compare descendants with controls across independent seeds. At 18,000 ticks the inherited support result went in opposite directions on 1321 and 1322. Try measuring how much the growth program constrains inward orientation before tuning attack strength again.

## Who actually benefits from a cut?

[Checkpoint 367](docs/FILTER-MEMBRANES.md#a-parent-two-offspring-and-one-particle) follows one physical food parcel. On 8× seed 1324, #4783 cut its child's filter. Its mouth ate from the spill a tick later. When only the parent had to pass over that particle, a second offspring ate from it at age 24 ticks. In both cases the parent had three recorded children at +600. Keep the distinction between contact, paid energy and extra descendants. The offline census now ranks the filter share of lifetime intake by region. Only two of 3,040 living animals at tick 30,000 had acquired over a quarter that way. Look for repeatable contributions in later generations before changing uptake or growth.

## Can a second mouth make an arm worth growing?

[Checkpoint 366](docs/FILTER-MEMBRANES.md) gives new worlds heritable secretion, one load-bearing food filter between actual mouths, physical cuts, food spills, adhesive fouling and abrasion from armor. The finder, both renderers, recordings, archives and the offline body census expose it. In 4× Archipelago 1322, #349 → #674 → #1081 → #1315 → #1567 each inherited one mouth, grew another, ate through a filter and reproduced. #2031 inherited two and had no visible continuation in the next census. Removing the ability to filter from #1567 alone left it with one child instead of two. An implant on #96398 in a mature bay had a worse outcome than no strand. Keep both counterexamples.

The urgent question remains late convergence. At tick 24,000, 89.7% of living animals in 4× seed 1321 still inherited the fang and chloroplast combination, compared with 29.8% in seed 1322. Track both the mix and its geometry. Recheck after the old run’s 110,361 ticks. Use the checkpoint galleries and the paired replays below. Record the performance of long-span families when rare and after crowding. Separate a functioning food supply from selection for a longer arm. Probe catch per exposed length, inherited vs grown mouths, currents, attachment and whether cutters or other mouths get the food. A cut can disable a neighbor even when the cutter eats nothing.

A mature-world test left the old birth grant in place. A price tied to the newborn could put a big mutant beyond the capacity of a small parent. Most rejected embryos failed clearance. Test gradual construction from a smaller connected germ or an alternative physical orientation in controlled replays. Preserve all clearance and tissue budget checks, count failed broods and measure the cost of delay. Never guarantee admission or confer a reward just for body size.

## Why do so many animals look alike after 82 generations?

[Checkpoint 365](docs/BODY-DIVERSITY.md) investigates a real 4× Archipelago after 110,361 ticks. This save predates local spending. In Sheltered bay 5, 84.4% of the living animals had three or four cells. In Deep basin 2 the figure was 39.2%. Across both habitats a fang and a chloroplast were widespread. Testing inheritance without competition produced expanding frames. A single follow-up of 1,496 newborns found no consistent reproductive advantage for smaller bodies across the two regions.

Test capabilities that depend on the physical arrangement of tissue. Animal #96398 grew widely separated mouths. A passive probe found 13 loose particles between them that its cells missed. First compare the same geometry with a porous feeding membrane, a plain attachment with the same drag and upkeep, and an unmodified control. Track actual water loading, tears, feeding and offspring. Test whether a rare form gains ground against a common one and whether that advantage reverses as frequencies change. Keep both small forms and old saves viable. No change to world rules in this study.

## Can one arm sustain work longer than another?

[Checkpoint 364](docs/LOCAL-ENERGY.md) charges ordinary work to the cells doing it and credits income to the cells collecting it. In new worlds with rules 151, multicellular tissue measures power against its own capacity. Comparing with the richest cell let a meal in one arm shut down a swimmer that had just gained energy in another. Saved worlds keep their rules.

In a controlled test with two jets, switching which chloroplast received light reversed which jet finished at full power. The other finished at 58%. In a free swim #13’s twelfth cell weakened and recovered without a bite. The measurements, replay command and performance cost are in the study. Some animals lose power throughout their bodies as they starve. In longer runs, separate those cases from isolated fatigue. Compare equally fed relatives with different joint lengths, branching and placement of collectors. Track actual displacement, food intake and descendants before inferring a benefit from any layout. Check established colonies as well as the cost of circulation during startup.

## Can an attack put part of an animal out of action?

[Checkpoint 363](docs/TISSUE-POWER.md) makes the supply in each living cell govern its work in new worlds, rules 150. In a recorded encounter #26 lost one tooth for 16 ticks while its other tooth stayed active. In a matched replay, losing a jet changed how #82 turned against the attacker and how much it lost to further bites. Keeping a swimmer powered in another encounter changed the path only slightly. The paired replay operates on the original mesh and circulating stock. All experimental overrides live in the research script.

Watch for actual recovery and subsequent feeding on the same limb. The three naturally disabled fangs recovered some power, but none took another meal from prey in these short observations. Compare long, branched and compact forms before drawing conclusions about selection. Watch for accidental starvation of lone cells. Keep the existing fight readouts and make the consequences legible on the moving bodies.

## What makes a fight worth watching?

[Checkpoint 362](docs/RETURN-BITE.md) shows what changes on the bodies. In an 8× Archipelago, #409 feeds with one arm, gets hit on another, bites back, blocks a fang and then loses more through a swimmer that was already low on energy. A two-camera recording lets us check the sequence at any tick. The projecting teeth, cuts and local reserves come from the living simulation. Rules remain at 149.

The goal is an exchange you can anticipate from posture and anatomy and understand without reading a number. The first two-camera study keeps rules 149 so its original encounter remains reproducible.

## Can I see a defense fail as it happens?

[Checkpoint 361](docs/BITE-COLORS.md) makes red fangs and the local blue coating visible in Natural view. A block lights the defender blue. A transfer lights the receiving fang mint and the losing tissue coral. The latest strike can differ from the 60-tick balance, even during the same contact. The four early Archipelagos had 1,914 strikes and a median uninterrupted exchange of three ticks. Rules remain at 149.

Keep pacing as a separate question. Compare reserve changes over whole encounters, time to first breach and time to separation or death, including contacts that never pay. Look at established populations and both sides of the exchange before changing the energy budget.

## What can an animal do to its neighbors with dye?

[Checkpoint 360](docs/DYE-CHEMISTRY.md) adds local inhibition, recovery, costly inherited resistance and independent chemical sensing under rules 149. Of 891 animals never observed with emitters, 65 experienced at least 10% tissue inhibition. Replaying one stroke from #81 showed a much larger effect from muting a receptor than from resetting its learned weights. Test the emitter's contribution separately from the receiver's response. Track reproduction across longer runs, especially given the lower birth counts in the two new 8× runs. Green has no direct inhibitory effect. No signaling convention or fitness advantage has been established.

## Can one eye steer toward something and another steer away?

[Checkpoint 358](docs/EYE-RESPONSES.md) gives each eye independent inherited reflexes and separate adaptive connections under rules 148. In a 4× run, #13 grew neurons and the acquired weights from each eye measurably changed the same stroke. Across four Archipelagos, 91 animals produced positive thrust while seeing both food and foreign tissue. Keep the question of fitness open. Compare matched continuations with learning frozen separately for each eye, using meals, injuries and surviving offspring as outcomes.

## Can the world keep running without the tab?

[Checkpoint 359](docs/RENDERING.md#checks-with-the-viewer-closed) closes a race between a failed save and creation of its temporary file. All 200 interrupted saves kept the previous world and left no partial file. A separate 4× rules 148 handoff preserved the whole simulation through tick 3,346, including individual eye weights.

[Checkpoint 357](docs/RENDERING.md#letting-the-launcher-run-the-world) hands the complete world to a local process when the eye button is clicked. With the application tab closed, the same 8× world reached 35.85 ticks/s over a 35-second interval versus 37.43 directly. Both tested browser returns matched the local saves and uninterrupted runs. Preserve single ownership during failures and retain the in-tab option when the launcher is unavailable. Longer tests should measure memory and periodic checkpoint cost on larger saves.

## How much does the live view cost?

[Checkpoint 356](docs/RENDERING.md) adds **Run without rendering** beside 4×. The existing 8× green plume save advanced at 28.1 ticks/s normally and 39.1 with the counter alone. Every checkpoint matched. Drawing alone accounted for little of the difference. Profile worker snapshot construction next. A genuinely hidden Chrome tab ran at 7.6 ticks/s in a separate comparison. Keep the tab visible or use the independent runner for long unattended runs.

## Did flooding the water with green help the producers?

[Checkpoint 355](docs/GREEN-PLUME.md) reconstructs the 8× Archipelago from seed 1321. Blocking the dominant colony's deposits early reduced green coverage from 44.1% to 1.2%. Later, the 84 active producers left 41 living direct children with or without continued emission. The five comparisons in this one world show no consistent advantage to green. Before changing dye mechanics, compare emitting and non-emitting relatives across independent worlds starting before a plume forms. Keep existing water and distinguish emitter work from the effect of the dye itself.

## When does a brain help?

[Checkpoint 354](docs/ADAPTIVE-RHYTHMS.md) starts the Observatory with Adaptive rhythms and Parallel WebGPU when supported. Let anatomy, expression, influence, plasticity and transmission vary independently. Keep all three controllers available and preserve saves. In 12 matched 4× Archipelagos through tick 2,400, five single-parent births gained neural tissue compared with the parent at birth, six lost it and 32 changed their inherited influence limit. The ordinary run beat frozen learning on births in six seeds and lost six. Test whether a particular sensory response increases food intake after motor costs and raises descendant survival in later generations. Keep the same starting bodies, world, brain upkeep and exploratory draws in the controls. Count lost and dormant lineages too.

## Does the neural network earn its cost?

[Checkpoint 353](docs/GENETIC-RHYTHMS.md) adds **Behavior → Genetic rhythms** as a new-world choice. Keep both full physical simulations available. In 12 paired Archipelago starts the genetic worlds had more births in 11, with lower motor spending among the initial mobile grazers. Neural learning beat the frozen network on births in four runs, tied twice and lost six. Keep the frozen-weight comparison separate from changing the controller and its metabolic cost. Test later generations, other food regimes and the effects of small learned adjustments to inherited movement.

## How much of this machine can one world use?

[Checkpoint 352](docs/SINGLE-WORLD.md#checking-against-an-earlier-engine) checks the older full-state digest independently of the current control. Three helpers matched the original 4× world after 1,145 steps and ran 4.7% faster over its final 930 ticks. Wider neural inner loops helped an isolated kernel but lost both whole-world comparisons. Keep the original arithmetic and focus next on work whose inputs are stable across the creature pass.

[Checkpoint 351](docs/SINGLE-WORLD.md) adds optional **Parallel WebGPU** to the local viewer. A water worker and two food workers preserved all 20 complete checkpoint comparisons. On an established 8× Archipelago the repeated comparison delivered 42.37 → 44.49 ticks/s. In the fresh 8× viewer, 43.8 → 45.4. Smaller runs can slow down. Increasing food workers to 16 brought no consistent advantage. Next address creature-local work, keeping mutable sight, food claims and contacts in order. Check neural inputs, decisions, learning and full states before trusting a faster path.

[Checkpoint 350](docs/CONCURRENT-WORLDS.md) measures 81.6 ticks/s alone versus 143 combined in two Chrome viewers. Test parallel work **within one world** against the same starting save and ticks. Preserve observation and contact order, exact learned weights, births, all fluid passes and off-camera activity. Count wall time including transfers, waits and slow ticks. Verify complete uncompressed checkpoints and inspect intermediate results.

## What happened in a fight?

[Checkpoint 338](docs/LIVING-SURFACES.md) replaces “Held” with the energy outcome for each animal. The shield marks a blocked bite. A bite can damage a coating without taking energy. A gripper catching a rock is a separate mechanical event.

## How long can a creature hold on?

[Checkpoint 337](docs/GRIPS.md) makes grip cells latch in new worlds. Switching costs one activation, holding costs no grip energy, and attachment still requires physical contact. [Three recorded encounters](docs/rock-grips.html) show a moving rock, a slip and a release. Median holds rose in all three comparisons. Separate the mechanical effect from learning by replaying the same grip opportunities with the learner enabled and frozen. Check what a hold buys in intake, displacement and survival before interpreting it as an adaptation.

## Why do so many successful bodies still look like clumps?

[Checkpoint 349](docs/PLACEMENT-ROLES.md) keeps the tissue choice of an inherited bud while it looks for room. In eight Archipelago runs, parent and child repeated a role at 62/183 corresponding sites under rules 146 and 120/233 under 147. The improvement did not extend to jets and swimmers as a group. Compare anatomical attachments and useful learning separately.

[Checkpoint 348](docs/FIRST-CONTROLLER.md) lets offspring inherit neural weights when the first neuron grows after birth. **Find an organism → Development → Waiting for a first neuron** opens a window to test transmission. [Replay #337](docs/first-controller.html) and jump to **Food lead changes**. In four Archipelagos through tick 6,500, 39 offspring carried weights and four expressed them. All four changed their first stroke before learning on their own. Keep tracking late expression, including the many cases that never use the weights and the scarcity of pollen cases.

[Checkpoint 347](docs/MOUTH-GROWTH.md) adds **Two futures → Block one mouth**. [Watch mouth 13 catch a grain that passed mouth 4](docs/mouth-47-4.html) 45 ticks earlier. In another copy #47’s offspring caught food its parent missed. Seven of eight mouths that grew ahead of a blocked bud fed. Only one of five such motors delivered thrust. The other four had no active neural controller. Withholding #264’s new swimmer delayed birth by 46 ticks despite surplus energy. Its offspring needed room. Undoing later training left the birth tick unchanged. [Waiting before trying another branch](docs/BUD-ORDER.md#is-it-worth-waiting-for-space) helped #199 and cost #247 a placement. Default timing remains unchanged.

[Checkpoint 346](docs/BUD-ORDER.md) lets an independent bud grow while another is obstructed. **Find an organism → Development → Grew around a blocked bud** identifies animals that retain at least one such cell. [The recorded child #390](docs/bud-order.html) finished nine cells instead of six. Its parent finished eight in both copies. In 20 matched trials there were 51 versus 49 placements, 43 versus 47 retained and 18 versus 19 surviving owners. In four whole worlds, 11 of 24 deferred buds later emerged. The 8× seed 6113 lost 88 living postnatal cells on net compared with the old rules. Keep losses in the analysis.

[Checkpoint 345](docs/GROWN-JOINTS.md) gives the starting growth programs a continuous range of joint material in new worlds. Across four pairs through tick 6,500 the share of fully followed postnatal hinges that folded below 75% of planned span fell from 81/670 to 40/740. Living animals with multiple linked inherited arms fell from 239 to 220. [Four single-joint replays](docs/grown-joints.html) include #142 folding far enough to overlap its own tissue and #132 folding in both copies. No general survival benefit was established.

[Checkpoint 344](docs/OUTLETS.md#when-a-small-shift-decides-a-meal) adds **At the mouth**. In [#950](docs/outlet-950.html) either swimmer being blocked lost a 115.63-energy scrap. Hiding loose food or reversing that particle’s bearing left the catch at tick 6,515. In [#4](docs/outlet-flow.html), expressing the flow weights acquired by 5,200 brought a catch forward four ticks and changed the paying mouth. Total intake fell from 66.22 to 44.03. Both are selected encounters. A useful test of morphology should measure actual movement at the tip, the target’s trajectory and receipts.

[Checkpoint 343](docs/OUTLETS.md) brings single-motor comparisons to Two futures and Cell support. [#773](docs/outlet-773.html) gripped a rock for 70 ticks ordinarily, 51 with jet 16 blocked, zero with swimmer 4 blocked.

[Checkpoint 342](docs/SUPPORT.md#how-far-can-a-limb-move-a-body) follows [three animals with specific motor outlets blocked](docs/branch-motion.html). The control retains each cell, its command cost and all other actuators. In 120 ticks, #26’s 65 pushes changed where the rest of its body ended up by 14.19 mean cell diameters. For #732, 67 pushes produced a gap of 0.46. Its grippers closed without actually holding a rock. The compass shows considerable cancellation between impulses.

[Checkpoint 341](docs/SUPPORT.md) adds **Organism → Cell support → Mark in water**. In 17 matched replays, withholding further renewal from a single support cut the time with the original at-risk tissue attached in 12 animals. Survival was unchanged over 120 ticks. In #163 earlier breaks reversed which side detached. The diagram tests a single loss now. Six supports had no assigned arm site.

Checkpoint 340 adds **Cells past their original lifespan** to the normal finder. In the 4× Archipelago with seed 1321, rules 143, tick 5,200, the finder returned 12 animals. Adding **Radial arms** returned three, led by #85 with five cells at or beyond their original lifetimes. This checks two properties of the same animal. The old cells can be anywhere in the body. Earlier recordings that lack the counts hide the option.

[Checkpoint 339](docs/RENEWAL.md) lets aging cells spend their own surplus recycled material and energy to slow wear. [Compare the same three animals with and without renewal](docs/renewal.html). In four paired worlds, 32 of 779 animals were still alive with two linked arms at age 5,000, up from 16. Both groups had 37 survivors in any shape. At 6,000, five retained two arms, up from zero, while overall survival went from 25 to 23. This measures preservation. It leaves open whether the retained limbs enable useful work or give later generations an advantage.

[Checkpoint 336](docs/ARM-DIVISIONS.md#when-the-number-of-arms-changes) adds a mutation of the number of radial arms. Follow #53 → #268 → #371 → #976 in [the recordings](docs/arm-divisions.html). Pollen supplied the four-armed frame in the last birth. #976 sprouted with five arms and died young. Compare #441 and its child #687 to see how much a body can change after birth. Test descendants and longer occupancy before attributing fitness to an isolated change. Admission, expression and persistence are different observations.

[Checkpoint 335](docs/ARM-DIVISIONS.md) lets an existing row divide across several arms. [Recorded #189, #227 and #855](docs/arm-divisions.html) show a fivefold extension, a change of angle in the next generation and retention six generations later. The normal finder includes **Arm cells divided at birth**. Open older checkpoints under their original rules.

Keep the common, irregular bodies in view. In the longer 4× run, only 84 of 246 living animals had two connected arms at tick 12,000. Two irregular body plans accounted for 301 of the last 519 admissions. Separate how often a plan is constructed, fits at birth, survives, reproduces and persists through seed dispersal. Compare actual living silhouettes and unlabelled branches as well as inherited addresses. Do not reward an arm count or a shape.

Check whether changing sensory input or later learning alters the outcome before claiming useful steering. Count seed and pollen contributions separately in later cohorts.

Next, separate whether a grown motor lacks its parent's role, physical supports or neural source. Compare actual living silhouettes and attached tissue through reproduction over more worlds. Keep ordinary unpatterned choices, independent retries after a failed visit and low-cost bodies possible.

Compare #264's movement and reproduction with earlier experience withheld before attributing its new swimmer's use to learning. Test whether lack of space regularly delays births across several seeds before proposing a response to crowding. Keep passive and temporarily inactive tissue possible.

## Depth, defenses and perception

[Checkpoint 334](docs/CUE-LEARNING.md#what-happened-before-contact) distinguishes earlier thrust choices, the touch tick itself and later reactions. The replay opens at the strongest earlier difference. Across 82 comparisons, 52 had a change of at least 5% before the first touch or loss in either copy, one first crossed that threshold on the event tick and six crossed it only later. Forty of 62 double misses had an early change. The first 300 ticks of a trial cannot establish food seeking from a change in steering alone.

In 17 animals with only loose food income at the opening, the two extra catches were [#25](docs/learning-25.html) and its [great-grandchild #952](docs/learning-952.html). Their family also includes [#721](docs/learning-721.html) and [#766](docs/learning-766.html), which both missed in both copies. Mean loose intake weighted equally per animal was 237.29 with current connections and 257.81 with original strengths. Repeat across unrelated families. Test the steering response against controlled food positions or shuffled cues before claiming an inherited skill.

Next, follow a fang after its first verified prey transfer. In the rules 139 Archipelago 9461 save at tick 4,200, check #755 at 4,342 against #713 and #368 at 4,761 and 4,769 against #787. Check every selected contact, including zero mechanical work. A gap in payments does not establish separation. Track physical fang and victim cells across index changes, measure wrapped reach as in [the return audit](scripts/audit-return.mjs), and separate lost tissue, uninterrupted load, occlusion and genuine separation. Test fresh draws after the first payment before scoring a later strike. Keep monitoring flow together with membrane history, absent among 477 mobile mouth-bearing animals at tick 6,000 despite nine opening cases. Keep earlier saves on their own rules and leave all sensor to motor associations open to evolution and learning.

[Checkpoint 332](docs/CUE-LEARNING.md) compares a single sensory signal at its current and original connection strengths. The experiment tracks one loose particle selected before either world advances. In the first three 8× Archipelagos the two copies caught it 10 and 9 times in 39 comparisons. Three new seeds contributed 43 comparisons with 8 catches each, all shared. Across both samples 59 of 82 comparisons changed at least one thrust request by 5% of full scale. We have clear examples of changed actions and no consistent evidence of improved foraging. [Watch #25](docs/learning-25.html) win the opening particle and lose on total intake.

[Checkpoint 331](docs/FEEDING-CUES.md) separates mouth fringe, mouth intake, fang intake, touch, pressure, food trace, membrane exchange and water flow in **Two futures**. The one-draw comparison preserves the current brain and random draw. The other world omits the normalized signal on every decision, including recomputed combinations and subsequent learning. Raw inputs still reach the recurrent brain. The replay labels actual meals, tracks tissue through renumbering and distinguishes live prey from seeds, loose food and light. There is no change to rules or saves.

In 20 comparisons from 15 animals chosen before the next 300 ticks, eight had a fresh jet or swimmer request change by at least 5% of full thrust. Four had a difference of at least 1 energy from the measured food source. None of the four fang cases took prey. [#809](docs/intake-809.html) is a separately selected encounter with its own offspring. In [#744](docs/fringe-744.html), a fringe omission cost two meals. An intake omission appeared to cost one but the corresponding grain arrived 21 ticks late and that copy eventually ate more. [#852](docs/trace-852.html) lost a meal to another animal after trace omission. All ordinary world digests matched the references. Long-run benefit remains open.

[Checkpoint 330](docs/SENSORY-FAMILIES.md) lets nine sensory history groups vary independently in new worlds and segregate independently at pollination. Use **Learning → Multiple senses in memory**. The gold rows hold the recurrent state and random draw fixed while withholding one group of normalized readings at a time. A connection can be present and carry zero weight. The finder counts wiring. A replayed change in a motor request measures influence on that choice. Keep success at feeding and reproduction separate from both.

In three 8× Archipelagos at tick 6,000, 191 of 814 living descendants with a recurrent brain and motor outputs had multiple groups wired under rules 139, against 88 of 615 in 138. At four observation times 44 distinct animals had two detectable effects on one command under 139, against 17 under 138. The share of sampled multi-group animals showing that effect fell. Starting with no history group is also more common. The recurrent brain still receives its normal inputs. [Animal #159](docs/images/history-159.jpg) changed a swimmer command after 59 learning updates. Six full continuations showed the chemical effect came from membrane exchange potential, with almost no contribution from food trace. All six died without a loose meal after the split. Do not equate a chemical response with pursuit.

[Animal #644](docs/images/feeding-644.jpg) began in generation zero and still had mouth 5 and fang 2 after losing its neural core. Keep loose meals, seed meals and living prey separate. Inspect each feeding organ and distinguish life-to-date intake from its current contact. Visible pinned command and feeding rows now keep their position across live inspector updates.

[Checkpoint 329](docs/FOOD-PATHS.md) adds **Food along both paths** to the propulsion experiment. [Compare #743](docs/paths-743.html). It took 182.43 energy against 31.60 with propulsion blocked, although both water fields put less food near its ordinary route at radius 24. Across nine admissions, four ate more with propulsion. Comparing the same paths in the second water field changed the sign twice. Sweeping the radius changed the sign too. A measurement of nearby stock alone cannot establish a better forager.

All 27 native continuations matched their earlier end digests. In five timed alternating pairs after one warmup pair, recording 120 blocked ticks for #743 took a median 888 ms without the extra path measurements and 776 ms with them. The measurement adds work, so treat this spread as timing noise. The second recording grew from 200,625 to 269,830 bytes in JSON. These measurements exclude loading and drawing. The normal live world runs no additional sampling pass.

[Checkpoint 328](docs/VISUAL-HISTORY-TRIALS.md) compares visual connections at first sight with their received values, preserving parental contributions and the animal’s current sensory history. Nine encounters × six paired motor sequences × five whole-world continuations produced one successful sequence. [Switch #746 to draw 2](docs/vision-746.html). Mouth 8 caught the grain even when it was hidden. The [animal living entirely on loose particles](docs/vision-728.html) missed its target every time, while receiving very different amounts from other grains. This is weak evidence about pursuit. It leaves a separate question about reaching productive water or remaining there.

[Checkpoint 327](docs/FOOD-BEARINGS.md) follows one loose particle from sight to an actual mouth in **Two futures → Reverse one food bearing**. In [the recording of #804](docs/bearing-804.html) mouth 8 was initially nearest and mouth 5 received 29.01 energy. The [38 paired comparisons](docs/food-bearings.csv) include eight without a qualifying sighting and two with less than 60 ticks of follow-up. The same five caught their target in both copies. A grain reached #496 two ticks earlier with true bearings. Nearest-mouth distance can change through current, particle movement, thrust, growth or switching mouths. Do not count deeper overlap as a better catch.

The network input on a rules 138 animal with three eyes on one grain and a fourth on another matched an independent reversal calculation exactly, including retinal motion and projected position. The original and tracked ordinary arms for #804 gave identical world digests in all twelve native WebGPU runs. After one warmup pair, median time to simulate and record 120 ticks was 911 ms without tracking and 910 ms with it over five alternating pairs. This excludes loading and browser drawing. The additional record took 6,926 bytes in JSON for this animal.

[Checkpoint 326](docs/CONTACT-FEEDING.md#one-animal-two-kinds-of-meal) separates the display of two existing organs. Only mouths eat loose particles and only fangs bite living tissue. Both can digest compatible seeds on disk contact. A two-cell, no-brain control collected both meals on the same tick. Reversing the targets gave neither cell energy. The observed mixed feeder in Archipelago 9461 used mouth 15 at tick 2,784 and fang 9 at 2,842. Keep diet history separate from current anatomy, especially after shedding.

Last meals are per-cell observations outside the neural inputs and world save. Keep these observations through viewer recordings. A matched benchmark of six alternating pairs in 8× Archipelago 4093 produced the same end digest in all twelve runs. Median throughput with native WebGPU changed from 42.94 to 42.70 ticks/s and p95 tick time from 34.60 to 34.56 ms. Each run warmed up for 60 ticks and timed 240 with a viewer packet every third tick, excluding browser drawing.

[Checkpoint 325](docs/PAIRED-TRIALS.md) adds **Two futures** and offline interactive exports. In nine births selected on anatomy, five took more loose energy without propulsion. Ordinary runs took 44 distinct grains against 48 with later updates held, 37 without propulsion and 41 without optical food input. See [repeated exploration sequences](docs/OFFSHORE-LEARNING.md) and the [wake and recoil controls](docs/OFFSHORE-MOTION.md). No reliable evidence of learned pursuit yet.

A preliminary check reversed visible particle bearings in 423 observations with usable prior state. Among newly issued commands the effort vector changed by at least 0.05 for 48 of 82 with relevant temporal sensory connections and 2 of 340 without. These are repeated observations, selected for a food image. Test whether heritable, energy-costed changes to sensory gain or motor saturation help particular animals use bearings. Keep the same intake reward and test against rotated bearings and repeated exploration draws. Sensitivity alone says little about catching food.

[Checkpoint 324](docs/FIRST-MEALS.md) adds **Feeding → First meals · compare a parent**. Rules 138 keep up to 600 ticks of actual mouth readings, motor wakes, contacts and payments. Each offspring copies completed seconds from living parents at admission. [Watch #922 and #1021 at matching ages](docs/offshore-pair.html). Across six runs the [foraging study](docs/OFFSHORE-FORAGING.md) enrolled 1,249 births. Food movement contributed most of the closing distance in 251 of 266 measurable approaches to paid grains among offshore recruits with mouths under rules 137. Still, [blocking jet output](docs/OFFSHORE-MOTION.md) cut intake in three selected animals. Undoing policy updates after the first batch cut intake for #801 and #922 and increased it for #1021. These cases do not establish pursuit. New observations preserved the whole simulation state in both 8× worlds at ticks 2,400 and 6,000 after removing only the new records and restoring the older rule number.

Next, repeat the same three births with paired exploration draws varied only for the focal animal. Enroll a separate group by anatomy and birth conditions before viewing intake. Test earlier eye and trace input, mouth placement and food delivery by the wake independently. Measure effort, contact, intake, survival and offspring, including animals that never eat. Keep the question of long-term deep residence open. A single profitable food pulse is insufficient evidence for a sustainable habitat.

[Checkpoint 323](docs/SEED-OPENING.md) lets embryos open in darkness under rules 137. The embryo can spend an inherited fraction of its remaining reserve to supplement light captured through the casing. Dormancy has no metabolic bill. [Delay one attempt by #907](docs/seed-opening.html) or use **Reproduction and dispersal → Sprouted in deep water**. The inspector preserves the cost and site. Three paired 8× Archipelagos produced [108 offshore openings versus zero](docs/LOCAL-RECRUITMENT.md) between ticks 2,400 and 9,600. Of 80 eligible for follow-up, 47 stayed offshore through age 600 and eight covered upkeep. #922 produced #1021 without leaving deep water. Both died offshore. Direct births already occurred offshore under rules 136. Access alone has not produced evidence of persistent colonies.

[Checkpoint 322](docs/BITE-RESPONSE.md) adds **Movement and contact → Motor test after a bite**. [Watch #746 bite its parent twice](docs/bite-response-435.html). Withholding just the pressure direction from the bitten cell changed the first jet command by 2.08°. On a later hit the swimmer asked for 19.02% effort instead of 34.42%. The stronger push did little to separate the two paths. Of 81 first-strike replays in three 8× worlds only one changed the first propulsion vector by more than 0.001. No treatment changed the payment count or survival over 120 ticks. The later swimmer example was selected separately. Neither a change of command nor a reserve difference proves learned defense. For #772 a difference of 36.41 in reserves came mostly from buying two more developing cells. Rules 136 remain unchanged.

Next, test whether repeated exposure and learning change a response over an animal’s lifetime. Use the same pre-impact history and vary a defined training contribution, check many encounters including held commands, and measure displacement and subsequent food transfer under other draws. [Spring observations](docs/JOINT-STRAIN.md) caution against using axial velocity on rigid links as a shortcut for deformation. Test actual length changes on flexible joints against the existing sequence of stretch readings before adding sensors.

[Checkpoint 321](docs/FANG-LOADS.md#compare-the-collision-with-the-two-brains) adds **Movement and contact → Both brains after a bite**. Follow a match to see the rounded tip, approach and friction beside the original cells’ next neural readings. For #96 against #791, closing supplied 78.4% of the work needed to clear the contacted coating. Friction brought it to 108.6%. [Removing friction for this hit](docs/fang-96.html) prevented a transfer of 10.69 energy. Both animals still felt touch. The solver measures geometry and motion. The brain has no attack label. Neither intent nor learned discrimination follows from a successful bite.

[Two recorded meals](docs/timing-731.html) illustrate a [timing study](docs/CREDIT-TIMING.md). Of 1,688 qualifying decisions followed by a meal, 423 first paid after a training update. Temporarily crediting an expected future payment helped in two worlds and hurt in one. Across 113 opening animals, intake was 57,359 with ordinary learning, 60,552 with the delayed correction withheld and 58,216 when carried across updates. Keep the timing change in the research harness. Rules 136 remain in effect.

[Checkpoint 320](docs/MOUTH-OUTLOOK.md) adds **Learning → 12-step energy forecast** in new worlds. [Watch one mouth catch and miss](docs/motion-736.html). Matched signals at the same mouth [predicted later intake](docs/MOUTH-MOTION.md) in 25.65% of rises and 1.99% of falls. In three different 8× worlds, accounting for change lowered RMS error from 36.41 to 35.99 across 9,886 completed windows. With this estimate in motor credit, 113 tracked animals collected 57,359 versus 60,552 loose food and had 69 versus 75 living offspring. No advantage for pursuit has been demonstrated. The predictor is useful for observation. The training effect remains experimental.

[Checkpoint 319](docs/FANG-LOADS.md#what-did-791-feel) puts the [same bite and both brains](docs/fang-96.html) side by side. At tick 2,947 both cells reported touch on the next sensory pass whether #96 took 10.69 energy or zero. The replay isolates friction at the original width and separately varies the fang gene. No rules changed. For physiology claims, distinguish the geometry the solver uses, what the controller receives and what the animal has demonstrably learned. Keep the next learning experiment from checkpoint 318.

[Checkpoint 318](docs/MOUTH-FORECAST.md) gives each loose-food mouth a sensing fringe with inherited reach and a maintenance cost. Watch [#761’s first meals, mistakes and accurate forecast](docs/mouth-761.html) or use **Learning → Mouth signal changed forecast**. Across 648,118 settlements the full prediction’s RMS error fell from 3.644 to 2.417. False alarms rose. In [four draws at each of 97 ordinary meals](docs/FORECAST-DRAWS.md), just one switched between payment and a miss. In three new 8× worlds the 115 eligible animals collected less loose food in total with the correction, with 71 surviving offspring in each arm. Prediction is useful for measuring surprise. Learned pursuit remains unproven. Next, test whether changes in sensation at the same mouth distinguish an approaching particle from one moving away. Keep misses and movement costs, compare later interception using the same physical disk, and follow offspring. Preserve the ability to exploit contact through a well-timed stroke. Check repeated signals near full reserves before changing any reward.

[Checkpoint 317](docs/PARTICLE-REPLAY.md) adds **Feeding → Watched particle** replays with the actual body, particle, sighting ticks, new pushes and first payment. In [97 individual comparisons](docs/MEAL-TARGETS.md), two animals caught the chosen grain only when the previous meal contributed to learning. Neither difference persisted under any of 14 other conditions per animal. [Try the 15 pairs for #763](docs/grain-763.html). Both experiments preserve rules 134. Next, tackle passive food rewards. Test whether a learner can predict ordinary income from its own pre-action sensory history and avoid crediting a random push for a drifting meal. Check forecast quality on later observations before changing learning. Use fresh worlds, full reserves, missed targets, survival and reproduction as controls.

[Checkpoint 316](docs/MEAL-LESSONS.md) isolates one meal’s contribution to training. Use **Learning → Meal feedback changed thrust** or [replay two meals](docs/lesson-744.html). In 97 separate continuations a fresh push eventually changed for 91 animals. During the common follow-up, 29 collected more loose food with ordinary feedback, 37 less and 31 tied. One animal accounted for 63% of the difference. The version that ate less had two offspring by tick 6,000, the other one. [Replaying two fang contacts](docs/FANG-LOADS.md#what-reached-the-two-brains) also separated pressure from the consequences of friction. Rules 134 remain unchanged. Next, distinguish a learned approach from drifting into a different patch. Test the same target under several flow and motor draws and include failed approaches.

[Checkpoint 315](docs/TRACE-CHANGE.md) gives each non-eye cell its own history of chemical exposure. Try **Food trace → Find change** or [replay five paths past one grain](docs/trace-744.html). After seven identical substitutions, changing swimmer 6’s eighth stroke changed a meal 37 ticks later. Its learning signal survived three intervening updates. No consistent feeding advantage across 234 animals and three flows. Next, isolate the meal’s contribution to the next update while keeping the actual catch, costs and motion. Test later actions on other encounters, including misses, before claiming learned pursuit.

[Checkpoint 314](docs/CONTINUOUS-COATING.md) follows the edges of each bite. In **Organism → Recent bites → Last bite on coating**, copper marks the span at impact. [Change one fang’s width](docs/arc-746.html). At tick 3,785 the coating on #729 blocked 31 of 32 orientations of the same hit after both brains had acted. The actual orientation let #749 take 30.61. In a separate [study of 63 first sightings](docs/PURSUIT-314.md), hiding the target grain from one animal’s eyes left all six captures on exactly the same ticks. Next, isolate the contribution of the waterborne trace to pursuit and test behavior under unfamiliar currents. Continue to distinguish useful behavior from active movement and chance encounters.

[Checkpoint 313](docs/RECEPTOR-PLACEMENT.md) lets cells inherit where they sense food trace. In **Food trace → Find contrast → Organism → Membrane signals**, gold marks the receptor patch. [Replay one bite at 20 widths](docs/fang-746.html) and [see what each brain received](docs/FANG-LOADS.md#what-reached-the-two-brains). On #780 the same coating that took the hit also filtered the chemical signal. With 193 animals in three 8× worlds, reversing a water pulse reversed which placement earned more food. Survival barely changed. [Replay one swimmer in seven currents](docs/current-409.html). Next, include misses when testing pursuit and measure the effect of rounding fang width to whole rim sections before changing wear mechanics.

[Checkpoint 312](docs/TRACE-LEARNING.md) adds **Food trace → Find response**. [Replay one stroke by #409](docs/swimmer-409.html). Equalizing eleven cells’ readings reversed a swimmer’s push. Changing just that push also left the grain for #738. Most of the approach came from the grain drifting. Among eight animals, #736 ate more with continued learning early and less by tick 3,600. Test whether the effect repeats on unfamiliar flows before claiming learned pursuit. The bite inspector now distinguishes [what a struck cell can feel](docs/LOCAL-COATING.md#what-is-a-scrape) from the friction and tip diameter measured by the solver.

[Checkpoint 311](docs/FOOD-TRACE.md) lets each non-eye cell sample a fading trail from plankton and remains. Try **Food trace → Find contrast → Organism → Membrane signals**. [Replay #736 with three versions of the signal](docs/food-trace-736.html). At tick 3,368 the ordinary and spatially averaged versions had each eaten three grains. The muted animal had eaten one and died a tick later. No consistent benefit from contrast across six animals, and no evidence yet of learned pursuit. Test acquired connections separately from inherited ones next. Across three 8× worlds, 16 of 39 eligible offshore newborns stayed for 600 ticks. None of 23 stayed for 2,400.

[Checkpoint 310](docs/LOCAL-COATING.md#when-the-cell-turns-after-a-bite) ties each bite arc to the actual sectors on the turning cell. [Compare two contacts one tick at a time](docs/where-it-hit.html). In 19.9% of 10,536 measured contacts the line between cell centers already missed those sectors at impact. With friction removed from #1048’s fang for one tick, 3.67% coating remained and the meal fell from 41.18 to zero. No contact or feeding rule changed.

[Checkpoint 309](docs/REVIEW-TRAILS.md) compresses the reserve histories in new recordings. At tick 7,200 in 8× Archipelago 5417, the recording shrank by 6.7% and all 119,460 values survived exactly. Use the current viewer for new films. Legacy recordings still open.

[Checkpoint 308](docs/FOUR-MOUTHS.md) follows [three generations born in deep water](docs/four-mouths.html). When the new mouth on #989 could touch food but could take none, other mouths recovered three of four objects and both births still occurred. Blocking any older mouth separately left no observed descendants through tick 9,600, even though the parent lived longer in all three runs. Two transfers could still be in dormant seeds.

[Checkpoint 307](docs/FOOD-AND-RESERVES.md) follows intake, upkeep and offspring transfers from birth, including time away from the camera. In **Organism → Food & reserves**, select the age of a change and choose **Show interval on map**. All nine comparisons with the preceding worlds matched after removing the new observational data. A 282-animal recording sample took 0.67 MB more.

[Checkpoint 306](docs/FANG-LOADS.md#two-recorded-contacts) shows the work from closing and friction separately under **Organism → Recent bites → Last bite on coating**. In [#497’s contact](docs/fang-497.html), friction made feeding possible. When [#727 hit a thin spot](docs/rim-735.html), closing alone sufficed. Neither animal receives a wound category. No feeding or collision rules changed.

[Checkpoint 305](docs/PROVISIONS.md#paying-for-the-actual-birth-site) checks dissolved nutrients where each direct child lands. **Organism → Birth provisions** shows the minimum at the parent. A poorer tile can require more stored food. Five of 1,853 earlier births had shortfalls. All 1,921 direct births in three new runs were funded. Older saves keep their rules.

[Checkpoint 304](docs/MEMBRANE-SIGNALS.md) gives individual cells a local reading of dissolved nutrients filtered by their response to depth. Try **Organism → Membrane signals**. [Follow #779 after it sprouts](docs/membrane-family.html). Weights inherited through pollen changed a swimmer’s response before the offspring made its first learning update. In a separate twelve-animal trial, three lived longer with local readings and three lived longer with averaged readings.

[Checkpoint 303](docs/NUTRIENT-CURRENTS.md) lets the currents move dissolved nutrients. Under **Nutrients → Find surplus**, compare the marked tile with its recovery target. [Trace a pulse of shelf water](docs/shelf-water.html) into deep water and two animals. Across three 8× Archipelagos, 18 of 38 eligible newborns stayed offshore for 600 ticks, up from 3 of 27 with stationary nutrients. Most of the change came from one world. [#1071 gave birth offshore](docs/images/birth-1148.jpg). The family survived through tick 14,400, with further births only in shallower water. Can a family support itself when a current shifts? In a separate [bite replay](docs/TOUCH-DIRECTION.md#does-sensing-the-direction-of-a-hit-help), muting direction left contact counts unchanged for 32 of 34 attackers and 31 of 33 defenders. No general feeding advantage was demonstrated.

[Checkpoint 302](docs/TOUCH-DIRECTION.md) gives non-eye cells the direction of contact pressure. Use **Learning → Touch direction changed thrust**, then **Organism → Direction of touch**. [Reverse one touch on #1041](docs/touch-1041.html). The two jet pushes were 168° apart. Restoring 16 direct connections to their values at development cut the gap to 2°. This was the strongest case in that world. In the earlier rules 125 study, 91% of repeat feeding through a gap followed uninterrupted contact. Among 27 attackers, ordinary touch gave no consistent feeding advantage. Test the new direction inputs on a cohort chosen before observing its responses. Keep direct learning, transmission and fitness separate.

[Checkpoint 301](docs/LOCAL-COATING.md) keeps wear where the fang landed. A gap moves with the cell's joints. In **Organism → Living shell**, compare the worn patch with the opposite side. [Turn the coating on #735](docs/rim-735.html) while holding both animals still in the same collision. Only four of 32 orientations allowed #727 to feed. In three 8× worlds, 9,177 later meals used the exact patch the same attacker had cleared and two used one cleared by another. Separate prolonged contact from leaving and finding an opening again before attributing this to steering. Neither brain receives a wound category.

[Checkpoint 300](docs/RETINAL-MOTION.md) gives each eye two signed motion signals. Under **Learning → Retinal motion changed thrust**, find a fresh command and compare it under **Organism → Body map**. [Jet 15 on #238](docs/images/retina-response.jpg) turned its requested thrust by 106° in a matched comparison. Fourteen particle feeders ate 24 particles with ordinary signals, 20 with motion muted and 26 with motion reversed. Only one world supplied animals exposed to the intervention. Does a learned turn improve the odds of catching the particular particle that prompted it across repeated motor draws?

[Checkpoint 299](docs/BEFORE-CONTACT.md) tracks first contact even when a full mouth cannot take food. In **Organism → Loose food**, follow sight, touch and energy separately. Of 1,623 catches in three worlds, 888 had advance sight. [Play the strongest mouth approach in Bay 14](docs/sight-1010.html). Recent weights also helped in this encounter with the grain hidden. Can the eye distinguish a moving image from a different one appearing nearby?

[Checkpoint 298](docs/SIGHT-AND-STEERING.md) shows [four living generations in Sheltered Bay 14](docs/images/bay-14.jpg) whose recorded intake came entirely from loose particles. Ten particle feeders saw ten new grains. None caught its chosen grain in any of six continuations, though five ate other particles during ordinary play. [Replay a different encounter with #166](docs/sight-166-turns.html) and switch between learning and frozen weights. Under rules 123, a direction earns the same learning signal after any number of complete turns. Pin a jet or swimmer under **Organism → Water impulses** to inspect the chances of each direction on a fresh stroke. Which of the particles that actually entered a mouth had the animal seen in time to act?

[Checkpoint 297](docs/ENERGY-FORECAST.md) gives each learner a private estimate of its next energy change. How much the estimate affects learning can evolve. Under **Organism → Neural activity → Energy feedback**, compare the prediction with the outcome. [Replay one grain in four worlds](docs/mouth-19.html). Hiding the grain from one animal’s brain still let it catch the grain. The [follow-up](docs/SIGHT-AND-STEERING.md#enroll-before-looking-at-outcomes) enrolled animals before we knew who would eat.

[Checkpoint 296](docs/LOCAL-EXCHANGE.md) makes cells compete for the dissolved material left in their water tile. [Compare two neighbors](docs/shared-water.html) before and after one cell loses its store. Select **Organism → Base upkeep → Cell recycling** to see the previous step’s actual supply. One offshore-born animal produced a child offshore without leaving. Both survived to tick 9,600, then ran out of energy by tick 9,857. Sustained reproduction offshore remains an open question.

[Replay a hard-coated cell at 19 fang widths](docs/fang-497.html). The [contact model](docs/FANG-LOADS.md#can-either-brain-identify-a-scrape) computes closing and friction. This rules 120 comparison used one coating value per cell. Rules 125 track thickness around the rim.

[Checkpoint 295](docs/CELL-RECYCLING.md) gives each cell a finite material store under rules 119. [Play the catch and near miss](docs/catch-902.html) to see how changes in energy affect a swimmer. Changing only #949’s packing allele in a replay enabled a local birth. That child could not feed itself enough to reproduce. Across three unmodified 8× Archipelagos, 11 of 54 eligible offshore newborns stayed offshore for 600 ticks and none reproduced there without leaving. Living populations also rose from 1,357 to 2,068 at tick 9,600. How should the per-cell need for fresh material affect actual local depletion? The map currently charges a body-sized patch at its center every 12 ticks. Measure the consequences for nutrient recovery, crowding, competition and bank isolation, including across seams. Keep the pressure and organ costs, and distinguish raw demand from actual removal at a depleted site.

[Checkpoint 294](docs/UPKEEP.md) follows newborn siblings on opposite sides of the shelf. Click **Organism → Base upkeep** to compare the cost of the animal's actual pose with perfect depth fit or a change in dissolved nutrients. Rules 118 charge each living eye at its own position. [Play the sibling comparison](docs/shelf-siblings.html) and select a cell to see why a center depth can be misleading. No continuously offshore parent born there reproduced in three 8× runs through tick 9,600. Could a costly, inherited ability to retain scarce material make a deep-water specialist viable? First separate what it saves in poor water from what it costs in rich water. Preserve the energy budget and the full population.

[Checkpoint 293](docs/FOOD-STOCK.md) lets a current carry a finite meal into nutrient-poor water. Compare Particles and Energy in Light & food. In three 8× worlds, offshore intake per body tick rose fivefold but none of the 31 animals born offshore started an observed uninterrupted offshore line. Follow the cost of keeping tissue alive between catches next. Compare animals by distance to the shelf, actual intake and maintenance before changing the economics. Use the [single-grain replay](scripts/replay-food-stock.mjs) to keep the distinction between food transport and active pursuit clear.

[Checkpoint 292](docs/MEAL-FEEDBACK.md) gives each mouth and fang a one-tick measure of actual intake. **Intake changed a command** shows the same decision with just that signal moved or silenced. Moving #690's reading between mouths reversed a jet's physical push. Restoring direct connections learned from intake history turned its command by 99.74°. In the same film, #294 felt pressure and touch on the cell that #372 hit, with no attack label. All large command differences came from one of three worlds. The test on 33 animals found no reliable feeding advantage. In seed 6101, #733 alone accounted for almost the entire difference. Check its reserve room, motor spending and competing food before treating extra intake as improved behavior. Compare repeated encounters and held-out motor draws across descendants.

[Checkpoint 291](docs/DIRECTIONAL-EYES.md) gives eyes inherited directional sensitivity. Living joints aim each eye separately. Under **Eyes on different targets**, look for eyes of the same kind sampling different spots. In seed 6101 at tick 2,535, #784's food eyes saw two plankton 61.7 units apart. Both all-around controls saw the same one. The new optics altered fresh movement commands, but there is still no general evidence of learned food seeking. In twelve additional draws #749 caught its particle nine times with food hidden and never with food visible. Compare the responsible impulses and competing food before judging the behavior. [Friction changed 626 feeding outcomes](docs/FANG-LOADS.md#how-often-does-friction-matter-in-older-colonies) in three long continuations. The model measures motion and coating loss. It cannot distinguish puncture wounds or intentional scraping.

[Checkpoint 289](docs/FANG-LOADS.md#can-a-wider-tip-get-through-a-hard-coating) found a wider tip reaching a hard coating where three narrow tips missed. In the replay of #336, changing the gene from 5.32 to 7 moved the contact angle from 63.7° to 58.2° and the meal from zero to 29.25. The comparison now lets you change only the hardness at a measured contact. Across 365 loaded tip contacts at hardness 75% or above, 30 took energy and five needed friction to do so. The solver never assigns attack categories.

[Checkpoint 284](docs/FANG-LOADS.md#does-tip-width-actually-change-a-bite) changes the expressed gene of a single fang in matched replays. All 15 tips on #106 reached the same cell of #479. A small increase from 1.707 to 1.761 units blocked a 21.80 meal. The narrowest tip took less than an intermediate one. The same gene contributes to feeding strength. Recent bites shows the measured work and the amount needed to remove the remaining coating.

[Checkpoint 278](docs/FANG-LOADS.md#did-sliding-matter) separates the motion energy lost to closing and friction on a measured hit. A fang is a rounded projection aimed by its supports. Coating is one quantity per cell. Never infer a cut, an attack category or intent from a loss of coating. The guide identifies the historical rules in use. Keep the recorded work separate from the amount eaten and report when earlier recordings lack the split.

[Checkpoint 275](docs/FANG-LOADS.md#where-is-the-tip-now) shows each selected fang's current width and extension in Natural view. Its ring marks the limit of the search at this pose. A measured strike has a separate diagram in Recent bites. #422 repeatedly shortened and re-extended one projection as its joints moved while two other projections stayed out. This alone gives no evidence of a purposeful strike. Check for a learned advantage over a passive continuation before attributing a maneuver to the controller.

[Checkpoint 274](docs/DIM-VISION.md) gives each animal inherited eye sensitivity and each eye its own history of light exposure. Follow Seeing in dim light and compare incoming light with the signal reaching the controller. Across 15 successful offshore sightings followed by a meal, hiding the target from the controller left nine catch times unchanged, advanced four and prevented two within the observation window. Both animals that missed still caught the particle without propulsion recoil. Enroll animals before the outcome and compare earlier and later weights in identical physical conditions. Watch bright-water losses and the absence of continuous offshore reproduction.

[Checkpoint 273](docs/CELL-RESERVES.md) limits a successful bite to the struck cell's share and moves reserves through the living mesh. A full replay showed that #833's active motion helped keep its fang aligned with #775. Earlier weights outperformed later weights in four of five paired trials. All three animals that took at least half of gross intake from prey died without admitted offspring. Follow mixed diets and unrelated contacts prospectively across more worlds. Test the role of particular sensory inputs separately from movement and learning. Keep older saves on their original rules.

[Checkpoint 272](docs/FANG-LOADS.md) measures closing at the moving tip, transmits equal and opposite reactions through the mesh and bases wear on the motion energy lost over the width in contact. At tick 117, #372 no longer drains #659 while the two are separating. In an 8× world at seed 2015 through tick 9,600, the new model cut gross predation 95%. No descendant got a fifth of its intake from bites. Preserve the physical contact requirement. Separate intake, encounters, survival and reproduction over multiple seeds. The counts describe ecological outcomes, never target quotas.

[Checkpoint 270](docs/LIVING-SURFACES.md#what-counts-as-sliding) shows the actual contact disks, projected tip and relative sliding direction for the selected animal’s last coated bite. Keep the distinction between computed contact geometry, chosen material coefficients and behavior the controller has demonstrated. The example at tick 441 establishes an effect of sliding on a payment. It does not establish an intentional maneuver.

[Checkpoint 269](docs/PROVISIONS.md) lets animals store a heritable share of actual meals to supplement direct births in nutrient-poor water. The replay of #710 shows a child only when that store is accessible. All ten supported offshore children with 600 ticks of follow-up died by age 401. Next separate what food is physically within reach, what is sensed and what cells can use before changing survival costs. Track both the parents and the children. Keep the unproductive gaps and avoid awarding energy for depth itself.

[Checkpoint 268](docs/LIVING-SURFACES.md#what-counts-as-sliding) exposes measured contact geometry, relative motion and actual coating loss in Recent bites. At fixed geometry, six of 62 shell breaks in the 2,400-tick run needed the sliding term. Treat physical measurements, chosen material-response curves and the signals accessible to a controller as separate claims. The red fang marker does not display the projecting tip.

[Checkpoint 267](docs/PRESSURE.md) introduces inherited pressure tolerance, gradual acclimation and nutrient affinity in ordinary new worlds. In the paired replay #772 lived 166 ticks longer with adjustment, while only the held animal had a child on the crossing. All six 8× comparisons still had zero continuous offshore births. Keep the independent light and particle fields, empty gaps, and costs of specialization. Further work includes selective solvent and binding chemistry, wound traces, and low-light receptor gain with saturation and integration time.

[The depth and defense study](docs/DEPTH-AND-DEFENSE.md) distinguishes dark banks from deep channels and follows animals through actual crossings. Keep large unproductive gaps. Check whether pressure tolerance, uptake of scarce material and the ability to provision offspring can evolve separately. Measure locally born parents reproducing in turn. Use the same accounting for food, repair, lost tissue and seed provision.

[Living surfaces in checkpoint 262](docs/LIVING-SURFACES.md) put the first part of the Color Mod study into ordinary new worlds. Rules 104 resolve the first tissue a fang can actually reach. Each animal inherits a tendency to coat particular parts of its growing body. A physical layer costs energy, wears locally and changes feeding and touch. In seed 2015, #733 opened a gap used by its great-grandchild #828. Restoring just the final chip in a full-world replay reduced #828's next draw from 1.099 to 0.265. Those same teeth also attacked each other. The evidence supports an incidental benefit from shared wear. Any coordinated behavior remains unproven.

Keep watching whether predatory lineages can persist. Across three 8× Archipelagos through tick 3,600, total predation fell from 43,489 under rules 103 to 13,707 with directional teeth and bare founders, and to 8,735 in ordinary rules 104. The counts include sustained contact in crowded groups. Examine encounter frequency, approach angle, separation, self-protection and later offspring separately. Keep defense and attack open to the existing controller. Avoid scripted tactics, extra food or a guaranteed reward for using a fang.

[Checkpoint 263](docs/LIVING-SURFACES.md#did-the-animal-react) lets us withhold only the damage signal from one cell. #738 changed its discharge one tick after injury. Muting that mouth added one strike with ordinary training and none with further updates frozen. The frozen animal had already moved differently before the encounter. Next compare prior learning at the same starting pose across independent encounters and measure outcomes after repair.

[Checkpoint 264](docs/LIVING-SURFACES.md#who-is-getting-the-better-of-a-bite) shows net energy from bites, blocked strikes and remaining reserve in a close Natural view. Select one animal or track a pair. At tick 4,903, #828 had gained 1.04 against #733 while losing 54.70 across all opponents in the same 60 ticks. Keep the distinction between recent transfers, reserves and lifetime fitness. A gain can coexist with severe damage from another animal.

[Checkpoint 265](docs/LIVING-SURFACES.md#when-does-a-bite-land) resolves foreign bites at one physical instant after impacts. Probe both directions of travel and the world joins when changing contact code. In Ecosystem, Watch bite locates a live encounter from the overview. Preserve the original clock when following one. Keep rules 104 worlds on their historical update order.

[Checkpoint 266](docs/MEALS-AND-OFFSPRING.md) follows intake through reproduction. Removing a meal from #938 delayed a birth and changed a brood of two to one. Two animals repeated a prey majority in consecutive age windows in one of three worlds. They were parent and child. Keep kin transfers separate from evidence for pursuit.

## Light and particle supply

[Checkpoint 290](docs/POSITION-MEMORY.md) lets inherited sensory connections learn from changes in tissue and target positions. In **Organism → Body map** compare a fresh command with the same draw after muting one memory signal. Restoring only #541’s earlier target-position weights changed one swim command by 90.50°. Across 28 particle-majority animals every tracked catch with frozen later weights survived both blank vision and removal of recoil in separate replays. Look next at which objects the eye switches between, and which meals depend on those switches. Preserve the difference between command learning and useful pursuit.

[Checkpoint 288](docs/DELAYED-CREDIT.md#why-the-test-order-mattered) corrects a test that let the first cue alter receptor memory for the next cue. A rules 113 controller once differed by eight percentage points depending on test order. Both orders now give 50.51%. We reran the [motor comparison](docs/MOTOR-LEARNING.md#can-a-brain-learn-from-delayed-consequences) and the half-life experiment. Removing extra weight from immediate feedback helped at some delays and hurt immediate learning. Keep the current learner pending a repeatable physical benefit.

[Checkpoint 287](docs/BODY-MAP.md#what-did-the-motors-actually-do) shows the physical recoil from each jet and swimmer in **Organism → Body map**. The dial and 60-tick history combine the pushes and the spin readout measures their turning effect. Three 8× films retained the original world digests. Keep this measurement separate from the animal’s final velocity and from its sensory inputs.

[Checkpoint 286](docs/STROKES.md) replays individual motor impulses and whole commands. Across 47 first sightings all nine natural catches survived hiding the tracked particle. #722 missed without propulsion, yet every one of its 34 pushes could be omitted separately. Removing one three-tick command delayed the catch by eight ticks. Removing a different one advanced it by two. Compare movement, use of sight and improved performance with practice separately.

[Checkpoint 285](docs/BODY-MAP.md) gives each controller the location of its cells and a body-relative projection of what each eye detects. View the sampled positions in **Organism → Body map**. Withholding pose changed 498 of 49,916 fresh decisions by at least 5% of full effort. Across 75 first-sight comparisons, later weights gained one catch and lost one relative to earlier weights. #704 sometimes benefited from vision but earlier weights caught more often in a separate set of draws. Next check whether body position helps time a particular stroke, keeping sensory response, useful movement and improvement with practice distinct.

[Checkpoint 283](docs/ONSET.md) starts each fork immediately before a new particle first reaches an eye. In the earlier study 21 of 22 animals had already seen their target. In the new sample the same 11 of 66 later-weight trials succeeded with accurate, scrambled or absent food vision. Recoil gained three catches and lost two. #722 lived entirely on loose food and needed a push for both of its catches. Look for what distinguishes a productive stroke from drift before crediting the controller with pursuit.

[Checkpoint 282](docs/INTERCEPTION.md) compares 22 animals in three 8× worlds. All eight later-weight captures also occurred with earlier weights and with loose-food vision hidden. Removing recoil prevented two catches by #681. None of the seven exclusively particle-fed animals caught the enrolled particle. Before changing the learning rule, measure the opportunity to steer from before first sight and test what survives without starting memory of that particle. Keep the original physics and avoid any steering reward tied to a particular food source.

[Checkpoint 281](docs/FOOD-BEARING.md) shows how a first sight changed the command of a specific jet or swimmer. Of 1,308 comparisons, 123 reached 5% of full scale. Reversing a signal turned #620’s active swimmer idle. Hiding the same particle for all 53 readings left the catch time unchanged. Use the full replay to test consequences. Do not use highlighted events to estimate a catch rate.

[Checkpoint 279](docs/MOTOR-LEARNING.md) teaches from the probability of a zero-effort command and the selected side of a grip switch. Earlier saves retain the old rule. Swimmers and jets show their probability of resting before the draw. Hidden variations behind identical commands no longer changed any of three 8× worlds. Delayed cue learning improved in two groups of 96 brains. Loose-food intake rose in two worlds and fell in a third. Fewer animals survived overall. Compare earlier and later policies in the same prospective feeding encounters before crediting learned food seeking. Record costly pulses that fail to reach a particle alongside successful interceptions.

[Checkpoint 277](docs/PARTICLE-DIETS.md) separates exclusive and majority particle diets from zero solar intake. At tick 9,360 there were 13 exclusive eaters among 1,485 living animals. Six qualified for the later replay, all related. Three fed without issuing a positive jet command. The largest benefit of later weights persisted without new loose-food images. Check sensory history before enrollment and repeat across unrelated lines. Distinguish neural commands from the actual impulses when evaluating movement.

[Checkpoint 276](docs/FOOD-SIGHTINGS.md) follows individual loose particles from controller sight to actual intake. Use Ate food seen earlier, then compare mouth and food displacement. In three early 8× worlds, 12 of 15 candidates ate loose food and three caught the enrolled particle. With accurate bearings seven animals gained from the preceding 240 ticks of training, seven lost and one tied. Check later cohorts and the effects of current, delayed reward and passive feeding before changing the trainer. Keep misses, growth and deaths in the sample.

[Checkpoint 271](docs/PARTICLE-CURRENTS.md) puts plankton and remains in the same water velocity field as floating seeds. In three matched 8× worlds, 72% of plankton initially observed outside deep water reached it, up from 24%. Five of twenty direct children born offshore ate loose food there, up from one. No locally born parent stayed offshore through a direct birth of its own. In #890, removing sight of each captured particle left all three meal times unchanged. In #981, all 17 meals were too dim to see. Next test a heritable tradeoff between gathering light over time and reacting to rapid changes. Keep absent light and blocked rays uninformative. Compare vision against blinded and direction controls, and acquired weights against birth weights. Separately test mouth contact timing at the end of the particle step before changing the solver.

[Rules 103](docs/ARCHIPELAGO.md#where-light-and-food-diverge) let water clarity and drifting food vary independently on the same shelf. Check the field, actual local intake and offspring separately. At 8× the clearest contrasting examples were a four-armed family eating on contact at 2% light and a three-armed photosynthetic family with no mouths. Keep that difference free to emerge or disappear. Never select a diet, behavior or population size based on an observer's map category.

[Replaying further learning](docs/LEARNING-REPLAY.md) changed physical strokes and later meals for three related animals. One parent survived longer with further updates withheld while its direct child died earlier. A second gained more energy with learning and died on exactly the same tick either way.

[Particle pursuit](docs/FORAGING.md) tests what the eyes and the acquired weights contributed separately. In the 8× Archipelago at seed 1321, #1822 collected more plankton with its acquired weights even when directions were scrambled. A favorable early response to food bearings faded. #966 still caught all eight original targets when each was hidden individually. Do not label a sighting, a meal or a higher motor rate as learned pursuit. Next compare equally active movement with and without timely feedback. Enroll unrelated families before inspecting outcomes. Keep unpaid contact, spare storage, birth transfers, opening distance, currents and deaths in the analysis. Preserve the unmodified replay as a byte-level control. Count a successful animal without neurons as a valid outcome.

The Light & food square now reports [resident diets](docs/ARCHIPELAGO.md#do-these-communities-persist) alongside current supply. In five 8× runs four had direct births in dim water with abundant particles through tick 6,000. One had none, and by tick 19,200 in seed 1321 only six bodies lived in those conditions. Next separate arrivals, local births and uninterrupted residence across moving gradients. Compare fresh particle intake per unit of mouth contact and per acting animal against actual maintenance costs. Check whether seeds can establish at different light levels without assuming every patch should become populated.

## Time to learn before reproducing

[Life history](docs/LIFE-HISTORY.md) in rules 96 measures time, fresh decisions and actual recurrent updates through an animal’s first admitted child and beyond. A longer common maturation period and a larger reserve give the same physics and controllers more ticks. Keep evaluating colony expansion and adult displacement. Test whether learning changes behavior usefully with matched observations and interventions that preserve the same draws. Keep late development and successful reproduction without a brain as legitimate outcomes.

Track the first meaningful decisions of actual newborns separately from the starting population. At a reference 30 ticks per wall second compare age at death, time to first direct child, first donor and recipient events, net displacement and path length in body lengths, fresh motor choices, accepted impulses and nonzero neural updates. Keep the physics and feedback cadence intact. Distinguish having opportunities to learn from evidence of a useful learned response. Test each candidate against survival, local lineages, multiple living banks, pollen and seed success, and the time it takes a colony to fill its surroundings.

## Long dormancy and seed consumers

Keep testing the user's two linked concerns in the ordinary Archipelago. Large groups of islands should have deep gaps that no single seed can cross, with shorter local routes and slowly changing ridges elsewhere. Check physical distances across the world joins. Measure successful reproduction after arrival, persistent separation and regional differences in bodies and diet. A drop in the total number of seeds can simply reflect less habitat. Track the dormant stock per resident, resting versus drifting, the rate of new deposits and the fraction consumed. Protect free dormancy and avoid arbitrary ages, stock limits and assigned diets.

[Grouped banks and deep channels](docs/ARCHIPELAGO.md#deep-straits-and-short-local-crossings) in rules 94 limit some waterborne routes while retaining short-range exchange. Follow crossings to successful reproduction. Compare seeds still on the bed, seeds fully eaten and actual sprouts at matched times. A seed that first sank in deep water may later meet an eater or a changing ridge.

Rules 95 test [casing pressure at first descent](docs/SEED-TRAVEL.md#what-happens-on-descent) in Archipelago. Keep the distinction between a broken casing, an actual meal and a seed staying dormant for a long time. Continue tracking stock, nutrient return and establishment over multiple generations. Neither this nor an increased feeding rate guarantees an equilibrium.

Rules 93 let [fang and mouth anatomy](docs/SEED-FEEDING.md) exploit the same inherited range of compatible coats. Compare first contact, filling up, partial meals and full depletion. Identify where seeds accumulate beyond the reach of feeding tissue.

The parent pays to make a seed. [A dormant seed](docs/SEED-TRAVEL.md) has effectively zero metabolic cost whether it is drifting or resting. Time alone must never consume its stored energy or end its viability. Evolve dispersal and germination traits separately. Watch for long journeys, quick local establishment, viable seeds that wait through changing conditions and populations that meet after generations apart. Keep actual contact, landing, germination and descendants in the receiving habitat distinct.

Rules 84 introduce [selective feeding on seeds](docs/SEED-FEEDING.md). Follow the inherited coat, digestive preference and breadth through both birth routes. Compare the local coat supply with realized contact, digestion, and reproductive success over several generations. A single feeding adaptation should leave some coats inaccessible. Keep contact physical, retain ordinary feeding feedback, count energy actually taken, and account for any edible material left over. An incompatible encounter or a full animal must leave a viable seed intact. Measure predation separately from germination, and check whether local consumers respond to the seeds that persist there. Avoid an automatic cleanup rule or a target bank size.

Preserve every surviving embryo and its inherited neural state through long waits, changes in habitat and saves. Measure memory outside the JavaScript heap, archive size and the time spent checking dormant seeds. Make long dormancy practical through storage and scheduling improvements.

## Developmental genetics and body plans

Rules 91 preserve [matching learned responses through birth](docs/REPEATED-FRAMES.md#when-new-tissue-changes-the-wiring-at-birth) when tissue receives permanent addresses. Keep exact material identity separate from provisional wiring rank. The small change in #770’s jet at tick 106 survives a same-noise replay and disappears when only its 33 recovered coefficients are muted. Rules 92 give sensory and motor decisions [a shared direction tied to surviving tissue](docs/PROPULSION.md#how-a-body-keeps-its-bearings). Check a learned response before and after tissue turnover. A stable reference makes that comparison possible, but does not show that learning was beneficial.

Rules 88 allow [a repeated arm to arise in an unmarked body](docs/REPEATED-FRAMES.md#where-a-new-pattern-can-come-from) through one local duplication. Continue tracing what happens to each copy through reproduction, body deformation, independent changes in organ role and the acquisition of motor control. Check both the material address and organ identity. A position can persist after its function changes.

Make it possible for one heritable change to alter an entire arrangement of tissues. Investigate the earlier drawing experiment where a mutation adds, moves or erases a stroke in a texture. The texture guides physical construction. Compare that approach with a repeated, locally oriented growth program and a field evaluated at potential sites. Test reflection, several orders of rotation, repeated segments, asymmetric variation and combinations of those transformations. Let a change to a shared instruction reach multiple sites while retaining a way for one copy to diverge.

Permit an intact module to pass through generations without expression and later reappear through regulatory change. Age, developmental state and local conditions can gate expression. Test the same genotype before and after a regulatory change. Follow its descendants, including pollen crosses, through growth, injury, saving and reloading. Preserve stable neural identities where the same tissue recurs. New limbs can carry any compatible organ. Their usefulness must emerge from physics, sensation, learning and selection.

Measure intended geometry, actual construction, energy and space constraints separately. Compare the physical organisms in the same large worlds with the stable rules, including failed proposals and dying lineages. Inspect symmetry in a body-relative frame through development. Avoid imposing symmetry on the movements of a grown animal or giving it a scripted response.

## Reach and allometry

Study the range of body sizes and the reach of individual organs in mature, long-running Archipelago populations. Compare inherited frames with what actually grows. Measure body span relative to cell diameter and mass, lengths of articulated branches, the organs at their tips, joint motion and persistence across births. Check whether growth, collision or energy costs systematically prevent long limbs from forming before changing mutation rates.

If the existing range stays narrow, investigate heritable changes to joint length, segment repetition, stiffness and the placement of particular organs at the ends of limbs. Test whether an eye, mouth, gripping organ or motor on a long joint can develop, move and transmit load. Leave the use of those structures to sensory input, learning and selection. Keep the stable reference and avoid imposing particular body designs or a fixed distribution of sizes.

## Movement, feeding and feedback

[Physical contact](docs/BODY-IMPACTS.md) must change the trajectories of both participants. Measure penetration of visible cells, crossings through the gaps in a body, momentum, spring strain and cost at population scale. Compare the same actual encounter with a fixed camera. Preserve openings, flexible tissue, glancing blows, anchored reactions and the ability to feed. Test fresh starts separately from inherited tangles.

Keep [feeding on contact](docs/CONTACT-FEEDING.md) independent of neural control. A brainless body can eat. A full body leaves the remaining resource available. A grip on a feeding cell has its own control. Distinguish each approach, physical touch, positive transfer and amount stored. One held contact can supply many consecutive payments. Compare effects on first encounters and on continued access separately. A quiet interval in the energy record alone cannot prove an encounter is new.

[The learned touch replay](docs/BODY-IMPACTS.md#a-learned-response-to-a-collision) isolates two connections acquired during one animal’s life. The [offspring replay](docs/BODY-IMPACTS.md#can-offspring-use-a-learned-connection) follows their transmission and isolates their effect on one later decision. Compare inheritance from birth over longer runs before drawing conclusions about fitness. Keep sensory input, learned wiring, motor commands, physical travel and reproductive success separately measurable.

[Movement](docs/PROPULSION.md) should allow active travel, passive transport and long coasting after a push. Keep water coupling, mechanical transmission, morphology and motor control independently heritable. Measure net translation and turn of the whole body alongside local flexion. Compare matched impulses against passive drift, preserve the cost of real work and allow rest. A sensory change that alters one command, a successful encounter and a reproductive advantage need separate evidence. Never teach a prescribed role, reward a specific motion or spawn a matching behavior for a new piece of anatomy.

[Motor aging](docs/PROPULSION.md#when-a-motor-ages) now affects jet strength on the same schedule as the existing effort charge. Keep commanded effort, accepted water input and body motion separate. Track whether an organism with an aging actuator learns to change its output, shifts work to younger tissue or simply drifts. Use the same sensory input and random draws when isolating learning.

## Interpreting the ecology

[Landmark 235](https://github.com/rwill128/browser_neurogenesis/tree/stable-2026-12-18-observatory-235) preserves the December 18 version the user liked with opposite edges joined and repeated strokes in the initial body. Keep the stable branch and its independent local copy in `artifacts/stable-235` fixed. The 4× Archipelago with seed 1321 opens with a forked pair on #1, five rays on #8 and four on #12. Append `?size=4&habitat=archipelago&seed=1321&paused=1&follow=12` to the Observatory URL to inspect a starting body. When comparing future builds, distinguish the inherited pattern, the arms actually present, and the shape a body holds in motion. Measure these in ordinary descendants, including births from dormant seeds. Avoid guarantees of survival for particular forms.

[Checkpoint 214](https://github.com/rwill128/browser_neurogenesis/tree/stable-2026-12-18-observatory-214) is the December 18 stable reference for reproduction, inheritance, lifespan and the physical model. Preserve that playable world. Measure age, causes of death, offspring per event and lifetime success before considering changes to those mechanisms.

Prioritize larger, sparser worlds with distinct ecosystems in continuous water. Vary actual light, nutrients and food production. Leave long stretches that a resident cannot sustain itself in, rich banks that can support dense populations, and occasional narrow routes between them. Determine which crossings, if any, lead to descendants on the other side. A map of resource supply alone cannot establish migration, isolation or mixing.

Uneven abundance across regions is expected. A nearly empty channel and a dense reef can both be natural outcomes. Do not equalize regional headcounts, add migrants to balance a map, or favor a diet or brain type to produce a preferred distribution. Measure whether local resources, encounters, movement and heredity explain what happens. Test for artificial coupling when changing the population far away changes a local decision without any organism, substance or signal crossing the distance. Keep local sweeps, repeated adaptations, specialization and long intervals of isolation observable.

## Succession at the edge of a colony

Treat a dense population of small, rapidly dividing bodies as a possible early phase of succession. Watch what later generations can do at its edges. An abundant local population may provide resources or opportunities for other organisms. An association with the colony does not establish what an animal eats. Check actual intake, encounters and descendants before describing producers, prey, grazers or predators.

Track how long individuals and their descendants persist with few neighbours, including births in the same sparse habitat. Separate sparse parts of rich banks from depleted shores and exposed water. Distinguish a through trip from sustained residence. Compare cohorts at the same age, allow them time to reproduce and account for changing relief and common ancestry. Follow more than one world and look for changes across long intervals. Record when the observation ends while an individual is still alive.

Leave open the possibility that this happens under the existing energy, developmental and reproductive rules. Do not lower crowding, shorten a bloom, promote a complex body plan, prescribe a food web or subsidize survival in deep water to make a particular succession appear.

## Working method

[Checkpoint 280](docs/FANG-LOADS.md#did-sliding-matter) restores the single-file build with all of the viewer’s stylesheets. The offline file is a local snapshot. Rebuild it after changing the app and check the rules in Field guide. With networking disabled in Chrome, verify a new world advances, then load the recording of #106 at tick 87. The inspector should show 33.7% closing and 66.3% friction. The same viewer must still play older films without guessing missing measurements.

Preserve a playable version while testing more ambitious mechanisms. Keep any simplified experiments identified in the interface and separate from claims about physical or learned behavior. Do not fill a declining world with hidden immigrants. Verify outcomes in the browser and with reproducible comparisons across seeds, including adverse conditions.

Commit and push tested checkpoints to the `evolution-observatory` branch. Verify the remote tree and keep the prior history accessible. Keep `main` and the deployed site unchanged unless requested. Document the result, the limitations and the most important unanswered question for each checkpoint. See [the initial observations](docs/OBSERVATORY.md) for the original baseline.

## Ecological success criteria

Measure successful reproduction over many cohorts, divergence and coexistence after a bottleneck, spatially distinct ways of life, and changes in behavior within a lineage. Even descendants of a single survivor may diversify repeatedly. Ancestry is useful for reconstruction. The number of original ancestors left is not a measure of evolutionary success. Compare many seeds over long periods and observe recovery after disturbances. An occasional sweep or extinction is a useful outcome. Persistent collapse to the same strategy across runs is a signal to investigate the environment and tradeoffs.

Allow long periods of simple life. Abundant photosynthesis or a decline in inherited neural tissue can be entirely plausible, especially when useful neural control depends on several complementary structures and many generations of learning and selection. Set no target proportions for complexity, neurons, diets or body plans. Keep observations separate from diagnoses. Measure when a heritable capability first appears, how often it is lost and regained, and the survival and reproductive consequences in different environments. Distinguish developmental potential from injury, aging and expressed anatomy. Test that evolution can reach a capability before interpreting a long wait for it. Do not subsidize the outcome.

Use the [trait accessibility experiment](docs/TRAIT-ACCESS.md) to distinguish slow evolution from an unreachable trait. Preserve old saves with their original simulation rules when changing the model. Label deliberately reduced experimental fixtures and confirm ecology in full worlds.

Explore emitters as physical organs whose secretions move with the fluid and can change chemical exposure, visibility, signaling and the emitter's own surroundings. Feed sensed conditions, proprioception, contact and feedback into the controller. Test for acquired reactions to these signals with matched controls. Do not assign fixed meanings like danger or food to a color. Look for interactions between mechanisms, including shelter that changes both visibility and the settling of seeds.

## Fidelity takes precedence over real time

[Checkpoint 333](docs/CELL-LAYOUT.md) reserves the remaining eye and feeding fields in the shared cell layout. Full Chrome checkpoints were identical in both orders in two 8× worlds. Median time per tick improved in all four comparisons, but two tail measurements got worse. Native WebGPU step time fell about 4% in restored worlds. Check memory as active cell and seed counts grow. On this Node build the extra storage averaged about 41 bytes per active point.

Scale the original continuous physical simulation. Every creature at every distance keeps its mass points, deformable springs, neural state, physical controls, aging and reproduction. Food, fluid, force and contact remain active outside the viewport. Keep useful broad-phase acceleration, GPU compute and renderer culling. Never replace organisms with a lattice, proxy agents, regional population estimates or an easier interaction model to hit a count. Report the actual number of simulated bodies, points, springs, particles, field cells and ticks. Slower time is acceptable. Record complete simulation runs for smooth later viewing and distinguish a visual playback from a resumable world save.

Use the [branch audit](docs/BRANCH-EVIDENCE.md) for turnover, continued births on each side, robustness to a single loss, and confirmed pairings. A form can persist after its original members die or its comparator changes. A count of inherited differences alone cannot establish an ecological niche or a species boundary.

## What should emerge

Do not define a menu of behaviors or mix predefined strategies. Selection acts on inherited development, neural structure, plasticity and physical capabilities. Individuals should be able to discover sequences of actions from observations, memory and the consequences of previous actions. Instead of declaring a creature a hunter or a grazer, observe trajectories, sensory histories, energy sources, shelter use, movement against the current, mating and responses to other organisms. Look for behavior we did not anticipate. Test whether learned changes actually help in unfamiliar variations of a task, and whether descendants benefit from the learned component when separated from innate weights.

A founder ID is a genealogy label. It says little about evolutionary diversity. Preserve ancestry through *both* parents, including delayed germination after a parent dies. Investigate divergence within families, hybridization across families and convergence between unrelated groups. Track whether inherited differences persist across reproductively successful generations, whether contemporaneous populations still exchange genes and where they live. Distinguish parallel branches from replacement of one form by another. Show the evidence behind each inferred split, its history and uncertainty. A mutation, a new label or a count of body types does not establish speciation. Inference is for observers only and must never decide who mates, what an animal does, or which form survives.

For each work session, check the live goal, latest user direction, repository status, tested checkpoints, and new evidence. Continue the highest-impact unfinished work. Retain failed hypotheses and measured limitations along with results. Revisit earlier decisions when large-scale runs reveal new behavior. Preserve one continuous effort even if the application resumes in a fresh context.

## Minimum playable scale

Keep the 4× option for faster browser observation, the 8× default, and the larger environments. The user asked for a little more space between organisms at the start. New worlds use 44 instead of 58 starting organisms per 600 × 440 area, with unchanged reproduction capacity. Every habitat runs in one connected physical world in the same app. There is no separate ocean demo. Small, fast fixtures are useful for engineering tests only. The minimum ecological test is enough room for distinct regional ecosystems to persist with little interchange over long intervals. Measure local births, survival, generations, habitat conditions, lineage composition, transport and exchange of organisms, pollen and seeds. Observe extended periods of isolation, occasional crossings and the fate of immigrants. Don't tune for population alone or assume widely separated regions differ just because their backgrounds look different.

## Engineering requirements from observing the larger world

Remove founder rankings from the main view. Keep stable names for inferred persistent branches that can form repeatedly within the last surviving population. Record both parents, living contrasts, the age and scale of the change, and uncertainty about isolation. A long run that has lost every initial population but one should still be scientifically interesting.

A high-fidelity run may take hours. World time, recording cadence and viewer refresh are separate. Keep inspection and interventions responsive while computation advances slowly. Support resumable checkpoints and time-indexed viewing, including neural history, local resources, suspended development, drift, RNG and reproductive queues. Use wall-clock benchmarks on complete large worlds to prioritize engineering. Compare exact seeded outputs for speed-only changes. Measure the cost of solver synchronization, spatial queries and allocation. Preserve learning, physical detail, remote updates and opportunities for unexpected behavior even when those are expensive.

## Evidence and remaining performance work

Checkpoint 237 reserves one physical cell field for the ancestry of a deeply grown bud. The proof is assigned during growth, before a cell can see or feed. New and restored cells can now share the same layouts. The proof stays absent from the archive until needed. Unknown field orders and explicit undefined values retain their original representation.

In Chrome WebGPU, an 8× Archipelago save from rules 87, seed 1321, tick 6,000 took 60.77 → 56.12 ms per tick against checkpoint 236. Reversing process order gave 59.88 → 53.65 ms. Each comparison used `scripts/bench-restored-worlds.mjs` with 58 warmup and 144 measured ticks in alternating blocks of 18. All four runs ended with the same 2,095 bodies and the same 396,334,561 bytes at tick 6,202. These timings include GPU completion and exclude rendering and file I/O. Recheck on fresh worlds too. The first 111 ticks of a 4× Tidal Basin showed no clear benefit.

Checkpoint 244 removes the second JSON round trip for inspector groups during Chrome recording. Compare a paused Chrome runner against a shallow copy whose `inspectGroup: (start, end) => runner.inspectGroup(start, end)` invokes the array path. Capture the same tick with a new writer for each file, alternate order, compare hashes, then open the last file and inspect residents from different groups. See [capture measurements](docs/HEADLESS.md). Keep custom inspectors on the host validation path.

Compare actual ticks per wall second separately from camera callbacks and from the playback rate of a movie. Preserving floating-point order matters for a long evolutionary run. Use full-field comparisons and complete checkpoint equality where possible. A short matching sample is useful evidence, with limits. Measure both initial and mature ecosystems, including resumed worlds. Include buffers when quoting browser memory. See [large-world evidence](docs/LARGE-WORLDS.md) and [long-run instructions](docs/HEADLESS.md).

The 8× experiment reached nine inferred branches by tick 2,400. Test whether multiple reproducing branches coexist through many turnovers and whether different habitats reward distinct ways of living. Track tissue inheritance and expression, sources of energy and the fate of migrants across those turnovers. Distinguish voluntary grip from effective learned use of an anchor. Test whether partial transfer through pollen and seeds improves behavior under matched conditions. Rules 3 carry connection changes from either parent. Test whether hybrids can use those changes when sensory and motor organs have diverged. Rules 4 remove the clear-water hue response. Rules 5 couple eyes to light at the target. Compare matched test streams to distinguish general effort from using a cue at the right moment. Revisit the readability of crowded regions at world scale and the range of viable body plans. These are open questions.

## Development and local density

In the historical 8× CPU run at ticks 1,200, 2,400, 4,800 and 6,000, the proportion of survivors aged 600–1,159 ticks that had grown at least once was 20.34%, 17.13%, 0.83% and 1.06%. Those are observations from one seed. The old engine suppresses tissue growth to 5% near the world population ceiling, then blocks it completely. In addition, new organisms divided a 10,000-tick schedule among two to four stages while initial cells lived for 1,160–1,610 ticks.

Rules 7 separate an organism's growth from global birth capacity. Founders start with stages spread across the expected lifetime of their original cells. Boundaries remain heritable and mutable, with the base profile available outside the windows. Growth keeps its energetic costs, cooldown, dye sensitivity, physical clearance checks within the body and cell limit. Unspecified instructions leave the inherited tissue weights alone, mirrored additions consume plan slots and the interpreter no longer pays energy for executing varied instructions. Earlier worlds preserve their historical rules.

Measure the consequences for survival, reproductive success and growth in matched age intervals. Investigate crowding separately at initial placement, direct birth and germination. Compare real cell overlaps and long-term occupancy across different habitats. Avoid forcing a uniform distribution. Physical opportunities for colonization, cooperation, clustering, predation and isolation all matter.

## Connectivity after tissue loss

In a seed 1321 engineering fixture with the rules 8 spacing checks, 50 individuals lost connections as their cells aged. In 10,065 out of 170,390 individual observations through tick 1,680, pieces with no connecting spring could still sense, act and share the same store of energy. Rules 9 kept every surviving body connected in 168,847 observations of the matched fixture. Verify this in long, full-size worlds.

When a cell expires, the largest connected piece retains the identity and the inherited blueprint. Equal-size ties use original point order, independent of organ function. The remaining energy, capped by living tissue capacity, is divided by live cell count. Each detached cell can become a drifting food particle worth at most its debited share. A full particle pool or expiry can dissipate that energy. Surviving neural connections retain their organ identities. This is tissue loss. Viable fission would require separate reproductive accounting and independently functioning descendants. Whole-body death still uses the older particle supply rule and needs a separate energy audit.

## Inherited articulation

Before rules 12, new structural mutations added a triangle across an existing edge. A cell with one link could appear through damage, but the normal construction path could never produce an unbraced chain. Rules 12 let the existing structural mutation draw choose a local extension or the triangulated form according to the inherited appendage bias. The chosen edge supplies a local axis. Bend, length ratio, taper, continuation and depth shape the chain. Each new segment copies local organ genes and spring properties. A copy gets a fresh neural identity. Recentring a plan preserves the identities of surviving organs. Mutations can also prune single-link tips. The safety ceiling is now 24 cells, with the prior cost curve through 14 cells. Old saves retain their original rules.

At tick 1,200 in matched 4× WebGPU runs of Tidal Basin, seed 1321, 0 of 1,825 living organisms under rules 11 and 116 of 1,826 under rules 12 had a one-link cell in their inherited plan. Those 116 had 39 recorded offspring in total. All living bodies in both samples were connected. Individual 2058 had a three-segment swimmer extension. The shape alone does not establish directed propulsion, a useful learned stroke, or a fitness advantage. This is a single early observation. Compare growth during life with inherited structure, test actuator control against passive drift, and track the persistence of distinctive structures in surviving descendants.

## Crowding after the first generations

The 4× option and 44 organisms per 600 × 440 area leave more open water at the start. Reproduction can still fill the map. Inspect local competition before changing capacity. The field uses rectangular grid cells. Previously maintenance depleted a patch with radii about 25.8 and 18.9 in physical units, depending on direction. Rules 13 use a circular patch of radius 30 at every map size. The peak debit per living cell, regeneration, food supply and birth limit are unchanged. The integrated per-cell demand rises by about 87%. A neighbor can now draw on the same patch from farther away. Feeding cannot raise a poor channel to the ordinary depletion floor. Existing archives keep the historical raster and floor.

In 4× WebGPU pilot runs with seed 1321 and the same initial population, there were 2,303 residents at tick 2,400 under rules 12, 1,827 at radius 27.5 and 1,600 at radius 30. The latter had 927, 323, 231 and 119 residents across the four regions. Each region saw births in both sampled intervals. The pilots preceded the poor-channel floor correction. A wider radius also reduced the number of surviving inherited cell combinations at that tick. This is a local competition experiment, with no promise of equilibrium or greater diversity. Rich habitats can still fill. Measure later turnover, regional mixing, body size and persistent divergence.

## Neural control of shape

Rules 14 introduce reversible contraction genes on flexible springs. Read [the controlled muscle experiments](docs/CONTRACTILE-SPRINGS.md) for the mechanics, costs, comparisons with frozen weights and evidence of transfer to offspring. The changing-light experiment now includes masked inputs and tests where the inherited response costs energy. Measure expression, cost, persistence and learned coordination in the connected worlds. An increase in muscle count is not a success criterion.

## Energy after death

On rules 15, the edible energy released by a dying body is limited by its remaining reserve and a share of its paid construction costs. A cell stores half of the energy spent on its construction. That fraction is a modeling choice. A direct brood shares the actual overhead debit, a fertilized embryo retains part of its own overhead, and growing cells draw on the paid growth cost. Initial tissue has no credit. Neither inherited drawings nor learned weights carry energy.

The final cells supply positions and drift velocities for the particles. A detached fragment can release its own paid tissue even with an empty reserve. Each release consumes that claim once. Partial age loss can dissipate tissue, as can particle limits, expiry and unused food. Ambient food, light and manual feeding remain external supplies.

In a paired 4× seed 1321 trial with rules 13 uptake, the old payouts put 46,351 units into scavengers by tick 3,600. Of those, 35,754 exceeded the entire reserves and traced tissue of their respective sources. The bounded trial transferred 7,296 with no measured overdraw. All regions reproduced. Overall abundance was 1,830 versus 2,006. Alternate approaches to recycling consume different random draws and create different local cues, so the population difference does not isolate an effect of energy. These trials preceded the muscle change and an extra test for detached cells with empty reserves.

## Growth in moving water

On rules 17 the appendage genes also influence what a living organism builds. Each permitted growth event chooses a branch or a triangulated addition according to the inherited appendage bias. A branch follows a real spring, turns by the inherited bend and takes its length from the unloaded edge and the current growth distance range. Taper changes radius and mass. Continuation can extend the new tip within the same event. The depth limit caps successive bud segments. Tissue roles come from the existing age and instruction weights. There is no assigned motor sequence. A flexible segment can carry forward the source spring's contraction capacity and receives independent motor outputs when a controller is present.

Bilateral growth uses an axis from the pre-growth center toward the first surviving cell away from that center. This axis turns with the organism and can change after tissue loss. The mirrored side can fail independently. A new site must clear walls, nearby tissue and rock silhouettes, including its links, and pays for the actual material added. Accepted cells start at the attachment point's velocity and reserve space for the rest of that tick. Failing the energy check rolls back the entire addition. No new cell can fix itself in open water. Real grip still requires contact with a rock.

In a 4× WebGPU basin at tick 1,200 (seed 1321), 252 of 1,323 living organisms carried a branch grown after birth, 57 carried a second or deeper segment, and none contained a fixed point. In the rules 16 run, 100 of 1,481 had a fixed point, including 98 with no contact at a fixed point. The two rules consume different random sequences. One organism in the new snapshot carried a contractile spring involving a grown segment. We need longer observations to establish how often such structures get used and whether the same developmental sequence recurs in offspring.

## Time and risk of development

Under rules 19, a successful growth instruction pays for a complete proposal up front. Only the first small bud enters the live mesh. Its radius, inertial mass and the unloaded length of its links rise over physical time. The solver moves the living point. The interpolation changes the amount of tissue and rest lengths, never its coordinates. A longer arm takes longer to extend. The growth timescale uses six length units and 1.75 radius units per simulated second, with a minimum of a quarter second per cell. These are modeling choices. A new cell starts sensing or acting as soon as it joins the organism. Its paid energy storage is available immediately.

Each subsequent site is expressed relative to an existing edge in the new pose. It must still clear neighboring cells, rock surfaces and the walls. A blocked site can wait one simulated second. Lost supports cancel downstream development. A failed segment has no neural ports, contact area or food value. Its committed budget dissipates. Growing tissue can collide, bend, feed, sense or be shed. This creates a testable distinction between the inherited plan, what an organism could afford and what it actually managed to build.

The living diagram reports the current organ and elapsed fraction of its growth time. A partial mint ring follows that cell. The count of pending buds excludes the cell currently growing. A checkpoint includes active tissue, links, outstanding plans, paid shares and progress. In a 4× native WebGPU basin (seed 1321), 61 of 1,306 living organisms were expanding a cell at tick 1,200. At tick 2,400, 59 of 1,423 were expanding tissue and one was waiting for space. The next question is whether successful development recurs in a descendant and whether the controller can make use of the same new organs across generations.

## Contact at a basin edge

Rules 89 revisit a rare jam where successive shifts at a rock leave a cell center embedded or carry an embedded center behind its previous support. A bounded translation and rotation have to clear all nearby rocks, links and other bodies. Keep the impulse already exchanged. Rotate velocity relative to the center of mass and release any grip left behind. If the solver has insufficient evidence, if a previous turn has already moved another body or if a bystander blocks the sweep, the existing contact response stands.

In the 8× Twilight Reef CPU replay with seed 1321, #938 and #2740 had crossed links for 53 consecutive ticks from 73 through 125 under rules 88. Under rules 89 the same window had no crossings. Both runs had 2,964 living organisms, 190 births and 42 deaths at tick 125. This covers one failure mechanism. The final guard scans the live population only for a feasible deep correction. A side experiment enabling that guard on the older 8× Archipelago at tick 12,000 found 114 multiple-contact candidates over 96 ticks and none needed the scan. Profile jammed terrain before indexing this path. The earlier impact grid can miss both displaced bodies and newborns.

Rules 20 apply the solid boundary at the cell rim. A cell can slide along it, and a cell moving back toward open water keeps its velocity. Only an incoming normal component reverses, with 40% of its incident speed. A later rock correction can push another cell out of bounds. The mesh gets a bounded local correction after that pass. A cell squeezed between rock and wall can slide toward the nearest opening without gaining speed from the correction.

In two paired windows from a mature 4× rules 19 world (ticks 4,801–4,980 and 6,001–6,090), the new contact pass eliminated measured rim crossings. Maximum penetration into rock fell from 1.93 to 0.49 and from 0.67 to 0.61 world units. The mesh can still deform under pressure. Peak spring stretch relative to rest length rose from 1.72 to 1.98 and 1.55 to 1.59, and mean pairs of organisms with overlapping cells rose from 26.38 to 28.32 and 46.52 to 49.58. These observations support a boundary repair. They leave crowding in the interior an independent ecological question.

## A brain that survives growth

Among 5,091 living controllers in a rules 19 world (8×, seed 1321, tick 2,400), 1,468 had already lost their recurrent state to a change in anatomy. Their bodies recorded 4,089 resets. The previous representation saved weights but discarded the memory of recent observations and decisions at each such change.

Under rules 21, if the same recurrent core survives, observations and action pairs in the training window follow the same organ identities as the learned weights. A new sensory channel contributes zero to gradients for earlier ticks. A new motor has no prior decision. Losing an effector removes its sampled actions from the gradient, and losing a sensor removes its column. Hidden states remain the ones the creature actually experienced. The next observation settles any outstanding reward using the original energy reading. Malformed histories and incompatible neural dimensions still trigger a reset.

A test inserts an emitter and grip on either side of an existing set of motor channels during an active learning window. The update to every surviving weight matches a control trained on the original body, and the new weights are unchanged by that history. The other tests cover tissue loss, replacement of the controller, reproduction, delayed rewards, compatibility and exact continuation from a save. A descendant receives a fraction of learned changes to matching parameters. It starts with its own empty memory. At this point a parent's learned channels for tissue that only appears after birth still lack a reliable way to reach the equivalent channel in an offspring.

## Learning that waits for a body part

Rules 24 give each GROW instruction an inherited identity, a proposal seed and a mutable probability of reusing the inherited proposal. The program, available material, sensor preferences and local environment still determine what can develop. Reusing a proposal stabilizes choices such as an attachment, tissue type and handedness across individuals. The same instruction can build differently if a support disappears or the site is obstructed. Later placement attempts draw fresh alternatives. Failure of a patterned event allows a fresh retry without advancing the count of successful uses.

A matching organ must originate from the same instruction, successful use, slot, side and material supports. A brace uses both endpoints. A one-link tip uses its directed source edge, which also defines the physical frame of a delayed bud. A reflected tip takes a local reference on its own side. Later remodeling matches actual sensory and motor channels, including eye target, role and both halves of an action distribution. A very deep key beyond 216 characters or ambiguous material falls back to identity within one lifetime. Growth itself remains possible.

A controller can receive a private copy of relevant parental parameters before its future tissue exists. For pollen the snapshot is fixed at release. For direct reproduction it is fixed at conception. Once a matching channel emerges, its innate value and one quarter of the learned deviation become available once. Unmatched tissue gets fresh connections. The child retains its own hidden activity and prior learning. No parent observation, remembered state or action sequence is copied. An embryo that never develops the tissue cannot use this information, and a replacement controller cannot claim an earlier controller's pending weights. This mechanism currently requires a controller in the child at conception.

Tests cover material identity under rotation and storage reordering, physical support loss, independent pollen releases, interrupted development, replacement of neural tissue and single-use transfer. A controlled family developed matching tissue at different ages (383 and 99 ticks). An enclosing rock prevented emergence and left the imprint unused. A weight match measures transmission. Its effect on real decisions, survival and reproduction requires separate evidence.

## What a body color or an inheritance count means

The normal view colors the inherited form assigned at birth. That form can follow either parent and can be a short-lived variant. Color alone establishes neither a reproducing branch nor reproductive isolation. The twelve colors recur. Diet still uses actual lifetime intake. Old frames without form information retain their prior color convention. The display packs the form swatch and four observation flags into the existing byte per body. No changes to saves, ancestry or simulation events are needed.

The finder includes delayed learning when counting organisms that received learned changes. A body with both early and later transfers counts once. The growth filter requires at least one actual deviation from the inherited baseline on the current controller. The inspector reports cumulative parameters at expression, including output weights and biases. It cannot establish that the change survived later training or was useful. In a census, inheritedLearning remains the birth-only count. The new inheritedAtGrowth and inheritedMotorAtGrowth counts can overlap it.

## Neural tissue outside the primary controller

Starting in rules 25, each additional neuron has one to four local recurrent units according to its size gene. Size also affects the cost of running it. A grown neuron draws that size from the same developmental proposal as its other traits. The primary controller still sets the dense hidden width. The extra cells can sense their own dye, contact, flow, pressure, light and energy change, exchange signals with the controller on each decision and integrate information over time. They have no predefined response or assigned motor. A neuron promoted to replace a lost controller starts a new policy.

The policy update differentiates the two directions of coupling, self connections and local sensory coefficients over the same delayed reward window as the main network. It clips the combined gradient and bounds incoming recurrent connections. Local records in a training window follow the physical organ, including when the input order changes. Missing tissue is masked out of earlier decisions. Retiring a circuit discards its local history. The core keeps the previously observed hidden values.

Direct offspring and pollen can carry coefficients for matching units. An inherited growth program can unlock these connections when matching neural tissue develops. Each unit uses the same partial learning transfer as the primary controller. It inherits neither activations nor episodes. The pollen payload shares only the immutable baseline and the origin list. The audit in [the headless guide](docs/HEADLESS.md) also removes newly applied local deviations in its detached comparison.

Finite differences on a seven-step test compare all core and local gradients against a fixed sequence of sampled actions, including idle steps and tissue that appears mid-window. This verifies credit assignment. A changed command in an ecological replay establishes an immediate effect, but neither result measures long-run selection for neural complexity.

## What should limit births

Variation in population density is expected. What broke the experiment in the long 4× run was a fixed count of organisms. Once a distant organism filled the last slot, local parents could lose a reproductive opportunity. Drifting pollen and seeds had a separate shared limit. When it filled, later donors in the iteration order could no longer release pollen, even with sufficient energy and open water around them.

Rules 26 retain the same starting abundance and geography at each scale. Births, seed settlement and pollen release still depend on individual physiology and local conditions. Neither global count has a density cutoff. Only the JavaScript array representation has an upper bound. A shift toward smaller bodies can support more individuals, and extinctions or nearly empty areas are still possible. Existing saves continue under their original rules.

The [headless runner](docs/HEADLESS.md#runner-safety-stops) can stop an entire world between ticks. It saves the completed state, including simultaneous births. This preserves the event order for a later restart on a machine with room to continue. Resource monitoring cannot guarantee a save in every failure mode. Keep periodic checkpoints. The browser worker cannot use the Node heap monitor.

## A motor command and its physical result

The jets and swimmers once shared a backward-facing animated tail, including when a cell was idle. Both displays now use the signed velocity input passed from a motor to the water solver after inhibition and local caps. A swimmer exerts force on its own body and sends its water input the opposite way. A jet inputs water along its command angle. The existing jet model has no explicit opposite impulse on its own body. It can move itself indirectly through flow and drag. The discharge drawing illustrates an input, and the current map shows the resulting mixed flow.

In the Organism panel, choose a motor to mark the cell and its outgoing direction, including when the body conceals the plume. The Finder can locate either kind while active. New worlds record the last measured discharges beside each organism’s observations. Earlier saves need one step to measure current discharges. Neither measurement enters the controller or the force calculation. The direction and magnitude alone do not establish that the animal navigated successfully or learned a useful policy.

## Recovering a browser run

A user can enable recovery per run in Worlds. The first save is immediate. After that a five-minute timer queues one save if anything changed, even while paused at the same tick. Manual writes, brushes, physics steps and restores share one serial queue. A write failure releases the lease, reports the problem and leaves the world running. Loading a different file or starting a world does not turn on recovery for the replacement.

The browser stores two committed compressed streams per run. The worker writes an independent generation and closes it before updating the catalogue. A crash can leave a staging file, cleaned when a later visit obtains the exclusive lock. If the newest copy is damaged, the loader tries the previous one. The next save retains the copy that actually loaded. A UUID distinguishes tabs with identical seeds. A second tab cannot overwrite an active run.

The web build uses private origin files where available. Some browsers expose that API on local files yet reject opening it. The fallback writes bounded chunks into IndexedDB. A downloaded HTML file can share that storage with other local files in the same browser profile. The app explains the risk before opt-in. Neither storage path guarantees durability under browser eviction. Use exported files or the headless runner for experiments that need a permanent record.

## Learning beyond a training window

[Delayed feedback experiments](docs/DELAYED-CREDIT.md) describe the new eligibility traces, alternatives that failed, physical tests, offspring comparisons and reproducible commands for rules 26 and 27. Receiving a late payoff for an action is distinct from holding a sensory cue until the next decision. The latter remains weak across long delays. Look for genuinely useful responses to cues and compare retention, effort and energy under counterfactual tests. Avoid adding behaviors or rewarding a named action to make a demonstration succeed.

## Observe regional persistence and exchange

[Regional ancestry](docs/LARGE-WORLDS.md#regional-ancestry) follows both parental paths from a user-chosen tick, independently of branch naming. A comparison still works when all the individuals originally observed have died. Compare at several timescales. A single widespread ancestor can eventually connect most of a basin. Distinguish a crossing, repeated local reproduction, and the lasting transmission of a trait. Only the second has a specific consecutive-birth indicator here. Uneven abundance is expected and the observer has no effect on reproduction, settlement, energy or training.

## Heritable changes within a body plan

[Inherited shape](docs/INHERITED-SHAPE.md) reports the original geometric restriction, new mutation operators, clearances and a controlled pilot. Look at the distribution of reach, degree, tissue allocation and mechanical leverage *within* comparable inherited cell counts. Keep changes to physical structure independent of selection for any behavior. Confirm actual motor use and learned transfer separately. Test adult placement with real disks because an empty bend inside a long arm can be large enough for a newly placed organism.

## Learning from changing sensations

[Sensory history](docs/SENSORY-HISTORY.md) describes the rules 33 changes, paired feeding experiments, inheritance and the weaker effect with continuous training. Keep the distinction between a changed command, a useful choice in a chamber and reproductive success in open water. To measure the first, hold the recurrent state and actual motor noise fixed and remove only the direct sensory contribution to each freshly sampled action. Cooling actuators keep their last command.

[When a new fang changes its reach](docs/A-LEARNED-BITE.md) traces one new motor, its transmission into a dormant embryo, and three decisions in a full 8× basin. Test for missed opportunities as well as successful transfers. Track what actually enters the reserve and distinguish a live descendant from an unhatched seed.

## Timing and repeated development

[When a body builds a new part](docs/DEVELOPMENT-TIMING.md) follows physical structures through successive generations, tests longer visits to a growth site and describes how to audit a saved world.

## Locality of a decision

[How far should a skipped action reach?](docs/LOCAL-RANDOMNESS.md) records distant-intervention tests, the motor noise change and the remaining limits of comparisons between worlds.

## When a repeated part survives its first owner

[Follow a copied arm](docs/REPEATED-FRAMES.md#follow-a-copy-after-the-first-animal-dies) separates new mutations, inherited positions and currently expressed organ differences. The 12× seed 7319 study shows two transfers of the same branch between reference banks and two independent changes to neural tissue. The 4× seed 1321 replay isolates an inherited sensory response on a new swimmer. Keep studying whether descendants with different functions at matching sites persist, and whether lifelong changes measurably alter movement or feeding. Preserve natural extinction and avoid assigning a premium to brain tissue or symmetry.

[Find living arrivals](docs/ARCHIPELAGO.md#find-living-arrivals) combines bank crossings with a second trait at the current tick. Keep historical survey totals independent of who survives. Use the static reference map for comparable endpoints through changing conditions. In the 12× Archipelago at tick 7,800, 235 living arrivals had a child on the receiving bank. The next question is how often offspring persist there and interbreed with residents. Check small fertile patches below the survey area threshold before interpreting an unlabelled location as barren water.

[Small islands](docs/ARCHIPELAGO.md#small-islands) shows current residents on the rich patches excluded from the large-bank table. Compare a pulse of newly germinated seeds with islands where families span several generations. Age, arrival route, parentage, birth site and uninterrupted residence are distinct. In a separate prospective study of 4,368 births, an 8× and a 12× world both showed higher early survival near other organisms. This association may reflect resources, location, parentage or other differences. Preserve open competition and measure tissue turnover and local births before changing energy or reproduction costs.

## How much time is there to learn?

[Compare newborns at equal ages](docs/LIFE-HISTORY.md#comparing-newborns-across-generations) before drawing conclusions from the adults still alive. Keep early deaths, animals that have yet to reproduce and those with no learning updates visible. Next, compare the consequences of learning with the same animal continuing from the same state with only further parameter changes withheld. Check whether the brain assigns the costs of automatic tissue growth and reproduction to an unrelated movement. Preserve the actual energy costs and freedom to evolve without a brain.

The [feedback breakdown](docs/LIFE-HISTORY.md#what-feedback-did-the-preceding-action-receive) separates the paid cost of automatic growth and reproduction from the consequences of a motor command. Keep the animal’s budget and sensory input intact. Compare paired effects on displacement, survival and children, including negative or unchanged outcomes. In the next movement study measure range in the organism’s own diameters, distinguish starting size from growth, and check cancellation and turning before assigning progress to propulsion or a learned strategy.

[Follow an individual from birth](docs/LIFE-HISTORY.md#following-a-life-path) and compare reach at first child with later travel. Interpret a tight loop alongside the water response, motor effort, body size and angular motion. A map of positions alone cannot establish learned steering. Keep the record bounded for very long runs and do not resample the numerical totals when reducing the displayed polyline.

[Silent motor commands](docs/PROPULSION.md#when-a-command-is-too-weak-to-move-water) must not change the shared impulse limit when the solver can prove they will produce no thrust. Continue measuring dispersion, rotation, travel at first birth and motor effects under identical physical conditions. Changing one real impulse can change which embryos later germinate. Compare causal effects before comparing the makeup of large populations.

[Check learning at full reserves](docs/LIFE-HISTORY.md#learning-with-full-reserves) before interpreting a high update count. Keep ordinary costs, delayed credit and movement intact. Count which decisions create an actual impulse, how often learning changes those decisions on the same observations, and how many precede a first child or death. Use paired continuations to distinguish outcomes from update counts. A longer life can still be spent drifting.

[Earlier choices](docs/DELAYED-CREDIT.md#which-past-movements-could-matter) shows how long an action can affect delayed learning. Compare the same command or mechanical intervention in saved worlds before attributing a successful meal to learning. Keep comparisons at equal age and report births, deaths and still-childless animals separately. Different fade times are allowed to succeed in different regions. Check how quickly newborns die and how many times a successful small organism actually reproduces before changing the life cycle again.
