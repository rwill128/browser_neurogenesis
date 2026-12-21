# Two fangs and one opening

**New worlds use [the reaction at the moving tip](FANG-LOADS.md).** The contact and wear measurements below describe earlier worlds. Their saves retain these rules.

In a new world, choose **Ecosystem → Population → Watch bite** to go straight to a recent encounter. Under **Ecosystem → Find an organism → Movement and contact**, choose **Shell recently struck** or **Shell broken through**. Pause, select a match and zoom in under **Natural**. The blue rim is material already deposited. Copper flecks last through the 24 ticks in which the injured cell cannot rebuild. **Living shell** compares the animal's inherited tendencies with its actual coverage. A newly grown bare cell never qualifies as a breach. Earlier saves keep their rules.

![Two red fangs beside the marked mouth at tick 4827. The two leader lines identify the cells that hit it.](images/shared-opening.jpg)

In an 8× Archipelago with seed 2015 under rules 104, **#733 and its great-grandchild #828** pressed their fangs against the same mouth on #738. The recorded line of descent runs through #774 and #796. Both teeth trace back to the same site on #479. The names above the teeth follow physical cells that recently struck the marked mouth. The counters follow that mouth alone.

- At tick 4,816, #733 began to wear down a soft film at 22.1% thickness. #828 joined in at 4,823. Together they made 14 strikes without drawing energy.
- At 4,826, #828 left 0.89% of a full layer. #733 removed the rest and took 0.896 energy. On the next step #828 took 1.099, followed by #733 taking 1.724.
- By 4,844 the mouth had sustained 49 strikes. The animals took 30.93 and 16.46 energy respectively. Repair began at 4,851. By 4,895 that mouth had regained its original thickness.

**Did the first animal actually help the second?** At the end of 4,826, we restored only the 0.89% removed by #733 in its last strike. #733 kept the energy it had just drawn. All other anatomy, costs, injury times, neural state, neighbors and water were identical at the fork. On the next step #828 still broke through, but received **0.265 instead of 1.099**. Over 20 ticks its total from this mouth went from 16.46 to 15.70. The ordinary replay matched the uninterrupted world's full checkpoint digest at the end of those 20 ticks.

**Those same teeth also struck one another.** During ticks 4,791–4,909, #733 struck #828's fang 30 times, with 28 blocked. #828 struck #733's fang 34 times, with 29 blocked. A third relative, #774, took energy from two other cells on #828. The evidence supports a benefit from shared wear in a crowded patch. It does not establish cooperative hunting, recognition of relatives or a learned tactic.

## What counts as sliding?

The red organ in the water marks the fang cell. The projection that searches for a bite is a rounded shape used by the [contact calculation](../sim-server/public/full-sim/js/classes/livingSurface.mjs). It has no independent mass, spring, sharp edge or mesh of its own. The model removes a fraction of coating. It never simulates a crack or an actual hole in an organ.

* The outward directions from the neighboring cells through the fang add up to a direction for the tooth. Its tip radius is the fang cell radius multiplied by 0.20 + 0.58s. Here s is the clamped inherited fang gene divided by 14. The same gene increases the potential energy draw. The tip can reach 2.2 cell radii from the fang center regardless of width. A folded limb, a link or a rock can block it.
* The angle compares that direction to the surface normal at first contact. Zero means the axis passes through the target center. With no supporting direction only the cell core can touch. The fallback still uses the gene in the wear formula and assigns full incidence by construction. The line between the two centers supplies the normal for measuring sliding. Coincident centers give no sliding contribution. The inspector says **Core contact** and omits the tip width and angle in that case.
* Sideways speed is the magnitude of the difference between the two cells' velocities along the tangent, in world units per tick. These are Verlet velocities after impact corrections. They can include a collision impulse. Shared drift cancels. Rotation within a cell is absent. The slide factor rises from zero to one as speed reaches 15% of the sum of the target and tip radii per tick.
* The narrow-tip term is (1 − s) × hardness × cos²(angle). The broad-tip term is s × (1 − hardness) × (0.25 + 0.75 × slide). There is also base wear. The same contact can contribute to both terms. Stationary teeth can wear through a coating. These are chosen material rules.
* Damage to coating triggers the same local touch input as other contacts. A bite on bare tissue can drain energy without a touch signal if the solid cells never collide. The controller also receives feedback about net energy change. It receives neither an attack category nor a reading of its opponent's genes.

