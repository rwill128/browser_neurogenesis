# Did the swimmer change who ate?

**[Play three versions of one stroke](swimmer-409.html).** At tick 3,256, eleven cells on #409 sampled different amounts of [food trace](FOOD-TRACE.md). A swimmer pushed down and left. Sixteen ticks later, mouth 4 took 62.26 energy from a drifting grain. When we changed just that swimmer’s push, #409 missed and #738 ate the same grain.

The grain did most of the traveling. An effect of learning on one command is clear here. Whether this animal can reliably find a meal in unfamiliar water remains open.

![The live inspector shows swimmer 7 at the decision, with a 179 degree difference under current weights and almost no difference under the initial weights.](images/trace-turn-409.jpg)

## Try it in a running world

Use **Food trace → Find response**. Under **Organism → Food trace & thrust**, the white ring marks the motor in the pose it had when the brain made its decision. Compare the tick above the diagram with the world clock. The same animal may have moved or changed shape since then.

* **Solid mint** shows the requested push with each cell’s own reading. Under **Current links** this was the command the brain issued. Arrow length gives effort. For a jet the arrow points opposite the exhaust.
* **Dashed gold** repeats that decision with the mean response of all non-eye cells supplied to each of them. The average comes after coating and receptor effects. This removes spatial differences in the inputs, including differences caused by coating. The water stays the same.
* **Initial links** repeats both calculations with the original weights on the direct sensory history connections, including any values received from a parent. The recurrent brain retains its current weights. All four start with the same prior experience and motor noise. Only the original command reaches the simulation.

The [observer](../sim-server/public/observatory/traceTurn.mjs) looks for a fresh swimmer or jet command from a brain with a dedicated history channel for this cue. It measures the distance between two effort vectors, from 0 for identical pushes to 2 for opposite full pushes. The minimum displayed change is 0.05. A stronger example can replace the retained one during its 180 ticks of visibility. The button cycles through up to 12 living animals. Earlier recordings may have no observations. A brain can also use the cue through recurrent connections alone, as #736 did. Those animals fall outside this shortcut.

## One decision, five continuations

The full 8× Archipelago ran in each branch with rules 131, native WebGPU and seed 9533. The opening save ends at tick 3,255. The eleven responses ranged from 0.14984 to 0.25587 with a mean of 0.20105. All four predictions for swimmer 7 agreed exactly with the commands in independent continuations. The fifth continuation kept the ordinary sensory and neural signals and substituted only the physical swimmer output and its exertion. That command lasted three physics ticks. The next decision at 3,259 had no intervention.

| Change at 3,256 | Push clockwise from right | Who took this grain by 3,436 | Energy taken |
| --- | ---: | --- | ---: |
| None | 149.754° | #409 at 3,272 | 62.26 |
| Mean reading | 328.781° | #738 at 3,329 | 36.34 |
| Only the swimmer command from the mean trial | 328.781° | #738 at 3,366 | 33.08 |
| Initial history weights | 166.507° | No recorded payment | 0 |
| Initial history weights and mean reading | 166.516° | #409 at 3,273 | 62.46 |

The two live pushes differed by 179.027°. Momentum, joint forces and other contacts limited the difference in the first step’s **body travel** to about 11°. The centers ended that step 0.070 units apart. At tick 3,272 they were 5.084 units apart.

We followed opening particle 2,600 by object identity within each branch. At the decision the edge gap was 16.626 units. Projected along the original line of approach, the mouth moved 4.871 units toward the grain and the grain moved 12.908 toward the mouth. The paths curved. The gap was still 0.083 just before the contact step. During the step the edges overlapped by 0.405 before the grain was consumed. The replay draws the sampled poses of #409 and the grain, with white outlines at contact. Other animals, light, food, fluids, learning and collisions kept running. The 61 displayed ticks end before #738's later meals.

### Why did the push change?

This founder started with zero direct sensory history weights. Restoring them for one decision reduced the angular difference to **0.0083°**. Restoring only the food trace history weights left **34.35°**. The history features share a normalization step. Changing the trace changed the scale of other inputs, including dissolved nutrients. Resetting only the recurrent brain’s food trace input weights left **179.019°**. A single input can change the contribution of multiple senses. The last two rows of the table also show that similar first pushes can lead to different meals.

We selected #409 after looking for a large response. A broader scan included recurrent brains with a fresh motor and mean trace response of at least 0.00000001. We counted the largest vector difference per decision over ticks 3,001–3,600. No filter required a meal.

| 8× seed | Decisions | Animals | Decisions changing by at least 0.05 | Animals with such a change |
| --- | ---: | ---: | ---: | ---: |
| 7243 | 31,395 | 105 | 770 | 3 |
| 5417 | 45,677 | 132 | 563 | 4 |
| 9533 | 59,990 | 155 | 1,813 | 16 |

