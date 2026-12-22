# What did the wash do?

A cell can inherit a surface that washes another cell while they are attached. A chloroplast can do it. So can a fang. Neither a brain nor a special cleaning organ is required. Each side can act independently. The wash removes a fraction of all four contaminants on the contacted cell, including venom, toxin, dye and mucus. It leaves the partner’s stored venom and protective shell intact.

A wash consumes the cleaner’s local energy. Greater cleaning strength, surface recognition, usable tissue and a larger cleaning cell allow a bigger wash. A large target takes more work to clear by the same amount. The cleaner pays twice the reduction in total concentration times the target’s squared radius. The two cells then exchange energy if their pores and reserves permit it. The simulation awards no payment for washing.

## How to see a specific effect

In **Ecosystem**, choose **Watch cleaning**. A cyan wash expands on the touched cell. Pink droplets mean some of the removed material was venom. A broken gold ring marks a drop through the dye threshold. Select either animal’s label to see **Living grips**. The latest wash shows what came off, who paid and how much. Its cost covers one stroke. The lifetime bars include earlier spending across partners.

![One tick after a chloroplast washed a blocked mouth. The gold arcs mark the threshold crossing.](images/dye-release.jpg)

At tick 13,296 of Archipelago 1329, chloroplast 5 on #1650 washed mouth 4 on its parent #1254. That stroke cost 0.048 energy. Dye fell from 0.8048 to 0.7971. Below 0.8 the dye lets some activity through again. [Replaying with ineffective washes at the same cost](SURFACE-CHEMISTRY.md) separated that chemical change from the successful bites that followed. The cost over 269 washes was 13.01. The parent got 4.89 from two bites, then lost the reserve advantage as its energy capacity shrank.

At close range the spray and broken cyan rim show the drop in surface load from the latest stroke. A trace leaves a fine mark. The small white chevron points toward the washed cell, off the line of the energy arrow. When both sides wash, look on opposite sides of that arrow. The white inner arc measures the cell’s activity just after the stroke.

Each pair of physical cells retains its latest wash for 24 ticks. Further washes can refresh the cyan mark. The gold ring keeps its own clock so a viewer skipping frames can still see the crossing. The marker describes an event in the recent past. Dye can build up again. Earlier recordings can still show a wash without the new detail.

## Did cleaning pay for itself?

In Archipelago 1341, swimmer 3 on #37689 washed dye from chloroplast 6 on #32784. Both had the same positions throughout two independent replays of this encounter. Only one pair’s permission to wash changed. The white marks in this comparison follow the chloroplast.

![The same chloroplast just after the twelfth stroke. Its dye load fell to 0.486 with cleaning, compared with 0.656 without it.](images/one-chloroplast.jpg)

The cells attached at 19,800. That tick’s light harvest had already happened. We compared light from 19,801 through 19,830, counting payments and transfers from the start of contact.

| During the encounter | Ordinary | Washing off for this pair |
| --- | ---: | ---: |
| Energy spent by #37689 on twelve strokes | 1.406 | 0 |
| Light harvested by the washed cell | 1.298 | 0.687 |
| Energy from #32784 to #37689 through both grips | 17.054 | 16.609 |
| #32784’s final reserves | 708.340 | 708.173 |
| #37689’s final reserves | 438.213 | 439.174 |

Cleaning helped the light collector. The cleaner received an extra 0.445 but paid 1.406, finishing 0.961 lower. The large transfer in both worlds came mostly through a second connection from a mouth to a repulsor. Taking the full 17.054 as a reward for cleaning would give a very different impression.

A third animal, #30543, supplied #32784 at the same time. Closing only that pair's pores from 19,743 prevented 31.439 energy from passing but reduced the onward transfer by just 0.322. #32784 already held energy before the experiment, which began well after those two first met. #30543 was #37689’s grandparent.

All three full 24× replays ran 87 steps. The ordinary endpoint matched 788,793,731 bytes by digest. The grip and wash logs matched 237 transfers and 99 strokes involving the three subjects. Two source movies each matched all 88 samples, including the opening state. The bodies' positions and motor impulses agreed across all three runs. This short comparison tells us about energy during the encounter. It ends before we can judge the effects on descendants.

## Did the cleaner’s descendants use it?

By tick 27,000, #37689 had four children, three grandchildren and two great-grandchildren. Eight attached to living cells. Seven used a cell with a working cleaning surface in a grip. None washed. The original swimmer’s cleaning strength of 1 was still present on the same inherited site in two children and a grandchild. Another grandchild had a strength of 0.913 there.

