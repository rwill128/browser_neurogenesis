# Can a controller learn from a consequence that arrives later?

A feeding organ may keep acting on its last command while a meal drifts into range. A swimming stroke can take a body past a sheltered rock long after the motor has stopped firing. A learning update every ten ticks used to impose an arbitrary deadline on both events. A benefit on tick eleven could train the newest command while having no effect on one sampled on tick ten.

## Which past movements could matter?

In a new world, select an animal with a brain and open **Organism → Neural activity → Earlier choices**. The curve shows the weight given to past actions when a later outcome arrives. A half-life of 30 ticks means half the weight remains after 30 ticks and a quarter after 60. This applies to a loss as well as a gain. The curve describes the delayed part of feedback. There is also an immediate term on the tick an action settles.

Two animals can look nearly identical and give the very same meal very different interpretations. When feedback comes quickly, a long record of past choices can reinforce unrelated movements. With a very short record, a turn that brought food within reach may have almost no influence left. The simulation assigns no label to that turn. The resulting change also depends on the observations, sampled actions and other outcomes in that animal's history.

The **weight of a past action**, **how long a sensory signal persists**, **how long an organ holds a command** and **how much learned wiring reaches offspring** are separate quantities. An animal can retain a sensory impression briefly but give an early action weight for much longer.

### Inheritance and timing in rules 102

The older 0.98 discount corresponds to a 34.31-tick half-life. Founders now draw a continuous time scale from a quarter to four times that value, uniformly in log time. This uses its own random stream after the initial bodies are built. During reproduction, one mutation can halve or double the interval or make a smaller change between those limits. The allowed range is 2 to 256 ticks. These are modeling choices that allow both short and long intervals, including times beyond the ones tested below.

The gene travels with the neural traits of the parent supplying the policy. A seed can receive it from a pollen donor, and a body without a functioning brain still carries the gene. The lifetime of the trace can be inherited. The trace itself, recent actions and unpaid outcomes cannot. Replacement neural tissue can express the same gene after the original brain is lost.

For a half-life h the per-tick discount g is 2 raised to −1/h. The same discount applies to sensory and recurrent learning, both within and across ten-tick training windows. For the scale of the update, compute the usual squared returns at the reference discount of 0.98. Multiply that power by the ratio of Q(g) to Q(0.98), where Q(g) = 4 + g²/(1 − g²). This sums the squared weights of a double immediate contribution followed by g, g² and so on. The correction makes nominal scales comparable for independent centered contributions. Correlated actions, different histories and gradient clipping can still change update sizes.

### Paired cue experiment

The table shows the mean probability in percent of the right sign on 128 pairs of held-out cues after 3,600 training ticks under rules 102. Each column used the same 96 initial controllers, cues and exploration draws. New choices occurred every four ticks. Chance is 50%. The cue is visible at the original decision. The test measures how much that choice learns from a later outcome.

| Delay in ticks | 10-tick half-life | 34.31 ticks | 70 ticks | 140 ticks |
|---:|---:|---:|---:|---:|
| 1 | 98.20 | 99.00 | 97.77 | 93.83 |
| 10 | 92.76 | 90.07 | 82.57 | 74.15 |
| 30 | 64.81 | 77.97 | 74.75 | 68.19 |
| 60 | 52.49 | 64.05 | 67.62 | 65.98 |
| 120 | 54.56 | 55.60 | 59.70 | 61.30 |
| 240 | 51.50 | 51.76 | 54.98 | 55.97 |

At delay 120, the 140-tick setting gained 5.70 percentage points over the reference, with paired standard error 1.63. The offspring tested before training scored 54.92% versus 51.81%. At delay 10 the long setting lost 15.92 points, paired standard error 1.32. Offspring scored 59.47% versus 63.70%. This task isolates credit and transmission with mutations disabled. It cannot establish a fitness advantage in an open basin.

Run the command below with the half-life option omitted for the reference and with 10, 70 or 140 to compare the alternatives. The separate controlled fixture leaves room for all payouts.

```sh
node node-harness/delayedCredit.mjs --rules 102 --start 1700 --seeds 96 --ticks 3600 --delays 1,10,30,60,120,240 --credit-half-life 70 --json
```

### Why the test order mattered

An earlier [test](../node-harness/delayedCredit.mjs) restored recurrent memory between signs but let the first sign change how receptors responded to the second. Copying the controller also dropped the wiring for combinations of sensory signals. Under rules 113, controller 1785 at delay 9 scored 54.74% with the negative sign tested first and 46.74% in reverse order. Both orders now score 50.51%. Each test starts with fresh receptor memory and intact wiring. At each decision both signs see the same history. Only the cue drawn for that tick advances it.

