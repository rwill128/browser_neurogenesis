# What did the eye see?

At tick 648 in an 8× Archipelago, animal #490 switched from one drifting particle to another. Just 0.302% of full light reached its eye from the new target. The eye returned a 17.4% signal to the controller. Its mouth caught that particle at tick 676 and gained 9.24 energy. **Hiding that particle from the controller produced a catch at the very same tick.**

![The third cell on animal 490 detects a faint plankton particle. Its other eye reports nothing.](images/dim-vision.jpg)

Start a fresh world. In **Ecosystem → Find an organism**, choose **Seeing in dim light**. Add **In deep water** to restrict the search by body location. Select an animal and open **Organism → Vision**. The gold ring in the close view marks the target at the instant the eye sampled it. The eye, the water and the target can all move before the frame is displayed. The panel focuses on the faintest successful reading. An empty scan says nothing about nearby food that failed to register. An eye can also work in an animal without an active controller.

## What changed in rules 111

Each animal inherits a [sensitivity](../sim-server/public/full-sim/js/classes/receptorGenes.mjs) between zero and one. It can come from either parent and mutate. It gives every eye on the animal a maximum gain of G = 2^(7 × sensitivity), from 1 to 128. Each eye has its own [pigment fraction](../sim-server/public/full-sim/js/classes/photoreceptor.mjs) q. A new eye starts with full pigment. Bright surroundings deplete it and darkness allows recovery. There is no added metabolic charge for high gain.

- Every step, measure local light A at the eye, including shade. With a = step duration in seconds / 2, update q to (q + a) / (1 + a × (1 + (G − 1) × A)). Empty scans count. Looking at more candidates never causes another exposure.
- For each candidate, reduce target light by shade and dye along the ray. Rocks block it. Clamp the arriving light I to [0, 1]. The response is q × age factor × G × I / (1 + (G − 1) × I). A detectable signal must reach 3%. Gain amplifies weak light and saturates. In steady bright water the most sensitive eyes can lose enough pigment to miss even a fully lit target.
- Keep the nearest detectable target in the existing 52-unit search. Seeds compete with loose food. Body eyes see other animals' cells. An eye sends the existing direction, distance, signal and color inputs. A recording keeps the measured bearing and scan origin. The engine gives no object identifier or steering instruction to the brain.

These are model choices. The eye has no photon noise or intrinsic angular uncertainty. Tissue does not occlude rays. A moving point that enters range from outside the indexed search area can go unseen until the grid refreshes. The gain, independent eye state and saved readings apply to new worlds. Older saves continue with their original optics.

## Light and depth are different measurements

Three native WebGPU 8× Archipelagos ran for 9,600 ticks each. At each controller input the [observer](../scripts/audit-vision.mjs) checked the eye against the neural vector and repeated the search using the earlier linear response on the exact same scene. A gained reading was previously blank. A replacement changed distance or kind while both eyes saw something. These are eye updates, including repeated views, across the three runs. Offshore means body-center depth at least 0.82. Shelf means at most 0.45.

| Environment and eye | Samples | Earlier optics saw | Current eye saw | Gained | Lost | Replaced |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Offshore food | 462,858 | 35,235 | 45,746 | 10,511 | 0 | 13,881 |
| Offshore body | 434,209 | 24,567 | 71,676 | 47,109 | 0 | 6,829 |
| Shelf food | 1,682,618 | 1,443,595 | 1,342,063 | 51,537 | 153,069 | 22,548 |
| Shelf body | 1,627,974 | 1,318,937 | 1,081,338 | 55,062 | 292,661 | 19,322 |

The extra offshore food detections split into 9,760 loose particles and 751 seeds. Of the added body detections, 45,217 came in the first 2,400 ticks. On the shelf, restoring full pigment for just one scan turned 153,657 blank food readings into sightings. The bright-water cost is substantial.

## Did vision help with a meal?

For a live view of sightings and missed meals, see [Did the animal swim to the food?](FOOD-SIGHTINGS.md). That comparison enrolls animals before a catch.

We selected all 15 observed successes across 11 animals where the first controller sighting of the particle was below 3% incoming light, the **eye** was at depth 0.82 or greater, and that same animal ate it at least 15 ticks later. We restored the entire basin just before first sight and ran each branch through 30 ticks after the original meal. Every ordinary replay matched the uninstrumented state digest.

The [replay](../scripts/replay-particle.mjs) changes the selected animal only. Blank suppresses the chosen particle's neural reading whenever that particle wins the eye search. It does not rerun the search for a substitute. Reverse, left and right change only its reported bearing. No recoil suppresses propulsion recoil throughout the interval while keeping the ordinary bearings. Currents, joints, collisions, training and other animals continue running. The table gives the first tick with a positive transfer from that exact particle. A dash means no transfer within the window.