To find out why, we replayed ticks 21,001–27,000. We checked the contacted cell **before** either side could wash it. Of 26,165 observations of a descendant’s end of a grip, 7,439 involved a cleaning surface. Across those 27 grips with 16 different partners, the cleaner had local energy, tissue activity and a positive secretion response on every tick. The opposite cell never had any bound venom, toxin, dye or mucus to remove. The same cells exchanged energy throughout.

| Region | Descendant observations with a cleaning surface | Other such observations with material to remove |
| --- | ---: | ---: |
| 204 | 0 of 3,563 had material | 89,387 of 595,756 (15.0%) |
| 93 | 0 of 3,876 had material | 2,353 of 135,902 (1.7%) |

The comparison includes both ends of other grips in the same regions and 600-tick intervals where descendants attached through cleaning surfaces. It excludes both ends of every grip involving #37689 or those nine descendants. Each tick of a long grip counts again. Contacts in the same region can have very different neighbors, and a long run of clean ticks on one partner says little about the next partner.

The family was selected after we saw #37689 wash a chloroplast. The youngest descendant had lived only 250 ticks by the end. In this family, absent washing tells us about the encounters the descendants had. It gives little evidence for or against selection on cleaning. Both 3,000-tick replays reproduced their original saved worlds byte for byte after decompression.

## How often did washing and exchange coincide?

Two independent 12× Archipelagos started with 1,584 organisms each. Both used rules 158, adaptive rhythms, WebGPU and three helpers. Before inspecting outcomes we chose the window from just after tick 12,000 through 15,000. We counted distinct pairs whose cells collided, then their first observed attachment within that window. Each encounter continued until a tick with no grip left between the partners. A previous meeting outside the window is possible. The 410 pairs already attached at load and all return visits were scored separately.

| First observed encounter | Seed 1330 | Seed 1331 |
| --- | ---: | ---: |
| Pairs with a collision opportunity | 7,192 | 8,555 |
| Attached | 2,354 | 1,698 |
| Transferred energy | 1,093 | 567 |
| Cleaned | 99 | 60 |
| Both cleaned and transferred | 65 | 19 |
| Cleaned with no observed transfer | 34 | 41 |
| Sent energy in both directions on the same tick | 11 | 2 |
| Still together when observation ended | 113 | 130 |

These are pair counts. Either partner could wash, send or receive, even at different times. Eight cleaning encounters were still in progress at the end. Across the two worlds, 58 cleaning pairs had different recorded maternal roots. All 13 pairs with simultaneous opposing flows shared a root, as did 2,894 of the 4,052 attached pairs. Only five of the 13 had an overlap visible in the recent parent, pollen donor or four-ancestor records. Close neighbors can inherit compatible surfaces and encounter one another often. These observations cannot distinguish a preference for relatives from shared geography and anatomy.

For each world we selected the first eligible pair to develop simultaneous opposing flows in a first encounter, breaking ties by ordered IDs. Both animals had to be present before their first observed collision. In 1330, #3898 and #4102 first collided at 12,006 and first sent both ways at 12,118. In 1331, #3844 and #4586 did so at 12,904 and 13,082. Neither pair washed during that encounter. The first pair sent both ways on 87 of 207 attached ticks, the second on 39 of 276.

### Birth often reverses the current

Across all encounters, we compared a continuously connected pair of cells on consecutive ticks when the prior transfer was nonzero. On a tick when either parent paid for a direct birth, 61 of 134 such connections reversed in 1330 and 40 of 57 in 1331. We matched each birth transition to a nonbirth transition on that same connection with the same prior direction and closest previous magnitude, then kept comparisons within a factor of 1.25. Of 186 matches, 98 reversed on the birth tick and zero reversed on the comparison tick. All 98 reversals sent energy toward a paying parent. Several connections can share one birth, and ticks from a single encounter are correlated. See the [one-tick birth intervention](GRIP-ROUTES.md) for the direct test of what caused a reversal in a different pair.

## Why a full swimmer stayed still

Under **Organism → Water impulses**, the drive upper bound asks whether the strongest inputs available to a genetic or adaptive controller could start another stroke. It allows all favorable inputs to peak together. A nonpositive ceiling rules out a new stroke until the available anatomy or wiring changes. An earlier stroke may still run. A positive ceiling alone cannot predict movement.

