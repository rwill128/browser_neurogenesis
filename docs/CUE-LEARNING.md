# Did the animal learn to get food?

Food changes the way some animals steer. In these trials, using the connection strengths they acquired during life produced **no consistent improvement in catching a nearby particle**. A dramatic turn can happen after a meal. An animal can also miss one grain and collect more food elsewhere.

## Watch three encounters

Open these self-contained recordings in a browser. Pause and use the tick buttons to see the same instant in both worlds. The blue ring follows one particle. The gold ring marks the strongest reading for the selected signal. An arrow shows requested thrust. The graph counts energy from **all loose food**, separately from seeds, prey and light.

- [#25, a founder with no incoming learned weights](learning-25.html). The grain starts 4.95 units from mouth 7. At +185, mouth 4 takes 77.89 energy in the ordinary world. At +203 the other copy comes within 0.90 units and misses. Both collect four particles and get zero energy from light. The copy that missed earns more from loose food, 334.77 against 269.96. The largest changed thrust request comes at +201, after the catch.
- [#708, a child of #178](learning-708.html). Jump to +9. With the same sensory readings, brain state and random draw, jet 2 requests nearly full thrust at 287° with the current weights, 103° with the original weights and 113° with that signal muted. The second world already has a different history. Its actual command is 130°. Both miss the opening particle. The ordinary copy still gets 116.05 from other loose food against 58.67.
- [#870, generation three](learning-870.html). At +128 the copy using original strengths takes 23.05 from the opening grain. It gets 161.54 in total. The ordinary copy takes no loose food in this window.

These examples were chosen to illustrate different outcomes. In the same family as #870, ancestor #483 got the opening grain only with its current weights, its child #730 only with original weights, and grandchild #805 in neither world. Each faced a different opportunity. That sequence cannot establish the inheritance of a successful strategy.

## What happened before contact?

Drag across **Change in requested thrust**. Each bar shows how far the strongest affected jet or swimmer command moved on that tick when the ordinary animal used the original weights for one decision. A complete reversal at full power fills the plot. The white cursor follows playback. A blue line marks the earliest feeding contact with the tracked disk, removal by another animal, disappearance or subject death in **either** copy. Mint covers the ticks strictly before that event. If both animals and the particle last through the trial without contact, all 300 ticks count.

The body receives its motor commands before it moves and checks for a meal. A command on the touch tick can still affect the catch, so we count that tick separately. Physical touch includes a mouth that receives no energy. The comparison ends at the first touch even if the particle survives. A neighbor taking a partial share can change the particle without removing it.

Of the 82 clear comparisons, **52** crossed the 5% threshold before this boundary. Another **one** first crossed it on the boundary tick. **Six** crossed it only later, and **23** never did. All five one-sided catches had an earlier change. So did **40 of the 62 comparisons in which neither animal caught the particle**. A changed motor request is weak evidence of directed pursuit on its own. The time available also varies with the outcome, so these counts cannot estimate a causal success rate.

In [#25](learning-25.html) the biggest change before contact was at +105. Jet 2 requested 5.2% power with its current response and 65% with the original response. The grain was already over 30 units away at that moment. The animal eventually caught it at +185. The largest difference of the entire recording occurred at +201. Use **Earlier peak**, **First touch** and **Peak overall** to compare them.

### Animals that had lived entirely on loose food

We checked each subject’s income before the split. Seventeen animals had positive intake from plankton or remains with exactly zero energy from light, live prey and seeds. That describes their recorded diet, without assuming they are specialists. One had both signals wired, giving 18 comparisons. Twelve of the 17 animals had at least one change of 5% before the boundary.

Their current connections produced **six catches against four**, with both extra catches in a single direct line of descent in world 8053. Weighing animals equally by averaging the two tests for #481, mean loose intake was **237.29 versus 257.81**. Five animals earned over one extra unit with current strengths, eight with original strengths and four were within one unit. Only #25 and #952 changed which copy caught the opening particle. Both were food trace tests.

| Four generations, each linked to its recording | Opening tick | First change ≥5% | Opening particle | Loose energy, current / original |
| --- | ---: | ---: | --- | ---: |
| [#25](learning-25.html) | 2,400 | +2 | Current only, +185 | 269.96 / 334.77 |
| [#721, child of #25](learning-721.html) | 2,400 | +7 | Both missed | 150.65 / 221.62 |
| [#766, child of #721](learning-766.html) | 2,400 | +1 | Both missed | 166.04 / 330.27 |
| [#952, child of #766](learning-952.html) | 4,200 | +2 | Current only, +19 | 20.35 / 0 |

In [#952](learning-952.html), jump to +14, then step to +19. Mouth 4 catches the particle while the other copy misses by just 0.22 units. The first three generations were alive at the same opening. They share ancestry and water. Each trial changes only one animal, and leaves its relatives running normally. The two extra catches are one family to investigate, with no independent replication yet.

## Run it on a living animal

In **Ecosystem → Find an organism → Learning**, try **Food trace & propulsion**, **Mouth fringe & propulsion** or **Fang intake & propulsion**. A match needs the corresponding feeding organ, a mobile jet or swimmer and a recurrent brain with that signal wired into its sensory history and a record of original strengths. Zero weights and animals that have never eaten qualify. The finder does not guarantee a particle nearby.

Choose **Run an experiment → Two futures → Test lifetime learning**. Both copies start in the same saved world. The ordinary copy runs freely. In the second copy only the selected animal uses the original strength of the selected signal’s contribution to motor commands. A mouth collects loose particles. A fang draws from a living cell. The fang trial records physical contact and prey intake separately, with no opening grain. Both organs can also eat compatible seeds.

Three compasses ask a different question about **one decision**. In the ordinary copy only, keep the neural state and random draw fixed. Compare the current command with the original-strength and muted versions. A different command does not establish that the animal moved that way. Momentum, fluid, other actuators, obstacles and the rest of its body still matter.

### What changes inside the controller

Each history connection has a reference from when it formed, including any transmitted strength or later growth. Known zero is distinct from a missing reference. For the complete normalized feature vector `x`, rebuild `x_without` with the chosen columns zeroed and mixed products and their shared power limit recomputed. Add this correction to the motor means before sampling in the second world.

```
(original weights − current weights) · (x − x_without)
```

This preserves unrelated terms sharing a mixed column. Incoming readings, recurrent processing, eligibility and learning remain active in both copies. All affected motor means can change. The compasses isolate a single jet or swimmer request. The second world reapplies the correction at each decision, so past changes and any new learning during the trial both count. This comparison cannot remove all lifetime experience, separate inherited behavior from development, or tell whether a particular reward caused a change.

## Six 8× Archipelagos under rules 139

We chose animals using only the opening states at ticks 2,400 and 4,200. Each animal entered at its first qualifying sample. It needed a mouth, propulsion, a recorded controller with fringe or food trace history, room for 10 energy and an intact loose particle with positive stock at an edge gap above zero and at most 12 units from the nearest mouth. We used wrapped distance and broke exact ties by particle slot. The tracked disk is the nearest qualifying one, whether the animal senses it or ever eats it. The comparison verifies its starting slot and physical state in both copies, then keeps the object identity through movement, shrinkage, competing consumers and disappearance. A catch requires a positive transfer to the subject.

We tested each eligible cue separately for 300 ticks. The main comparison excludes three animals already overlapping another loose particle. The [opening census](cue-openings.jsonl) includes every sample, including both empty samples from seed 97213. At tick 4,200 that world had 199 living animals, 78 with mouths, 75 also mobile, 69 also with a recorded recurrent controller, six with suitable wiring and room, and none close enough to an eligible disk.

| Sample | Animals | Fringe / trace comparisons | Changed thrust by ≥5% at least once | Catches, current / original | Mean loose energy, current / original |
| --- | ---: | ---: | ---: | ---: | ---: |
| [6113, 8053, 9461](cue-learning.jsonl) | 39 | 16 / 23 | 30 of 39 | 10 / 9 | 62.41 / 84.81 |
| [38173, 60499, 97213](cue-learning-fresh.jsonl) | 39 | 23 / 20 | 29 of 43 | 8 / 8 | 171.46 / 178.02 |

The change threshold refers to the length of the difference between thrust vectors as a fraction of full thrust on one draw. In the first sample seven targets were caught in both copies, three only with current strengths and two only with original strengths. All five one-sided catches were trace trials. **Four of those five had their largest one-draw change after the winning copy had already eaten the particle.** In the second sample every catch was shared. The median paired difference in loose energy was zero in both samples. More than one additional unit went to the current copy in 6 and 9 comparisons respectively, and to the original-strength copy in 15 and 12.

The comparisons share worlds, families and sometimes particles. Seed 9461 supplied 28 of the first 39. Seven subjects also appeared in the later [cue omission study](FEEDING-CUES.md). Excluding those seven gives 8 versus 6 catches, but selecting by later survival can bias the comparison. In the new sample four animals qualified for both signals. Averaging each animal’s comparisons first gives 172.64 versus 180.28. The sign differs between seeds 38173 and 60499. Including the three animals already touching another disk leaves the catch counts unchanged in both samples. The data give little basis for a general conclusion about the value of learning, especially for rare predation or long-term survival.

## Reproduce

Use [native WebGPU](../README.md#reproduce-a-run) and the [original census saves](SENSORY-FAMILIES.md#reproduce). Generate the [additional three worlds](cue-worlds.jsonl) in a fresh directory. The audit checks opening digests against the archived surveys. Use `--openings` to list the roster without advancing the world.

```sh
node scripts/sample-cue-worlds.mjs artifacts/fresh332
node scripts/audit-cue-learning.mjs artifacts/senses/runs --openings
node scripts/audit-cue-learning.mjs artifacts/fresh332 fresh --openings
node scripts/audit-cue-learning.mjs artifacts/senses/runs original
node scripts/audit-cue-learning.mjs artifacts/fresh332 fresh
node scripts/audit-approach.mjs artifacts/senses/runs artifacts/fresh332
```

The [timing audit](cue-approach.jsonl) replays each of the ten populated openings once, observing all enrolled subjects in the same unaltered world. It verifies opening particles, final world digests, full-window peak magnitudes and times and the counts of threshold crossings against the original 85 paired runs. The second copy’s events come from those paired runs. The [opening census](cue-openings.jsonl) includes lifetime energy by source before any intervention. The six interactive recordings agree with the native audit on the timing windows, counts and tracked catches.

All 85 recorded ordinary continuations matched independent whole-world digests, including continuing past a subject’s death. Rechecking all six branches of the first three examples with capture enabled also matched their native digests. Chrome and native WebGPU agreed on the timing and amount of loose intake and the tracked catches in those three recordings. Across those recordings path lengths differed by up to 0.000000139 units and reserves by up to 0.000000098. Longer cross-runtime runs can diverge.

In four alternating rounds after warmup on an Apple M5 Max with Node 24 and native WebGPU, 300 ticks of #25’s world averaged 2,916 ms without recording and 2,977 ms recording the ordinary comparison. Paired differences ranged from −1.1% to +4.1%. This shared-machine timing excludes restore, hashing, rendering and encoding. Running a second world costs another continuation. The experiment leaves normal evolution rules and the checkpoint format unchanged.
