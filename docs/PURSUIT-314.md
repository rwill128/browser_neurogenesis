# Does seeing a grain help an animal catch it?

The [chemical comparison](TRACE-PURSUIT.md) repeats these same 63 sightings while varying what the animals can smell.

**Six of 63 animals ate the loose particle selected at first sight. All six caught it on the same tick when we hid that particular particle from their eyes. The other 57 missed it both ways.** The animals could still smell the water, see other objects, learn and move.

This was a test of one image at a time in three 8× Archipelagos under rules 132. It leaves open whether vision helps in other encounters, or whether these animals use other cues to find food. A mouth can move closer because the current carries it. A grain can also drift straight into it.

## Count the misses first

At tick 3,000 we saved the weights of every living, stable animal with a recurrent controller and outputs, a particle eye, a mobile mouth and a mobile jet or swimmer. There was no diet, chemical sensitivity or eventual meal requirement. We observed the next 240 ticks to exclude particles already seen or touched by that animal. We cannot see contacts before tick 3,000.

| Seed | Candidates | Same trained controller and wiring at 3,240 | Enrolled | Ate that grain | Ate it with image hidden |
| --- | ---: | ---: | ---: | ---: | ---: |
| 3911 | 24 | 23 | 11 | 1 | 1 |
| 6727 | 38 | 31 | 14 | 3 | 3 |
| 8219 | 53 | 46 | 38 | 2 | 2 |
| Total | 115 | 100 | 63 | 6 | 6 |

Between ticks 3,241 and 3,481 we enrolled each animal at its first qualifying new sight. Its controller still had to match the earlier one, with at least one training update, room for at least 10 energy and a positive gap between that grain and every mouth. Each object got one chance per animal. The first qualifying eye in cell order broke ties. We chose before the motor samples, kept animals without a fresh thrust that tick and followed each for 120 ticks including the sight tick. The 63 sightings comprised 60 plankton particles and three pieces of detritus. Only five eye positions were at offshore depth of at least 0.82.

In the ordinary worlds, 46 misses reached the end with the original mouth and particle still present. Another animal finished eight grains before contact, two expired and one observer died. All six contacts transferred energy immediately. Each animal had issued a fresh nonzero thrust on at least one earlier tick. A thrust command alone cannot establish what caused a catch.

## Who closed the gap?

Track the **same mouth nearest at first sight** by edge distance. Stop at first physical touch, including unpaid touch, or the last joint observation before either endpoint disappears, or the end of follow-up. Use the two center positions at each end of the interval. Move one endpoint at a time and average its contribution across the two possible orders, using the shortest distances across map seams. Positive numbers close the gap. This [geometric calculation](../sim-server/public/observatory/foodHistory.mjs) includes currents, collisions and deformation. It does not isolate motor force.

| Seed and animal | Sight → first payment | Mouth contribution | Particle contribution | Energy from that particle |
| --- | --- | ---: | ---: | ---: |
| 3911 #454 | 3,290 → 3,306 | −0.41 | 9.48 | 75.86 |
| 6727 #779 | 3,242 → 3,248 | 0.02 | 4.91 | 14.57 |
| 6727 #733 | 3,273 → 3,285 | 5.04 | 7.02 | 12.57 |
| 6727 #349 | 3,359 → 3,380 | 12.53 | 8.62 | 28.33 |
| 8219 #806 | 3,247 → 3,278 | −0.01 | 13.33 | 32.57 |
| 8219 #780 | 3,363 → 3,370 | 0.08 | 1.62 | 52.06 |

For #806 the nearest mouth was cell 2, but cell 4 got the meal. The table keeps cell 2 for the motion comparison. Among the 57 misses the opening mouth contributed positively in 31, while particle movement widened the gap in 50. These endpoints span different durations. In 3911, #491's mouth closed 23.99 units while the grain added 61.85 units of separation.

## Change one animal's view

Each intervention restores the complete world at tick 3,240. The first sight must match the original pose and particle record exactly. From then on, whenever any eye of the selected animal reports that same physical object, the controller receives an empty reading there. No replacement target appears in that eye. Other eyes, physical contact, water, food traces and learning continue normally. The observer uses object identity outside the controller. The runs verify exploration draws keyed by animal, age and actuator and check the same opening draws. Subsequent actions and opportunities can diverge.

All 63 original mouths remained available for one common motion check. Project the first 30 ticks of mouth displacement onto the direction from that mouth to the grain **at first sight**, even if the grain has since disappeared. The image changed that projection by at least 0.1 world units for 14 animals, nine farther along this axis and five less far. Five meals had already happened by this endpoint. The projection does not measure interception or explain events that preceded it.

