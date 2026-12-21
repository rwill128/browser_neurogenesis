# Does lifetime learning earn its cost?

From rules 149, each eye can also express a [chemical receptor](DYE-CHEMISTRY.md) with its own inherited sensitivity, drive and steering.

Choose **Start a world → Behavior → Genetic rhythms**. The Observatory now starts with [Adaptive rhythms](ADAPTIVE-RHYTHMS.md). Choose **Neural network** to reproduce the original comparison below. A world keeps its controller for life, including after a checkpoint or recovery. Existing saves continue to use their original neural rules. To compare, start the same habitat, seed, size and water backend twice. Use the same tick count even if one finishes much earlier.

For an example, try a 4× Archipelago with seed 1321. Pause near the start and follow #110. Select a jet or swimmer in **Organism → Inherited rhythm**. Mint shows the animal's reference drive. Gold shows the offset for that organ. The percentages are actual motor effort. A cue can change the drive and a cooldown can hold the previous command. The arrow and **Water impulses** show the physical result. **Two futures** can block propulsion or a mouth on a disposable copy.

## What can evolve

Each body has one repeating signal and eleven inherited values, plus separate genes for each eye. There are no predefined behaviors or goals.

- Pace sets a period of 16–256 ticks. Phase, baseline drive, pulse amplitude and the lag between organs shape the rhythm. The clock runs on lifetime age, including after reproduction.
- Each organ gets a stable position in the cycle from its inherited address. Losing a neighbor leaves that position unchanged. A muscle uses both endpoints. Mutating one shared timing gene can change the coordination of a whole body.
- Bearing and sweep move each stroke with the body. In new worlds [each eye](EYE-RESPONSES.md) can raise or reduce drive and deflect the command independently. The eye supplies direction, proximity and transmission. Saved worlds with rules 147 still use the strongest sighting. A jet points its exhaust, while a swimmer points its stroke.
- Contact changes local drive at the touched organ and connected muscles. Grips keep their latch between threshold crossings. Emitters inherit hue. Food collection and bites still require physical contact.

In Archipelago, each locus has an 8% chance to vary at conception under the default mutation setting. A direct child at zero mutation copies the program exactly. At fertilization, each locus can come from either parent even at zero mutation. Pollen retains the donor's values after its death. A seed freezes the result through dormancy.

The engine builds the same starting bodies, then releases the neural controller arrays in genetic worlds. There is no neural inference, exploration, weight training or transfer of learned weights. Neural cells still exist, age and incur base maintenance. They no longer pay active processing costs. Animals without a working neural core can still move. This compares two different ways of controlling a body. It changes both behavior and energy expenditure.

## Simulation speed

Hardware WebGPU in Chrome on Apple Metal, Archipelago seed 1321, rules 147. Each pair started with matching body plans, positions, reserves, surface and dispersal genes. After 120 warm-up ticks, each ran 480 full ticks, alternating the order of six-tick blocks. Times include water, worker communication and readback. They exclude initialization, rendering, observation and saving. Parallel runs used one water worker and two food workers.

| Map | Water and food | Neural ticks/s | Genetic ticks/s | Genetic speedup | Cell updates/s, neural → genetic |
| --- | --- | ---: | ---: | ---: | ---: |
| 8× | Standard | 49.4 | 66.8 | 1.35× | 214k → 363k |
| 8× | Parallel | 58.8 | 88.3 | 1.50× | 254k → 479k |
| 12× | Parallel | 21.7 | 28.9 | 1.33× | 211k → 355k |

[Timing data](data/controller-timing.csv) include the sum of living cells at the beginning of each measured tick. By tick 600 in the 8× pair, 327 animals remained in the genetic world and 193 in the neural one. Even a short test measures different amounts of work. Each configuration ran once. Performance in an older, denser world may differ.

## Testing the benefit of learning

The third, **frozen** arm is a measurement control in the benchmark only. Starting from tick zero, every neural animal and newborn still senses, advances its recurrent state, samples actions, computes rewards and trains. The experiment restores the pre-training coefficients before the next action or inheritance. That leaves an inherited neural policy with working memory. Its extra copying makes it unsuitable for speed comparisons.

[Results for each seed](data/controller-trials.csv) cover 12 matched triplets in 4× Archipelago, each starting with 176 animals and running through tick 2,400. The matched world is the unit of comparison. The frozen copies rolled back 173,255 training batches that changed at least one coefficient. In three repeated triplets the population and energy measurements matched at every sample.

| Control system | Total births | Living at tick 2,400 | More births than the learning network |
| --- | ---: | ---: | ---: |
| Neural network with learning | 348 | 508 | — |
| Same network, frozen weights | 357 | 528 | 6 of 12 worlds, 2 ties |
| Genetic rhythms | 424 | 676 | 11 of 12 worlds |

Learning won four birth comparisons against the frozen network. The median difference was one fewer birth per world with learning. Genetic rhythms had five more births per world at the median. That comparison includes the savings from inactive neural tissue and any effects of different motor commands and energy costs.

### Following animals that could feed by moving

Before the first tick, select the same 130 animals across the 12 seeds with a mouth and a jet or swimmer, without fangs or photosynthetic cells. Keep those that die and those that never eat. They can still grow new organs. Count intake from loose particles and remains separately from seeds.

| Control system | Ate loose food | Energy from loose food | Motor energy spent | Alive | Ever credited with young |
| --- | ---: | ---: | ---: | ---: | ---: |
| Learning | 26 | 30,826 | 5,271 | 11 | 14 |
| Frozen weights | 23 | 32,142 | 4,717 | 9 | 13 |
| Genetic rhythms | 29 | 30,861 | 4,228 | 19 | 15 |

Motor spending includes propulsion, gripping, attraction, repulsion and muscle work. Animals live for different amounts of time. Intake is uneven and the group is small. These totals cannot tell whether an individual deliberately steered toward food. To test pursuit, interrupt a visual signal at a known sighting and compare the physical path, contact and meal of that same animal. Use the neural world's **Two futures** tools for individual comparisons.

This short test found no consistent reproductive benefit from weight updates. The three worlds separate after the first differing actions, including the food and competitors each animal encounters. Repeat at later generations and in different food regimes before deciding which controller should be the default. A useful redesign experiment would let sensory learning modulate an inherited rhythm and test whether that extra capacity pays for itself.

## Reproduce the comparisons

Use Chrome with hardware WebGPU and the project's Playwright dependency. Each call emits one JSON record. The frozen control is confined to the benchmark. The ordinary viewer cannot switch it on accidentally.

```sh
node scripts/bench-controllers.mjs --scale 8
node scripts/bench-controllers.mjs --scale 8 --parallel
node scripts/bench-controllers.mjs --scale 12 --parallel
for seed in 1321 6113 8053 1 2 3 4 5 6 7 8 9
do
  node scripts/bench-controllers.mjs --frozen --parallel --seed "$seed" --ticks 2280
done
```

The headless runner accepts `--controller genetic` when starting a new world. On resume the save supplies the controller. Neural saves keep their original format. Genetic saves have a distinct format marker so older engines refuse them. The reader checks the controller and gene values for living animals, stored pollen donors and resting embryos. Recorded views also keep the controller so files from the two experiments cannot be spliced accidentally.

The earlier neural WebGPU replay from tick 4,830 through 5,975 matched all 40,145,902 bytes of the alternate worker schedule and the previously recorded digest. See [single-world replay](SINGLE-WORLD.md#checking-against-an-earlier-engine).
