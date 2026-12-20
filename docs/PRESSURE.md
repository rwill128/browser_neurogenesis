# Can an animal adjust to deep water?

In rules 106, yes. Can its descendants live there for generations? So far we have seen crossings and occasional births. In three 8× worlds we have yet to see a parent born offshore stay there and have a child there.

Choose **Ecosystem → Find an organism → In deep water** to follow an animal whose center is in the deepest 18% of the displayed depth scale. Select **Organism → Cell membranes** to see the inherited optimum, the animal’s current setting and the mean depth beneath its living cells. The three marks can move apart. The finder uses the 8-bit display map. The simulation and offline audit use the original floating-point field. Near a boundary, a long arm and the animal's center can be in different water.

The [rules 107 follow-up](PROVISIONS.md) tests whether stored food can support direct births in nutrient-poor water. The comparisons below preserve the original rules.

[The later sibling study](UPKEEP.md) holds the water fixed and changes how much one animal pays for the mismatch. It also tests the cost of low dissolved nutrients separately.

## A crossing with a surprise

![Two continuations of the same animal just after the birth on the right](images/acclimation.jpg)

In the Archipelago at seed 1321, #772 had an inherited optimum of 30.4%. By tick 5,040 it had adjusted to 23.7%. We chose this animal because its change in tuning was large among crossings visible in the recording. We saved the whole world before the descent and replayed it twice. In one branch only #772's **current setting** stayed fixed at 23.7%. Its genes, upkeep, pressure exposure, motor control and ability to learn were unchanged at the fork. Every other animal continued to experience the consequences of the experiment.

| Observation | Ordinary | Setting held |
| --- | ---: | ---: |
| Starting reserve | 1,100 | 1,100 |
| Mean depth at 5,400 | 79% | 55% |
| Conductance at 5,520, both near maximum depth | 65% | 54% |
| Reserve at 5,520 | 739.70 | 425.00 |
| Children during replay | 0 | 1 |
| Tick when energy ran out | 5,830 | 5,664 |

The ordinary animal lived 166 ticks longer. The other one took a different path and spent 429 energy on child #858 at tick 5,394. That child was gone by tick 6,000. The reserve difference includes a birth, different conditions and the animal’s response to them. It cannot measure the isolated energy savings of acclimation. Neither branch made a meal of particles or prey during the crossing. This case says little about the fitness of acclimation across lineages.

## What the membrane does

* **Pressure.** The animal follows the sea floor in two dimensions. Each cell reads local depth as a pressure proxy. Narrow pores conduct best at the animal’s current optimum. A mismatch reduces exchange and increases maintenance. A broader response makes changing depths easier to tolerate and adds up to 16% to base cell upkeep.
* **Acclimation.** Mean depth across the living tissue gradually shifts the current optimum. At full plasticity it can move 65% of the way from the inherited optimum toward sustained exposure, closing about 63% of the remaining gap in 360 ticks. Plasticity adds up to 12% to base cell upkeep. Returning to shallow water can leave the animal temporarily ill-suited to it.
* **Nutrient affinity.** Independently of pressure, an animal can allocate more of its uptake to saturating carriers. The high-affinity end performs better at low concentrations and worse on rich banks. This affects maintenance and the yield from actual loose food. A mouth uses pressure at its own position and nutrients at the particle. Shared food fractions, the detritus ceiling, shell and dye effects still apply.
* **Inheritance.** Four alleles segregate and mutate through ordinary births and pollen. Each embryo starts at its own optimum. Acclimation begins in living tissue after birth. Dormant embryos pay no maintenance. Restoring a save preserves the adult’s current adjustment. Earlier saves keep their original rules.

