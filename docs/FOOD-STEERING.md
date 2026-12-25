# Can a swimmer catch a moving grain?

In a new Tidelands world, open **Ecosystem → Watch pursuit**. Gold brackets follow the particle. The short mint arrow starts at the mouth and shows the contribution from food sensing. The other circles show what the eyes see. **Organism → Inherited rhythm → Food steering** shows how that individual responds. The finder looks for repeated commands, movement of the same mouth toward the original bearing and a shrinking gap. A current can help it qualify. A controlled replay can test what caused a catch.

## What the animal inherits

Rules 207 give adaptive and genetic rhythms an independent switch and three continuous traits. A fresh motor command samples the nearest pair of working mouth and loose food within 96 world units of each other. It can sense plankton and scraps, even in darkness or across a rock. A different mouth or particle can win the next sample. A rock can block the approach. Eyes, brain tissue, seeds, other creatures and dyes do not compete for this signal. A disabled or missing mouth cannot supply it.

- **Lead** projects the grain's present velocity over −30 to +30 ticks. It has no knowledge of future currents.
- **Approach** weights the direction from the mouth to that projected position. Negative values push away.
- **Cross** weights the perpendicular direction. Positive is clockwise on screen.

The two weights vary independently between −1 and +1. A larger combined weight leaves less of the original rhythm, including its eye response. The motor eases off close to alignment. A learned turn and the jet's own mounting offset still apply. The signal uses the existing motor clocks. It cannot turn a body by itself. A swimmer or jet must push water, and a foot needs traction. Motor work costs energy. There is no additional sensing fee.

The starting distribution deliberately helps evolution. The switch starts on in about 80% of founders. Independently, 80% draw a strong approach with a modest sideways component and 6–18 ticks of lead. The rest draw each value across its full range. Offspring can change any of these values, inherit them from either parent and carry them silently while the switch is off. No clause places a mouth, swimmer or eye or guarantees a catch. A successful founder demonstrates the usefulness of the supplied reflex. To establish selection for a particular setting we would have to track inheritance and reproductive success across comparable descendants.

## Two 4× Tidelands replays

Both examples come from seed 1321 in Chrome with WebGPU and adaptive rhythms. They were chosen after watching successful approaches. The [recorded openings and results](food-course-replays.json) include each intervention. All replays check that the body, mouth, particle slot, age, key, opening geometry and initial command agree. After that the simulation evolves freely. A body can switch targets, miss, be pushed by a current or lose a grain to a neighbor.

### Swimmer 51 at the shore

This ten-cell animal had three mouths, three eyes, one swimmer and no neurons. Mouth 7 began tick 419 with a gap of 33.32 units to the grain. The grain moved 6.6 units to the right and 1.4 down by the first payment. Over the 55 common steps before any contact, the mouth closed 39.07 units while the grain's movement added 6.36 units of separation. The center of the body also closed 31.98 units. The observed turn was more than a mobile tip grazing a particle.

| Change to this animal | Mouth closure | Body closure | Remaining gap | First payment for this grain |
| --- | ---: | ---: | ---: | --- |
| Normal steering | 39.07 | 31.98 | 0.61 | 55.59 at tick 474 |
| Ignore this grain's steering signal | 4.45 | 3.22 | 32.29 | None by tick 544 |
| Reverse it | 2.90 | −2.24 | 31.61 | None by tick 544 |
| Hold its first direction | 29.60 | 27.07 | 9.61 | None by tick 544 |
| Block water thrust after charging | 13.36 | 5.28 | 22.97 | None by tick 544 |
| Update direction without predicting motion | 38.90 | 31.87 | 0.79 | 55.79 at tick 475 |

The frozen-direction replay retains each new signal's strength. The other senses and the ongoing rhythm stay live. The first three interventions affect only the signal for this exact particle. The blocked replay closes water outlets for that body. Neither example had feet. To split a change in separation between two moving objects, each step averages the two possible orders of moving them. The receipt is the first paid tick, separate from the common pre-contact window.

### Animal 2 on a stationary target

Normal steering succeeded at tick 128 for 92.72 energy. The frozen direction succeeded **earlier**, at tick 113 for 235.79. Ignoring, reversing or blocking the response yielded no payment for the grain through tick 200. Direction mattered. Updating it did not improve this catch. Different arrival times can change both competition and the amount an animal has room to absorb.

There is a first-tick caveat. At tick zero the particle had an initial velocity of (0.073, 0.057) on dry ground. The first drift step set both components to zero without moving it. Its initial velocity affected the first command. The version with zero lead arrived at tick 145. This example cannot establish the value of tracking a moving target.

## Descendants without eyes or neurons

After 24,000 ticks of the four-grain pilot in 4× Tidelands seed 502223776, I surveyed another 255 ticks and picked three successful approaches to scraps. I resumed the same save to capture each opening, then replayed the encounter six ways. These are selected cases. The animal can still take other food and its neighbors can affect the outcome.

| Animal and target | Initial gap | Mouth closure | Target contribution | Motor expense before contact | First payment | Payment with steering for this scrap off |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| 3489, drifting | 32.18 | 97.61 | −67.04 | 9.70 | 0.45 at 24,143 | None by 24,182 |
| 3489, stationary | 21.20 | 21.18 | 0.00 | 5.99 | 32.39 at 24,196 | None by 24,249 |
| 2744, nearly stationary | 25.94 | 25.68 | 0.01 | 3.56 | 51.06 at 24,200 | None by 24,222 |

