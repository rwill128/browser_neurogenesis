# Did one meal change how the animal swam?

[Follow the next particle](MEAL-TARGETS.md) to see how often this changed a catch in the same group of 97 animals.

[Replay two meals in the life of #744](lesson-744.html). Stop at tick **4,181**. Both versions of the animal ate the same food ten ticks earlier. Both still have the energy. Swimmer 6 asks for **63% effort** with the ordinary reward and **86%** when that meal is left out of training. The two pushes point less than a degree apart.

![The Observatory compares the requested push of swimmer 6 after the same catch](images/meal-744.jpg)

Choose the earlier meal at tick **3,938**. This time swimmer 6 rests in both runs at the first decision after learning. The angles differ, but a turn at zero effort moves no water. By tick 4,200 the animal has collected another 79.86 energy in one run and 79.72 in the other.

## See the comparison in your world

Open **Ecosystem → Find an organism → Learning → Meal feedback changed thrust**. Follow a match and look for **Meal & thrust** in **Organism**. The viewer compares the first fresh swimmer or jet orders issued at the decision immediately after an update. Each dial shows the requested push in map coordinates. Jets push opposite their exhaust. Currents, joints and collisions can send the animal elsewhere.

The gap is the distance between two command arrows, measured in units of full effort. Two opposite full pushes differ by 200%. The panel shows the motor with the largest gap at that decision. The finder keeps a match for 180 ticks if that gap reaches 5%. The panel gives priority to the latest such match. It can also show small differences or a tie. The separate [Intake signal](MEAL-FEEDBACK.md) comparison tests what happens when the sensation of feeding moves between mouths or fangs.

The [observer](../sim-server/public/observatory/mealLesson.mjs) follows recurrent controllers learning from energy change. It sums every loose particle payment on the first paid tick in a training batch, including multiple mouths, plankton and remains. It copies the learner and subtracts that sum once from the reward for the prior choice. Both versions receive the same reserves, intake signals, other earnings, bills, sensory history and exploration draws. The copy also updates its predictions as the batch continues. A replaced controller, remapped layout or interrupted batch cancels the comparison. Only the ordinary command reaches the live body.

In three 8× Archipelagos from tick 3,600 through 4,200, this gave **621 comparisons in 149 animals**. Nine involved multiple payments. In 296 the push was identical. In 98 the gap reached the finder threshold. The median gap was 0.015% of full effort. Animals can appear multiple times. These results include animals born during the interval. Older recordings can lack the history and a resumed world starts collecting it again. This change keeps rules 134.

## What happened after the push?

The [single-meal replay](../scripts/replay-meal-lesson.mjs) runs the whole ocean again, changing the reward for one animal on one tick. It checks that reserves, sensory inputs, exploration draws and preceding commands agree through training. The two resulting commands must match the inspector exactly. After that, both worlds can diverge freely.

In the later example, #744 ate 46.18 energy at 4,171. Leaving that out of the reward changed it from +45.69 to −0.49. Four changes of lead in cumulative later intake followed tick 4,531. By 4,771 the ordinary animal had collected six more payments worth 254.05 and spent 21.69 on motion. Its counterpart collected five worth 219.35 and spent 23.20. Reserves were 126.17 and 94.70. Repeating the pair with opposite [water impulses](../scripts/current-pulse.mjs) after the compared push gave 373.38 versus 361.57 and 295.22 versus 234.02 in later loose food. These are variations on a selected encounter. The example follows the ordinary trajectory in the [earlier trail study](TRACE-CHANGE.md).

## One animal at a time

The [group experiment](MEAL-COHORT.md) showed why changing many learners together is hard to interpret. In the altered world, 52 of 96 animals had already issued a different push by the tick of their own first payment. Their own altered feedback had yet to arrive.

We returned to the same 234 animals enrolled at tick 3,600. Of those, 97 ate loose food during ticks 3,601–3,840 in ordinary water. For each of those 97 we ran a **separate continuation**, withholding just its first paid tick from learning. The other 137 had no corresponding meal to test. Each pair matched on payment time, amount, bites, particles, reserves, previous prediction and learning update count. The ordinary world in each seed matched an untouched simulation.

The table counts loose food from ticks **3,841–4,200**, including zeros. Higher and lower refer to ordinary feedback. Differences within 10⁻⁸ count as ties.

| World seed | Animals | Ordinary | Withheld individually | Higher | Lower | Tied |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 3911 | 20 | 4,268.87 | 4,476.42 | 6 | 8 | 6 |
| 6727 | 37 | 5,097.93 | 5,898.37 | 9 | 14 | 14 |
| 8219 | 40 | 3,894.13 | 4,376.27 | 14 | 15 | 11 |
| Total | 97 | 13,260.93 | 14,751.06 | 29 | 37 | 31 |

The withheld column sums outcomes from different worlds. Animals share histories, neighbors and possible meals. Treating them as independent trials would exaggerate the evidence. In 91 pairs a fresh command eventually changed and in 90 the gap reached 5%. This includes later reactions to changed surroundings. There were 92 versus 91 survivors. Counting instead from the tick after each animal's own first payment gives 36 higher, 36 lower and 25 tied. Of the 17 animals living exclusively on loose food at enrollment, four earned more with ordinary feedback in the common window, nine less and four tied. **These runs show an effect on movement. They leave learned food seeking unproven.**

## The animal that accounted for 63% of the difference

In seed 6727, #835 ate 57.54 at tick 3,605. The first different push came at 3,612. During the common follow-up the ordinary animal touched ten particles, collected 420.16, and lost 112.12 to fangs. It had room for at least 846 energy at every contact. Its counterpart touched 33 distinct particles in 47 contacts, received 1,365.24 and lost nothing to fangs. Nine contacts came with full reserves. Both also earned light energy by then.

Only the altered animal transferred 716.74 into a seed at 4,197. Pollen from #786 supplied inherited controller parameters. The seed landed at 4,228, germinated as **#982 at 4,885** and was alive at 6,000 with no admitted offspring of its own. We cannot tell from the parent's identity which learned behavior, if any, the seed retained.

The ordinary animal had no offspring at 4,200. By **6,000** its pollen had produced #1001 at 5,015 and it had produced #1079 directly at 5,595. Both versions of #835 were still alive. The version that collected less during the comparison had more offspring by this date. Longer survival, dormant seeds and later births could all change the result.

## Repeat the test

Use the [native GPU setup](HEADLESS.md) with the same backend throughout. Differences in arithmetic can change long trajectories and IDs. The individual study runs a full continuation per paid animal. Use `--id` to examine one enrolled animal, including contacts and transfers. With `--seed-ticks`, both runs continue for the same extra interval and count births involving that parent. Detailed seed tracking follows transfers from the study that are still seeds at the start of that interval.

```sh
for seed in 3911 6727 8219
do
  node scripts/audit-surfaces.mjs --rules 134 --scale 8 --seed "$seed" --native-gpu --ticks 3600 --save "$seed.ngz"
  node scripts/replay-meal-individuals.mjs --resume "$seed.ngz" --native-gpu > "$seed.pairs.json"
done
node scripts/replay-meal-individuals.mjs --resume 6727.ngz --native-gpu --id 835 --seed-ticks 1800 > seed.json
node scripts/audit-surfaces.mjs --resume 8219.ngz --native-gpu --ticks 293 --save 3893.ngz
node scripts/replay-meal-lesson.mjs --resume 3893.ngz --native-gpu --id 744 --meal 3938 --until 4200 --film > early.json
node scripts/audit-surfaces.mjs --resume 8219.ngz --native-gpu --ticks 550 --save 4150.ngz
node scripts/replay-meal-lesson.mjs --resume 4150.ngz --native-gpu --id 744 --meal 4171 --until 4771 --film > later.json
```

Add `--pulse-rms=10` or `--pulse-rms=-10` to the last command for the changed currents. The offline replay extracts poses and commands from these two ordinary-water comparisons. It displays a particle position only on a payment tick.

## Cost and playback

On one machine, six alternating pairs of 8× runs with native GPU water used seed 4093, 60 warmup ticks, 240 timed ticks and one viewer packet every third tick. Median speed was 50.82 ticks/s before and 51.19 with the comparison. Median 95th-percentile tick time went from 30.12 to 30.52 ms and packet preparation from 6.43 to 6.28 ms. All twelve runs ended with the same digest after 1,529,498 timed cell updates each. This excludes rendering. The speed difference was smaller than run-to-run variation.

A 24× continuation from tick 420 through 480 produced 149 comparisons while preparing 20 viewer packets. Its final state matched the previous run with 2,274 animals and 24,510 cells. Chrome playback of the 8× recording matched the inspector across 54 sampled frames, including backward seeks. The offline viewer also opened earlier recordings with networking disabled.
