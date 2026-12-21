# A red fang meets a blue shell

In **Natural** view, choose **Ecosystem → Watch bite**. Find the solid red fang and look at the blue rim of the cell it touches. The rim follows the remaining thickness around that cell. A tooth can break through one side while the other side stays intact. A hollow gold mouth collects loose food.

**Tick 295.** Animal #490 blocks #137. Blue spreads across the defending tissue and red marks the attacking fang. The blue shield means no energy changed hands. The contacted patch went from 25.4% to 18.2% of a full coating.

![A blue shield between the two cells. Both animals keep their energy.](images/bite-295.jpg)

**Tick 296.** The next bite breaks through. Coral spreads from the cell that lost energy. Mint marks the fang that took 22.1 energy. The arrow points toward the recipient.

![One tick later, a mint arrow points to #137 and #490 has lost 22.1 energy.](images/bite-296.jpg)

Zoom out to see a split ring around a recent contact. Zoom in to see the tooth, the [contact patch](LOCAL-COATING.md) and the direction of transfer. The shield or arrow follows nearby cells for up to 12 ticks. Color spreads from the last affected cell and fades over 36 ticks. If two animals bite each other on the same tick, each body highlights the cell that was struck. Select one animal to read both results together. **Recent bites → Track pair** isolates an exchange. **Layers → Bite feedback** switches off these cues.

The text at the top shows the last strike. The numbers beside the animals add up bites over 60 ticks. The white bar shows the current energy reserve from all sources. A leader can lose the next exchange. A later bite on bare tissue can follow an earlier breakthrough. Older recordings without a link between the latest strike and the coating measurement omit the breakthrough claim.

## How much happens in one exchange?

We ran each Archipelago through tick 2,400 in Chrome with Adaptive rhythms, parallel WebGPU and two drift workers. The [observer](../scripts/audit-bite-timing.mjs) counts each strike with room to feed, including repeated hits and multiple fangs. Ordinary body collisions and pressure from a full attacker are excluded. Checkpoint 361 leaves the simulation at rules 149.

| World and seed | Distinct pairs | Blocked | Took energy through coating | Took energy on bare tissue |
| --- | ---: | ---: | ---: | ---: |
| 4× 1321 | 20 | 198 | 89 | 7 |
| 4× 1322 | 14 | 352 | 168 | 69 |
| 8× 1321 | 26 | 226 | 235 | 14 |
| 8× 1322 | 24 | 449 | 88 | 19 |
| Total | 84 | 1,225 | 580 | 109 |

Of 1,914 strikes, the median block removed 1.53% of the remaining local coating. Among strikes that transferred energy, the median transfer was 2.16 energy and the median fraction of the target's pre-hit reserve was 0.46%. On 312 occasions a direction's latest strike was blocked while its 60-tick total still showed a gain.

Group strikes by attacker and target, treating a return bite separately. On consecutive ticks there were **368 uninterrupted exchanges**. The median lasted three ticks, or 50 milliseconds of simulation time. 117 lasted a single tick. Only 142 transferred energy. In those 142, the median amount taken was **4.86% of the target's starting reserve**. One took at least a quarter.

Allowing up to 12 ticks between attempts gave 191 exchanges with a median span of seven ticks. Of those, 98 transferred energy, with a median of 7.09% of the starting reserve. Two took at least a quarter. These are gross transfers. The target may also feed, spend energy or bite back. These early populations tell us little about how quickly established predators can kill.

In two short 8× overview trials at 4× speed, the updated viewer drew 60.04 and 60.07 frames/s, with 18.3 ms at the 95th percentile in both. The preceding viewer drew 55.08 and 60.04 frames/s. These 240-tick trials used hardware WebGPU without helper workers. They check for an obvious slowdown at overview scale. They do not establish a speedup or measure a dense late world.

## Reproduce the observations

With Chrome, Playwright and FFmpeg available, run from the repository root. The audit uses the current rules. Each recording shows one tick per frame at 24 frames/s.

```sh
node scripts/audit-bite-timing.mjs

node scripts/record-basin.mjs --rules 149 --scale 8 --seed 1321 --habitat archipelago \
  --controller adaptive --bites --camera follow --width 1280 --height 800 \
  --ticks-per-frame 1 --fps 24 --follow 137 --span 66 --seconds 15 \
  --out artifacts/combat361/close.mp4 --metadata artifacts/combat361/close.json

node scripts/record-basin.mjs --rules 149 --scale 8 --seed 1321 --habitat archipelago \
  --controller adaptive --bites --camera follow --width 1280 --height 800 \
  --ticks-per-frame 1 --fps 24 --follow 26 --span 75 --start 165 --seconds 6 \
  --out artifacts/combat361/trade.mp4 --metadata artifacts/combat361/trade.json
```

In the second recording at tick 234, #26 took 3.06 energy from #236 while blocking the return bite. Its gain over the preceding 60 ticks was 22.6 energy.