In 9533 alone, #409 accounted for 62 of the 63 changes above 1. Repeated choices from one individual are highly correlated.

## What did they inherit and learn?

For eight animals we ran four whole-world continuations each from tick 3,000. This experiment changes **which food trace connections are expressed on every decision**, including the recurrent input connections. It differs from the one-tick inspector comparison above.

1. **Ordinary** uses each live weight.
2. **Adult** expresses the value at 3,000. Training continues underneath the substitution.
3. **Received** expresses the value observed on admission or first expression of a new cell.
4. **Innate** expresses the genetic baseline before any parental learning.

Earlier experience remains in the recurrent state. Other cues and connections keep adapting. We reconstructed each opening from birth and required an exact world digest match. The [replay code](../scripts/replay-trace-learning.mjs) checks each connection by identity and requires an observed original value. For shared products it changes only terms involving the cue and retains the measured normalization. No subject remapped during follow-up. Ordinary trajectories matched independent controls in all three worlds, and matched motors used the same random draws while both animals lived.

All 32 focal animals were alive at tick 3,368. Each entry gives gross loose-food energy since 3,000 and the number of distinct particles that supplied it. The first six animals came from the [earlier sensory experiment](FOOD-TRACE.md). The last two were chosen after screening for strong responses. #725 had no mouth.

| Seed | Animal | Ordinary | Adult | Received | Innate |
| --- | ---: | ---: | ---: | ---: | ---: |
| 5417 | 706 | 0 | 0 | 0 | 0 |
| 5417 | 759 | 48.05 (1) | 45.28 (1) | 48.62 (1) | 75.06 (2) |
| 5417 | 414 | 45.26 (1) | 45.26 (1) | 45.26 (1) | 45.26 (1) |
| 9533 | 770 | 26.61 (1) | 26.61 (1) | 26.61 (1) | 26.61 (1) |
| 7243 | 736 | 167.62 (3) | 109.63 (2) | 57.81 (1) | 51.87 (1) |
| 7243 | 455 | 0 | 0 | 0 | 0 |
| 9533 | 409 | 62.26 (1) | 40.02 (1) | 0 | 0 |
| 5417 | 725 | 0 | 0 | 0 | 0 |

**#736** came from #713, a child of #88. At both births each of 63 trace connections received exactly 5.3354% of the parent’s departure from the genetic baseline, rounded here for display. The baseline was zero. The length of the vector of 63 weights rose from 0.0219 at birth to 0.5811 after 122 updates. Before enrollment #736 had already eaten 17 plankton particles.

The early advantage of continued updates **reversed**. By 3,600 ordinary #736 had eaten four particles worth 195.85 and died at 3,560. The adult branch ate twelve worth 549.44 and had 367.15 energy left. Received and innate each ate one and died at 3,393 and 3,372. Late totals include unequal time alive. In a different world #409 lived through 3,600 with ordinary and adult weights, while both versions expressing the birth values ran out at 3,457. Only #759 produced a child during follow-up, in all four branches.

These trials establish that acquired connections can change a stroke and who eats. A useful next test would enroll animals before looking at motor responses, vary the current across matched trials and measure the animal’s own contribution to closing the gap. Report intake, movement costs, survival and reproduction together.

## Reproduce the comparisons

Use the same native GPU provider as the original run. Other backends can diverge before the decision. The [single-stroke replay](../scripts/replay-trace-stroke.mjs) checks an uninstrumented control. The expected final digest below is from the uninterrupted run on Metal.

```sh
node scripts/audit-surfaces.mjs --rules 131 --seed 9533 --scale 8 --native-gpu --ticks 3255 --save fork.ngz
node scripts/replay-trace-stroke.mjs --resume fork.ngz --id 409 --cell 7 --ticks 181 --native-gpu \
  --expect eeaaafdbf842fedf80a6cefddb7d00639724f15f51f0fd6084e6b274b9b2a857 > stroke.json

while read -r seed ids; do
  node scripts/audit-surfaces.mjs --rules 131 --seed "$seed" --scale 8 --native-gpu --ticks 3000 --save "$seed.ngz" || exit 1
  node scripts/replay-trace-learning.mjs --resume "$seed.ngz" --ids "$ids" \
    --checkpoint 3368 --ticks 600 --native-gpu > "$seed.json" || exit 1
done <<'OCEANS'
7243 736,455
9533 770,409
5417 706,759,414,725
OCEANS
```

Six interleaved pairs on 8× seed 4093 ran 60 warm-up ticks and 240 measured ticks, packing a view every third tick. All twelve runs matched across 1,529,646 cell updates per run. Median throughput went from 54.97 to 53.76 ticks per second with the new observation, about 2.2% lower. Median 95th percentile step time rose from 28.74 to 29.36 ms. Individual timings overlapped. The rules and save format remain unchanged.
