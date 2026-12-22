# Which arm survives?

[Open the interactive comparison](arm-3252.html) in a browser after downloading it. The file contains all three replays. **Start over** begins at tick 15,000. Play pauses at each recorded split. **After split** changes the drawing from the instant before removal to the completed step.

![The joint one tick before it wore out. Six cells still depended on it.](images/arm-3252.jpg)

In **Organism → If one cell expired**, pick a cell in the drawing or use the arrows. Red marks the other cells that would disconnect now. The chart compares the cell's elapsed age with accumulated wear. When wear reaches the gold line the cell expires. A neighboring cell can take it down sooner. Future growth, available energy and material can all change the outcome.

Here the joint holding an arm to #3252 was 6,834 ticks old. Maintenance had postponed 2,141.1 ticks of wear. The joint had only 0.1 tick left before reaching its limit of 4,693. One step later it expired. Six other cells, including the fang and a swimmer, broke away.

## Same opening, different wear

Archipelago 1339, 12×, adaptive rhythms, rules 165. The ninth-generation animal started this experiment with 14 cells. Two attractors had the same age, 4,412 ticks. Removing one would disconnect six other cells. Removing the other would disconnect none. We changed only how strongly these two cells attempted maintenance. The rest of the world ran in every replay. No cell was protected from damage or death.

| Upkeep strength at joint / tip | Split tick | Cell worn out at split | Energy lost to shedding | Whole body upkeep | Swimmer pushes on fang arm | Cells left at 18,000 |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| 81.02% / 100% | 17,090 | Joint | 467.61 | 201.28 | 2,090 | 4 |
| 90.51% / 90.51% | 17,423 | Joint | 340.49 | 224.89 | 2,423 | 4 |
| 100% / 81.02% | 17,550 | Jet | 699.99 | 249.91 | 3,000 | 5 |

The sum of the two strengths stayed fixed until either cell disappeared. After that, the survivor used the inherited setting. Actual expenditure varied because cost rises quadratically with work and each cell needs local power and spare material. The intervention never changed the genes a child received. No rules in the ordinary simulator were changed to favor joints.

In the last replay, the tip wore out at 17,445. When the jet failed 105 ticks later, six cells on either side were still connected. The engine keeps the largest connected piece, breaking a tie by the lowest surviving index. The side with the fang came first. Its joint eventually expired too, at 17,813. The arm still had a fang, two chloroplasts, an emitter and a swimmer.

Keeping the fang did little for food intake in this example. The arm gained 1.43 energy from seeds and less than 0.004 from prey, compared with 2.43 from seeds in the original. A push counts a tick when the swimmer injected momentum into the water. A push does not guarantee forward motion. The body survived all three trials. In each, one child conceived during the experiment went on to reproduce by tick 18,000. An additional successful child in the joint trial came from pollen that had fertilized a seed at 14,334, before the experiment started.

## What the comparison can establish

This animal was chosen after seeing an interesting change in which arm survived. It demonstrates a mechanism. The population comparison selects animals from the opening save alone. The cell nearest its wear limit must be within 1,000 ticks of that limit without further renewal, and its removal must disconnect at least two others. Its comparison cell has equal age, within 300 ticks of the same remaining wear, and no collateral loss. The transfer is at most 0.2 in either direction, clipped symmetrically to keep both strengths between zero and one.

The trial IDs follow living cell objects through compaction. A new organ gets a new ID even if it uses a vacant index. The replay draws the measured spring geometry, centered and rounded to 0.01 world units. It samples every five ticks and on either side of a loss. At a split, the overlay uses the exact removal step. Each panel gives its own sample tick. The separate ordinary continuation matched the full uncompressed 18,000 save. Its SHA-256 was `313b045ef0b3d145916ebbc0c300cd7da022daa1c21d8ed149da20e02e88e91b`.

For comparison, the ordinary 15,000–18,000 replays in 1337, 1338 and 1339 had 82 of 551, 155 of 1,087 and 59 of 522 splits decided by cell order. Of those 296 ties, 166 kept a single cell. Counts include all animals alive at the time of each split. A split requires actual collateral loss. Each of these three replays matched its independent endpoint.

## Inspection and recording

The chart adds individual wear limits and sparse amounts of wear postponed to selected details and recordings. The ordinary population packet is unchanged. Old recordings can show the one measured cell they saved and elapsed age for the others. The reader checks the same maximum cumulative work used by resumable worlds.

In a 12× recording of 1339 at tick 18,000, all 12,675 cells in 1,173 multicellular bodies agreed with the saved world. The original details carried 363 measured cells with positive renewal. The extended details had 2,624. The median detail grew by 73 JSON bytes, the 95th percentile by 319. The compressed inspector groups added 69,464 bytes, about 0.47% of that whole frame. A five-sample recording of #3252 and an older nine-sample recording were checked in isolated Chrome sessions. The interactive comparison passed all 610 timeline positions and the three before/after controls.

## Reproduce

Use the [growth study](GROWTH-RETURNS.md) Archipelago 1339 12× rules 165 saves. Set W to the folder of saves and D to a fresh output directory. The ordinary trial must match the independent endpoint before any treatments run. For earlier archives affected by the [first meals correction](GROWTH-RETURNS.md), use a separately reopened and resaved reference after checking the exact changed fields. Keep the original.

```sh
node scripts/renewal-choices.mjs "$W/tick-15000.ngz" "$W/tick-18000.ngz" 3000 "$D" 3252
node scripts/show-renewal.mjs "$D" "$D/arm-3252.html"
node scripts/split-census.mjs "$W/tick-15000.ngz" "$W/tick-18000.ngz" 3000 > "$D/splits.json"
node --test node-harness/tests/{renewalPair,renewalStudy,structuralLoss,structuralView}.test.mjs
```

Omit the final organism ID and choose a separate fresh folder to apply the same intervention to the full eligible cohort within each world. Those animals can affect each other. Results from that design and a single animal replay answer different questions.
