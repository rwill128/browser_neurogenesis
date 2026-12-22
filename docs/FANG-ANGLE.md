# An eye in the path of its own fang

![The red ring surrounds eye 4 on a blue animal. The inspector identifies fang 5 and a loss of 6.38 at tick 18,016.](images/self-hit-5035.jpg)

Find **Ecosystem → Find an organism → Fangs and defense → Recent self-injury**. Select the animal. In Natural view, enable Bite feedback and zoom to at least 125%. A red ring with three rays marks the injured cell. The white notch sits on the side that took the hit. Open the organism’s weapon panel to identify both cells, the tick and the energy withdrawn.

The ring lasts up to 24 ticks. Only a new injury refreshes it. The inspector reports the most recent loss, with each surviving cell's cumulative loss listed separately. A thorn can injure its owner too. Neither weapon receives food from a self-hit. **Injured by own fang or thorn** includes earlier injuries on surviving tissue.

## A 20-cell animal in a 12× Archipelago

In seed 1338 at tick 18,000, eye 4 of #5035 was one of the three cells supporting fang 5. Over the next 375 ticks the fang touched the same eye every tick. On 127 ticks it made contact without doing work. On another 43 it loaded the eye without taking energy. The other **205 hits cost the eye 474.34 energy**.

Eye activity fell below full power for 57 ticks. Its lowest value was 35.27% at 18,179. This is the activity multiplier available during that tick, based on the preceding local reserve. The inspector can already show a different reserve after the tick settles. The eye recovered to full power. Its cumulative loss stayed on record.

The animal shed fragments worth 185.79 energy from those wounds. Six other animals collected 85.98 during the window. #5035 collected none of it. Thorn 6 separately cost eye 17 another 18.92 and took 68.91 from #5143 in six strikes. That neighbor carried a seed fertilized with #5035’s pollen long before the replay began.

## Turn one fang

We selected this animal for its repeated injuries. Each replay used the identical full world at tick 18,000. Only the contact angle of the same physical fang changed, and only during its contact calculation. Decisions, physics, growth and all neighbors ran as usual. The inherited plan stayed intact. The two offsets span the ordinary small angular mutation range. A fourth angle came from a fang at the same inherited site on #7836, an animal that ate both seeds and live tissue.

| Angle at the socket | Eye contacts | Loaded | Injuries | Eye loss | Lowest eye activity | Ending body energy |
|---|---:|---:|---:|---:|---:|---:|
| Original −93.43° | 375 | 248 | 205 | 474.34 | 35% | 1,612.11 |
| +0.4 rad, −70.51° | 46 | 8 | 7 | 81.64 | 100% | 2,000.00 |
| −0.4 rad, −116.35° | 56 | 13 | 7 | 27.02 | 100% | 2,000.00 |
| From #7836, −83.78° | 351 | 180 | 137 | 451.19 | 37% | 1,658.09 |

Both ±0.4 runs also crossed a seed and took 54.60 from it. A seed contacts the cell itself. Turning the tip can change that encounter indirectly through recoil and movement. Both runs reached the same storage limit. The small amount of withdrawal in each left room for the eye to recover. All four bodies survived. The only child admitted in this interval came from a seed fertilized at 17,174, before the experiment. The comparison cannot establish which angle leaves more descendants or whether the eye saw anything useful.

## Recording and checks

The witness keeps only the latest positive withdrawal on each directed pair of physical cells. If either end is lost, the mark disappears. Reordering cells preserves the pair. Restoring a bare world begins a fresh observation window. Older recordings, and frames that hit the metadata limit, can lack these optional events. The viewer never reconstructs a recent hit from a cumulative counter. Two-animal bite totals exclude self-injury.

On a 126-frame recording, all 119 marked frames agreed with the matching live wound in the preceding 24 ticks. A separate eight-sample seekable recording cleared the mark at 18,013, showed 2.97 lost at 18,014 and 6.38 at 18,016, and returned to the same reading after seeking back. Both that run and the ordinary angle study ended at 18,375 with the same 191,509,242 uncompressed world bytes as the [independent performance run](RESERVE-OVERFLOW.md).

## Repeat the study

Use a new directory, hardware WebGPU in Chrome and Playwright Core available to Node. The study checks the decompressed opening archive and the ordinary 375-tick endpoint. It never writes a modified world. The report checks each event stream, the arm's angle, receipt amounts, full time window and end state. The optional recording command needs FFmpeg.

```sh
d=artifacts/fang-angle
mkdir -p "$d"
node scripts/clasp-evolution.mjs "$d/life" 12 1338 18000 3000 --rules=168 --history >"$d/life.log"
w="$d/life/tick-18000.ngz"
node scripts/replay-fang-angle.mjs "$w" "$d/replay" all 375
node scripts/replay-fang-angle.mjs --report "$d/replay"
node scripts/record-basin.mjs --resume "$w" --camera follow --follow 5035 --span 52 --bites --seconds 6.3 --fps 20 --ticks-per-frame 3 --width 1200 --height 880 --out "$d/wound.mp4" --metadata "$d/wound.json"
```
