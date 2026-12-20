# Did the eye change a motor command?

Animal #620 spotted a plankton particle below and to its left. At tick 2,503, eye 14 reported a signal just above the detection threshold. Swimmer 10 received a command at 65.9% effort pointed roughly toward the particle. When we reversed the direction reported by the eye and kept the random draw fixed, that same swimmer stayed idle.

![A gold bracket marks the particle below and to the left of the selected animal. The other two eyes see a different particle.](images/bearing-004.jpg)

At tick 2,555 mouth 11 took 51.47 energy from the original particle. Between sight and capture the particle's movement closed 39.81 world units of distance. The mouth's movement added 1.93 units to the gap.

![The mint bracket is at the bite. On the right the two dials still show the comparison at first sight.](images/bearing-030.jpg)

**The sighting changed the command. The animal caught its meal at exactly the same tick with that sighting hidden.** We selected this encounter after observing a catch. A single case cannot estimate how often sight helps.

## Try it

In a new world, choose **Ecosystem → Find an organism → Feeding → Food bearing changed a command**. Select a match. Zoom in under **Natural**, turn on **Selected eye bearings** and look at **Organism → Loose food**.

* A round gold ring marks a target at the time of a scan. Gold brackets track the particular particle in the comparison, even if another object later wins the eye's attention. They turn mint at the first paid bite and stay there for up to 18 ticks. An animal can eat other particles in the meantime.
* Gold dots on the dials show the reported bearing and its opposite. The solid line on the left is the command that ran. On the right is the command the same controller would have issued with that one change. Clockwise angles start at map right. A swimmer points along the requested push. A jet points along its exhaust. The body can drift, rotate or stay still.
* The viewer compares the two effort vectors, each with a maximum length of one. An idle motor has zero length regardless of its angle. Full effort in opposite directions gives a 200% difference. When several motors issue new commands, the panel shows the largest change. A held command contributes no test.
* The finder highlights a difference of at least 5% of full scale in the last 180 ticks. This threshold affects only the display. Otherwise the panel shows the latest test. A new highlighted event replaces the previous one. The [catch diagram](FOOD-SIGHTINGS.md) below always refers to the most recent later catch, which can be a different event. Compare the ticks.
* Observations start when the viewer or recorder attaches. Loading a save starts fresh. Older recordings can retain meal counts without these comparisons. One extra bit per animal, rounded to bytes per frame, supports the finder.

## What the observer changes

The [observer](../sim-server/public/observatory/foodHistory.mjs) considers plankton and remains at the first sight of each object by an individual. A prior bite disqualifies it. If several new particles appear on the same tick, only the first in eye order is tested. All eyes reporting that object have their signed angle and forward and lateral components reversed together. Distance, light, dye, other targets and all nonvisual inputs stay fixed.

The [preview](../sim-server/public/observatory/foodBearing.mjs) starts after the previous decision's reward and training, immediately before the real forward pass. It uses the same recurrent state, sensory history, mixed inputs and exploration draw. Only the live pass updates the brain and body. No simulated particle identifier enters the network. A comparison cannot establish intent, learning or even a difference in applied impulse.

Across three 8× Archipelagos from tick 2,401 through 2,820, 123 of 1,308 comparisons reached the display threshold. They came from 23 animals. Later observations can replace earlier comparisons before a bite. The number of bites visible on these cards is unsuitable as a catch rate.

| Seed | Animal–particle sightings | Fresh command comparisons | At least 5% | Animals with a shift of at least 5% |
| --- | ---: | ---: | ---: | ---: |
| 4093 | 366 | 237 | 33 | 9 |
| 6101 | 760 | 566 | 48 | 8 |
| 8123 | 743 | 505 | 42 | 6 |

The checkpoint digests at ticks 2,640 and 2,820 matched the runs without the observer for all three seeds. In an alternating 8× timing check on seed 4093 with 60 warmup and 240 measured steps, the previous viewer averaged 12.15 and 12.89 ms per tick. The new one averaged 12.81 and 12.67 ms. All four runs matched at tick 300 and processed 1,452,772 cell steps each. This measures native GPU simulation with observation, excluding rendering.

## Repeat one encounter

The [replay](../scripts/replay-bearing.mjs) runs whole worlds, keeping online learning active. An unobserved continuation and a normal continuation must match through the end. All alternatives must match through the tick before sight. A real reversed reading must produce exactly the predicted input and motor draw. In seed 8123 the ordinary, one-time reversal, repeated reversal and hidden trials all reached the same particle at tick 2,555. The repeated reversal and hiding branches each changed 53 readings. Intake from that particle ranged from 51.467 to 51.478.

With the [native GPU runner](HEADLESS.md), use fresh output paths.

```sh
node scripts/audit-surfaces.mjs --native-gpu --rules 112 --scale 8 --seed 8123 --ticks 2400 --save start.ngz
node scripts/replay-bearing.mjs --native-gpu --resume start.ngz --id 620 --sight 2503 --ticks 100 --hide
node scripts/audit-surfaces.mjs --native-gpu --resume start.ngz --ticks 156 --record eye.ngv --record-every 1
```

Open the recording and track #620. The observer has to start at the same tick to reproduce which particles count as new. A save after the first sight cannot reconstruct that view.
