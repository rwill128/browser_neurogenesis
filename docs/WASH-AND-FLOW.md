# What did the wash do?

A cell can inherit a surface that washes another cell while they are attached. A chloroplast can do it. So can a fang. Neither a brain nor a special cleaning organ is required. Each side can act independently. The wash removes a fraction of all four contaminants on the contacted cell, including venom, toxin, dye and mucus. It leaves the partner’s stored venom and protective shell intact.

A wash consumes the cleaner’s local energy. Greater cleaning strength, surface recognition, usable tissue and a larger cleaning cell allow a bigger wash. A large target takes more work to clear by the same amount. The cleaner pays twice the reduction in total concentration times the target’s squared radius. The two cells then exchange energy if their pores and reserves permit it. The simulation awards no payment for washing.

## How to see a specific effect

In **Ecosystem**, choose **Watch cleaning**. A cyan wash expands on the touched cell. Pink droplets mean some of the removed material was venom. A broken gold ring marks a drop through the dye threshold. Select either animal’s label to see **Living grips**. The latest wash shows what came off, who paid and how much. Its cost covers one stroke. The lifetime bars include earlier spending across partners.

![One tick after a chloroplast washed a blocked mouth. The gold arcs mark the threshold crossing.](images/dye-release.jpg)

At tick 13,296 of Archipelago 1329, chloroplast 5 on #1650 washed mouth 4 on its parent #1254. That stroke cost 0.048 energy. Dye fell from 0.8048 to 0.7971. Below 0.8 the dye lets some activity through again. [Replaying with ineffective washes at the same cost](SURFACE-CHEMISTRY.md) separated that chemical change from the successful bites that followed. The cost over 269 washes was 13.01. The parent got 4.89 from two bites, then lost the reserve advantage as its energy capacity shrank.

Each pair of physical cells retains its latest wash for 24 ticks. Further washes can refresh the cyan mark. The gold ring keeps its own clock so a viewer skipping frames can still see the crossing. The marker describes an event in the recent past. Dye can build up again. Earlier recordings can still show a wash without the new detail.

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
