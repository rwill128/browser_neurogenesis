# When a backward thorn reaches farther

In a 4× Archipelago on seed 1322, animal #200 grew a point at the end of one long joint. The point faced 145° back toward its support. At tick 3,495 it reached around the mount and pierced a photosynthetic cell on #125. The joint was 4.92 units long between cells whose radii added up to 2.71.

![A backward point wounds cell 1 of animal 125. The graph compares energy loss with the same thorn held straight.](images/hook-thorn.jpg)

The wound cost #125 **9.50 energy on impact** and **9.72 through tick 3,616**. The attacker received zero. I replayed the entire world from tick 3,000 with only this thorn held straight from the impact tick onward. It missed that cell throughout the interval. Blocking venom binding instead left almost the same wound.

## What venom changed

![Animal 250 punctures its parent's fang. The two trajectories show power returning at different rates.](images/inherited-thorn.jpg)

On the same map at tick 3,648, #250 struck #92 with a thorn inherited from #92. The thorn pierced the parent's fifth cell, a feeding fang. The first impact removed 22.22 energy. The wound alone shut down the fang on the following tick. Venom delayed recovery.

| Power available to that fang | Next tick | 60 ticks later | 120 ticks later |
|---|---:|---:|---:|
| Recorded contact | 0% | 18% | 54% |
| Block just this thorn's venom from binding | 0% | 81% | 93% |

Both worlds spent the same dose on impact. Other animals, fluid, local circulation, future attacks and movement ran normally. These percentages measure how much the fang could function. We haven't established that #250 gained offspring from the encounter, or that it steered toward its parent.

## What to look for in a new world

Start a world in the [Observatory](http://127.0.0.1:8754/observatory/). Open **Ecosystem → Find an organism → Fangs and defense**. Try **Fang bent 30° or more**, **Fangs facing each other**, **Thorn**, **Thorn holding venom** or **Tissue hit by venom**. A fixed point has a dark diamond. Violet marks stored venom, ivory an empty or dry point. Six pink dots mark a cell carrying venom. The finder tests orientation even if another cell is in the way. Saved worlds through rules 153 retain their original geometry.

* Each site inherits a signed angle, a switch between a mobile fang and a fixed thorn, and a venom capacity. Those traits can stay silent in other tissues, move with a pollen tract and mutate independently. A reflected arm reverses the angle. A rotated arm copies it. A tip turns with its supporting joints. A mount with no usable direction cannot strike.
* Initial variation is deliberate. In a new independent draw the angle comes from within 0.16 radians of straight 54% of the time and from the full circle otherwise. The thorn probability is 27% and the probability of a nonzero venom capacity is 45%. Related sites may share the draw. Across the two 4× starts there were already 295 mobile fangs and 114 thorns, 58 with capacity. Seeing one of these forms late in a run alone tells us little about selection.
* A feeding fang still retracts, strains under recoil, wears and repairs itself. A fixed thorn has the reach of a fully extended fang with a narrower point. It pays for upkeep and has no extension motor, strain or edge repair bill. Collision still moves both bodies and twists their actual supports. The first contact can be the animal's own tissue or filter. Coating, fouling and defensive toxin still matter. Thorns can cut and drain tissue even when full. They cannot harvest prey or seeds or collect a feeding reward.
* Venom production draws from the thorn's local reserves. The stock starts empty. Penetration releases a finite dose, diluted by the target cell's area. On the next tick the bound fraction reduces that cell's available power. For example, an otherwise fully supplied jet at 60% load has 40% power. Venom clears passively. Resistance and local reserves can speed recovery. The same mechanism can injure the producer. This is separate from defensive toxin leaking out of a wounded victim.

## Families and alternatives

![Five members of a family. Each left-hand mesh shows the inherited plan. The right-hand mesh is the living body at tick 9,000.](images/family-thorn.jpg)

On seed 1321, #346, #425, #451 and #488 shared a feeding fang at 134°. The dry thorn shifted from 72° to 82° between #425 and #451. Another child of #451, #565, had lost the feeding fang from its plan. Look at the diet bars. Even animals with a fang that had fed relied heavily on light.

On seed 1322, three generations (#372 → #444 → #640) carried a fang with multiple supports and a dry thorn on a single joint. The thorn grew during life in all three. Their inherited frames show the feeding fang alone. At tick 6,765, #444's thorn drained 91.5 energy from an emitter on #529.

## How common were these arrangements?

Four parallel WebGPU worlds ran the full adaptive simulation with the same two starting seeds. In each straight control, the contact solver used zero offsets for every weapon while the genes continued to segregate and mutate. The table uses the same tick in each pair. All body counts are among living animals. Wounds count every positive loss from a thorn on another animal since the start. Repeated contacts can involve the same victim.

| 4× at tick 9,000 | Living | With a thorn | With both kinds | Thorn wounds | From a long stalk | Two fangs paid together |
|---|---:|---:|---:|---:|---:|---:|
| 1321 | 255 | 37 | 28 | 1,039 | 124 | 0 |
| 1321 straight | 322 | 44 | 16 | 749 | 339 | 3 |
| 1322 | 383 | 52 | 32 | 2,478 | 2,069 | 3 |
| 1322 straight | 378 | 32 | 20 | 4,329 | 3,058 | 25 |

A long stalk here means one living supporting joint at least 1.5 times the sum of the two radii. In an additional 8× world on seed 1324 at tick 24,000, 49 of 725 living animals had both kinds. Long stalks accounted for 1,830 of 5,995 thorn wounds. Mixed bodies were more frequent with free angles in both paired runs. The effect on wounds reversed between seeds. Two pairs of worlds cannot establish a general fitness advantage.

A paired payment means two different fangs on one animal took energy from the same prey in the same tick. None of these payments involved two axes pointing inward and separated by at least 120°. Closing the gap, making contact, getting food and leaving descendants are separate questions.

## Two fangs almost meet

![Two fangs pointing at one another on the same arm. The graph shows each fang extending repeatedly.](images/paired-fangs-542.jpg)

Animal #542 in seed 1321 had an inherited point facing back 134° on site 8. That angle was already present in founder #39 and survived through #346, #384 and #487. The interesting change was in the next two children of #487. Both gained a second fang mounted **on the first fang**, with the same angle. In #542 it appeared at site 11. In #600 it appeared at site 12. Those are one-based positions in the saved body plan.

At tick 9,000 the two points on #542 faced inward. Tracking the same two living cells through tick 9,599 showed ten new extensions from rest by each fang. The tips were opposed and close in 135 of 600 observations. Their closest surface gap was 0.57 at tick 9,460. The bases stayed 6.370 to 6.377 units apart. The points slid in their sockets while their shared joint barely changed length. Neither fang collected food in the clip. Neither sibling was still alive at tick 12,000.

Following the original two cells until either disappeared gave 2,067 observations for #542 and 994 for #600. The closest gap between exposed, functional tips on #600 was 4.57. Its supports aimed the same inherited angles differently. Neither pair earned any food or punctured its own tissue for a positive loss over those follow-ups.

## How much did a thorn cost?

A controlled rig imposed 16 head-on contacts with separate bare cells, followed by recovery, and compared the same mount at rest. These are sums across the 16 impacts at a speed of 0.008 units per tick. Idle cost covers the weapon's additional maintenance during the 1,471-tick trial. The last column averages target function on the tick after each hit.

| Weapon | Energy removed | Food gained | Idle cost | Extra spending over idle | Target power |
|---|---:|---:|---:|---:|---:|
| Open fang | 14.09 | 14.09 | 0 | 0.064 | 100% |
| Dry thorn | 64.75 | 0 | 1.54 | 0 | 100% |
| Maximum venom capacity | 64.75 | 0 | 14.03 | 21.08 | 68% |

The dry thorn took no extra energy per collision in this setup. Maintaining it still cost more than the open fang spent on repairs here. Venom was expensive to replace. At 0.060 units per tick, both kinds of thorns drained 638.41 energy and completely disabled each target on the next tick. At that speed the injury alone was sufficient. This rig supplies the motion and excludes the costs of getting into position or surviving a counterattack.

## Reproduce the observations

Use Chrome with hardware WebGPU and the project's Playwright setup. Run from the repository root and choose a fresh output directory. The default rules for the older jaw study are 153. Pass the flag explicitly for this experiment.

```sh
d=artifacts/angle-study
mkdir -p "$d"
for seed in 1321 1322
do
  for mode in normal straight
  do
    node scripts/jaw-evolution.mjs "$d/$seed-$mode" 4 "$seed" 9000 "$mode" 3000 --rules=154 > "$d/$seed-$mode.log"
  done
done
node scripts/jaw-evolution.mjs "$d/1324" 8 1324 24000 normal 6000 --rules=154 > "$d/1324.log"
w="$d/1322-normal/tick-3000.ngz"
node scripts/replay-thorn.mjs "$w" 200 12 125 1 3495 70 121 > "$d/hook.json"
node scripts/replay-thorn.mjs "$w" 250 7 92 5 3648 70 121 > "$d/venom.json"
node scripts/weapon-cost.mjs "$d/cost.json"
w="$d/1321-normal/tick-9000.ngz"
node scripts/body-census.mjs "$w" "$d/family.html" 542
node scripts/replay-fangs.mjs "$w" 542 11 8 600 > "$d/pair.json"
node scripts/replay-fangs.mjs "$w" 542 11 8 3000 > "$d/extended.json"
node scripts/replay-fangs.mjs "$w" 600 12 8 3000 > "$d/sibling.json"
node scripts/record-basin.mjs --resume "$w" --camera follow --follow 542 --span 48 --start 0 --ticks-per-frame 1 --fps 24 --seconds 25 --width 1120 --height 700 --out "$d/pair.mp4"
```

The census writes one row every 600 ticks. Add the interval counts for wounds and paired payments. Count living anatomy only at the chosen census. Controls are experimental overrides and must be reapplied when resuming. The two thorn replays check that positions, local reserves, prior frames and generator state agree up to the intervention. For a different GPU or a later build, check the observed IDs and ticks before trying to replay a particular event.
