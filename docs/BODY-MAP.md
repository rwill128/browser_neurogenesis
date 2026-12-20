# Where is the mouth relative to the eye?

Animal #747 saw a particle 10.3 units from eye 7. The nearest mouth was 17.8 units away **on the other side of the food**. A push toward the particle from the eye could carry that mouth farther away.

![Animal 747 on tick 2613. On the body map the blue eye and gold mouth face the same mint target from opposite sides.](images/body-map-747.jpg)

In another 8× world the opposite problem arose. Eye 4 of #209 reported a particle 13 units away while the center of mouth 14 was already within 3.7 units. Neither distance by itself tells us whether the rims will touch.

![Animal 209 with an extended jointed body. At tick 2495 the gold ring on the mouth almost overlaps the food marker.](images/body-map-209.jpg)

In a new world, select a living animal with a controller and open **Organism → Body map**. Forward points up. The panel uses the last observation supplied to that controller, before the movement now visible on screen. A blue line joins the eye to the same target as **Vision**, which chooses the faintest detection when several eyes see objects. The gold line gives the viewer a center-to-center distance from the nearest mouth to loose food. The network gets no chosen mouth, intercept trajectory, steering command or bonus for approach.

## What did the motors actually do?

![At tick 2475 animal 209 fires three motors. The coral arrows show their separate contributions to the net push of 1.84 units per second.](images/recoil.jpg)

In seed 8123 at tick 2,475, #209 fired three motors. The coral arrows show how they pushed the body. The dial shows their combined direction in the same frame, with forward up. Together they added 1.84 units/s of velocity and 0.10°/s of counterclockwise spin. Two ticks later the nearest mouth was a different cell and the net push was down to 1.38 units/s.

* The locations come from the brain's last input. The arrows come from the [actual recoil](../sim-server/public/full-sim/js/classes/propulsion.mjs) after a motor moves water. A blocked or fixed motor supplies no arrow. A jet's arrow points opposite its exhaust. Lengths compare motors within the current tick.
* **Net push now** is the magnitude of the sum of the impulses divided by movable mass. **Spin added** uses the sum of their moments about the movable center of mass divided by rotational inertia. Both are changes in velocity before drag, constraints and collisions. For the animal's resulting travel see **Body motion**. A push can oppose travel.
* The [history](../sim-server/public/observatory/recoilHistory.mjs) starts at the first observed push. Each bar covers one tick, including ticks between display frames. The scale follows the peak over at most 60 ticks. Viewer history stays outside simulation saves. Films with recorded measurements retain it when seeking backward. Older films omit it. The controller receives no additional signal from this overlay.

To test whether a push mattered, [remove it in a replay](STROKES.md). In a later encounter #209 reached its particle one tick later without recoil. That comparison concerns the first sighting at 2,649, a different event from this picture.

Three 41-frame recordings, one per seed, reproduced the original world digests at 2,640. In an 8× native WebGPU benchmark with seed 4093, each run advanced 60 ticks to warm up and timed the next 240 with food history active. Recoil tracking on, off, off, on yielded 77.8, 78.6, 76.9 and 73.9 ticks/s respectively. That is about 2.5% more elapsed time with tracking in this short sample. All four runs covered 1,447,737 cell updates and ended at the same digest. These timings exclude recording and rendering.

[Position memory](POSITION-MEMORY.md) adds the comparison between a fresh motor command and the same choice with one group of sensory history signals muted in rules 114.

## What changed under rules 113

A [five-cell experiment](../node-harness/tests/bodyMapPose.test.mjs) placed the eye at the center of a symmetric body in uniform water. Swapping the mouth and the photosynthetic cell between the two sides left **all 104 earlier inputs identical**. The mouth needed to move in a different direction to intercept the same food. With the new senses only the two lateral cell coordinates distinguish these particular observations.

* Each cell contributes the forward and sideways components of its position relative to the average position of the mesh. The [sampler](../sim-server/public/full-sim/js/classes/bodyMap.mjs) uses the same heading as the motors and a continuous mesh across world joins. For displacement `v` it supplies `v / sqrt(52² + |v|²)`. This keeps long limbs distinguishable without clipping the distance.
* Each eye contributes another pair. The controller can combine the eye's location with its current bearing and range. We project the detected object into the same frame, compress the vector as above and multiply by the eye's actual transmission. A blank eye supplies zero. The existing eye inputs remain available. Hiding or rotating a detection in an experiment changes all representations together.
* The new connections start at zero in founders. They consume no extra random draws during initialization. Learning, mutation, remodeling and transmission can change their effect. Each channel incurs the existing neural cost for the sample and its incoming weights. Pressure, food availability and motor rewards retain their existing rules.
* A connection belongs to a particular tissue site and role. An image also belongs to a particular eye type. Links follow a surviving site through growth and tissue loss. A spent developmental visit retires unused connections so that descendants cannot accidentally recover the wrong map through an inactive site. Tests cover direct descent, pollen, altered layouts and resuming mid-update.
* The [inspector](../sim-server/public/observatory/bodyMapView.mjs) decodes the selected animal's recorded input. Rewiring can temporarily leave no current sample. Earlier saves retain their original wiring and costs. An older recording supplies no reconstructed map.

## Do the new signals affect commands?

We resumed three native WebGPU Archipelagos at tick 2,400. For the next 240 ticks a [second forward pass](../scripts/audit-body-map.mjs) zeroed either the cell coordinates or the new eye projections. Each pass started from the live pre-decision memory and used the actual exploration draw. We kept the largest change in a freshly sampled jet or swimmer vector per decision, in units of full effort. The preview never controlled a muscle or modified the world. Every observed continuation matched the unobserved digest through tick 2,640.