The selected grains paid 215.97 energy with sight and 215.99 hidden. All loose food paid 2,701.26 versus 2,528.78. The median paired difference in total loose food was zero. Four animals accounted for 167.92 of the 172.48 net difference. For #349 the named grain supplied about 28.3 either way, while other loose food supplied 69.23 with sight and zero hidden. The hidden total combines separate forks. Animals from the same world share ecological histories, so these observations are statistically dependent.

## Did later learning matter?

Before examining outcomes we chose the first six enrollments per world in sight-tick then ID order for [six continuations](../scripts/first-sight.mjs). We compared continuing learning, frozen weights at the sighting, and frozen weights from tick 3,000, each with and without that grain's image. All 18 comparisons yielded the same two catches, #454 and #779, at the same ticks in all six conditions.

The frozen treatments start after settling the previous action and before the first new forward pass. They retain live memory, body, previous commands and sensory history. Training still runs, with subsequent coefficient changes withheld on this controller. Growth can remap it. The test does not freeze a replacement brain. Earlier weights operate on the later memory, so this experiment cannot recreate the animal's youth.

### Two selected follow-ups

After seeing the results we chose the contrasting arrivals of #349 and #454. We repeated all six conditions using the original motor key and four alternative keys, changed only for that animal from first sight. These are sensitivity checks on the same encounters.

**#454 caught its grain at tick 3,306 in all 30 runs.** The particle accounted for the full approach in ordinary play. The small variations in energy received across motor keys did not affect the timing.

For #349, 36 recurrent updates separated the two policies and 3,645 coefficients differed. With the original motor draws, the later frozen weights caught the grain even without its image. Earlier weights missed it either way. The closest recorded edge gap with the earlier weights and sight was 0.85 units. The earlier weights still brought in 74.96 energy from other loose food, compared with **38.68 total** under later frozen weights. Making this catch did not imply higher overall intake.

| #349 motor key | Learning on | Image hidden | Later frozen | Later hidden | Earlier frozen | Earlier hidden |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 6727 | 3380 | 3380 | 3381 | 3380 | Miss | Miss |
| 2654442496 | 3379 | 3379 | 3379 | 3379 | 3372 | 3372 |
| 1013910969 | 3373 | 3373 | 3373 | 3373 | 3373 | 3373 |
| 3668346738 | 3381 | 3380 | 3382 | 3380 | Miss | Miss |
| 2027815211 | Miss | 3382 | Miss | Miss | Miss | Miss |

Numbers are first payment ticks. With the fifth key and learning on, hiding the image actually turned a miss into a catch. The evidence supports a role for the learned coefficients in specific trajectories. It does not establish learned visual pursuit.

## Reproduce

Use the [native headless setup](HEADLESS.md) and an empty output directory. The example generates the seed 6727 save. Repeat for each seed with its corresponding uninstrumented tick-3,600 digest below. The [audit](../scripts/audit-pursuit.mjs) also checks the ordinary observation against its own reference continuation. Each hidden run changes just one subject. Omitting `--hide` runs only the ordinary survey.

```sh
seed=6727
end=07fea3f2e17e4a5c3c958969593a789af4e4f194e804ac931b1de246d23c7db6
node scripts/audit-surfaces.mjs --native-gpu --rules 132 --scale 8 --seed "$seed" --ticks 3000 --save "$seed.ngz"
node scripts/audit-pursuit.mjs --native-gpu --resume "$seed.ngz" --hide --expect "$end" > "$seed.pursuit.json"
node scripts/first-sight.mjs --native-gpu --resume "$seed.ngz" --history 240 --search 241 --ticks 120 --limit 6 --film --expect "$end" > "$seed.trials.jsonl"
node scripts/first-sight.mjs --native-gpu --resume "$seed.ngz" --history 240 --search 241 --ticks 120 --id 349 --draws 5 --expect "$end"
node --test node-harness/tests/auditPursuit.test.mjs
```

For the final command that runs a world, use ID 454 with seed 3911 and skip the selected follow-up for 8219. Native floating-point results can differ across hardware. Compare with an independent untreated run on the same solver if a reference differs.

| Seed | Untreated final world digest |
| --- | --- |
| 3911 | `756e6d47653b19032ce1fd9c97f820d57ac907f79de565cb7926ad3f547297e6` |
| 6727 | `07fea3f2e17e4a5c3c958969593a789af4e4f194e804ac931b1de246d23c7db6` |
| 8219 | `eaf15edf02e7fccd79129a65e76c3494c55fbeb90e3ea488eee87e1eec7f8ac8` |