We reran the rules 102 table above. All 24 means changed at the displayed precision, by at most 0.18 percentage points. Training accuracy, choice counts and update counts matched across all 2,304 paired runs. The correction affects scoring only. The historical rules 26 and 27 comparison below predates these sensory connections.

### Why keep the extra weight on immediate feedback?

In a separate rules 113 experiment, we counted the immediate outcome once instead of twice in both learning paths, keeping the rest of the discounted return and update scale unchanged. We used the same cue test on 192 controllers, starting at 1700 and 3100 with 96 each. When the outcome arrived immediately, accuracy fell from 99.74% to 97.09%. At delays 5, 9 and 29, an unrelated new decision coincided with the payment. Counting it once improved accuracy by 2.17, 1.99 and 2.90 percentage points. At delays 10, 30, 60 and 120, payment fell between decisions and the changes were all under 0.34 points.

We also tested a rooted collector moving a light-sensitive cell across a light boundary. After 1,200 training ticks, fresh bodies used the learned weights for 360 ticks with learning off. Averaging both light orientations within each of 96 starts, counting the immediate outcome once gained 0.40 energy units, with a paired standard error of 0.97. That small, uncertain difference and the loss on immediate feedback give us little reason to change the learner across all tasks.

### A real encounter

In a rules 100 CPU Archipelago, 4×, seed 1321, #214 caught a food particle at tick 2,539. With the same prior state and ordinary energy charges, withholding just that animal's propulsion on ticks 2,530–2,539 prevented it catching the particle through 2,569. Withholding propulsion on ticks 2,510–2,539 instead brought a different mouth into contact at 2,523. Restoring only the earlier neural weights for the last fresh jet command still led to the meal on the original tick. These comparisons show how prior movements can matter. They do not establish that the latest learning step made the capture possible.

## What changes in rules 27

A living controller retains a fading record of how changes in its connections would have affected the commands it actually sampled. This record is an eligibility trace. It covers the sensory, recurrent, motor and additional neural tissue parameters. It has no categories for particular behaviors. The immediate energy change and the longer discounted return both contribute to learning. Energy put into offspring still counts as a transfer.

One backward pass computes the current window's contribution to the trace, while the weights that produced the actions are still available. Another computes learning from outcomes within the window. When the window starts, an old trace receives the window's discounted return. A current decision receives the return from its own tick onward plus one extra copy of its immediate reward relative to the previous baseline. This extra term keeps immediate costs visible among many delayed outcomes. It never reaches earlier decisions.

For a window of length n, a sampled decision at zero-based index t enters the next trace with weight 0.98 raised to n − t. The old trace advances by 0.98 raised to n, even if nothing fired. A contribution halves after about 34 ticks. The recurrent derivative stops at the start of the observed window. The stored score carries credit for an old choice, without rerunning that choice through today's weights.

The learner smooths squared returns over windows and updates the average reward baseline more slowly. Normalizing each window independently in an early trial gave a tiny baseline correction the same strength as an actual meal. That trial consistently learned the wrong sign on delayed tasks. The Gaussian output update uses inverse Fisher scaling at the draw, with half strength for log scale and zero scale derivative at the clamp. The length of a single update stays bounded at 0.05 under the standard learning rate. Sparse decisions use the number of active frames as a divisor, bounded below by one and above by a quarter window for the ten-tick profile.

Each sensory column enters storage only once it has a nonzero score in at least one hidden row. No magnitude threshold applies. The other coefficients are dense. A surviving organ retains its own credit across remodeling. An added channel has no claim on a prior decision. The recurrent core can retain a past contribution even after an effector disappears. A lost core, an entirely lost motor layer or an incompatible remap discards outstanding scores. Offspring can inherit a fraction of changes in matching weights. They start with no outstanding scores, baseline or action history. A save of a living body preserves all three. Older worlds keep their earlier rules.

## Overlapping choices

The controlled experiment issues a fresh cue every four ticks. A random subset of sensory channels carries the cue for one tick and other inputs fluctuate. Half the controllers must sample a positive command for one sign, half must do the reverse. The experiment adds or subtracts one unit of energy at the specified delay. It never tells the controller which command was correct. Training continues between the decision and its outcome.

