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

## Pollen release from rules 48

An eligible animal has one opportunity to release a grain each tick. Its release draw, emitting cell, angle, speed, compatibility threshold and segregation of the learned policy now come from two Philox blocks addressed by world seed, donor ID and simulation step. The upper bits of the step word separate these blocks from one another and from motor noise. The second block is needed only on a successful release. No new fields are needed on a living body or in the archive. Existing worlds through rules 47 retain their original draw order.

The release probability is still `1 − exp(−1.8 × allocation × dt)`. The energy bill, eligibility, compatibility test, current, eye responses and inheritance rules are unchanged. A candidate losing its opportunity no longer moves the random sequence for all later donors. An animal that keeps its energy may move differently and its neighbors can still see it.

In the 4× Tidal Basin, seed 7319, changing only #176's pollen allocation to zero for the first tick of rules 47 moved the cost of release from #176 and #230 to #238 and #257. Both copies released seven grains and ended the tick at the same random cursor. Nevertheless, #238, 1,138 units from #176, suddenly spent 6.53 energy. Its only changed neural input was its energy ratio. Its swimmer command and discharge changed immediately.

Under rules 48 the starting organisms are the same but the first donors differ. For seed 7319, separately withhold a release by #171, #451 and #519. For seed 1321 repeat with #444 and #537. In each of these five paired CPU trials exactly one grain disappeared. All other release debits and grains matched, including neural imprints. Two trials changed a nearby animal's eye readings in the first tick. By tick two, three or four animals including the donor had different observations, all within 93 units in these trials. That distance is an observation, never an imposed boundary.

Run `node --test node-harness/tests/pollenLocality.test.mjs` for both versions of the seed 7319 example and resuming with pollen already afloat. Compare copies within a rule version. A different history of births may change future IDs, and events including fertilization and development can still draw from shared sequences.

## Comparing copies of one save

Two independent copies used to diverge even before an intervention if their steps alternated in one JavaScript process. Some body methods read whichever fluid, population and mutation counters had been installed most recently. The fractional budget for future particle emissions also belonged to the process. In a CPU 4× basin with seed 7319 and rules 48, alternating two unedited copies for eight steps changed the energy of 671 of 704 bodies in the first copy and 36 in the second, compared with a solo run.

Each basin now retains its own particle budget. The water solver has its own dimensions and constants even while the adapter starts asynchronously. Before stepping or applying a brush, the basin binds the legacy body methods to its own settings, population, water and mutation counters. Both copies of the eight-step example now match the full solo checkpoint. Existing saves already contain the budget. No rule or file format change is needed.

Use the basin's `step()` and `brush()` methods for paired trials. Calling internal body methods directly bypasses the switch. Finish each world's step, including GPU readback, before using that same world again. Keep a world still during its save. The test in `node-harness/tests/basinIsolation.test.mjs` compares different sizes, habitats and rules through births, and two restorations of one save while the other world is active. The native flow tests also compare two overlapping WebGPU runs against independent runs.

## Development, reproduction and recycling from rules 49

An animal can spend more energy and make a different growth attempt after a failed mating. It can also shed a cell, initialize a new neuron or make a different number of offspring. None of these events should reroll a distant embryo. Branching and mutation still use the same laws and retain their order within each event.

A Philox sequence now belongs to one body update, one direct reproduction attempt including all siblings, one fertilization or one body's recycling. The world seed, organism ID, tick and event type select the sequence. The unused half of a Gaussian pair stays within the event. Four small buffers serve the whole world. The part that remains shared in a normal basin after startup is the supply of background food.

For fertilization, the address uses the **donor and original release tick**. A donor can release once per tick, and a single grain can attempt fertilization only once. Several grains from one donor can reach the same recipient together. A failed conception can leave the recipient available to the next grain. The saved age of the grain and the fixed step recover the release tick even across a restart. Recombination, tissue and controller construction, mutation, inherited dispersal traits and the launch of the seed all draw from this same sequence.

### Two simultaneous encounters

In a 4× CPU Tidal Basin, stop one tick before the two encounters. Raise the specified grain's recognition threshold to `1 - Number.EPSILON` in one copy, leaving it in the water. Advance both copies once.

|Rules, world seed|Tick|Blocked grain and recipient|Other pair|Separation|Effect on the other seed|
|---|---:|---|---|---:|---|
|48, 7|96|#370 released at 18 → #194|#680 → #621|1,270|Different embryo bytes, velocity and earliest germination age (3.520 s → 3.430 s)|
|49, 7319|203|#327 released at 148 → #263|#459 → #209|1,781|Identical embryo bytes, launch and timing (3.932 s)|

These are within-world interventions. Each row has its own history. In the second trial the blocked recipient keeps more energy. The other grain was released at tick 176 and crossed a save boundary. The automated test compares the serialized embryo, including neural parameters, and all launch fields.

Run `node --test node-harness/tests/organismDraws.test.mjs node-harness/tests/fertilizationLocality.test.mjs`. The first test file also checks that turning off external food during 450 ticks leaves the world random cursor and Gaussian spare untouched through deaths, direct births, pollination and germination.

This isolates draws for existing identities. A changed birth sequence can assign different IDs to future organisms. The physics also remain connected through water, light, food, physical encounters and migrating organisms. No region has a population target or an imposed boundary.

### Overlapping loads

A reader now saves the active bindings just before it installs its own solver, after header validation and any wait for a GPU adapter. A rejected archive or temporary recording capture restores only the state it displaced, and only while it still owns those bindings. Disposing a suspended basin drops its population, water and mutation counters from outstanding readers. A chain of rejected reads can unwind past other discarded readers to the previous live basin.

Run `node --test node-harness/tests/basinRollback.test.mjs` for malformed headers, overlapping failures, recording cancellation and disposal. These comparisons cover Observatory basins using their normal controls. The separate legacy RealWorld harness changes other global configuration fields. Run that harness in a separate process from an Observatory experiment.
