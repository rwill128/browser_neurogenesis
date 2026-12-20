# What reaches deep water?

At tick 7,221 in an 8× Archipelago, a grain of plankton met mouth 10 on #1348 in the deepest water on the map. It carried 60.19 energy. The animal absorbed 45.65. Loading just that grain from the water at the mouth instead gave it 7.44 energy, of which the same mouth absorbed 7.14.

![Tracks of the three plankton grains and one scrap eaten by animal 1348. The longest track was 489 world units.](images/four-paths.jpg)

We started both continuations at the animal's birth on tick 7,161. The whole worlds matched through tick 7,220. Both mouths finished the same grain at the same position on the same tick. After that, the animals had different encounters.

| First grain | Gross first intake | Loose meals | Total from meals | Total from light | Age at death |
| --- | ---: | ---: | ---: | ---: | ---: |
| As formed | 45.65 | 4 | 188.05 | 46.36 | 392 |
| Loaded at capture | 7.14 | 3 | 93.47 | 43.82 | 360 |

Neither left an observed descendant by tick 7,555. This example was chosen after seeing the four meals. It shows a particular consequence of changing one grain. The 32 extra ticks include effects of subsequent meals. The paths alone cannot tell us whether the animal steered toward food.

[What did it cost to stay alive?](UPKEEP.md) follows #1348 and fifteen other offshore births with shallower siblings. It separates the costs of depth mismatch and low dissolved nutrients.

## Reading the map

In **Light & food**, switch between **Particles** and **Energy**. The white square in this frame holds 15 particles with 677.8 energy left between them. Each partly eaten particle still counts once. Gold dots show plankton and coral dots show remains. The background smooths neighboring samples. The numbers refer to the outlined 100 × 100 square, including across a world seam.

![The map and organism inspector at the first catch. The square straddles the edge of a bank.](images/food-stock.jpg)

From rules 117, [incoming plankton](../sim-server/public/full-sim/js/classes/plankton.mjs) carries 62 times the local nutrient concentration, bounded between 6.2 and 124 units. The feed brush uses the same rule. Incoming plankton remains an external input, with no matching withdrawal from the dissolved field. Fragments of tissue and ruptured seeds retain their own finite energy.

The [mouth](../sim-server/public/full-sim/js/classes/SoftBody.js) encounters food at its own depth. Membrane conductance, affinity, coating and dye influence extraction. A partial bite shrinks both area and energy by the same fraction. A mouth can extract at most the energy in the material it takes. Unabsorbed energy in that portion is lost. The map shows the stock before digestion. Dissolved nutrients still affect maintenance and reproduction.

Older saves continue with their original feeding rule. Recordings without a stock measurement show counts only. New display frames use an additional four bytes per loose particle. The running simulation and saved worlds retain full precision.

## Why change the food?

In the [rules 116 feeding experiment](MEAL-FEEDBACK.md#how-common-was-the-effect), #733 collected the same three grains with and without feedback from earlier meals. The last grain was eaten one tick later in the muted trial, just across a nutrient grid boundary. It paid 21.64 instead of 28.63. Interpolating the nutrient reading at the two observed poses reduced the gap from 6.99 to 0.62. Across 12 additional paired motor draws the ordinary animal earned more six times and less six times. This gave us little reason to credit food seeking. It exposed a problem with valuing a drifting meal according to the water it happened to occupy when eaten.

## Did offshore residents establish families?

We ran the full 8× Archipelago under each rule from the same three seeds and measured ticks 2,401 through 9,600. Here offshore means depth at least 0.82. The table counts one tick per animal whose center started that step offshore. Intake excludes seeds and direct predation. Birth location uses the newborn's center. Trajectories diverge between rules.

| Seed | Body ticks 116 → 117 | Loose food energy 116 → 117 | Offshore births 116 → 117 |
| --- | ---: | ---: | ---: |
| 4093 | 43,848 → 53,109 | 1,835 → 7,362 | 8 → 7 |
| 6101 | 61,590 → 68,938 | 2,956 → 12,058 | 18 → 15 |
| 8123 | 45,636 → 75,560 | 2,568 → 28,952 | 3 → 9 |

Pooled intake per offshore body tick rose from 0.049 to 0.245. Of 28 new offshore births with 600 ticks of follow-up, three stayed alive and offshore that long. **In both sets of worlds, zero parents observed from an offshore birth stayed offshore through a direct birth there.** Energy arrival and establishment are separate outcomes. Near the edge of a bank a body can have its center in one depth band and several feeding cells in another.

A second audit located each meal by **mouth**. Of 48,045.85 energy in 1,111 offshore payments on 924 distinct parcels, 47,672.81 (99.22%) came from food first observed in shallower water. First observation can follow earlier drift, especially for parcels already present at tick 2,400. Opening stock plus new arrivals totaled 8,748,438.87 across both foods and all depths. Gross intake accounted for 12.25%, losses during consumption 3.90%, expired food 75.51% and final inventory 8.34%. This counts recycled matter each time it enters the water.

An independent replay of each world reproduced the final digest and all residence counts. On seed 4093, eight alternating native GPU runs with both action and food history enabled gave 74.72 then 73.08 ticks/s for rules 116 and 117 respectively, or 2.218 and 2.268 microseconds per living cell per step. Each run used 60 warm-up ticks and 240 timed steps. This measures early simulation cost on one machine. Rendering and long-run population differences are outside that measurement.

## Repeat the observations

Use the [native GPU setup](HEADLESS.md). Change the seed for each world. To compare rules 116, make its own earlier save and use the same residence interval.

```sh
node scripts/audit-surfaces.mjs --rules 117 --scale 8 --seed 6101 --native-gpu --ticks 2400 --save start.ngz
node scripts/audit-currents.mjs --resume start.ngz --native-gpu --ticks 7200
node scripts/audit-depth.mjs --resume start.ngz --native-gpu --ticks 7200
node scripts/audit-surfaces.mjs --resume start.ngz --native-gpu --ticks 4761 --save birth.ngz
node scripts/replay-food-stock.mjs --resume birth.ngz --id 1348 --key 1645864096700918 --cell 10 --at 7221 --until 7555 --native-gpu --expect 7e97ca9c82a440ce4b68d5437591c5adea2f525503dbecab677103058f6e36a6
```

The [single-grain replay](../scripts/replay-food-stock.mjs) requires an intact grain and a live animal at the initial save. It checks the entire state before intervention and rejects a different recipient, changed contact or incomplete meal. The expected final digest refers to the original run on the measured GPU.