**Organism → Recent bites → Last bite on coating** shows the latest strike on a coated cell involving the selected animal in the last 60 ticks. It reports the measurements taken at contact even if the arm has since bent, the cells have separated, or a later bite took energy from bare tissue. Pale blue shows coating left and orange shows the amount removed. The text reports whether a paid bite would have been blocked if we removed the sliding term from that one calculation. It holds the pose, prior wear and energy budgets fixed. An older film without measurements omits the readout.

The [contact diagram](../sim-server/public/observatory/contactDiagram.mjs) rotates the two measured disks to put the target on the right. Their radii and separation use one scale. The gold ring is the calculated position and width of the projection at first contact. It can overlap the fang itself. The white dot is the point of tangency. The mint arrow shows relative sliding direction, with a fixed display length. A core hit has no projected tip. Coincident centers give no direction. If the projection started inside the target the diagram reports the overlap and draws no fictitious point behind the fang. Older films with only scalar readings omit the geometry.

The viewer stores six additional numbers only on coated strikes, including the signed motion and the wrapped target displacement in the fang’s frame. The data come from the contact calculation before later movement or limb loss. The 2,400-tick run below gave the same final checkpoint hash with this observer and the preceding one.

![At tick 441, animal 62 takes 0.27 energy from animal 180 after removing the remaining coating](images/shell-contact.jpg)

In an 8× Archipelago at seed 1321 under rules 106, #62 hit #180 at tick 441. Its tip was 46.1% as wide as its fang cell. The angle was 49.3° from head-on. At a sideways speed of 0.883 world units per tick, the bite removed the remaining 1.58% and transferred 0.267 energy. With the slide factor set to zero at that same contact, 0.37% coating would have remained and the transfer would have been blocked.

Through tick 2,400, 335 of 1,284 strikes encountered coating. All 335 had directional tips. Measured tip widths spanned 36.7–48.9% of fang width. Among 62 strikes that removed the last coating, six would have left some intact if the slide factor alone had been zero. Total loss across those 335 contacts was 6.130 full layers, compared with 5.071 recalculated without sliding. Each calculation starts with the actual coating at that instant. This comparison does not predict a different history or demonstrate learned scraping.

To reproduce the totals, read the last row's `strikes.motion` in this [native GPU](HEADLESS.md) run. The full checkpoint digest was `21db01238085d369704782eee61c2824d2e8680d6ddb9186efc336a4d380e31d`.

```sh
node scripts/audit-surfaces.mjs --rules 106 --scale 8 --seed 1321 --native-gpu --ticks 2400
```

## Who is getting the better of a bite?

Zoom in on **Natural** to [watch a fang meet a blue shell](BITE-COLORS.md). A mint arrow points toward the fang receiving energy. A blue shield marks a single bite that took no energy. That bite can still wear through the last of a cell’s coating.

The tags add up energy from bites over the last 60 ticks, or the shorter interval observed so far. Mint **+** means a net gain and coral **−** a net loss. **±0** means the animal took and lost equal amounts. The white bar shows its current reserve, including every other way it gains or spends energy.

When no energy changed hands, the attacker shows **No energy gained** and the target shows **No energy lost**. An animal that both bit and was bitten shows **No transfer**. These tags tell you about feeding. A gripper attached to a rock is shown separately under **Grip cells** in the Organism tab.

![Two fangs drawing from the same mouth. The selected animal has lost 23.47 energy across both opponents but still has most of its reserve.](images/bite-balance.jpg)

With no selection, the tags count all opponents. Select an animal to see just its exchanges. Each neighbor’s tag now counts only its encounters with the selected animal. **Organism → Recent bites** gives incoming, outgoing and net energy from the selected animal’s perspective, with blocks credited to the defender. **Track pair** isolates the two animals in the water. The table stays open for comparison. Use **Layers → Bite feedback** to hide the marks.