| Omitted input | Decisions | Change above 0.000000001 | Change at least 5% | Largest |
| --- | ---: | ---: | ---: | ---: |
| Cell positions | 49,916 | 26,264 | 498 | 26.58% |
| Extra target coordinates while seeing anything | 31,691 | 15,766 | 0 | 0.39% |

The largest position effect came from jet 7 of #35 at tick 2,593 in seed 6101. Effort stayed near full while the direction shifted about 15°. This demonstrates a dependency of the command on body position. To ask whether a change helped, we must let both bodies move through water and compare outcomes.

## Did they catch food?

The [first-sight study](ONSET.md) enrolled 25 animals out of 35 initial candidates. Two particles already overlapped a mouth at first sight. The units below are catches of the exact observed particle. Each animal has one ordinary continuation and three sets of paired exploration draws with training writes withheld.

| Seed | Animals | Ordinary catches | Frozen later | Hidden | Scrambled | No recoil | Frozen earlier |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 4093 | 3 | 1 | 3/9 | 3 | 3 | 3 | 3 |
| 6101 | 14 | 2 | 6/42 | 6 | 6 | 6 | 6 |
| 8123 | 8 | 2 | 7/24 | 6 | 7 | 5 | 7 |
| **Total** | **25** | **5** | **16/75** | **15** | **16** | **14** | **16** |

With earlier weights there were 15 catches under scrambled directions and 14 with loose food invisible. With accurate bearings, restoring the later weights gained one catch and lost one. Removing the two initial overlaps leaves ten later-weight catches in 69 trials. None of the six exclusive particle eaters caught the enrolled object in any arm. Other particles could still feed them. Different animals can see the same particle and repeated trials share one starting history.

### A tempting result from animal 704

![On tick 2741 in the first frozen trial animal 704 gains 40.74 while the hidden-food and no-recoil branches miss.](images/particle-704.jpg)

In seed 8123, eye and mouth were on separate limbs. The animal started 27.81 units clear of a new particle at tick 2,645. In the first draw with weights frozen at tick 2,644 it caught the particle at 2,741. Hiding loose food or removing motor recoil caused a miss. Scrambling bearings produced a catch at 2,740. The ordinary animal with ongoing training missed. This was the only one of 75 later-weight trials where hiding food flipped the outcome. None changed when we scrambled bearings.

We selected this animal **after** seeing that result. On 12 additional draws from the same starting pose, later weights yielded just one catch, at tick 2,808 in set 9. Scrambled, hidden and no-recoil versions all missed on all 12 draws. With earlier weights there were four catches with correct vision, three with scrambled bearings and two with food hidden. Correct bearings helped in one replay, and the evidence for improved steering through recent learning remains weak. Follow other animals from first sight before generalizing from this encounter.

## Whole worlds

Each Archipelago began with 704 organisms. These comparisons at tick 2,400 include the energy intake of animals that eventually died. Loose food includes remains and excludes seeds. Births include sprouts.

| Seed | Living, 112 → 113 | Births | Gross loose intake | Gross prey intake |
| --- | ---: | ---: | ---: | ---: |
| 4093 | 83 → 79 | 62 → 64 | 29,241 → 26,320 | 2,480 → 2,368 |
| 6101 | 110 → 116 | 79 → 81 | 47,220 → 52,691 | 2,303 → 1,723 |
| 8123 | 101 → 112 | 64 → 70 | 40,151 → 47,976 | 3,251 → 3,870 |

Of the 149 births with enough follow-up under rules 113, 137 survived 600 ticks. The new neural costs and differing trajectories change which animals and particles meet. The totals cannot isolate what any individual learned.

In a separate timing run on seed 4093, the 8× native GPU solver ran with food history enabled and no drawing. Each pass warmed up for 60 ticks and measured the next 240. Rules 113 on the outside passes delivered 76.5 and 75.0 ticks/s. Rules 112 on the inside passes delivered 78.1 and 75.6. The pooled cost rose from 2.15 to 2.19 microseconds per cell per tick. The 95th percentile tick took 22.4–23.0 ms under 112 and 24.0–24.1 ms under 113. These short runs cover a changing population and include water readback. Browser frame rates can differ.

All three earlier rules 112 worlds reproduced their archived tick 2,400 digests. A correction to cleanup of obsolete inherited connections changed the new rules 113 archive bytes during development. Regenerating all three worlds and repeating all 25 comparisons retained every measured outcome and produced byte-identical recordings of #209, #540 and #747.

## Reproduce

Repeat with seeds 4093, 6101 and 8123, using fresh output paths. To see #747, use seed 6101 and record ticks 2,593–2,633. To see #209, use seed 8123 and record ticks 2,475–2,515. Track the animal in the recording and open its inspector.

```sh
node scripts/audit-surfaces.mjs --rules 113 --seed 8123 --scale 8 --native-gpu --ticks 2400 --save 8123.ngz
node scripts/audit-body-map.mjs --native-gpu --resume 8123.ngz --ticks 240
node scripts/audit-onset.mjs --resume 8123.ngz --native-gpu --out first-8123 --film
node scripts/summarize-acquisition.mjs first-8123/*.jsonl > encounters.jsonl
node scripts/summarize-acquisition.mjs --only 704 --html first-8123/704.jsonl > encounter.html
node scripts/audit-onset.mjs --resume 8123.ngz --native-gpu --only 704 --film --out follow-704 --repeats 15
node scripts/summarize-acquisition.mjs --only 704 --html follow-704/704.jsonl > follow.html
```
