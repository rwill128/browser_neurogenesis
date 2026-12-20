# What reached the mouth?

At tick 8,106 in Sheltered Bay 14, eye 3 of #1010 detected a plankton particle. It was 41.73 world units clear of the nearest mouth. Eighty-six ticks later **a different mouth** collected 89.57 energy. [Play the six alternate outcomes](sight-1010.html).

![Organism 1010 and its neighbors at tick 8,192. The inspector records 72 ticks in sight and 26 ticks with fresh effort before contact.](images/meal-1010.jpg)

The yellow marker on the map already points to a different particle. The eye last saw the one it ate ten ticks ago. The **Loose food** panel distinguishes the latest meal from a separate motor comparison and records the original contact even if the animal was too full to eat.

## Four generations, 1,200 ticks later

We followed the [four relatives](SIGHT-AND-STEERING.md) from tick 7,200 through 8,400. All 23 meals came from separate plankton particles. No light, seed or prey receipts appeared during the observation.

| Animal | Particles eaten | Seen before contact | Gross intake | What happened |
| --- | ---: | ---: | ---: | --- |
| #882 | 0 | 0 | 0 | Died at 7,279 |
| #938 | 1 | 0 | 68.33 | Child #1186 at 7,392. Died at 7,910 |
| #1010 | 13 | 7 | 897.69 | Child #1202 at 7,494. Alive at 8,400 |
| #1098 | 9 | 4 | 604.35 | Child #1196 at 7,453. Alive at 8,400 |

In all eleven approaches with earlier sight the particle closed more of the gap than the mouth. The food contributed 259.70 units and the mouths contributed a net 9.97. Five mouths actually moved farther away. The [calculation](../sim-server/public/observatory/foodHistory.mjs) uses the paying mouth and averages both orders of moving the two endpoints from first sight to first payment. Drift, recoil, collisions and deformation can all move a mouth. The calculation cannot establish which caused the interception.

## Could the animal have acted?

We enrolled residents before stepping three 8× Archipelagos with native WebGPU and rules 123. Each had a recurrent controller with outputs, a particle eye, a mobile mouth and a mobile swimmer or jet at tick 7,200. We followed all 238, including deaths and 32 that never ate loose food. Newborns and animals that gained the anatomy later are outside this comparison.

| Seed | Animals | Particles eaten | Saw earlier | Saw on contact tick | First saw later | Never saw through first payment | Earlier sight and fresh command | Earlier sight and fresh effort |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 5417 | 95 | 634 | 274 | 13 | 0 | 347 | 269 | 197 |
| 7243 | 68 | 475 | 309 | 20 | 0 | 146 | 307 | 290 |
| 9533 | 75 | 514 | 305 | 12 | 0 | 197 | 302 | 269 |

Of 1,623 animal–particle pairs, 888 had advance sight and 878 also had a new jet or swimmer choice before contact. In 756 there was a positive command. The animals had opportunities to respond. Whether they used those opportunities to feed is a separate question.

In seed 9533, 15 of those animals qualified on a diet exclusively of loose particles at entry, including #1010 itself. Twelve ate during the follow-up. In 77 of 128 catches they had advance sight, and 71 of those involved a fresh positive command. These animals include relatives and share currents. Treating their catches as independent trials would overstate the evidence.

The [observer](../sim-server/public/observatory/mealWindow.mjs) uses the exact physical object at the eye and in the mouth. Each animal counts it once. Additional withdrawals remain in the original group. Each tick counts at most once even with many eyes or thrust organs. The sight tick is included in the command window. The first contact tick is excluded, although a command on that tick can still affect a bite. Held thrust and other actuators can also move the animal. All statements about first sightings and contacts begin at the start of observation. Saving and reopening a world starts a fresh observation. A recording retains the history in its sampled frames.

Twenty-three of these particles paid later than the first touch. None had a first sighting in the interval after contact and through first payment. One earlier sight in seed 5417 was already in range of a mouth at the eye sample. The physical contact pass follows body motion, so a measured first touch can come later.

## Does the signal help?

We picked #1010’s tick 8,192 catch because it had the largest helpful mouth displacement in this family. The particle closed 37.47 units, mouth 5 closed 9.67. The eye saw it on 72 ticks. At least one jet or swimmer sampled a new command on every one of the 86 ticks before contact. On 26 ticks at least one of those commands had positive effort.

In the original trial, hiding just that one particle from #1010's neural input delayed the catch one tick. Freezing the weights at first sight yielded a catch at 8,191 with the signal and 8,183 without it. Restoring the weights from 7,200 and freezing them produced two misses. The experiment retained the current body and neural memory in all cases.

We repeated the same encounter with **24 additional sets of exploration draws**, shared by all six versions of each trial. Neighboring animals kept their normal draws. Every unaltered control reproduced the complete original world.

| Controller | Caught with sight | Caught with the signal hidden | Caught in both | Mean loose food with sight / hidden |
| --- | ---: | ---: | ---: | ---: |
| Learning continued | 18 | 19 | 16 | 196.7 / 189.1 |
| Frozen at first sight | 19 | 16 | 15 | 186.4 / 180.6 |
| Frozen with earlier weights | 14 | 12 | 9 | 158.8 / 148.6 |

With the particle visible, recent weights beat earlier ones in seven pairs and lost in two. With its signal hidden they also won seven pairs, losing three. That leaves open a change in how this animal moved through the patch regardless of this particular sighting. These are repeated draws of one selected encounter. They cannot establish a general learning advantage.

## Reproduce

Use the [native WebGPU setup](../README.md) and a fresh file for each save. Substitute seeds 5417 and 7243 for the other meal surveys.

```sh
node scripts/audit-surfaces.mjs --rules 123 --scale 8 --native-gpu --seed 9533 --ticks 7200 --save bay.ngz
node scripts/audit-meal-windows.mjs --resume bay.ngz --native-gpu --ticks 1200 > meals.json
node scripts/first-sight.mjs --resume bay.ngz --native-gpu --history 905 --search 1 --ticks 120 --id 1010 --film > catch.json
node scripts/first-sight.mjs --resume bay.ngz --native-gpu --history 905 --search 1 --ticks 120 --id 1010 --draws 25 > repeats.jsonl
node scripts/show-first-sight.mjs --repeats repeats.jsonl < catch.json > encounter.html
```

The [survey](../scripts/audit-meal-windows.mjs) reconciles every observed resident’s loose intake against its lifetime ledger, subtracting seed receipts. Run it with `--expect` and the final digest of a separate untouched continuation to check all world state. The three final digests matched. The inspector also reproduced the tick 8,192 measurements after recording, closing and reopening the sampled scene.

With the same contact hook installed, we compared the previous observer and the new one in four interleaved native WebGPU starts each. At 8× in seed 4093, with recoil history enabled, 240 ticks after 60 warm-up ticks averaged 67.00 and 66.63 ticks/s respectively. All eight final worlds matched. This is a short opening benchmark. It does not measure the separate cost of the callback in the contact solver or long-run crowding.
