# What does one cell keep attached?

Select an animal, choose **Organism → Cell support**, then **Mark in water**. Here, the chloroplast in the gold sights is the only connection between #26’s body and a swimmer, a repulsor and two neurons. Tap a different cell in the diagram or use the arrows. Testing the chloroplast two places earlier in the list leaves all 18 other cells connected.

![Gold sights on a chloroplast, with a four-cell branch outlined in coral on the moving animal and in the diagram](images/cell-support.jpg)

## Reading the diagram

The diagram asks what would happen **if just that cell expired now**. The engine keeps the largest group connected by springs. A tie goes to the group containing the lowest surviving cell number. Mint marks the group that stays. Coral marks cells that are still viable but would lose their connection. Braces count. A marked cell can still expire from wear even if losing it would leave the rest of the animal intact.

The number belongs to this arrangement of cells. Growth or loss clears the marks. A recording can show the diagram using its saved springs. Following the cells in the water also requires a growth count. The test touches no live energy, cells or springs. It says nothing about which cells will expire first or whether the remaining body will survive.

## Does postponing one cell’s death matter?

I replayed 17 animals in three copies of their oceans. One ran normally. In the second, one supporting cell stopped buying extra lifetime. In the third, a different cell that supported no others at the start stopped buying extra lifetime. Previously paid wear credit remained in every copy. Each animal still paid for the maintenance it used. No cell was cut out by hand.

| During the 120 ticks after the support’s scheduled expiry | Ordinary | Support renewal off | Other cell renewal off |
| --- | ---: | ---: | ---: |
| Ticks lived, summed across the original at-risk cells | 2,733 | 720 | 2,733 |
| Motor pushes by those cells | 277 | 145 | 258 |
| Eye detections in cell-ticks | 33 | 0 | 33 |
| Energy earned from light | 24.5 | 0.0 | 24.5 |
| Energy taken by mouths and fangs | 21.7 | 32.5 | 21.4 |
| Animals still alive at the end | 16 | 16 | 16 |

[All cases, including early losses](data/branch-support.txt). The support expired on schedule in 15 cases. #94 had already shed it and #132 had died. Thirteen of the 15 expirations coincided with the loss of 32 other cells that had wear credit or lifetime remaining. One of the 32 disappeared that tick in the ordinary run too. In the third copy, 15 comparison cells expired on their own schedules without shedding any additional cells. #26’s comparison deadline was beyond follow-up.

- **#26** lost the four cells in the picture at tick 6,091 instead of 6,182. The branch’s swimmer made 65 pushes in the ordinary run, zero with early loss and 65 in the other comparison. Final reserves were 315.8, 329.1 and 316.7. Retaining that branch cost energy over this interval.
- **#742** kept an eye that registered a target on 33 ticks. A detection alone says nothing about how the animal used the reading.
- **#163** reversed the prediction. At tick 5,200, removing eye 4 would have shed six cells. Two earlier breaks changed which side was larger. When the eye expired at 5,463 in the second copy, cells 5, 6 and 14 broke away instead. The six originally at risk did all the recorded branch feeding across these 17 animals and survived in all three copies.
- **#186** took in 177.8, 94.0 and 234.2 through a mouth elsewhere on the body. The original at-risk cells took in nothing. Body position, later collisions and subsequent decisions can change even when a mouth stays attached.

Of 47 cells at risk in the original diagrams, 28 broke off at the scheduled tick, ten were lost earlier, three died with their animal and six stayed. Twelve animals lost time with those cells attached. Preserving an active organ can change the animal’s options. This small, selected sample cannot establish a survival or reproductive advantage.

## Repeating the comparison

Use rules 143, native WebGPU water and Archipelago. Save at ticks 5,200, 6,000 and 6,500 for seeds 1321, 8053 and 9461 at 4× and 6113 at 8×. For example, run the following at this checkpoint with the [native runner](HEADLESS.md). Each continuation advances by the stated number of additional ticks. Rename the final saves to the tick numbers below in a separate folder for each world.

```sh
node scripts/run-world.mjs --native-gpu --out runs --habitat archipelago --seed 1321 --scale 4 --ticks 5200 --checkpoint-every 0
node scripts/run-world.mjs --native-gpu --out runs --resume 1321-4/5200.ngz --ticks 800 --checkpoint-every 0
node scripts/run-world.mjs --native-gpu --out runs --resume 1321-4/6000.ngz --ticks 500 --checkpoint-every 0
# Bash or zsh, after all four runs
node scripts/replay-support.mjs --native-gpu --out results {1321-4,8053-4,9461-4,6113-8}/{5200,6000,6500}.ngz
node scripts/summarize-support.mjs results/*.json
```

Each animal contributes its first qualifying snapshot. Both cells paid for renewal on the previous tick. The support would expire within 400 more ticks at ordinary wear and disconnect at least two other cells if it expired now. Rank by number at risk, then earlier deadline, then lower index. Choose a comparison outside that branch within 180 ticks of its deadline, preferring the same organ type, then the closest deadline, then lower index. Only six pairs matched tissue type. Eight animals came from 1321, one from 8053, none from 9461 and eight from 6113. Six supports lacked an assigned arm site. Six subjects were born after the start of their run.

The script checks the full restored state before each run. The ordinary run can observe several animals at once. Each intervention runs alone. The window begins one tick after the support’s scheduled expiry with no further renewal, even if death or another loss intervenes. The observer follows the original physical cells, including work done before shedding on their last step. It excludes later growth. The intake and light rows give gross receipts. A motor counts once on each tick it actually pushes water. The comparison can affect the animal before follow-up begins.

The 8× restart from 6,000 to 6,500 reproduced the uninterrupted state digest `dcebfe74a698296a55f1ff61ff104e0cabf024d7afb1d2d210a69ae8b9d1a14d`. The reader ranks all cells in a single graph traversal for the selected animal only. Generating the diagram markup for #26 took a median 20.4 microseconds per call across 15 warmed batches of 1,000 in Node. That measurement excludes browser layout and drawing.
