# Can a GPU lineage live entirely on bites?

At checkpoint 530 a Tidelands lineage produced 12 successive parents with no mouth or chloroplast anywhere in their inherited plans. That includes every dormant growth stage. The observed strategy was often to feed on neighbors while remaining in a dense group. Evidence for a sustained advantage from chasing distant prey is still weak.

![The paused GPU finder highlights organism 582, showing its eight red fangs and a mint pulse on a tooth that gained energy.](images/gpu-fang-feeding.jpg)

## Watch a meal

Open the [4× GPU Tidelands](http://127.0.0.1:8754/observatory/?gpu=resident&size=4&habitat=tidelands&seed=1321&speed=4), let it run and pause. Choose **Find fang feeders**. Cycle with the arrows. The surrounding animals dim so the selected body is clear. Specialist plans come first, then animals with alternative food sources. Each group sorts by most recent successful capture.

Mint marks a fang collecting raw prey. A gold sac fills as prey accumulates and its rim brightens when digestion occurs. Orange marks a thorn wound or a bruised digestive cell. A brief blue flash marks a blocked strike. A permanent blue hexagon identifies an armor plate. Pink marks self-injury. Feedback lasts 36 ticks and follows the affected cell. When marks coincide the most recent one takes precedence, with self-injury first on ties. Opening a save clears these short-lived marks and recorded meal times. Advance at least one tick to see fresh evidence. Slots are reusable and a fresh run can have different descendants even with the same seed.

## Hunger and exposed guts

In the resident GPU simulator, pause and use **Find fang feeders**. The gold sac shows how much storage the animal is using. The panel gives the amount stored, the inherited threshold for resuming a hunt and how much the animal digested last tick.

- Each living gut holds **120 units** of raw prey and converts up to **0.3 units per tick**. An empty single gut keeps 120 units from a 650-unit victim and loses 530. The first conversion happens on the next tick. With enough room in circulation, emptying a full gut takes 400 ticks.
- A hunter with two guts and a threshold of 60 per gut pauses at 120 stored. It can hold 240. Each tick begins with a fresh check of its living guts and stored food. A hungry predator can still reject a target. A satisfied one stops pursuit, attraction to green plumes and feeding strikes. Repulsion, particle foraging, collisions and exposure to poison continue. An animal without a living gut cannot hunt.
- The threshold starts at 30–90 units per gut and can mutate within 6–120. On loading a save without this trait, the ancestral plan and world seed determine it. The loader keeps existing prey preferences and learning, and discards raw prey above the new capacity in memory. It leaves the file untouched.
- Direct contact with a rock or another animal's cell, link, thorn or fang costs a gut up to **10% of that cell's energy capacity** each tick. The loss is limited to the cell's available energy. Multiple hits and solver iterations charge once. Touching a neighboring link alone does not hurt the gut at its end. Supporting joints, fluid and loose particles are harmless. The gut can receive energy through circulation and digestion while exposed.

![The orange gut of organism 136358 presses against the lower right edge of a rock.](images/gpu-gut-contact.jpg)

In a [replay of this encounter](data/gpu-gut-contact.csv), the exposed gut of #136358 started with 65.62 of 100 energy units. After ten ticks it held **2.05**. Replaying those ten ticks with the contact debit disabled left it with **76.83**. The gold sac remained empty in both runs. The experiment measures the energy of the tissue itself.

### Did more guts evolve?

Three [continuations](data/gpu-gut-runs.csv) started from the same 4× Tidelands archive at tick 240,000, seed 1467904446, with 4,265 organisms and 10% mutation. Each ran 24,000 ticks with a draw every 48 ticks and no blocked births. The middle run used all the new rules with only the gut contact debit disabled. The last two columns count animals with both a living fang and a living gut, then the subset with multiple living guts. [Anatomy counts](data/gpu-gut-anatomy.csv) come from the final saves.

| Run | Population | Kills | With guts | With both | With both and multiple guts |
| --- | ---: | ---: | ---: | ---: | ---: |
| Opening | 4,265 | 0 | 964 | 851 | 97 |
| Previous rules | 1,406 | 14,358 | 953 | 947 | 106 |
| New rules without contact injury | 1,891 | 11,869 | 747 | 746 | 127 |
| New rules with contact injury | 2,073 | 10,666 | 457 | 453 | 21 |

The share of hunters with multiple guts was 4.6% with injury and 17.0% without. Only one of the 453 had more guts than fangs. Another 910 animals had fangs but no living digestive tissue. Of those, 57 had a gut in their plan and 853 had no gut at any growth stage. These animals are counted as fang carriers even though their teeth cannot take prey. A single continuation per condition cannot separate selection against exposed organs from changes in which families dominate. Check age, gut position and offspring success across seeds before drawing that conclusion.

In a [fresh run](data/gpu-gut-hunters.json) of the same seed for 24,576 ticks, six offspring had inherited fangs with no mouth or chloroplast in their plans. Two obtained energy from prey. None reproduced. Run `node scripts/bench-gpu-hunters.mjs 24576 1467904446 tidelands feeding 4` to repeat the observation.

### Cost of the new rules

The [32× Archipelago benchmark](data/gpu-gut-cost.csv) opened checkpoint 547 and 548 on the same save at tick 924,413, with 23,112 bodies and 334,889 live cells. Chrome on Apple WebGPU drew once every eight ticks. One warmup pair preceded ten alternating pairs of 64 ticks. Median throughput was 32.41 and 31.74 ticks/s respectively. The median paired difference was +0.49 ms per tick (+1.59%). The two populations diverged, ending with 21,703 and 22,153 animals. This measures the running worlds including those differences. Contact detection reuses the solver's existing hits. No additional dispatch or CPU readback runs per tick.

## Whole prey

At checkpoint 547 one clean penetration eats the entire animal. Watch the leftmost red fang on the gold animal just below center. The seven cells above that fang disappear together. Mint marks the winning tooth.

| Tick 240,000 | Tick 240,001 |
| --- | --- |
| ![A red fang under the small blue and green body above the hunter.](images/gpu-swallow-before.jpg) | ![The fang flashes mint in the gap where the seven cells were.](images/gpu-swallow-after.jpg) |

Under checkpoint 547’s earlier unlimited storage rule, #123544 took 635.53 units of cell reserves and 17.36 of provisions from #122792. That put 652.89 into digestion. The hunter began with 159.40 stored and processed 0.60 of that earlier stock, leaving **811.69 raw units**. One tick later it had 811.09. A new capture can first supply energy on the following tick.

### What counts as a kill

- The tooth must reach the target and score at least 0.32 on the existing penetration calculation, which depends on tooth strength, power and impact work. An ordinary link must also yield to the impact. A graze still transfers momentum and can cost the attacker energy.
- Rock, blue armor, thorns and armed violet glands retain their contact rules. A fang can get past a defense by reaching exposed tissue elsewhere. A poison discharge kills the attacker and cancels its captures that tick. Neither a thorn nor self-injury can swallow a body.
- Each victim takes the strongest qualifying hit. The GPU breaks ties with a tooth index mixed with the tick. A hunter must beat incoming strikes against itself and any stronger strike its prey is making. In a duel only one can eat. Different teeth can take different prey together.
- Each prey contributes remaining reserves after strike costs and injuries, stored provisions, and anything still undigested. Dormant tissue, empty capacity and building material add no energy. Winning teeth claim space from the same limited store. Only the portion that fits earns feeding credit. A victim is consumed in full even if part of its energy is lost.

Pause and hover over **Fang kills since opening** for the counts through cells and links, plus cells swallowed. Opening a GPU save resets those counters and resumes with the new bite rules. Storage follows the current limit of 120 units per living gut. The older worker simulation is unchanged.

### What changed in Tidelands

Two [continuations of the same 4× save](data/gpu-whole-prey.csv) began at tick 240,000 with 4,265 organisms, 32,311 cells and 10% mutation, seed 1467904446. Both ran 12,000 ticks with a draw every 48 ticks, no restocking and zero births blocked by storage.

| At tick 252,000 | Previous bites | Whole prey |
| --- | ---: | ---: |
| Living organisms | 4,343 | 1,631 |
| Living cells | 34,424 | 22,055 |
| Cells per organism | 7.93 | 13.52 |
| Organisms with fangs | 1,478 | 1,348 |
| Organisms with digestive cells | 901 | 1,041 |
| Births during replay | 7,770 | 8,391 |
| Deaths during replay | 7,692 | 11,025 |

Fangs killed 9,004 animals, including 949 through links. Only one of the 1,631 survivors had a plan with fangs and neither other food source. The largest raw store held 267,152 units. An animal can kill with a backlog or even without a gut. These totals measure the shock of changing rules in a populated world. They do not establish an equilibrium.

A [fresh run of the same seed](data/gpu-whole-prey-hunter.json) began with no fang specialists. Of 14 born in 24,576 ticks, six digested prey and one reproduced. Generation 11 hunter #6160 had nine fangs, no mouth and no chloroplast in its inherited plan. It began with 624 units, digested 2,739 and gave its two offspring 1,248 combined. Its starting reserves alone could not fund them. We saw no second consecutive generation pass that test. The final population was 1,198 and 1,167 had mixed feeding plans. Repeat with `node scripts/bench-gpu-hunters.mjs 24576 1467904446 tidelands feeding 4`. Birth order and outcomes can vary.

### Populated 32× check

The [alternating Chrome WebGPU test](data/gpu-whole-prey-cost.csv) opened two copies of the Archipelago save at tick 924,413 with 23,112 animals and 334,889 cells. Each copy warmed up for 64 ticks, then ran ten rounds of 64 with a draw and GPU completion every eight ticks. Median throughput was 50.7 ticks/s before and 52.7 after. The runs finished with 332,133 and 316,151 cells respectively. The new world had fewer cells to simulate, so this comparison cannot isolate shader cost. Displayed frame rate was not measured.

## How predators choose prey

Pause the GPU world, open **Live cell types → Fangs** and use the arrows to compare individuals. A positive weight favors a trait. A negative weight discourages it. The four numbers describe what the predator inherited. The last line shows the strongest change it has learned during its own life.

Each hunter can prefer or avoid animals with chloroplasts, mouths and fangs independently. It can also favor or avoid a match to its own inherited target profile across eight surface genes. That makes discrimination possible even between two animals with the same feeding organs. The existing kin protection still applies.

The hunter senses the organs its neighbor has now. A dormant bud or a lost tooth doesn't count. A living tooth still counts when it is temporarily drained or pointed away. A fang on the far side of a plant can change the decision to bite the near side. Neither the neighbor's ancestry nor its intentions enter this calculation.

### What a hunter learns

Each predator keeps eight short scores, one for every combination of these three organs. Each hunter gains credit for raw prey and pays for its lunges, including failed strikes. Concurrent exchanges with the same type of animal add together before the score changes. A large net transfer matters more than a small one. These updates estimate the immediate return on a fight. They don't measure the later value of digestion or the lifetime value of a kill.

The new score affects the next tick. A predator can leave a close rival to pursue a more attractive animal within the existing 96-unit sensing range. If it refuses all the candidates it can turn away from the closest one. Its ability to move still depends on functioning motors, its other steering signals and the surrounding water or land.

Even a stationary animal can decline a bite. It checks the animal it actually touches against its inherited minimum score. Contact with a cell or a connecting segment still transmits force. Poison can still discharge. A low preference can therefore change the chase while leaving incidental bites possible.

The four weights, eight preferred surface values, bite threshold, learning rate and strength of withdrawal can all mutate independently. Offspring start with fresh experience. Version 4 saves retain genes and learned scores. Opening a version 2 or 3 file supplies a reproducible set of starting genes per ancestral plan and empty experience. It does not reconstruct past decisions.

### One choice in the Archipelago before whole prey

![Two replays of predator 1916892. At 72 ticks the hunter pursuing another predator has 12 cells. Its counterpart turning toward an unarmed neighbor still has 17.](images/gpu-prey-choice.jpg)

In the 32× Archipelago at tick 924,413, #1916892 started beside #1892031, another predator. With its starting fang preference of +0.647 it pursued that rival. After 132 ticks it had captured 293 units of raw prey and had four of its original 17 cells left.

Reversing only #1916892's fang preference to −0.647 changed its first target to #1876576, an animal with mouths and chloroplasts. It collected 127 units and kept all 17 cells. About 116 units came from the rival it brushed past and 11 from its new target. This is a controlled replay of one animal. The change of sign was a test intervention.

### How often did they choose other predators?

[Four 192-tick replays](data/gpu-prey-replay.csv) began with 23,112 living animals and 334,889 cells. We followed the same 446 animals with fangs and no mouths or chloroplasts anywhere in their inherited plans. Only 66 selected a target on the first tick. The targeting percentage counts ticks with an actual selection. The intake columns include every paid bite by the cohort, including incidental contact. Targets are classified by their living fangs at the opening of that tick.

| Run | Targeting a fanged animal | Raw prey from fanged animals | Raw prey from animals without fangs |
| --- | ---: | ---: | ---: |
| Checkpoint 542 | 62.2% | 45,465 | 17,780 |
| Inherited preferences, learning rate zero | 88.6% | 48,228 | 13,006 |
| Inherited preferences and learning | 68.2% | 44,092 | 13,298 |
| Reverse only the fang weight in the 446 hunters | 1.1% | 5,139 | 20,732 |

Both dominant families drew a preference for fanged prey when the old file was opened. Among the original specialists, 406 survived the ordinary replay and 430 survived with the fang weight reversed. The latter collected 55% less raw prey overall. These short runs include changes to neighbors and the availability of prey. They do not establish which choice produces more descendants.

### What persisted after 12,000 ticks?

[Three fresh 4× runs](data/gpu-prey-broods.csv) used 10% mutation. The following counts include every animal with a living fang, including mixed feeders. A learned shift here means an absolute change greater than 0.1 for at least one combination of organs.

| World | Living animals | Fang carriers | Negative weight for fanged prey | Learned shift |
| --- | ---: | ---: | ---: | ---: |
| Tidelands 1467904446, first run | 1,232 | 313 | 197 | 219 |
| Tidelands 1467904446, repeat | 1,232 | 312 | 171 | 199 |
| Archipelago 1321 | 857 | 498 | 139 | 379 |

The hunter populations include descendants with altered preferences. At the final observation, no carrier had crossed zero on its inherited fang weight relative to the first sampled carrier of its ancestral plan. Starting variation and the success of different families can explain the proportions. A negative weight alone does not imply a refused bite.

Both Tidelands runs reached the 1,232-body limit. The repeat logged 50,080 blocked allocation attempts by tick 12,000, including retries. The Archipelago still had room. The recordings sample at 1,200-tick intervals. Empty capacity columns in the data indicate an unrecorded counter. A longer test of selection needs more allocation headroom and matched comparisons of survival and reproduction.

### Cost and controls

The GPU computes each animal's current combination once per tick. Pursuit and contact read the same snapshot. The persistent record costs 96 bytes per body slot and the temporary contact record costs 64. No per-tick CPU readback is required.

[Ten alternating rounds in Chrome](data/gpu-prey-cost.csv) began at the same saved tick. Each version received a 64-tick warmup followed by ten 64-tick rounds, drawing and waiting for GPU completion every eight ticks. Median throughput was 32.2 ticks/s before and 32.6 with preferences. The paired median time difference was −0.13 ms/tick, within the variation between runs. Displayed frame rate was not measured. The two builds ended with 23,340 and 23,314 animals, respectively, and neither had a blocked birth.

The focused tests compare identical hunters choosing opposite targets, refusing a cell or segment, and responding to matched three-unit injuries. A learning hunter retreats on the next decision while a hunter with learning disabled continues to approach. The inheritance tests cover mutation, a second generation, slot reuse, retirement and loading both current and earlier saves.

## Mouths that sense fangs

Pause and select **Live cell types → Mouths**. Cycle through the animals and look for **Fang avoidance gene**. An active gene shows a range and the maximum share of steering it can take. A mouth can collect food even as the animal turns away.

Each working mouth checks the distance to nearby fang cells. The nearest dangerous pair determines the direction away. A tooth must be powered, extended and supported by the live mesh. A thorn, the animal's own tooth or a tooth whose owner spares this relative never qualifies. Sensing wraps across the world seam. It measures proximity without checking for intervening rocks or armor, so a sheltered animal can waste a stroke.

The inherited switch, range (24–96 world units) and maximum steering share (0–100%) can mutate independently. Starting plans draw a 50% chance of enabling the response and a maximum share between 35% and 100%. A pre-542 save assigns these starting values once per ancestral slot from the world seed. Subsequent saves preserve them, including silent variants. The saved world below had many relatives, so 7,517 of 9,778 living mouth carriers started with the response enabled. That proportion reflects the initial assignment.

The weight rises smoothly from zero at the edge of the range to its inherited maximum within the closest 15% of the range. Other steering signals and rhythm share what remains. The result drives ordinary swimming, jet thrust and walking with their existing timing, orientation and local energy costs. A body needs a functioning motor to act on the signal.

### One animal under both settings

![Two recordings from the same saved tick. At 52 ticks, organism 1905998 still has 13 cells on the left and five on the right.](images/gpu-avoidance.jpg)

Organism #1905998 carried seven mouths, four jets, one swimmer and one gut. Its range was 91.1 units and its maximum steering share was 55.4%. In two replays of the 32× Archipelago from tick 924,413, the only manual change was switching off this animal's avoidance in the second replay. The brackets follow its living cells. With avoidance off, the count fell from 13 to eight by tick +26 and to five by +34. With avoidance on, it passed around the rock intact. By +164 the count had fallen to eight. This example was chosen for visibility. Repeated GPU runs can diverge even with the same inputs.

### Short replay of the Archipelago

An instrumented run recorded the mouth, fang and steering share selected on the first tick. We tracked the same 1,029 responding animals by lifetime ID after restoring the save and switching off avoidance for the entire starting population. Both runs began with matching poses and living anatomy for these pairs.

| Ticks elapsed | Fewer cells with inherited settings | Fewer cells with avoidance off | Original pairs still present in both runs | Median extra separation with inherited settings |
| ---: | ---: | ---: | ---: | ---: |
| 16 | 63 | 71 | 1,028 | 0.31 units |
| 48 | 110 | 134 | 1,017 | 1.46 units |
| 96 | 151 | 199 | 972 | 3.04 units |
| 160 | 196 | 260 | 946 | 4.85 units |
| 256 | 234 | 321 | 888 | 5.76 units |

“Fewer cells” counts any net loss from the opening size, including death. Growth can mask a loss. Separation uses the shortest wrapped distance between the two mean cell positions in each pair. At +256, 1,009 of the 1,029 initial animals still had living cells under inherited settings and 1,002 did with avoidance off. This comparison includes indirect effects of changing nearby animals. Test several habitats and lineages across generations before attributing a reproductive advantage to the trait.

### GPU cost

The GPU indexes only deployed, powered teeth in a temporary spatial grid. Each mouth searches local bins. The grid uses about 5.4 MiB for this save. The three genes occupy unused words of the existing pursuit record. Nothing is read back for steering.

[Ten alternating rounds](data/gpu-avoidance-cost.csv) in one Chrome instance started from 23,112 animals and 334,889 active cells. Each build had a 64-tick warmup (round zero), then ran 64 ticks per round with one draw and GPU completion wait per eight ticks. The median was 30.9 ticks/s before and 31.0 after, with a median within-round change of +0.26 ms per tick. Rendering was enabled. Displayed frame rate was not measured.

| Build | Final animals | Live cells | Births | Deaths | Blocked births |
| --- | ---: | ---: | ---: | ---: | ---: |
| 541 | 23,304 | 326,047 | 1,668 | 1,476 | 0 |
| 542 | 23,323 | 326,929 | 1,602 | 1,391 | 0 |

## Earlier limb loss rules at checkpoints 541–546

Watch the red fang just above and left of center. In the 32× Archipelago, #1904366 reached the swimmer on the end of #1897613's arm. The bite took the swimmer and its attached mouth. The two orange rings show the gap. The attacker's gut received 28.73 units of raw prey. At tick 924,499 the victim still had the other 15 cells.

| Tick 924,413 | Tick 924,414 |
| --- | --- |
| ![A teal swimmer overlaps a red fang. A thin purple link joins the swimmer to a black and gold mouth.](images/gpu-bite-before.jpg) | ![Two orange rings mark the vanished cells. A mint flash marks the feeding fang.](images/gpu-bite-after.jpg) |

These earlier builds allowed weak hits to drain reserves. Strong hits could tear out the target cell and its immediate neighbors. A disconnected branch fell away without paying the hunter. All fangs shared a 160-unit raw prey store and surplus material was lost. Checkpoint 547 retired these rules.

### Replay of the chloroplast-rich Archipelago

Two runs per build began at tick 924,413 with 23,112 organisms and 334,889 living cells. Each ran for 1,536 ticks in Chrome WebGPU. No births were blocked by arena capacity. The table counts live fangs across all organisms. Specialists have feeding fangs but no mouth or chloroplast in their inherited plans, even if a bite subsequently removed the last fang.

| Build | Final population | Living cells | Live fangs | Specialists | Births | Deaths | Eaten directly | Neighbors eaten | Shed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 540 A | 23,519 | 341,172 | 5,663 | 421 | 2,993 | 2,586 | — | — | — |
| 540 B | 23,477 | 340,553 | 5,589 | 414 | 2,950 | 2,585 | — | — | — |
| 541 A | 23,854 | 328,316 | 3,658 | 410 | 3,755 | 3,013 | 6,361 | 9,562 | 9,178 |
| 541 B | 23,850 | 328,638 | 3,662 | 399 | 3,780 | 3,042 | 6,487 | 9,619 | 9,022 |

In a separate 192-tick replay per build, the 446 starting specialists collected 68,617 units from 47,606 paid contacts before the change and 64,869 from 14,174 afterward. Mean raw food per payment rose from 1.44 to 4.58. Other starting specialists supplied 70.5% before and 67.8% afterward. These amounts include feeding through links and repeated contacts. They measure raw intake before digestion, strike costs and upkeep. The same save can produce different outcomes on replay. This short window gives no evidence of increased specialist abundance or a long-term shift toward eating plants.

The long runs submitted one draw every 64 ticks. Throughput ranged from 41.2 to 50.1 ticks/s for 541 against 53.4 for both earlier runs. Machine load varied substantially. In a separate [alternating comparison](data/gpu-bite-pairs.csv), each build advanced 64 ticks at a time with a draw and GPU completion wait every eight ticks. After warmup the median throughput was 31.1 ticks/s on 540 and 31.6 on 541. These are simulation rates. Displayed frames per second were not measured. The revised world ended this comparison with 325,968 live cells against 336,274, so this does not isolate the cost of the extra GPU pass.

## Live cell types

Pause and open **Population → Live cell types**. **Cells** counts each living node once. **Share** divides that number by all living cells in the world. **Bodies** counts each organism once per type it carries. A creature with six fangs and two gut cells contributes six cells to the fang row, two to the gut row and one body to each. Dormant buds, destroyed tissue and links are excluded. A dedicated thorn has its own row.

Select any row to see the organisms with the highest proportion of that tissue first. Use the arrows to cycle through them and Escape to return to the table. **Find fang feeders** shows evidence of feeding separately. Anatomy alone cannot establish where an organism gets its energy.

![At tick 432,429 of a 32× Archipelago run, 100,425 fangs account for 56.6% of 177,529 live cells. Only one organism has poison cells.](images/gpu-cell-mix.jpg)

## Digestive cells

The historical trials below ran at 0.6 units per tick per gut. [Current rules](#hunger-and-exposed-guts) allow 0.3 and cap storage at 120 per gut. Mouths still digest particles directly.

Conversion is limited by raw prey on hand and free energy capacity across the body. A genetically determined fraction can go to provisions. The rest enters circulation at the digestive cells, with the same overflow and transport rules as other local income. Gut cells have ordinary cell upkeep. Offspring inherit the organs and start with an empty store. A mutation can replace a fang with a gut, including in a future growth stage. Another can copy a remaining fang back to that site. The default mutation setting remains 10%.

**Opening an older world changes its anatomy.** The generator and version 2 saves have no digestive cells. The GPU replaces roughly every sixth fang in each hatch plan with a gut, rounded to the nearest integer with a minimum of one for plans with at least two fangs. This happens once when generating a new population or importing a version 2 file. It preserves the mesh and energy. The original file stays unchanged. Version 3 and later saves preserve the exact inherited organs. Animals that lost all their guts lose their raw store on load. No ratio is imposed on descendants.

### What happened in the 32× Archipelago

The same file from tick 431,660 ran for 9,600 ticks with digestion. The population at tick 441,260 was 10,953 with 176,782 live cells and no births blocked by capacity. Of 2,183 surviving specialists with a living fang and no mouth or chloroplast in their entire plan, 1,710 were born during this run. Of those, 670 had both taken prey and reproduced. Among those 670, 493 were digesting on the last tick and 147 had stores over 95% full.

| One gut, six fangs | Three guts, nine fangs |
| --- | --- |
| ![Organism 848778 has one full gold sac at its left tip.](images/gpu-digestion-848778.jpg) | ![Organism 849291 has three gold sacs around its central swimmer.](images/gpu-digestion-849291.jpg) |
| #848778 held 158.64 raw units and digested 0.6 this tick. | #849291 held 158.2 raw units and digested 1.8 this tick. |

The hatch plan of #849291's child #851343 differed in one organ. A fang became a fourth gut. The child digested 2.4 units on that same tick and had three offspring. It had also grown an extra swimmer after birth. The [53 surviving pairs](data/gpu-digestion-pairs.csv) show 30 changes from fang to gut and 23 in the other direction. Each pair occupies two rows, parent first. Both were born after import, had the same hatch cell count and differed in exactly one hatch role (0 is fang, 13 is gut). The last tick's digested and collected amounts are separate. Living relatives are a biased sample and these counts cannot establish a winning ratio.

The rendered continuation averaged 46.0 ticks/s on Apple WebGPU in Chrome, with a 1536 × 980 viewport and one draw submitted per six ticks. Displayed frame rate was not measured. The final shader skips tissue scans for empty prey stores. [Separate 2,496-tick runs](data/gpu-digestion-archipelago.csv) from that file averaged 45.2 ticks/s at checkpoint 536 and 48.0 with digestion and that optimization. Population and geometry diverged, so this is a throughput check only. This world still had only five mouth specialists at the end. Its prey and predator balance remains an open question.

### A fresh world

The same 4× Tidelands seed (1321) ran for 24,576 ticks with normal feeding and with prey collection disabled. The control kept contact damage, recoil and strike costs. Neither started with specialists. Five appeared with feeding enabled. Three digested prey and two processed more energy than their starting reserves. For example, #2599 began with 390, digested 3,264 over 6,424 ticks and finished with about 1,000 usable energy. In the control six appeared and none gained energy from fangs.

**No specialist reproduced in either arm.** Both worlds reached 1,232 animals and recorded thousands of blocked birth attempts across the whole population. A blocked attempt may recur. These counts do not tell us whether any particular animal was prevented from reproducing. The [individual accounts](data/gpu-digestion-tidelands.csv) show gross digestion before provisions, with an empty retirement field for survivors. Repeat with `node scripts/bench-gpu-hunters.mjs 24576 1321 tidelands paired 4`. Check more seeds with room for births before interpreting reproductive success.

## Fang upkeep

In the GPU world, pause and choose **Find fang feeders**. The gold line shows what each feeding fang costs to maintain relative to the same fang on a body with at most two-thirds fangs. For example, a six-arm swimmer with 12 feeding fangs and one swimmer cell pays 2.18× the usual upkeep on each fang. The swimmer cell still pays its ordinary rate. Teeth can still branch from teeth.

The share `s` counts live feeding fangs divided by all living cells with energy storage. This includes a temporarily depleted cell and excludes dormant buds, lost tips, passive blue armor and violet poison. A thorn contributes a living cell without counting as a feeding fang. Links can be bitten but cannot feed as fangs themselves. The multiplier is `1 + 2 × max(0, 3s − 2)²`. It reaches 3× on an all-fang body. Reach, damage, bite yield, mass and construction cost stay the same.

The GPU stores the multiplier beside each cell's existing circulation index. Birth, growth, loss and repair recalculate it for the affected body. The inherited basal rate stays separate. Loading a version 2 save rebuilds the multiplier from the stored anatomy before play resumes. No extra simulation pass or host readback runs each tick.

### Archipelago at tick 431,660

The 32× save from seed 1467904446 held 11,320 organisms. Of the 1,289 with at least one fang and at most half of their cells bearing fangs, 836 already had a direct fang-to-fang connection. A ban on those connections would restrict many other designs too.

The same saved world ran for 2,496 ticks in each build. Both had blue armor and violet poison available. Counts are living animals at each snapshot.

| Group | Start | Checkpoint 535 | With rising upkeep |
| --- | ---: | ---: | ---: |
| All organisms | 11,320 | 12,037 | 10,729 |
| Over 90% feeding fangs | 3,284 | 3,431 | 2,203 |
| At least one fang, at most two-thirds | 4,407 | 4,681 | 4,816 |
| Fang with no mouth or chloroplast in the entire plan | 3,984 | 4,201 | 2,850 |
| Eight of nine cells bearing fangs, jet family | 324 | 340 | 306 |
| Twelve of thirteen cells bearing fangs, swimmer family | 383 | 408 | 286 |

The last two rows use ancestral slots 7232 and 1925 and current cell counts. They group close variants. Among survivors born during the new run, 19 of the eight-fang group and 15 of the twelve-fang group had already reproduced. These counts omit any parents that died before the last snapshot.

Chrome WebGPU at 1536 × 980 averaged 41.7 ticks/s before and 45.2 after, submitting a draw every six ticks (6.9 and 7.5 draws/s). These are submissions, with no measurement of displayed frame rate. The runs ended with 196,168 and 171,493 active cells respectively. The reduced workload prevents attributing the speed difference to the implementation. Both runs had enough storage for every allocated birth.

### Which predators still fed and reproduced?

In a separate 9,600-tick continuation with the new rule, 2,075 of 10,845 survivors had fangs and no mouth or chloroplast in their plan. Of those 2,075, the replay saw 1,829 born, 1,813 of those gain energy from at least one bite and 806 of those produce offspring. Five successive parents in one family were alive together at the end. Each had eight fangs and one jet. Their IDs in order were #848093, #852204, #854882, #856627 and #857864.

| Eight fangs around a jet | Twelve fangs around a swimmer |
| --- | --- |
| ![Organism 853547 has a mint feeding flash on its lower left fang and an injured orange tip on the right.](images/gpu-fangs-853547.jpg) | ![Organism 852771 has two mint flashes at the ends of its lower arms.](images/gpu-fangs-852771.jpg) |
| #853547, generation 100, two children | #852771, generation 104, two children |

Both recorded a meal at tick 441,260. Mint marks a recent gain and orange a recent loss. These records establish feeding and reproduction. They cannot show how well the animals pursued prey or whether the new prices support long-term coexistence. The number of specialist predators was still falling at the end. Only eleven living animals had mouths as their sole feeding organ.

## What a thorn can hurt

Since checkpoint 533 a thorn can injure an exposed mouth or feeding fang on impact. At equal reserves, exposure and penetration, a fang loses twice as much energy as a mouth. The fang takes the previous full wound and the mouth takes half. A blue plate can physically intercept the strike. The thorn gets no food. A motionless thorn resting against another cell cannot power a strike.

The first surface still stops the point and takes its share of the impulse. A thorn cannot pierce a chloroplast, another thorn, a connecting segment or other nonfeeding tissue. A gut still bruises on contact with a thorn. A mouth carrying a projected thorn is also protected. A plant with an exposed mouth can still be stung there. Ordinary fangs can still bite chloroplasts and feed through links.

In a six-tick replay from tick 64,193 in a 32× Archipelago, thorns caused 269 energy withdrawals from chloroplasts and 80 from other thorns under the previous rules. Both fell to zero. Withdrawals from mouths and fangs remained at 66 and 64 respectively. These are individual wound events across organisms, including repeated hits. The sample tests contact mechanics only.

## What changed

- The GPU constructs a fang's axis from its current supporting joints. Target selection ignores folded, unpowered and unextended teeth. Turning uses the projected axis. The actual strike still has to clear other tissue and rocks. An obstructed tooth can still waste an approach.
- A fang touching its owner's tissue no longer spends energy powering a strike into itself. A hard impact can still injure its owner. Thorns earn no energy.
- All teeth on one body share the same raw prey store. A pierced link can deliver a whole meal. Recoil and attack costs remain local. A heritable fraction of digested income can become stored provisions to cover a nursery mineral shortfall. The amount stored comes out of liquid income.
- A mutation can copy an existing feeding role to one other site, all copies of another role, or all other feeding sites. The odds within this operator are 25%, 25% and 50%. Each distinct role has the same chance to supply the new tissue. A large patch of chloroplasts has no extra votes. Geometry, mass, timing and supporting joints stay in place. The operator uses one quarter of variant draws that previously skipped mesh edits. The default mutation setting remains 10%.
- This permits specialization without creating a predesigned hunter. It also makes loss of a feeding role hard to reverse. Diet copying needs a donor. The separate fang-to-gut mutation can produce a first digestive cell. Track this bias before interpreting the prevalence of specialists as fitness.

## Birth evidence

All five runs started with zero specialists. Each had a paired control in which fangs still wounded prey, paid the strike cost and recoiled, but received no credit. Worlds ran on Apple hardware in Chrome 159, with genetic rhythms and no population floors. Each 4× world ran 24,576 ticks. The 8× world ran 16,384. The same seed at different sizes is a scale check.

| Habitat | Seed | Specialists born | Fed | Became parents | Children produced | Children that reproduced | Longest chain of parents |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Tidelands 4× | 1321 | 150 | 146 | 70 | 133 | 61 | 12 |
| Archipelago 4× | 1467904446 | 50 | 50 | 23 | 42 | 18 | 4 |
| Tidelands 4× | 502223776 | 11 | 9 | 3 | 3 | 0 | 1 |
| Archipelago 4× | 1351 | 15 | 8 | 2 | 3 | 0 | 1 |
| Tidelands 8× | 1321 | 47 | 41 | 14 | 24 | 7 | 3 |

Across the five feeding runs 112 of 273 specialists reproduced. They produced 205 children. All 205 also had specialist plans. None of the 41 control specialists reproduced. Disabling all credits also changes prey availability and the number of specialists born. These totals show feasibility, with no estimate of a per-animal causal effect. Many Tidelands births were blocked by allocation limits, including 29,435 attempts in the first run. Counts include retries. Birth timing and the observation cutoff also affect how many children can reproduce.

For each confirmed birth the parent received a real bite credit. Its liquid reserves after birth plus all grants paid to its children so far exceeded its entire opening endowment by more than a rounding allowance. This gives a conservative lower bound on income required even if upkeep and construction were free. For instance, #582 started with 429, gave #753 another 429 and still held 571.32 at tick 4,696. Its 1,114.73 in gross bite transfers exceeded that minimum. The [parent and child records](data/gpu-fang-generations.csv) cover each longest chain. The [whole-world counts](data/gpu-fang-feeding.csv) include controls and deaths.

## Feeding at 32×

At checkpoint 532, two 32× Archipelagos started from seed 1467904446 with 11,264 organisms each, zero fang-only plans, 10% mutation and no restocking. After 8,192 ticks, the world with feeding enabled had 13,488 living organisms, 193,099 cells and 210,053 links. The control had 11,884 living organisms. Neither world ran out of space for births.

| Bite income | Fang-only births to non-specialists | Total fang-only births | Fed | Became parents | Children produced | Children that reproduced |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Enabled | 48 | 97 | 90 | 37 | 49 | 15 |
| Disabled | 22 | 22 | 0 | 0 | 0 | 0 |

Every one of the 49 children met the income check above. The longest sequence was #14780 → #18033 → #21735 → #23522 → #25370. In the control, fang-only animals inflicted 1,195 wounds. The worlds diverge as soon as encounters change their energy budgets. This pair shows that bites can support several generations at scale. It leaves open how often this happens across seeds and how much depends on steering.

The earlier pause panel below grouped organisms by inherited feeding organs. A fang-only plan excluded every mouth and chloroplast, including dormant ones. Thorns earned nothing and were counted separately from fangs. The parents column counted survivors that had reproduced, once each. A mixed plan can derive nearly all its energy from one source. The research runs use a separate record of actual transfers, including those earned by organisms that later died.

![The pause panel on the earlier 4× Tidelands save shows 118 living fang-only organisms, 61 of which have reproduced.](images/gpu-population.jpg)

A separate rendered 32× measurement used Chrome 159 on Apple Metal at 3,442 × 1,794. Over 1,450 timed ticks after warmup it reached 92.2 ticks/s and 23.5 frames/s. At pause it had 11,971 organisms and 173,916 active cells. Playback used zero maps, host writes or buffer readbacks with a fixed camera. The requested census transferred 160 bytes in one map. The benchmark then downloaded the geometry separately to check the counts. The census runs on demand, so these timings measure the current build and cannot establish a speedup from the new panel.

## Was it useful to pursue prey?

In the first Tidelands save, #582 fed on 237 of 240 recorded ticks. Its [energy ledger](data/gpu-fang-582.csv) lists the reserves and every payer at each tick. It took 711.38 units from #2369 and 412.49 from #2802, both its own descendants. Two other neighbors supplied 362.98. A large number of credits can come from close relatives exchanging the same energy repeatedly.

I replayed the four 4× saves for another 1,200 ticks, once normally and once with prey sensing disabled in the opening specialist cohort. Other animals kept their senses. The changed response can be inherited. Each successful bite records both lifetime IDs and the exact transfer. In Tidelands 1321, 83% of specialists' gross income involved partners that also bit them during this window. In Archipelago 1467904446 the share was 85%. Neither fraction measures energy kept.

In the normal Tidelands replay, 84 opening specialists including #582 shared the same original ancestor. They took 8,071 units from outside that ancestry and lost 1,926 to it. That leaves 6,145 units before attack, maintenance and other costs, excluding all exchanges within that ancestry. The wider group, including its mixed feeders, received 20,681 from outside and lost 7,578. All payers could be assigned in this run. Ancestry here is a conservative accounting boundary. It does not define species or the kin reflex.

The [replay data](data/gpu-fang-replay.csv) compare the same starting animals in each arm. Among the 59 specialists with an active prey response in Tidelands 1321, energy taken minus energy lost to bites was 31,480 with sensing and 25,293 without. In Archipelago 1467904446 it was 25,832 vs 25,687. The smaller Tidelands group did slightly worse with sensing and the other Archipelago group had no active prey response. These are single windows with substantial run-to-run variation. They do not establish pursuit as the cause of reproduction.

The replay marks a pair as separated if its nearest live cell centers were at least 20 units apart at the beginning of the 30-tick interval containing its first payment. Long shafts can already overlap. The aimed count requires the same prey in the hunter's target memory at that sample. Currents, prey motion and incidental impacts can all close the gap. A stronger test would compare short repeated forks before contact and separate the hunter's own displacement from prey motion and drift.

## Rendered performance

[Rendered trials](data/gpu-fang-performance.csv) used Archipelago seed 1467904446 at 4× speed, a 3,442 × 1,794 canvas and Apple Metal. The 4× world ran for 12,000 timed ticks and 32× for about 1,450. The user paused a second simulation between runs.

| World | Other simulation | Ticks/s | Frames/s | Final population |
| --- | --- | ---: | ---: | ---: |
| 4× | Running | 215.5 | 36.4 | 636 |
| 4× | Paused | 240.0 | 60.0 | 828 |
| 32× | Running | 49.7 | 24.9 | 11,971 |
| 32× | Paused | 84.5 | 26.6 | 11,980 |

With the other simulation paused, checkpoint 529 reached 89.5 ticks/s at 32×. Checkpoint 530 ran 5.6% slower in the paired measurement and ended with 173,886 active cells versus 168,908. These timings include the ecological changes in workload. The benchmark recorded zero GPU maps, host buffer writes or copies to readback buffers during steady playback with a fixed camera. Pauses, file transfers, camera changes and research diagnostics are separate.

## Isolating the cost at checkpoint 531

The 5.6% difference above includes different populations. To measure the implementation directly, I froze checkpoint 529's resident buffers on the GPU, then restored the same bytes before each timed block. The benchmark rotates the order of four conditions. These include 529, current biology with the original full bite draw, current biology with the overlay removed, and current biology with the compact draw. Each condition simulates all organisms. All render once per four ticks without the playback speed cap. Timing includes submission and GPU completion. It excludes snapshot copy, warmup and population checks.

| Starting world | Running cost on 529 | Full draw | Flashes disabled | Compact draw |
| --- | ---: | ---: | ---: | ---: |
| 4×, 623 bodies, 8,742 cells | 2.098 ms | 2.116 ms | 2.101 ms | 2.104 ms |
| 32×, 11,748 bodies, 168,322 cells | 10.683 ms | 11.022 ms | 10.679 ms | 10.766 ms |

Entries are median milliseconds per tick. In [12 paired rounds](data/gpu-fang-cost.csv) of 48 ticks at 32×, the compact draw beat the full draw every time. The median within-round saving was 0.278 ms per tick. The median difference against disabling the flashes was 0.023 ms. Against 529 the compact build was faster six times and slower six times. In 16 rounds of 96 ticks at 4×, the median within-round difference from 529 was +0.008 ms. Short forks can diverge after the first tick. These results cannot predict the cost of the larger populations that might evolve later.

The old draw submitted every reserved cell for every periodic copy. The new renderer checks timestamps once per cell and uses an indirect draw for recent marks on living cells. The GPU still draws the selected body directly during inspection. The list costs four bytes per reserved cell. Overlapping translucent marks may blend in a different order. The simulation, timing of the marks and save layout are unchanged.

After the change, live 32× reached 90.8 ticks/s at 23.7 frames/s, finishing with 11,978 organisms. Live 4× sustained 240 ticks/s at 60 frames/s for 12,000 ticks with 724 organisms at pause. Both were fresh worlds. The 32× run processed more ticks and displayed fewer frames per second than the earlier 530 trial.

## Repeat the checks

```sh
BASIN_SAVE=tidelands.basin-gpu node scripts/bench-gpu-hunters.mjs 24576 1321 tidelands paired 4
node scripts/bench-gpu-pursuit-replay.mjs tidelands.basin-gpu 1200
node scripts/bench-gpu-hunters.mjs 16384 1321 tidelands paired 8
node scripts/bench-gpu-hunters.mjs 8192 1467904446 archipelago paired 32
BASIN_TEST_WEBGPU=1 node --test --test-concurrency=1 node-harness/tests/gpu{Prey,PreyInheritance,Population,Thorns,FangFinder,FangMeals,FangView,Hunters,TissueRole,Pursuit,Contacts,Preview,Archive}.test.mjs
node scripts/bench-resident-gpu.mjs 4 12000
node scripts/bench-resident-gpu.mjs 32 1450
previous=$(mktemp -d)
git archive fef2fa0f sim-server/public/observatory sim-server/public/full-sim | tar -x -C "$previous"
export BASIN_PREVIOUS="$previous/sim-server/public"
node scripts/bench-gpu-fang-cost.mjs 32 1152 48 12
node scripts/bench-gpu-fang-cost.mjs 4 6000 96 16
```

The audit records a GPU sample at every eight-tick lifecycle visit and retains each retiring slot's final account. It reads samples in batches for research. Normal play does not enable those accounts. The finder requests one snapshot per list on demand at a pause. Subsequent selections use cached metadata and redraw the selected GPU ranges directly.
