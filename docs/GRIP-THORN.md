# Holding on delayed a puncture

In **Field guide → Does washing pay? → Archipelago 1340**, choose **Watch this grip delay a thorn wound**. Move one tick forward from **First wound** to see the jet’s available power. Choose **Later wound** to see what the same jet had recovered by then in the other world.

![A child holds a parent by a chloroplast. The thorn meets the jet in both replays at tick 12,447. With the grip the jet retains 100 energy. Without it the jet retains 5.4.](images/grip-thorn.jpg)

In the 16× Archipelago, #7005 gripped its parent #4522 with a chloroplast at tick 12,366. Their two chloroplasts washed dye off each other. At the other end of the parent’s three-cell body, a thorn repeatedly pressed into one of the child’s jets. The eye holding a third animal, #7284, stayed attached in every replay.

The grip began to pull at 12,371. By 12,409 the rounded end of the thorn was 0.058 world units short of touching the jet. In the replay where these two animals could not grip each other, the same tip already overlapped the jet by 0.047 units. Their ordinary collisions were still active.

## What the jet experienced

| Replay | Tick | Closing speed | Mechanical work | Coating on the struck patch | Jet energy lost |
| --- | ---: | ---: | ---: | --- | ---: |
| Original | 12,410 | 0.150 | 0.00246 | 0.206 → 0.129 | 0 |
| Grip disabled | 12,409 | 0.245 | 0.00516 | 0.206 → 0.046 | 0 |
| Original | 12,447 | 0.260 | 0.00587 | 0.198 → 0.015 | 0 |
| Grip disabled | 12,447 | 0.251 | 0.00599 | 0.137 → 0.000 | 94.60 |
| Original | 12,485 | 0.263 | 0.00647 | 0.133 → 0.000 | 94.60 |

The coating measurement is local. A later contact can strike repaired material or a different patch. The two replays had three and nine loaded contacts in total. The table stops at the first puncture in each. Neither thorn injected venom or gained energy. The wound reduced the original jet’s reserves to 5.402. On the next tick it had 4.07% of its power available. By tick 12,496 it was back at full power with 32.497 in reserve. The [jet experiment](JET-STROKE.md) measures what the controller requested and how far the child moved.

## Separating the pull from cleaning

Each replay began at 12,365 and ran every organism and all the water through 12,600. Removing a grip changes several things at once. Two further controls intervened on this link just after calculating its physical pull, before washing or energy exchange.

| Physical intervention | Ticks attached | Tick of puncture |
| --- | ---: | ---: |
| None | 235 | 12,485 |
| Prevent attachment for this pair | 0 | 12,447 |
| Undo both the pull and the pressure it registers | 28 | 12,447 |
| Keep the pull and undo only its pressure signal | 235 | 12,485 |

The last two controls let the grip form and break naturally. Removing the pull changed the first approach and brought the wound forward. Keeping the pull while removing pressure left every observed strike unchanged. Separately, [four cleaning replays](WASH-LIGHT.md) left the wound at 12,485 whether one, both or neither washed. These results implicate the mechanical pull in this encounter. They do not show that the child sought protection. Both organisms survived the interval and each had the same final reserves across the four physical trials. The parent lost its thorn at 12,500.

## What appears in the water

In Natural view with Bite feedback on, blue chips show wear and a coral burst shows energy removed by a thorn. A puncture gives no energy to the attacker. Venom and a recently cleaned weapon striking its cleaner still have their own marks. The live view and recording keep the most recent wear and wound for up to 24 ticks, only while both cells remain. Replacing a cell in the same slot cannot inherit its mark. The pair recorder pins the actual weapon and injured cell. The guide uses the two recorded bodies, their spring connections, the projected thorn and the strike measurements. Positions are rounded to 0.0001 world units. It omits other bodies and water from the drawing.

## Repeat the experiment

Begin with the 1340 opening archive and light replays from [the cleaning comparison](WASH-LIGHT.md). The following commands verify the original against the independent reference and check contacts, cell identities, interventions and energy accounting.

```sh
d=artifacts/light
g=artifacts/grip-thorn
mkdir -p "$g"
for mode in natural apart slack velocityOnly
do
  node scripts/grip-thorn.mjs "$d/b/tick-12365.ngz" 4522 7005 235 "$mode" "$g/$mode.json"
done
node scripts/verify-grip-thorn.mjs "$d/b/tick-12365.ngz" "$g" "$d"
node scripts/build-thorn-replay.mjs "$g" "$g/guide.mjs"
cmp "$g/guide.mjs" sim-server/public/observatory/thornReplayData.mjs
node scripts/record-basin.mjs --resume "$d/b/tick-12365.ngz" --camera follow --follow 4522 --partner 7005 \
  --bites --span 60 --start 0 --fps 20 --seconds 11.8 --ticks-per-frame 1 --width 1200 --height 880 \
  --out "$g/original.mp4" --metadata "$g/original.json"
```

Repeat the recording command with new output paths and `--grip-control apart` to watch the control. The two one-tick recordings matched all twelve measured hits. In the app an independent six-sample recording showed the wound, cleared it after the thorn disappeared, and restored it on a backward seek. The final serialized world matched the reference digest. In two runs with the display observers active, the original and instrumented 16× worlds averaged 91.04 vs 91.56 and 91.23 vs 90.71 milliseconds per tick in opposite launch orders. These are Chrome WebGPU step times over 180 measured ticks after 55 warmup ticks with three helper workers. The measurement excludes frame rendering and serialization.
