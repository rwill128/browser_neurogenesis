# Where did the particle go?

In the **8× Archipelago**, #335 first saw a plankton particle 42.20 units clear of its closest mouth. Watch the green trail. The grain drifts toward the middle of the body as the joints turn. Mouth 4 began closest. **Mouth 6 collected 30.27 energy** at tick 3,699.

![Mouth 6 collects the particle while the original mouth remains highlighted](images/particle-335.jpg)

## Find a catch or a miss

1. In **Ecosystem → Find an organism → Feeding**, choose **Watched particle · ate** or **Watched particle · no meal**. Choose **Watch** to open a replay. In the **Organism** tab, **Particle replay** opens the latest completed encounter for the selected animal.
2. Move the slider or choose **First sight**. A dashed line marks the eye that first reported the particle. The gold ring and trail stay with the mouth nearest at that moment. Other gold mouths can feed too. The green disk follows the same piece of food after it leaves the animal’s view.
3. **Nearest gap** measures the clear space between the edge of the particle and the nearest live mouth in the displayed pose. The nearest mouth can change. Select **Closest** when it falls between the opening and final poses. An overlap can leave the animal with no food. Check **Touch** and **Meal** separately.
4. Each blue mark is a tick when at least one eye reported that particle. Each gold mark means a jet or swimmer requested a fresh, nonzero push. A held command can still move the body during a blank interval. The marks count ticks, even when several cells respond together.

Local play and recording playback wait while the dialog is open. A linked simulation can continue. Close the dialog or press Escape to return. The clip stays fixed even when the server sends a newer observation.

## What we record

Starting with rules 134, the [observer](../sim-server/public/observatory/encounters.mjs) follows one newly sighted particle per animal at a time. The particle must be clear of every mouth and have no previous observed contact with that animal. Eye order breaks ties. Other sightings during a watch remain part of the ordinary history. A near miss never turns into a catch because another grain drifted into its place.

The opening pose is the sighting before movement. Each later pose comes from the mouth’s physical feeding pass after integration and before uptake can shrink the food. The watch lasts up to 120 ticks including the first. It ends with the first payment to the animal, consumption by a neighbor, expiry or the time limit. A partial payment to someone else leaves the watch running. A full mouth can touch, keep seeing the particle and take food later. An interrupted observation, such as loss of all mouths, can leave no clip.

The display samples the moving body every three ticks or more sparsely for large meshes. It also preserves the closest feeding pose, first touch and first payment. Position and radius are rounded to 0.001 world units for drawing. The solver calculates gap and payment at full precision. Cell numbers belong to each pose. The last shared pose can precede the tick another animal finishes the grain. The viewer draws no guessed path to that animal.

The latest completed watch remains available for 360 ticks. Starting from a save begins a new observation. Recordings made with the new viewer or recorder keep each animal’s clip in its inspection data, even outside the camera. Older recordings still play, with no invented history.

## Three ordinary oceans

We observed ticks 3,601–4,200 after restoring three 8× Archipelagos with native GPU water. Each final world digest matched the original unobserved run. These counts include repeated encounters per animal and only completed watches. They describe a sample of sightings. An animal can feed on a particle it never saw.

| Seed | Animals with clips | Ate | Another finished | Expired | Time limit | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 3911 | 23 | 10 | 5 | 1 | 56 | 72 |
| 6727 | 55 | 25 | 54 | 17 | 96 | 192 |
| 8219 | 84 | 18 | 35 | 13 | 204 | 270 |
| Total | 162 | 53 | 94 | 31 | 356 | 534 |

In 16 of 53 catches the paying mouth differed from the one initially closest. In seed 6727, #850 touched a particle on the seventeenth tick of the watch. Its eyes reported that particle on 102 ticks in all. It got no energy from it. Sight, contact and payment each answer a different question.

Only a separate [experiment with two copies of the same world](MEAL-TARGETS.md) tests how altering a learning signal changes the chance of intercepting a particular grain. [Try the 15 pairs for #763](grain-763.html). Those targets were chosen by distance after a meal, whether or not an eye saw them.

## Watch #335 again

Use the [native GPU setup](HEADLESS.md) and the same backend. A different device can change a long trajectory.

```sh
node scripts/audit-surfaces.mjs --rules 134 --scale 8 --seed 3911 --native-gpu --ticks 3600 --save 3911.ngz
node scripts/run-world.mjs --resume 3911.ngz --native-gpu --ticks 99 --review-every 99 --out review --no-stdin
```

Open the resulting `.ngv` in **Worlds**, go to the second sample and find #335. Choose **Particle replay**. The recording contains only two world snapshots, yet the second one holds all 26 poses in this encounter. The clip covers 82 sighting ticks and 63 ticks with a new push command. The motion alone cannot establish whether the animal intentionally pursued the grain.

## Cost

Six alternating pairs of 8× runs on one machine used seed 4093, native GPU water, 60 warmup ticks and 240 measured ticks, with one viewer packet every third tick. Median speed was 51.37 ticks/s at checkpoint 316 and 51.48 with capture. Median packet preparation was 6.43 and 6.44 ms. All twelve runs performed 1,529,498 measured cell updates and reproduced the same final digest. This test excludes rendering. The small timing difference was within run-to-run variation.

Across the same 33 world snapshots in three recordings, compressed size grew from 88.13 to 92.37 MB, an increase of 4.8%. The individual increases ranged from 2.6% to 8.8%. Live frames carry two extra bits per organism and send the clip only for the selected animal. A separate 24× continuation from tick 420 to 480 reproduced the prior digest with 2,274 animals and 24,510 cells. It exposed 16 completed replays by tick 480.
