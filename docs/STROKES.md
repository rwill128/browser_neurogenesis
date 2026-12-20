# Which push helped the animal eat?

At tick 2,657 in an 8× Archipelago, eye 5 on #722 first saw a plankton particle. This animal had taken 574.85 energy from loose food and none from light, seeds or prey. Mouth 7 had the smallest gap to the particle, 9.38 units. **Mouth 1** got the meal 39 ticks later. Both body and particle could cross the edge of the world.

![The same instant in three replays. Only the ordinary run has paid the animal by tick 2,696.](images/jet-9.jpg)

Jet 9 fired 34 times through the first bite. Removing any one push still left the animal able to catch that particle. Removing **all** recoil cost it the meal. What about a single command held across several ticks?

| Intervention on #722 | First bite | Energy from this particle through tick 2,836 |
| --- | ---: | ---: |
| Ordinary run | 2,696 | 66.42 |
| Hide this particle from every eye | 2,696 | 66.42 |
| Omit only the push at 2,658 | 2,697 | 67.06 |
| Omit the pushes at 2,658–2,660 | 2,704 | 67.15 |
| Omit the pushes at 2,664–2,666 | 2,694 | 66.46 |
| Omit all jet and swimmer recoil | No bite | 0 |

One command helped, another delayed the meal. The eight-tick delay even yielded slightly more energy. The animal needed propulsion in this encounter, but the result gives no clear evidence that it used sight to steer toward this particular meal.

## All 47 encounters

We followed the [22 earlier encounters](ONSET.md) and [25 with body maps](BODY-MAP.md) in seeds 4093, 6101 and 8123. Selection was based on past intake, learning history and the first sight of a new particle. Each trial starts one tick before that sighting. The full world runs for 180 ticks with ordinary learning and the original exploration draws keyed to each decision. Every unmodified trajectory reproduced its previously recorded final world digest. These runs use one natural sequence of draws per encounter. The earlier comparisons with frozen policies and several exploration sequences answer a different question.

* **Nine catches**, including three where a mouth already overlapped the target at first sight. Hiding only the tracked particle from the brain preserved all nine and added one on #704 in seed 8123. Reversing only its bearing preserved all nine. Either change let #361 eat one tick earlier. Other eye targets, the physical particle and the optical search stayed in place.
* **Without recoil**, #722 missed, #361 ate 20 ticks earlier, #184 one tick earlier and #209 one tick later. The other 43 outcomes kept the same first bite tick or stayed misses. Motors still cost energy and disturb the water. Muscles, drift, prior momentum and collisions continue. This intervention isolates the direct reaction on the body and all its later consequences.
* **Without the new cell coordinates**, all 25 first bite times or misses stayed the same. The eyes retained target coordinates and their original signals. A motor command can change without affecting this outcome.

We then took the six ordinary catches that began with a positive gap. The [audit](../scripts/audit-strokes.mjs) omitted each applied impulse through the first bite in a separate replay. Whenever one command accounted for multiple impulses, another replay removed its applications on that physical cell until the next draw. A command already active at the start can only be tested from the fork onward. #744 had no recoil to remove before eating.

| Omitted | Earlier | Same tick | Later | Missed |
| --- | ---: | ---: | ---: | ---: |
| One push, 176 trials | 6 | 147 | 23 | 0 |
| One repeated command, 33 trials | 7 | 15 | 11 | 0 |

The 422 runs share six starting worlds. The omissions are clustered within animals and selected on success. They cannot estimate a population-wide benefit of moving or learning. In particular, losing a meal after removing propulsion does not imply the animal had learned to aim.

## Replay the encounter

Use a fresh directory name for the first-sight records. The [viewer](../scripts/compare-strokes.mjs) packs all recorded alternatives into a single offline HTML file. Choose a command or one push, change the third view, and step through the same tick in all three. The drawing follows the animal and particle across seams. The displayed gaps use end-of-tick poses. Only an energy transfer counts as a catch.

```sh
node scripts/audit-surfaces.mjs --rules 112 --seed 4093 --scale 8 --native-gpu --ticks 2400 --save start.ngz
node scripts/audit-onset.mjs --resume start.ngz --native-gpu --only 722 --out first-4093
node scripts/audit-strokes.mjs --resume start.ngz --native-gpu --study first-4093/722.jsonl --film > strokes.jsonl
node scripts/compare-strokes.mjs strokes.jsonl --command 2658:9 > jet-9.html
```

For all animals, drop `--only 722` and repeat for each seed and rules 112 and 113. Use `--controls-only` for all but the six positive-gap catches. Those were #59 and #722 in seed 4093 and #361 in 6101 under rules 112, then #184 and #744 in 6101 and #209 in 8123 under rules 113. Omit `--film` for numeric records without poses.