In the [exchange model](../sim-server/public/full-sim/js/classes/membrane.mjs), width is 0.32 + 0.75 × breadth². Conductance is 0.35 + 0.65 / (1 + offset²), where offset is the depth mismatch divided by width. Affinity interpolates between N and 1.12N / (0.33 + N), using the historical nutrient floor. Conductance multiplies that rate. Displayed conductance measures pressure fit alone. These curves are experimental design choices. They have no calibration to a particular ocean or animal.

[Controlled tests](../node-harness/tests/membrane.test.mjs) reverse the cost ranking of two narrow specialists by exchanging depths of 0.125 and 0.875 at fixed nutrients. With pressure held fixed, a bare mouth with maximum affinity gets 29.93 energy from a whole particle at N = 0.25 compared with 15.50 at zero affinity. The curves cross at 0.79. Neither trait moves the minimum ambient nutrient requirement of 0.58 for direct reproduction. No new food or sunlight is emitted by the membrane.

## Population evidence

Before introducing these traits, we matched all 2,112 starting centers, reserves and body sizes from the three rules 105 runs to their initial fields. Of the 1,821 starting offshore, 54 survived through tick 600. The figures on slopes and shelves were 100 of 141 and 141 of 150. Offshore covered 85.65% of the pooled area. Light, food supply and nutrient levels covary with depth, so these locations alone cannot explain individual deaths.

The table follows every update in six native WebGPU worlds through tick 9,600. Each started at 704 animals. Offshore means center depth at least 0.82. The last column counts births offshore to a parent observed from its own birth offshore without any intervening departure. Departures include movements of the seabed under the animal.

| Rules | Seed | Living at end | Total births | Living offshore | Born offshore | Continuous offshore births |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 105 | 1321 | 445 | 809 | 11 | 8 | 0 |
| 106 | 1321 | 304 | 531 | 6 | 2 | 0 |
| 105 | 2015 | 201 | 422 | 3 | 2 | 0 |
| 106 | 2015 | 216 | 428 | 0 | 0 | 0 |
| 105 | 7319 | 211 | 488 | 9 | 5 | 0 |
| 106 | 7319 | 81 | 308 | 5 | 3 | 0 |

All offshore births were direct. Under rules 106 the continuous count was 788 on shelves and 15 on slopes. The total population at the end was smaller in two of three comparisons. The changed costs affect the whole food web. We need more runs before inferring a lasting trend. The next question is whether a body can carry enough **finite material** from a real meal to provision a child away from rich water. Track the source, what remains for the next mouth and whether that child can itself reproduce. Keep the open gaps.

## Reproduce

Use [native WebGPU](HEADLESS.md) and one process per world. Substitute rules 105 or 106 and the desired seed in the first command. The reference and instrumented continuation of the crossing both ended at SHA-256 `6b45add4a2d66a051821a445862b3167274a8d637b578d484ee8681227592f3d` at tick 6,000. The ordinary full run and independently observed depth run both ended at `6d6622487a9d082c0823aa0b3acd7d7f05cec894d9c13c380e3cf73e4762102e` at tick 9,600.

```sh
node scripts/audit-depth.mjs --rules 106 --seed 1321 --scale 8 --ticks 9600 --native-gpu
node scripts/audit-surfaces.mjs --rules 106 --seed 1321 --scale 8 --ticks 5040 --save before.ngz --native-gpu
node scripts/replay-pressure.mjs --resume before.ngz --id 772 --ticks 960 --every 8 --native-gpu
node scripts/audit-surfaces.mjs --resume before.ngz --native-gpu --ticks 960 --record crossing.ngv --record-every 8
```

Four fresh 8× native runs of seed 1321 in order 105, 106, 106, 105 measured ticks 61–240 after 60 warmup ticks. Median times including GPU completion were 12.65, 12.47, 12.46 and 12.55 ms per tick. Rules 106 had 1.17 million cell updates in that window versus 1.27 million for 105. Total time per cell update was about 2.06 versus 1.97 microseconds. That ratio includes water, collisions, births and every other cost. The populations diverge, so neither reading isolates membrane overhead.
