# How far should a skipped action reach?

Two animals can change one another's future by making waves, exchanging pollen, moving food or encountering a relative. Previously, skipping a single motor sample could also change a distant animal's next action merely by moving the shared random cursor.

## A physical intervention

Start a 4× CPU Tidal Basin with seed 1321. At tick eight, delay the first ready fang on #686 by one tick. Compare to a fresh control of the same rules and seed. The regression test follows #592's dye emitter, more than 2,000 units away. It compares the sensor vector, chosen output channel, mean, standard deviation and action in both copies. It repeats the comparison with a distant food brush.

```sh
node --test node-harness/tests/motorNoise.test.mjs node-harness/tests/motorLocality.test.mjs
```

A separate population scan compared the first decisions of animals more than 600 units away. Among pairs with equal initial physical state, observations, hidden states, outputs and active channel keys, these were the counts for the delayed fang.

|Rules|Matched animals|Changed actions in those animals|Changed physical endpoints|
|---|---:|---:|---:|
|34|537|2,874 of 2,972|516|
|35|571|0 of 3,192|0|

Under rules 34, 521 of the 537 had at least one changed action. Giving the random stream back the one omitted Gaussian draw restored all 571 remote animals' commands and endpoints. Under rules 35 the remaining motor on #686 also kept its draw, and no intervention on the random stream was needed. Starting the two rule sets from the same seed gives different histories. The comparisons above are between matched copies within each rule set.

## Motor exploration from rules 35

Each Gaussian action still has the controller's own learned mean and scale. Its noise comes from [Philox4x32-10](https://www.thesalmons.org/john/random123/releases/latest/docs/), a counter-based generator. The counter contains both halves of the organism's ID and absolute age at the decision. The key contains the world seed and a hash of the physical channel name. The reproductive cooldown clock can reset without repeating the noise sequence. A named muscle follows its two material endpoints through a layout reorder. Hash collisions within a layout are resolved in name order. The cache is temporary and rebuilding it requires no draws or stored cursor.

The integer implementation is checked against the [Random123 reference vectors](https://github.com/DEShawResearch/random123/blob/main/tests/kat_vectors) and independent integer products for 2,000 counters. In a standalone Node 24 timing of 262,144 samples per block the median cost was about 77 ns per new normal versus 36 ns using a shared Box–Muller pair. These are sampler costs, separate from brain inference and physical integration.

### Scope

A channel keeps the same noise at the same age on the same identified animal. A different sequence of births may change future IDs. The same action can have very different effects when an encounter, current or contact changes. Rules 35 still use shared draws for other events. For instance, after brushing food into one region, 487 matched remote animals kept all 2,732 motor samples, while the changed pollen release sequence altered 13 other animals' energy inputs. Random particle motion also shifted on the following tick. Older archives keep their original shared draws and any pending second normal.

## Local particle motion from rules 36

Before this change a particle could affect a distant animal simply by disappearing. The update visited each particle in reverse order and drew random motion and decay from a single stream. One extra particle moved every subsequent draw. Placing food by hand could also shift which animals released pollen and paid the energy cost.

Each parcel now keeps a 53-bit key derived from its two launch draws and its own update count. A Philox block supplies the two small velocity changes and a decay sample. Detritus keeps its own key even when it takes on a dead cell's velocity. Advection, collisions, decay rates, capture and nutritional value work as before. The feed brush draws from a separate stream keyed by seed, tick and the saved intervention number. Neither particle motion nor the brush advances the main stream. The same two fields also let a parcel resume midway through its life.

In the same seeded 4× CPU basin, brushing 15 particles near #521 at tick eight left all 7,430 previously present parcels on their unedited paths for that step. Of the animals making decisions more than 600 units away, all 500 on the first tick and 429 on the second kept their original inputs, actions and physical endpoints. Three of six nearby animals making fresh decisions on the second tick had changed inputs. One nearby grain had already moved slightly in the changed water. The regression test checks who released pollen throughout the basin and compares positions only for distant grains.

Run `node --test node-harness/tests/particleLocality.test.mjs` for these checks, particle reordering and a second intervention after saving. The scope is deliberately small. Pollen release, development, mutation and other biological events can still share random draws. Longer comparisons must also allow physical consequences to spread.