The test holds the learned weights fixed, gives both signs from the same preceding state in a new sequence and evaluates the probability of the correct sign under the actual Gaussian policy. Each of 128 independently initialized controllers sees 128 such pairs per delay. The child comparison uses ordinary policy inheritance with identical organ layouts and without mutation. A child of an untrained parent averaged 50.12%. These values are percentages, averaged across seeds 1700 through 1827.

| Delay in ticks | 1,200 ticks, old | 1,200 ticks, new | 6,000 ticks, old | 6,000 ticks, new | Child of new learner after 6,000 ticks |
|---:|---:|---:|---:|---:|---:|
| 1 | 59.48 | 83.22 | 92.72 | 98.66 | 65.28 |
| 5 | 54.01 | 62.55 | 69.36 | 92.75 | 62.54 |
| 15 | 50.00 | 62.85 | 50.11 | 94.48 | 62.33 |
| 30 | 50.36 | 59.24 | 50.08 | 85.97 | 59.84 |
| 60 | 50.08 | 54.47 | 50.03 | 68.78 | 55.43 |

The cue is present when the choice is made. Remembering a vanished cue until a later decision is a separate problem. Preliminary tests of that ability were near chance at a 30-tick delay. The longer exposure here can exceed a natural lifetime.

## Physical checks

These trials use energy from the simulated body. After 1,200 ticks of training, fresh adult bodies and offspring are evaluated without further learning. Each value is mean additional net energy over a matched control. The feeding trial uses 256 seeds and 600 evaluation ticks. Each muscle condition uses 96 seeds and 360 evaluation ticks.

| Condition | Adult under rules 26 | Adult under rules 27 | Offspring under rules 26 | Offspring under rules 27 |
|---|---:|---:|---:|---:|
| Food passing a rooted feeder | 29.12 | 36.34 | 9.72 | 12.64 |
| Light near the anchor | 18.92 | 26.51 | 7.15 | 15.37 |
| Light far from the anchor | 62.48 | 55.65 | 23.37 | 35.11 |

In the far-light condition the adult benefit declined. Removing sight at evaluation still left 30.20 of the feeder's 36.34 energy gain. The animal can improve by increasing effort generally. These experiments cannot establish how much of the improvement in the wild comes from reacting to individual food particles. Nor do they establish greater reproductive success or an ecological advantage for neural tissue.

## Reproduce

Run from the repository root with Node. Add `--json` to the first two commands to retain each seed. The muscle command already includes individual results.

```sh
for rules in 26 27; do
  for ticks in 1200 6000; do
    node node-harness/delayedCredit.mjs --rules "$rules" --ticks "$ticks" --start 1700 --seeds 128
  done
  node node-harness/neuralAssay.mjs --rules "$rules" --start 39001 --seeds 256
  node node-harness/muscleAssay.mjs --rules "$rules" --start 49001 --seeds 96
done
node --test node-harness/tests/{creditGradients,eligibility,remodelMemory,controllerParity}.test.mjs
```

The numerical tests compare all 189 parameters of a small controller with finite differences of a locally preconditioned objective. Other checks cover two saturated scales, unpaid actions, overlapping windows, changing anatomy, dormant columns, resumed partial windows and an independent scalar calculation.

## When two actions share a cell

A grip and a jet can occupy the same cell, with separate clocks. In rules 58 and earlier either clock could trigger both activation charges. For example a jet could receive a new command while a closed grip continued to hold. The animal would pay to reactivate the grip as well. This changed the energy feedback available to its controller.

Rules 59 charge the activation part of each cost only when that channel takes a new command. A working jet and closed grip still pay their usual upkeep while held. If both are due they both pay. The clocks, commands, physical effects and reward calculation are unchanged. The bite observer also checks for an actual fang decision. Earlier saves retain the shared charge.

In a 4× CPU basin under rules 58, seed 7319, ticks 1,201–1,320, 370 of 1,127 animals encountered at least one extra charge. There were 6,630 extra grip charges and 6,002 extra charges to other organs. Together they accounted for 228.86 of 3,583.55 energy units spent on activation events (6.4%). The denominator excludes upkeep and other metabolic costs.

For a separate check, we recorded each clock decision and computed the expected activation cost from the sampled channels, exertion, senescence and local nutrient multiplier. Across 426,294 body updates in new 4× CPU worlds through tick 180, seeds 7319, 1321 and 2015, each measured event debit agreed within 1e-9 energy units. This verifies the charges. Whether the change affects which combinations of organs persist requires longer observations.

Run `node --test node-harness/tests/bodyTurnCosts.test.mjs` to exercise a jet acting every two ticks and a grip acting every three, including a save and restore between commands.
