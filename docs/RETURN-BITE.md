# The return bite

This recording preserves checkpoint 362 and rules 149. In [new worlds](TISSUE-POWER.md), depletion can also shut down the damaged cell.

Follow the orange animal’s lower arm. The striped turquoise cell is a swimmer. A gold animal approaches it from below.

At tick 129 a red fang on the gold animal cuts through the swimmer’s blue rim. At 141 the two animals meet fang to fang. **Orange takes energy and blocks the return bite.** Step forward once and both teeth find resistance. The bodies keep turning. At 157 the gold animal reaches the same swimmer with a different fang.

![At tick 141, the orange animal bites with its lower arm while the blue coating on that same fang resists the gold animal.](images/counterbite-141.jpg)

These are animals #409 and #699 in an 8× Archipelago, seed 1322, Adaptive rhythms. The first fang belonged to cell 6 of #699. Cell 10 took the second opening. The contact records establish where the teeth landed. They cannot establish that either animal aimed for the swimmer.

## What to look for in Natural view

- **Before contact**, the rounded red tip follows the springs attached to its cell. The tip width is inherited. Opposing supports can draw it back inside. Cyan inhibition can suppress it. The renderer shows available reach behind rocks and neighboring tissue. The [solver](FANG-LOADS.md) determines where a moving tooth actually stops.
- **At contact**, blue flecks mark coating that came off. Their starting point, the amount lost and the direction of slip come from the solver. The paths are an illustration. The flecks cannot exert force or be eaten. A small cut can stay open between two thickness samples. The last contact patch carries its own current mean thickness so the opening stays visible as the cell turns and repairs it.
- **After contact**, watch the inside of a cell. A dark edge grows inward as its reserve falls relative to the fullest cell in that animal. Growth and circulation can change this contrast too. The pale center can grow again as the cell refills. An empty cell still has its anatomy. The dark edge alone says nothing about motor strength.

In the second recording #137 drains a light collector on the tip of #490’s right arm. The collector falls to 0.5% of its animal’s fullest cell at tick 44. At tick 100 it has recovered to 33%. The body still has a substantial reserve throughout.

![A depleted light collector on the end of the pink animal’s arm. Its neighboring collector is still bright green.](images/drain-44.jpg)

The [60-tick balances](BITE-COLORS.md) remain available. The same window limits the display of local reserves, which fades at the end of an exchange. Chip history lasts 24 ticks and keeps at most 64 impacts per world, favoring larger and more recent cuts. Reduced motion suppresses scattering. A tooth pressing while its owner has no room to feed falls outside the bite log. Older films can omit the new measurements.

## Watch from either side

With hardware WebGPU in Chrome, Playwright and FFmpeg available, run from the repository root.

```sh
node scripts/record-counterbite.mjs
```

Open `artifacts/combat362/watch.html`. Choose **Fang against fang**. Switch between **Follow #409** and **Follow #699** at the same tick. Use the arrow keys to step. The recorder checks the two runs against each other on all 144 frames and verifies the specific contacts before writing the captions. A different solver or later rules may produce a different fight.

To record the light collector recovering, use the same setup.

```sh
node scripts/record-basin.mjs --rules 149 --scale 8 --seed 1321 --habitat archipelago \
  --controller adaptive --bites --camera follow --width 1280 --height 800 \
  --ticks-per-frame 1 --fps 24 --follow 137 --span 66 --start 15 --seconds 6 \
  --out artifacts/combat362/recovery.mp4 --metadata artifacts/combat362/recovery.json
```

## Checks

The seed 1321 opening population had 797 fangs on 704 animals. The live and recorded shapes agreed on all 626 projections and all 171 retractions. The largest tip-center difference after float conversion was 0.000246 world units. This check compares shapes at one instant. The display never recomputes collision outcomes.

In two 240-tick 8× overview checks in Chrome at the 4× target, frame rates were 60.08 and 59.79 frames/s, compared with 60.08 and 60.05 at checkpoint 361. The 95th percentile frame time was 18.2 and 18.4 ms, previously 18.1 ms in both runs. Both versions used hardware WebGPU without helper workers. These are short overview measurements. Tooth projection only runs when zoomed in.

For a close view, we repeated the same benchmark with seed 1322 and the camera following #409. The first series overlapped the test suite. Frame rates ranged from 39.59 to 47.67 before and 44.26 to 58.55 after the change. A second series after the tests finished ran at 60.12 and 40.33 before, 60.15 and 60.13 after. Some trials on **both** builds had gaps longer than 100 ms. The runs vary too much to claim a speed improvement.