| Seed | Animal | Particle key | Start | Ticks | Ordinary | Blank | Reverse | Left | Right | No recoil |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1321 | 252 | 6506111144529674 | 478 | 67 | 515 | 514 | 514 | 514 | 515 | – |
| 1321 | 285 | 4194674682837612 | 1911 | 60 | 1941 | 1941 | 1941 | 1941 | 1941 | – |
| 1321 | 285 | 5195128542232737 | 1936 | 49 | 1955 | 1955 | 1955 | 1955 | 1955 | 1955 |
| 1321 | 803 | 2969050807021510 | 3830 | 58 | 3858 | 3858 | 3858 | 3858 | 3858 | 3858 |
| 1321 | 803 | 1423271124514960 | 3869 | 80 | 3919 | 3918 | 3919 | 3918 | 3919 | 3914 |
| 1321 | 803 | 3592393091313441 | 3982 | 75 | 4027 | 4027 | 4027 | 4027 | 4027 | 4027 |
| 1321 | 933 | 7669988901273074 | 5982 | 52 | 6004 | – | – | – | – | 6004 |
| 1321 | 963 | 921172593083342 | 6943 | 62 | 6975 | 6975 | 6975 | 6975 | 6975 | 6970 |
| 1321 | 963 | 7260325315846745 | 6982 | 56 | 7008 | 7008 | 7008 | 7008 | 7008 | 7008 |
| 1321 | 997 | 425675398495310 | 7156 | 46 | 7172 | 7172 | 7172 | 7172 | 7172 | 7173 |
| 1321 | 817 | 4743175548788100 | 8868 | 50 | 8888 | – | – | – | – | 8889 |
| 2015 | 615 | 778454393032911 | 538 | 96 | 604 | 553 | 553 | 604 | 553 | 554 |
| 2015 | 787 | 7127175384885668 | 2998 | 144 | 3112 | 3111 | 3114 | 3112 | 3112 | – |
| 7319 | 490 | 77928475959807 | 647 | 59 | 676 | 676 | 676 | 676 | – | 674 |
| 7319 | 11 | 8080233400514560 | 3964 | 48 | 3982 | 3982 | 3982 | 3982 | 3982 | 3982 |

Blanking the sighting left nine catch times unchanged, brought four forward and prevented two within the window. For #933 and #817, every altered bearing also missed. Both caught the particle with recoil disabled. #615 caught it **51 ticks sooner** with the sighting hidden. Sensory input can affect a catch in either direction. These encounters were selected after a meal, and the same animal appears more than once. To test learned pursuit, enroll before the outcome, include misses and compare earlier and later weights at the same starting pose.

## Ecology and timing

The earlier and current rules also ran independently from 704 founders per world. Those trajectories diverge. Direct births offshore exclude germination. No run recorded a direct birth to a parent born offshore that stayed there continuously.

| Seed | Residents at 9,600, earlier → current | Total births | Offshore direct births | Longest uninterrupted stay from offshore birth, ticks |
| --- | ---: | ---: | ---: | ---: |
| 1321 | 367 → 294 | 632 → 628 | 7 → 10 | 938 → 1,579 |
| 2015 | 144 → 200 | 315 → 501 | 1 → 4 | 137 → 286 |
| 7319 | 168 → 47 | 425 → 271 | 7 → 4 | 586 → 345 |

Timing on this machine for seed 1321, native 8×, ticks 61–240 in earlier/current/current/earlier order averaged 13.99, 13.73, 13.60 and 13.67 ms per tick. The four 95th percentiles ranged from 24.09 to 24.51 ms. This short check does not resolve a speed difference or measure late dense populations.

## Reproduction

Use the [native setup](HEADLESS.md) and fresh paths. Substitute any row's seed, animal, particle, start and ticks to check another meal. The two independent observers should agree on the final digest on the same backend.

```sh
node scripts/audit-currents.mjs --native-gpu --scale 8 --rules 111 --seed 7319 --ticks 9600 > currents.json
node scripts/audit-vision.mjs --native-gpu --scale 8 --rules 111 --seed 7319 --ticks 9600 --split 2400 \
  --expect "$(node -p "require('./currents.json').digest")" > vision.json
node scripts/audit-surfaces.mjs --native-gpu --scale 8 --rules 111 --seed 7319 --ticks 647 --save sight.ngz
node scripts/replay-particle.mjs --native-gpu --resume sight.ngz --id 490 --particle 77928475959807 \
  --start 647 --ticks 59 > catch.json
```