Try three moments in the [every-tick recording below](#reproduce-the-observation).

* At sample 33, tick 4,822, #738 has blocked seven bites by #733. Select #738 to see **No energy lost** beside it and **No energy gained** beside #733.
* At sample 45, tick 4,834, select #738. In 44 ticks it blocked 10 strikes by #733 and four by #828. They nevertheless took 14.73 and 8.75 energy respectively. The total of 23.47 is rounded after summing the full payments.
* At sample 114, tick 4,903, select #828 and track #733. Over the last 60 ticks #828 took 3.71 and gave up 2.67, leaving it 1.04 ahead. #774 took another 55.74 from #828 during the same interval, dragging its overall balance down to −54.70.

Each arrow follows the latest struck cell and fang for up to 12 ticks and disappears if either endpoint is lost or the two move apart. In a crowd the viewer limits the number of tags. Zoom in or select an animal for detail. Older recordings lack this history. Resuming a rules 104 world starts observation at the load tick. Recordings preserve the observed interval even if samples skip ticks.

## When does a bite land?

From the whole-world view, **Watch bite** follows two living participants in a recent strike. The button shows when they last made contact and whether the strike drew energy. It opens Natural view and leaves the clock alone. Pause, then use **Next bite** to cycle through other pairs in that sample. A blocked strike qualifies. Each animal must still be alive. A recording can show only the history captured at each sample.

![At tick 90, #580 has taken no energy from #39. The camera keeps both in view while Population offers another pair.](images/watch-bite.jpg)

Rules 104 checked a moving fang after its own turn against a neighbor that might still be at its old position. In a [controlled translation](../node-harness/tests/fangPass.test.mjs) a radius-2 fang facing a radius-1.5 cell has a reach of 5.90 between centers. Both bodies moved left by 0.2 with an actual gap of 5.85 between centers. If the attacker went first it saw a separation of 6.05 and missed. The reverse order hit. Moving the pair right at separation 5.95 produced a false strike.

**Rules 105** check both animals after the shared body collision solve and before newborns enter. Both directions of travel now give the expected result with either update order, across the join and inside the basin. This removes the mixed-time error in targeting. It does not make all physics and reproduction independent of execution order.

- The [contact pass](../sim-server/public/full-sim/js/engine/fangPass.mjs) searches the current mesh. Each tooth reaches at most one foreign cell. A solid strut on either animal or even a third body can interrupt the path. Positions come from the resolved pose, so a fleeting approach between ticks can still go unobserved.
- For competing strikes the tooth deepest into its reach acts first. Exact ties use the attacker ID and cell index. Sequential damage can open a hole for a second fang. Transfers are bounded by each participant’s stock and free space before the first strike. An animal cannot immediately pass along energy it has just taken.
- The brain reads the touch and energy change on the next step. Bites cannot pay for a birth that already took place that tick. Older saves keep the timing they were born with.

In Chrome 159 with WebGPU at 4× speed, two short 8× runs per version followed #512 in seed 2015 while zoom changed every frame. In order, observed throughput was 57.04 (104), 57.52 and 58.45 (105), then 57.97 (104) ticks/s. All four rendered at about 60 frames/s. These are short opening runs. The largest mature colonies still need separate measurement.

## Did the animal react?

On **tick 4,817**, one step after the first strike, a signal from the damaged mouth changed #738's neural commands and the water pushed by a different cell. We repeated the same 119 ticks in the full world with only the mouth's contribution from shell damage muted during sensory sampling. The same cell could still feel a collision, feeding contact or rock. Its wear, repair clock and real losses stayed in force.

| Further training in #738 | Mouth senses wear | Strikes on this mouth | Last strike | Energy lost through mouth | Whole animal reserve at 4,909 |
| --- | --- | ---: | ---: | ---: | ---: |
| Ordinary | Yes | 49 | 4,844 | 47.39 | 1,885.92 |
| Ordinary | Muted | 50 | 4,845 | 48.81 | 1,884.40 |
| Frozen | Yes | 48 | 4,843 | 47.31 | 1,888.53 |
| Frozen | Muted | 48 | 4,843 | 47.26 | 1,888.15 |

The observer matched the digest of an uninterrupted fifth run. The first changed command used the same motor port and exploration draw. As a negative control, muting wear on another cell that took no strikes gave identical whole-world digests within each training condition.

**This animal responded to injury. Evidence for learning to escape is inconclusive.** The sensory change was worth about one strike during ordinary training. The two frozen runs still had different water output on tick 4,817. Both ended the encounter earlier. The freeze retains previously learned behavior and completes the first training batch at tick 4,792. It rolls back later parameter updates in the subject alone. Its first effect on movement came at 4,802, before the first bite. That can change what opportunities the animal encounters.

There was no consistent advantage to feeling an injury in this small sample. With ordinary training, muting #733's bitten fang changed its commands but left the strike count at 34. Muting #828's fang changed its water output, and it took 30 strikes on that fang either way. #828 died by the end of the window in all four treatments. A different motor command alone is a poor measure of defensive success.

## How rare was that?

All three worlds started with 704 animals. The table compares the first 3,600 ticks of each 8× Archipelago using native WebGPU water and the full soft-body simulation. Each energy column is gross energy transferred by fangs over the whole world. The comparison in the middle changes the founders' coat gene to zero once, retaining the new contact geometry. Descendants can still evolve a coat. The last four columns describe ordinary rules 104.

| Seed | Rules 103 energy | Bare founders energy | Rules 104 energy | Strikes | Fully blocked | Breaches | Alive at 3,600 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1321 | 16,279 | 5,760 | 1,707 | 2,012 | 697 | 81 | 104 |
| 2015 | 10,425 | 3,686 | 3,024 | 3,768 | 1,529 | 132 | 93 |
| 7319 | 16,785 | 4,261 | 4,004 | 4,213 | 1,224 | 173 | 96 |

- **3,450 of 9,993 strikes were fully blocked.** They involved just 282 distinct target cells across the three runs. A strike counts once per fang and step when an exposed target has energy and the attacker has room to take it. One prolonged encounter can generate dozens of strikes.
- **372 of 386 breaches** were followed by a payment on a later tick through the same still-bare cell. Every such payment in these first windows went to the attacker that opened it. In seed 2015 from ticks 3,601–9,600, just **one of 1,091** new openings subsequently paid another animal, 16 times. That was #738's mouth. The observer starts afresh on resume and makes no inference about openings predating the save.
- **The new geometry deserves scrutiny.** Even with bare founders, total predation fell from 43,489 to 13,707. Normal coating brought the total to 8,735. A shorter, directional tooth can no longer collect from several neighbors at once. The populations diverge, so these totals include changes in survival, abundance, feeding costs, positioning and reproduction. They cannot assign a percentage of the loss to any single cause.
- **Births and survival tell different stories.** There were 360 births under rules 103, 374 with bare founders and 335 under rules 104. Of offspring with 600 ticks of follow-up, 250/268, 269/282 and 252/268 respectively were alive at age 600. World 1321 had 186 survivors at tick 6,000 under rules 104, versus 281 under rules 103. No restocking or new energy source was used.
- **The populations did not converge on the same amount of protection.** Among living descendants at tick 3,600, mean inherited coat was 38%, 46% and 26% in table order. In the bare-founder comparisons the means were 2.9%, 2.5% and 2.0%. In the continuation of 2015 there were another 247 direct births and 46 germinations. One local seedling, #956, inherited a 7.82% coat tendency from parents with 1.66% and 0%. At age 600 its seven cells averaged 6.33% actual coverage. This was an unusually large mutation among local survivors. Frequency changes alone cannot distinguish selection from ancestry and drift.

![A fang breaks through the marked eye after nine blocked strikes](images/eye-breach.jpg)

An earlier encounter in the same world shows the cost of staying in contact. #125 stripped #512's eye at tick 84 after nine blocked strikes. At 109 its first 0.5% of repair was stripped immediately. By tick 146 the same tooth had struck the eye 72 times. A breach can mean repeated loss of a thin repair layer on a single organ.

## What changed physically

- [Contact geometry](../sim-server/public/full-sim/js/classes/livingSurface.mjs) uses the outward direction of the fang's current supporting springs. A folded arm or rock can shield the target. Without a resultant direction the fang has only its own core. The first exposed cell along a rounded tooth wins before inspecting hardness, reserves or armor. Contact is passive, with at most one foreign tissue target per tooth per step. The tooth can extend to 2.2 fang radii from its center. A more oblique contact lowers the angle factor in this historical wear formula. Sideways motion also contributes to wear.
- [Inherited surface traits](../sim-server/public/full-sim/js/classes/surfaceGenes.mjs) govern coat amount, where material concentrates along the mesh and hardness. Higher bias favors tips. Lower bias favors multiply connected joints. Direct offspring and germinating seeds inherit a recipe. Their cells and new buds start bare. Expanding buds dilute material over a larger area. A change of connections can change a cell's target.
- A [wear equation](#what-counts-as-sliding) combines tip width, angle, relative motion and hardness. The work spent on coating is unavailable for feeding. Residual work can draw from the animal's shared reserve. A full attacker can sense contact without inflicting free damage. This version models local shell wear and whole-animal energy loss. An eye stripped of coating retains its vision.
- Depositing one full layer on a radius-two cell costs 5–9 energy depending on hardness. Replacement slows at low reserves. Covering a chloroplast reduces its light intake by up to 28%. A covered mouth or fang loses up to 30% of its processing capacity, including work on compatible seeds. [Seed compatibility](SEED-FEEDING.md) still applies independently.
- Wear reaches the affected cell's touch input through the following step. Neural controllers receive no attacker identity or preselected escape response. The maps and the observer never decide what a creature should do. [Pressure adaptation](PRESSURE.md) arrived in rules 106. Chemical dissolution and [other experiments](DEPTH-AND-DEFENSE.md) remain open.

## Reproduce the observation

Use the [native runner](../scripts/audit-surfaces.mjs) with the same water backend throughout. The console emits cumulative JSON lines, including a final digest. Use fresh output paths. The final command requires Chrome, Playwright and FFmpeg.

```sh
node scripts/audit-surfaces.mjs --native-gpu --seed 2015 --scale 8 --rules 104 --ticks 3600 --every 600 --save start.ngz
node scripts/audit-surfaces.mjs --native-gpu --resume start.ngz --ticks 6000 --every 600
node scripts/audit-surfaces.mjs --native-gpu --resume start.ngz --ticks 1190 --save before.ngz
node scripts/audit-surfaces.mjs --native-gpu --resume before.ngz --ticks 119 --record every-tick.ngv --record-every 1
node scripts/record-basin.mjs --resume before.ngz --camera follow --follow 738 --span 88 --width 1280 --height 800 --seconds 8 --fps 15 --ticks-per-frame 1 --bites --out bites.mp4 --metadata bites.json
node scripts/replay-shell.mjs --native-gpu --resume before.ngz --id 738 --locus locus/376/4 --breach 4826 --ticks 20
node scripts/replay-shell-touch.mjs --native-gpu --resume before.ngz --id 738 --locus locus/376/4 --ticks 119
node scripts/record-basin.mjs --resume before.ngz --camera follow --follow 738 --shell locus/376/4 --span 58 --width 1280 --height 800 --seconds 8 --fps 15 --ticks-per-frame 1 --out encounter.mp4 --metadata encounter.json
```

Use **Worlds → Open recording** and enter **738** in the ID field. Sample **38 of 120** shows tick 4,827. Step backward once to see the breach. The point marked in the film is cell 5 at this tick. The two attacker labels follow the most recent striking fangs for up to 36 ticks. The recording keeps every world tick in this interval. It can be explored away from this encounter. The MP4 shows a quarter-speed camera view.

For the reciprocal contacts, repeat the film command with each of the IDs 733 and 828 and the locus `locus/479/6`, using distinct output names. The metadata lists every strike on the selected physical cell even when several occur between frames. For the early eye encounter, replace `--resume before.ngz` with `--scale 8 --seed 2015 --start 32` and use `--follow 512 --shell locus/512/10 --span 55 --seconds 9`. For the population controls, repeat the fresh run for each seed with `--rules 103` or with `--rules 104 --bare-founders` and omit the save.

The [touch replay](../scripts/replay-shell-touch.mjs) uses the untouched cell `locus/376/6` on #738 for the negative control when supplied as the locus. Supply `locus/479/6` with each attacker's ID to repeat the two fang trials. The comparison records only the first differing command, measured discharge, tracked point and reserve while both copies live. A frozen run counts batches whose parameter changes it reverted.

## Cost and next checks

With checkpoint 264, repeating the same 119 steps from tick 4,790 produced the same final world digest as the earlier recording. The 120-sample file grew from 220,385,541 to 220,483,874 bytes, about 0.045%. In Chrome 159 with WebGPU, two short 8× Archipelago runs per version followed #512 in seed 2015, alternating zoom every frame at the 4× setting. The earlier viewer ran at 55.73 and 55.38 ticks/s, the new one at 55.72 and 55.08. All four drew about 60 frames/s. These are opening encounters, with no measurement yet of sustained overhead in a dense, mature colony.

In separate native processes with exchange observation enabled, an 8× seed 1321 run took median 13.49 and 14.09 ms per step on rules 104, versus 12.82 and 13.40 on rules 103. The 95th percentiles were 24.75 and 25.93 versus 23.36 and 24.89 ms. Order was 104, 103, 103, 104. Each used ticks 61–300 after 60 warmup steps, without drawing. Mean occupancy was 658 versus 662. A separate run that switched rules within a busy process gave highly variable medians of 48–90 ms. These are local measurements of different trajectories, with no guarantee of browser throughput.

The next question is whether animals can learn to turn an armored end toward contact or pull an exposed organ away. Test across independent encounters. Match exposure and opportunities to move. Compare the effect of previous learning at a common starting pose, add delayed touch and measure separation, energy after repair and later reproduction. Check which morphologies can make a living from predation across independent worlds before changing a reward or the length of a tooth.
