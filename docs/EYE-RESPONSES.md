# How two eyes can disagree

Check **Allow eyes** beside **Behavior** when starting a world. In a 4× Archipelago with Adaptive rhythms and seed 1321 under rules 220, #135 sensed both food and another animal at tick 145. Cell 4 requested a push toward the animal while cell 8 requested a push away from the food. These are inherited responses.

The image below comes from an earlier build. Its original example used an **8× Archipelago** with **Adaptive rhythms** and seed **1321**. The example follows **#206** in **Organism → Eye responses**. The food eye is cell 5. Cell 7 looks for tissue on another animal. They have opposite inherited steering biases, and their learned weights change by different amounts.

![Two sight lines from organism 206 and the input and weight changes for each eye](images/eyes-206.png)

To find another example, choose **Ecosystem → Find an organism → Feeding → Food and body eyes**. Add **Active brain** to watch learning, or **No neural cells** to isolate the inherited reflexes. The filter works between sightings. **Eyes on different targets** is a separate filter for two eyes of the same kind looking at different places.

## Read the table

- **Input** shows the latest signal from that eye. Visibility through the water is multiplied by the fraction of the eye's range remaining. Each eye still reports only its nearest visible target. Food eyes can see loose particles and seeds. Body eyes can see another organism's tissue.
- **Drive** is the inherited contribution to motor drive at full input. **Steer** is the maximum signed change in a swimmer stroke or jet exhaust angle. For a given actuator the change scales with the sine of the angle from its aim to the target. The body recoils against a jet's exhaust. A change in aim alone says little about the direction the whole body will travel.
- **Change since birth** compares each active brain's current connections with its starting weights, including anything received from a parent. The table shows the largest absolute change per output. Pause and hover to see the signed changes for signal strength, forward and sideways components. A large change can coincide with a weak sighting or an idle motor.

Each eye's drive and steering genes can mutate independently. All visible eyes contribute on the same decision, including two eyes of the same kind. When their total signal exceeds one, all contributions are divided by that total. This bounds the reflex while retaining relative strength. A weaker sighting can counter a stronger one. Contact, motor timing, the chosen direction of the stroke and any neural adjustment still matter.

In **Adaptive rhythms**, each eye has its own inherited connections into recurrent memory. Each also has six connections that can learn, three each to drive and turn. The inputs are strength and the forward and sideways projections of the sighting in the body's frame. The controller receives no instruction to favor food or fear other animals. The [usual energy feedback](ADAPTIVE-RHYTHMS.md) credits previous commands through separate traces. Eyes can share credit when active together. Other tissues can still affect the reward. **Genetic rhythms** uses only inherited responses. Worlds saved under rules 147 retain their strongest-eye behavior.

## What crosses generations

At conception each response follows its physical organ through the inherited body plan and any tract copied from the other parent. An eye can pass on a fraction of its learned offsets through the parent's retention trait. Pollen stores those changes at release. A seed holds them through dormancy. Memory and outstanding credit start empty.

Losing a cell does not renumber another eye's connections. A newly duplicated organ gets an independent response. A later growth site can inherit a response if the supporting plan survives and the same eye develops on matching tissue. Unrepeatable growth has a local response only. Losing the last neuron leaves the reflexes intact and clears ongoing learning. A new circuit starts from the weights available at birth.

## Does learning affect a real movement?

In a 4× Archipelago with seed 1321, rules 148 and the CPU fluid solver, **#13 started without neurons**. Its first adaptive decision occurred at tick 273. At tick 382 the food and body eyes both had signals when swimmer 7 made a stroke. The test copied the animal just after the optical scan and before it issued the command.

| Replay of the same decision | Swimmer effort | Stroke angle in radians |
| --- | ---: | ---: |
| All learning retained | 0.462960 | −2.052691 |
| Restore food eye to birth weights | 0.463341 | −2.052203 |
| Restore body eye to birth weights | 0.463144 | −2.052481 |

The first replay reproduced the live stroke exactly. Each intervention reset only that eye's six learned connections and pending credit. Both had small, measurable effects. The observations, reflex genes, exploration draw and recurrent state were identical across copies. This example was selected for a measurable response. It cannot establish a survival benefit.

A separate controlled test isolates those six connections per eye. It alternates which eye sees a target at the same bearing and gives opposite energy feedback for the two eyes. After 600 decisions the animal turns in opposite directions with exploration disabled. Reversing the feedback reverses the turns. Freezing learning leaves both turns at zero. This artificial feedback exists only in the test.

## How common are simultaneous sightings?

Four parallel WebGPU runs of 2,400 ticks counted each individual once per column over its lifetime. “Both visible” requires simultaneous food and body signals. “Fresh thrust” also requires a jet or swimmer to sample a positive command on that tick. The last column counts any multi-eyed organism whose learned changes differed between eyes, including eyes of the same kind.

| Archipelago | Seed | Multiple eyes | Both kinds | Both visible | Fresh thrust | Different weight changes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 4× | 1321 | 91 | 50 | 19 | 15 | 33 |
| 4× | 1322 | 85 | 54 | 22 | 22 | 26 |
| 8× | 1321 | 249 | 138 | 39 | 35 | 42 |
| 8× | 1322 | 239 | 135 | 26 | 19 | 37 |

Across these runs 106 animals saw both kinds of target at once. Of these, 105 issued a fresh propulsion command and 91 applied positive effort during a simultaneous sighting. These counts do not measure pursuit, evasion or feeding success.

The [run records](data/eye-responses.jsonl) include a rules 147 comparison with alternating ten-tick blocks, excluding observation and the first 120 ticks. At 8× the new worlds ran at 122 and 184 ticks/s versus 129 and 182 for the earlier rules. Populations diverged, so these timings include differences in the amount of living tissue. The next test should compare meals, injuries and descendants across matched continuations that freeze one eye's learning and keep the other active.

```sh
node --test node-harness/tests/eyeResponses.test.mjs node-harness/tests/eyeResponseView.test.mjs
node scripts/bench-eyes.mjs --seed 1321,1322 --scale 4 --ticks 2400 --compare
node scripts/bench-eyes.mjs --seed 1321,1322 --scale 8 --ticks 2400 --compare
```
