# Which arm can keep working?

In a 4× Archipelago with seed 1324, follow animal **#13** and watch the turquoise swimmer on the right side of its body. Pause near tick 296 and choose **Organism → Cell reserves**. The fill inside each circle shows how much energy the cell has stored. The percentages below the map show how much power the cells have available for the next action. The two scales differ because a cell can work at full power with room to store more energy.

![Animal 13 in the Observatory. Swimmer 12 has 74% power while chloroplast 9 holds the largest reserve.](images/local-supply-13.jpg)

During this swim, cell 12 went from 99% power at tick 206 to 74% at tick 298 and back to 99% at tick 562. Its reserve fell from 28.31 to 20.57 units and recovered to 28.60. It spent 9.00 units on strokes during the decline and 2.31 during the longer recovery. No bite took energy from the animal. Its movement, light exposure, total energy and incoming supply also changed. To isolate the effect of organ placement, we need a second experiment.

## One body, two jets, one light source

Animal #62 from 8× Archipelago seed 1321 has a jet beside each of two equal-sized chloroplasts. Start four copies from the same pose with 30 units per cell. Hold the pose fixed, reset the water velocity before each stroke, and command both jets at full effort for 1,200 ticks. In each of the first two trials, expose just one of the two collectors to light. Both trials collected 325.91 energy units.

| Collector receiving light | Jet 3 final power | Jet 7 final power | Jet 3 cumulative output | Jet 7 cumulative output |
| --- | ---: | ---: | ---: | ---: |
| Cell 4, beside jet 3 | 100% | 57.8% | 317.98 | 231.42 |
| Cell 8, beside jet 7 | 57.9% | 100% | 231.53 | 317.98 |
| Rules 150, either location | 100% | 100% | 317.99 | 317.99 |

The jet beside the lit collector delivered **37% more output**. Output sums the magnitudes of the jets’ inputs to the water solver. The animal was restrained, so this measures neither swimming distance nor a learned choice. Two additional trials rest one jet at a time. With cell 4 lit, resting jet 7 left it at 74.1% power instead of 57.8%. Both work and access to a nearby source mattered.

## Where the energy goes

Rules 151 apply to new worlds. Older saves keep their original rules, including the [rules 150 bite response](TISSUE-POWER.md).

- Each cell holds a share of the animal’s existing liquid energy. The work of a jet, swimmer or emitter draws on its own share. Tissue maintenance, chemical resistance and shell repair also draw locally. A contracting muscle draws from both endpoints. Muscles sharing an attachment share its available supply.
- Light enters at the chloroplast. The liquid proceeds of a meal enter at the mouth or fang that ate it. A fang cannot steal another fang’s simultaneous incoming meal. A full collector spills into the nearest cells along live joints first. Within each ring, cells take a share proportional to their free space. A large meal can fill several rings in one tick.
- Ordinary circulation exchanges energy between connected cells. Longer and more heavily branched joints slow the exchange. A newly grown tip starts empty. Growth, reproduction and unpaid mandatory upkeep still draw on the whole animal. The sum of local shares follows the animal’s liquid reserve.
- A multicellular animal divides its storage capacity evenly among its cells. At 30% of its own capacity a cell has full power. Below that it weakens smoothly, reaching zero at 2%. A lone cell keeps the earlier 2–7% range. This avoids a distant meal lowering a motor’s power simply because the richest cell got richer. These thresholds are fixed simulation parameters. Dye and wear can further limit what a powered cell does.

## Six live runs

These were full WebGPU worlds with three helper workers, Adaptive rhythms and no interventions. The counts are at tick 2,400. Births are cumulative.

| Scale | Seed | Alive | Births |
| --- | ---: | ---: | ---: |
| 4× | 1321 | 71 | 47 |
| 4× | 1322 | 73 | 47 |
| 4× | 1324 | 47 | 33 |
| 4× | 1328 | 15 | 8 |
| 8× | 1321 | 158 | 100 |
| 8× | 1322 | 94 | 57 |

Of 1,696,326 swimmer and jet observations with exertion above 0.01 in animals that had never paid out energy to a bite, 577,421 had less than full power. These counts sample each active cell every tick. A starving animal can contribute many samples. They cannot tell us how often local work alone caused fatigue or whether natural selection favors a particular layout. No zero-power motor injected water. The largest measured difference between summed cell reserves and an animal’s liquid energy was below 4.3 × 10⁻¹¹ units.

In a separate Chrome test of the opening 420 ticks of an 8× world at 4× speed, the old, new, new and old builds ran at 73.00, 68.69, 68.68 and 73.68 ticks/s. Both used WebGPU with three helpers and rendered at 60 frames/s. The new mean was 6.3% lower. With helpers disabled in a separate 240-tick test the means were 62.81 and 59.58 ticks/s for the old and new builds. The cost in a mature colony remains unmeasured.

## Repeat the measurements

Run from the repository root. The browser runs use Chrome and playwright-core. The last command expects the local launcher on port 8754.

```sh
node scripts/test-jet-supply.mjs 151
node scripts/test-jet-supply.mjs 150
node scripts/audit-local-energy.mjs 8 1321 2400 151
node scripts/record-basin.mjs --scale 4 --seed 1324 --habitat archipelago \
  --controller adaptive --rules 151 --camera follow --follow 13 --span 72 \
  --start 180 --ticks-per-frame 2 --fps 24 --seconds 8 --width 1280 --height 800 \
  --metadata artifacts/energy364/arm.json --out artifacts/energy364/arm.mp4
node scripts/bench-viewer.mjs --port 8754 --parallel --steady \
  --habitat archipelago --scale 8 --speed 4 --ticks 420
```