In seed 1329, swimmer 2 on #2167 evaluated 3,337 commands from ticks 14,004 through 17,340. Its inherited drive was −1, its pulse was zero and its food eye could only decrease drive. Touch could add at most 0.887. Even after a neuron grew, the maximum neural contribution was only 0.067. The upper bound stayed negative. On a one-tick replay at 14,977 a forced half stroke cost 0.0257 energy and produced 5.13 units of recoil. Blocking the outlet at the same cost restored the original position. The real body never issued that stroke.

We followed the same material cell over those 3,337 ticks in two replays. The second closed all pores between #2167 and #2232 while preserving attachment.

| Energy at swimmer 2 | Intact | Pores closed |
| --- | ---: | ---: |
| Opening reserve | 47.39 | 47.06 |
| Net through grip | +523.29 | 0 |
| Local budget change | −206.64 | −189.30 |
| Changes after body update through filtration and shared settlement | −61.72 | −44.14 |
| Net through springs | −300.89 | +186.37 |
| Closing reserve | 1.43 | 0 |

The cell supplied neighbors in the intact replay and depended on them in the other one. It still paid maintenance. The separate whole-body birth debit of 655.76 in the intact run must not be added to the table. The cell lost 39.26 during the shared adjustment on that tick. The adjustment can also account for other expenses. The ledger measures where energy moved through one site. Once reserves mix, it cannot identify the source of an individual unit.

In another replay we withheld only the 0.30850 transfer into the swimmer at 14,977. On the next tick, the intact swimmer sent 0.00423 more to its jet and attractor combined and drew 0.00379 less from an eye and mouth. The same two-sided change is easy to miss when watching only the receiving cell. Whether the partners gained descendants from this connection remains open.

## Reproduce the census

Use a fresh output path on a machine with the WebGPU harness. Replace 1330 with 1331 for the second world.

```sh
node scripts/clasp-evolution.mjs artifacts/islands1330 12 1330 18000 3000 --rules=158
node scripts/grip-census.mjs artifacts/islands1330/tick-12000.ngz 3000 artifacts/window1330 artifacts/islands1330/tick-15000.ngz
```

The command keeps per-encounter observations, controls and the full terminal archive. If an eligible pair exists it also saves the world one tick before first contact and verifies every grip of the selected pair at the first opposing transfer. If the original end archive is still being written, omit it and use `node scripts/grip-census.mjs --verify artifacts/window1330 artifacts/islands1330/tick-15000.ngz` later.

Both 12× audits matched the complete decompressed original archives at 15,000 byte for byte. An eleven-sample recording of the dye change agreed with the film on forward and backward seeks, including before contact and when the gold ring expired. The internal reserve observations matched 3,425 recorded swimmer readings in the intact run and 3,338 with pores closed.

Four short Chrome 159 WebGPU viewer runs from the same 8× save at 14,976 gave 23.57, 25.02, 24.64 and 25.22 ticks/s in previous, current, current, previous order. These tests used single-worker comparison mode while other simulations were running. All displayed about 60 frames/s with 44–49 ms between snapshots at the 95th percentile. The runs overlap in throughput. They do not measure isolated machine capacity.

## A child's chloroplast supplies a parent's jet