Animal 3489 was an 18-cell generation-eight descendant with seven swimmers, one jet and a central mouth. The body closed 89.52 units on the first approach. Holding its initial heading led to a payment of 0.30 to a feeding joint at 24,171 instead. In the second encounter, even with the signal off, the mouth covered 19.01 of the 21.20 units by the last common step. Those last few units decided the catch. The ordinary viewer with creature workers enabled reproduced both payments in sequence from tick 24,077.

Animal 2744 was a generation-six descendant with three swimmers. Holding the opening direction delayed the catch by 15 ticks. Reversing the signal or blocking water thrust prevented the mouth from catching the target in all three examples.

In the last control, named `present`, the animal still updates its course with its inherited forward and sideways weights. It uses the particle's present position with zero prediction. Animal 51 normally looked 12.77 ticks ahead but lost only one tick without prediction. Animal 3489 normally looked 10.04 ticks ahead. Without prediction its mouth was still 11.35 units away after 65 steps, against 1.62 with prediction. A joint took 0.30 energy at 24,150. Its second catch was unchanged. The two descendants shared the same lead and sideways settings. These cases tell us little about how frequently such responses arise independently.

The first chase cost much more than the first bite returned. Motor expense includes all strokes during the approach, even those an animal would have made anyway. The replay stops on payment, so it cannot measure lifetime profit. The current signal cannot distinguish a nearly exhausted scrap from a rich one at the same position and velocity. A useful follow-up would let responses to the strength of the food signal vary independently of the response to distance.

## Population comparison

The [short comparison](food-steering-cohort.jsonl) uses six fresh CPU worlds with adaptive rhythms, each run twice for 360 ticks. In one run all steering signals from mouths were omitted. In the other they were applied normally. The same sensory searches ran in both. The comparison includes every animal with a positive approach gene that produced a food vector before tick 60. It records payments for its first target, including partial bites, and separately all loose food it ate after that first sample. Distance is between centers at first detection. Enabling a whole population can change currents, competitors and even which particle is noticed first.

| Tidelands steering | First target paid | First target at least 24 units away, paid | Loose food income | Swimmer and jet expense |
| --- | ---: | ---: | ---: | ---: |
| Four grains, disabled | 51 of 195 | 4 of 99 | 27,476 | 537 |
| Four grains, normal | 70 of 195 | 13 of 99 | 40,582 | 2,492 |
| Three grains, disabled | 51 of 195 | 4 of 99 | 25,026 | 533 |
| Three grains, normal | 69 of 195 | 12 of 99 | 37,428 | 2,492 |

Steering increased total food income in all six short runs. Motor expenditure also rose. The expense columns include the costs recorded against jets and swimmers. Feet, other upkeep and construction costs are outside that comparison. The six worlds are the replicates. Treating every mouth as an independent experiment would overstate confidence. Two pilot variants subtracting a projection of the animal’s own motion over 12 or 32 ticks collected less total food than the simpler response, so neither was carried forward.

The four-grain short runs used the first rules 207 build, which allowed a serial command to see depletion by an earlier animal during the tick. A subsequent fix lets workers and serial commands sense the same opening food while retaining live settlement. The replay of animal 51 from tick 418 gave the same first payment and all four misses after the change. The three-grain short runs used this fix and rules 208. The long trials and stricter observations are described in [Mouth returns](MOUTH-RETURNS.md).

## Which descendants have the equipment?

In the [three current Tidelands worlds](food-steering-census.jsonl), 125 of 528 founders had at least one mouth and one swimmer or jet. Of those, 94 had the sense switched on and 85 had both the switch and a positive approach weight (68%). At tick 24,000, 1,617 of 3,816 living animals had the anatomy. Of those, 1,218 had the switch on and 1,172 had both switch and positive weight (72.5%). All 1,172 were descendants. Of them, 393 had neither eyes nor neurons.

The share with positive steering varied across worlds. Among animals with the anatomy, 432 of 540 in seed 1322 had positive steering enabled, against 473 of 660 in seed 4093 and 267 of 417 in seed 6101. Presence of a cell does not establish that it was working at that instant. The census includes animals with depleted reserves or poor motor alignment and excludes those relying entirely on feet. Many descendants are close relatives. The modest shift from 68% to 72.5% cannot establish an evolutionary advantage.

## Reproducing the replays

Use the Chrome setup in [Mouth returns](MOUTH-RETURNS.md). On a different machine survey the same seed first. Hardware arithmetic can shift an encounter over hundreds of ticks. To compare arms from an identical opening, save the tick immediately before the chosen command. A mismatch causes the comparison to stop.

```sh
node scripts/compare-food-steering.mjs 207
node scripts/compare-food-steering.mjs 208
node scripts/food-course.mjs --webgpu --rules 208 --seed 1322 --census
node scripts/food-course.mjs --webgpu --seed 1321 --rules 207 --ticks 560 > survey.json
node scripts/audit-mouth-returns.mjs 1321 tidelands 207 418 4 before.ngz > opening.jsonl
node scripts/food-course.mjs --webgpu --resume before.ngz --id 51 --at 419 --ticks 126 --film > swimmer.json
node scripts/food-course.mjs --webgpu --seed 1321 --rules 207 --id 2 --at 1 --ticks 200 --film > stationary.json
```

The film option records actual cells, springs, positions and commands at each tick. These audits collect receipts through the observer path. They are unsuitable for timing the production workers.
