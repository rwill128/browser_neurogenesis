# An eye in the path of its own fang

![The red ring surrounds eye 4 on a blue animal. The inspector identifies fang 5 and a loss of 6.38 at tick 18,016.](images/self-hit-5035.jpg)

Find **Ecosystem → Find an organism → Fangs and defense → Recent self-injury**. Select the animal. In Natural view, enable Bite feedback and zoom to at least 125%. A red ring with three rays marks the injured cell. The white notch sits on the side that took the hit. Open the organism’s weapon panel to identify both cells, the tick and the energy withdrawn.

The ring lasts up to 24 ticks. Only a new injury refreshes it. The inspector reports the most recent loss, with each surviving cell's cumulative loss listed separately. A thorn can injure its owner too. Neither weapon receives food from a self-hit. **Injured by own fang or thorn** includes earlier injuries on surviving tissue.

## Read the current pose

![The gold tip of fang 5 overlaps eye 4 by 0.25 units. Three joints support the fang.](images/fang-gap-5035.png)

In **Organism → Fangs and thorns**, the diagram rotates the view so the selected tooth points right. Gold shows how far the rounded tip could travel in this pose. The numbers identify cells in the current body. The inspector shows the first projecting fang, giving priority to a recent self-hit if that fang still projects.

The measurement covers the directly joined cells whose centers are ahead of the fang. It shows the deepest overlap or, if they all clear it, the smallest gap. A nearly tangent cell reads **Near contact**. A different cell or obstacle could stop the tooth first. Contact may also be too weak to take energy. Look for the dated red loss to tell if there was a recent injury.

Seeking backward in a recording of #5035 shows why this matters. At 18,013 the tip overlapped eye 4 by 0.31 with no new wound. At 18,016 a smaller overlap of 0.25 accompanied a loss of 6.38 energy. At 18,034 the tip overlapped by 0.47, while the label still showed a wound from 18,030.

### Three offspring with the same fang angle

The same inherited socket at −93.43° appeared in three offspring of #5035. Two received pollen ancestry from #5035. Each row compares the same animal across two snapshots of the ordinary 12× world, seed 1338.

| Individual | Tick 21,000 | Tick 24,000 |
| --- | --- | --- |
| #7739 | Eye 3 clears fang 4 by 0.08 | Lost a supporting repulsor. Opposing supports limit the fully extended tooth to 0.56 beyond the rim. |
| #9290 | Eye 4 clears fang 5 by 0.98 | The same two supports remain and the gap is 0.94. |
| #10573 | Fang 5 overlaps eye 4 by 0.32 | A new joint to neuron 19 changes the direction. Neuron 19 now has the nearest forward gap at 1.61. |

The eye on #10573 had already lost 744.36 to self-injury by the first snapshot and 1,106.93 by the second. Those are cumulative amounts. Two poses cannot establish how long the eye was in reach, or whether a change in support caused the injuries.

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

## Compare the angles in the Field guide

![At tick 18,179, the original eye has 35% power. A 23° change leaves the eye at full power in the other replay.](images/fang-comparison.png)

Open **Field guide → Turn a fang away from its own eye**. The left side follows the original animal. Choose either turn or **From #7836** for the other side. Drag the slider to move both worlds to the same tick. The jumps refer to the original. The first drop in reserves can precede a drop in power by many ticks.

The drawings show the four cells around the socket at a fixed scale. They follow the fang without rotating the body. Each view uses the actual positions and tip direction from that run. On contact, the rounded tip stops at the first tangent to the eye. For unloaded contacts the exporter reconstructs that distance from the recorded positions using the same circle intersection as the solver. It checks the distance against the actual solver result on every loaded hit.

The blue line is the multiplier available to the eye during the tick. Red marks represent losses. The white line separates elapsed time from the remainder of the recording. The comparison stores 1,500 measured poses in 93,313 bytes, loaded only when opened. Coordinates are rounded to 0.001 world units and activity to one part per million. Each loss keeps its original precision.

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
node scripts/make-angle-plate.mjs "$d/replay" "$d/anglePlate.json"
cmp "$d/anglePlate.json" sim-server/public/observatory/anglePlate.json
ANGLE_REPLAY="$d/replay" node --test node-harness/tests/anglePlate.test.mjs
node scripts/record-basin.mjs --resume "$w" --camera follow --follow 5035 --span 52 --bites --seconds 6.3 --fps 20 --ticks-per-frame 3 --width 1200 --height 880 --out "$d/wound.mp4" --metadata "$d/wound.json"
```