![The child at right passes energy to the parent's jet. The card shows the previous transfer and the next propulsion impulse.](images/grip-jet.jpg)

Choose **Ecosystem → Find an organism → Living grips → Jet or swimmer receiving energy**. Follow a match to see the animal and the supplier. The filter selects a motor cell receiving energy right now. A transfer into a different cell on the same animal does not qualify. With several eligible partners it follows the largest incoming transfer to a motor.

The two dials in **Organism → Living grips** show local reserves after cleaning and just before exchange. The arrow shows the current transfer. If a motor received energy on the preceding tick through the same grip, the card also reports its push on this tick. A push is the sum of the magnitudes of impulses actually delivered by the cell. A large impulse can turn the body or be opposed by other pushes. There is no conversion from the displayed energy to distance. The motor can draw on reserves already there, circulation or other income.

The motor reading needs a complete observed step and the same living link. It follows the physical cell even when nearby tissue falls off and its number changes. Older recordings can lack this observation. In new recordings an observed zero displays **None**. An unknown value leaves out the reading. Neither measurement is written into the simulation's save.

### Which changed first?

In a 12× Archipelago, seed 1339, #5252 had been washed by its parent #4512. Later #5252 washed its own child #5507. We went back to 18,496, just before the second pair began holding on. We opened five copies of the complete world and varied which physical processes could occur **only between these two individuals**.

1. At 18,497, chloroplast 12 on #5507 gripped jet 9 on #5252. The child sent 0.063664 energy. Neither cell washed.
2. At 18,498, jet 9 delivered an impulse of 0.36707. With the pores closed it delivered 0.35713. The two animals had already begun to move differently.
3. Over the next motor passes, from 18,498 through 18,667, that jet delivered 202.99 total impulse over 166 active ticks. Closing the pores gave 39.26 over 154 active ticks. The runs with and without washing still agreed exactly. In the open run the child had sent 15.24 energy by then.
4. At 18,668, the parent's jet paid to wash dye off the child's chloroplast. Activity rose from 99.982% to 100%. Light had already been collected that tick. The first extra light came on 18,669, about 0.000092 energy.
5. At 18,721 the ordinary pair separated. They reattached with two swimmers at 18,758. When the pores were closed the original jet and chloroplast stayed attached through 18,937. They never washed in that replay.

The direction of energy transfer and the direction of washing can be opposite. Even when they coincide, the amount transferred follows reserve differences and permeability. The cleaner has no right to a payment.

### Through tick 21,000

| Enabled between them | Ticks attached | Energy to parent | Parent's cleaning cost | End energy, parent / child | New children of #5507 | Of those, reproduced |
|---|---:|---:|---:|---:|---:|---:|
| All processes | 1,326 | 116.82 | 4.10 | 440.79 / 621.06 | 3 | 2 |
| Grip and transfer | 1,547 | 48.02 | 0 | 262.23 / 504.97 | 3 | 1 |
| Grip and washing | 782 | 0 | 0 | 508.75 / 407.47 | 3 | 1 |
| Grip alone | 782 | 0 | 0 | 508.75 / 407.47 | 3 | 1 |
| No attachment | 0 | 0 | 0 | 109.67 / 428.00 | 2 | 1 |

Both animals survived every run. #5252 had one more child in each. It also sent 0.038 energy back to #5507 in the ordinary run. In that run #5507 contributed pollen to a seed borne by one of its own children. That seed sprouted as #6055. It counts once among #5507's children even though it is also a grandchild.

Without washing the pair spent more time attached. For 1,075 of the cell contacts counted across ticks the jet held a different chloroplast with closed pores. These trajectories changed which other animals the pair encountered and how their children grew. The first transfer directly changed propulsion. A difference in grandchildren at one endpoint cannot tell us whether selection favors helping relatives.

### Replay and verify

Use a complete 12× rules 168 Archipelago history as in [Following families across checkpoints](GRIP-HISTORY.md#following-families-across-checkpoints). Here `trial` contains the 18,000 checkpoint and `next` contains the independently continued 21,000 checkpoint. Use new output names. The experimental worlds never overwrite the source.

```sh
node scripts/clasp-evolution.mjs before 12 1339 18496 3000 trial/tick-18000.ngz --rules=168 > before.log
node scripts/wash-family.mjs before/tick-18496.ngz next/tick-21000.ngz 5252 5507 2504 family > family.json
node scripts/record-basin.mjs --resume before/tick-18496.ngz --camera follow --follow 5252 --partner 5507 --bites --span 84 --fps 20 --seconds 7 --ticks-per-frame 3 --width 1200 --height 880 --out open.mp4 --metadata open.json
node scripts/record-basin.mjs --resume before/tick-18496.ngz --camera follow --follow 5252 --partner 5507 --bites --span 84 --fps 20 --seconds 7 --ticks-per-frame 3 --width 1200 --height 880 --grip-control closed --out closed.mp4 --metadata closed.json
node scripts/wash-family.mjs --report family open.json
node scripts/wash-family.mjs --report family closed.json
```

Each film covered 140 frames. The checks matched 113 open and 139 closed link observations, including their per-frame ordering and every empty frame. The two runs with closed pores produced identical detailed measurements. In the no-grip replay no physical sites registered, so there is no motor comparison for that arm. The ordinary trial and a separate 11-frame recording both matched the unrestricted tick 21,000 world with SHA-256 `46e1e7f8aefe61b019fb5f77ca7776225175e978804338b8eaeecd45ba3d794d`. Seeking the recording backward and forward restored the same jet readings and cleared them before the first transfer.

Four three-worker WebGPU timing comparisons against checkpoint 416 reloaded mature 12× worlds at 24,000 in 1338 and 27,000 in 1339. With 60 warmup and 180 timed ticks each, alternating launch order, mean tick time varied from 1.58% faster to 2.19% slower. All four final saves matched byte for byte. These measurements cover the solver with other studies running. They cannot resolve a small change in cost and exclude drawing and the recording overlay.
