# Which senses changed this stroke?

In Archipelago 6113, animal #159 had two mouths, two swimmers and no fangs. At tick 600 it asked swimmer 11 for 55% effort at 171°. When the same decision was replayed without the influence of recent water flow on that swimmer, it asked for 79% at 202°. Both requests came from the same anatomy, recurrent state and random draw.

![The highlighted swimmer on #159 and the same decision without individual groups of recent sensations](images/history-159.jpg)

Choose **Ecosystem → Find an organism → Learning → Multiple senses in memory**. A match has at least two groups with actual input slots and motor outputs in the [sensory history pathway](SENSORY-HISTORY.md). A new link starts at zero. The finder includes animals that have yet to learn anything. Growth can add connections and loss of tissue can remove them.

Open a match. In **Sensory history**, press **Track command** to pin the actuator. Compare the gold rows with **Actual**. Each removes one group of recent changes after normalization, holds the other receptor values fixed, and recalculates mixed signals. The recurrent brain still receives its inputs. **Muted** removes this whole pathway. Two effects can cancel or depend on the same combination. Their sizes need not add up. The display favors a command for which two separate omissions each change the request by at least 5% of full scale. Direction counts toward the difference.

## Did it help the animal?

You can now [follow separate signals into later encounters](FEEDING-CUES.md). The inspector separates mouth fringe, mouth intake, fang intake, pressure and touch within the broader contact group. **Two futures** can mute one of these across a full continuation.

We returned to tick 599 and changed just the magnitude and bearing means for that swimmer’s next draw. We let the whole world continue, including normal learning and feedback. The ordinary run matched the original world digest at 600. The interventions agreed with the viewer to within 10⁻¹² on both effort and angle in radians.

| History withheld for one stroke | Effort | Bearing | Largest separation of body centers from ordinary | Death tick |
| --- | ---: | ---: | ---: | ---: |
| None | 55.1% | 171° | 0 | 702 |
| Flow | 79.0% | 202° | 0.477 | 703 |
| Membrane response and food trace | 47.5% | 177° | 0.238 | 703 |
| Both groups | 74.7% | 208° | 0.439 | 702 |
| Food trace and its change only | 55.1% | 171° | 0.000002 | 702 |
| Membrane exchange only | 47.5% | 177° | 0.238 | 703 |

[All six continuations](stroke-159.jsonl) ended without a loose meal after the split. The gap uses world units at shared living ticks. The chemical effect here came almost entirely from local nutrient exchange potential. This cell reading can change with membrane physiology and conditions in the water. The animal had 59 sensory learning updates and no inherited changes. These connections influenced a movement, but the example gives no evidence that the animal was pursuing food or benefited from its decision.

## What can evolve?

Rules 139 allow nine independently inherited groups of recent sensory changes. They cover local pigment, target color, contact and feeding, flow, light, sight, target position, posture and membrane chemistry. The physical sensors still determine which readings exist. A [mouth](CONTACT-FEEDING.md) can sense nearby particles with its fringe. A fang lacks that fringe. Each reports its own intake, including a compatible seed meal. An intake signal alone carries no food category.

Each starting switch has the earlier 10% chance of being on. The expected count stays at 0.9. The chance of having no switches rises from 10% to 38.74%, and the chance of two or more rises from zero to 22.52%. This applies only to the short pathway from sensory history to motor commands. The ordinary recurrent network still processes the animal’s available senses.

A pollinated embryo takes each switch independently from one parent or the other, including when mutation is disabled. Timing, rate, retention and the recipe for mixing inputs travel with the selected neural parent. Its weights remain in the original layout until the child can match their named receptors and motors. Unmatched connections start at zero. A matching connection can remain dormant until growth supplies its endpoints. Ordinary mutation follows segregation. Direct offspring retain the single-parent inheritance mechanism.

The founding draw uses the same single random number as before. Assortment uses a separate stream keyed by the pollen donor and release tick. The two changes leave unrelated draws in place. Their effects on later movement, feeding and reproduction can quickly change who lives in the world. Existing saves keep their earlier rules.

## Three 8× Archipelagos

In [the census](sensory-families.jsonl), each of 6113, 8053 and 9461 began with 704 animals. The two versions opened with the same 577 mouth-only animals, 623 fang-only animals and 485 with both, summed over the three seeds. Rules 139 opened with 485 animals with multiple history groups and 798 with none. The earlier version had zero and 206 respectively. The actual number of trainable history connections fell from 372,505 to 349,298. The same expected switch count does not imply equal wiring cost.

At tick 6,000 the counts below are living descendants with multiple expressed groups divided by all living descendants with a recurrent core and at least one motor output. Each column tracks a separate simulation.

| Seed | Earlier rules | New pollen only | New starting variation only | Both changes |
| --- | ---: | ---: | ---: | ---: |
| 6113 | 14 / 160 | 14 / 170 | 54 / 205 | 37 / 213 |
| 8053 | 32 / 206 | 51 / 276 | 69 / 306 | 87 / 337 |
| 9461 | 42 / 249 | 61 / 251 | 92 / 238 | 67 / 264 |
| Total | 88 / 615 | 126 / 697 | 215 / 749 | 191 / 814 |

The [two intermediate experiments](sensory-controls.jsonl) changed only the initial switches before the first step, recompiling their zero-weight connections. Every encoded starting body matched the corresponding source body byte for byte. The rock positions and random state also matched. The “founders” value names the starting rules and “rules” governs the subsequent simulation. Changing the starting distribution increased the share of multi-group descendants in all three comparisons with the old pollination rule. The effect of pollen segregation varied. It can separate existing combinations as well as assemble new ones, and other differences accumulate once the worlds diverge.

Among the seed-born subset, 18 of 90 had multiple groups under the earlier rules and 37 of 127 under the new rules. One pairing remained rare. Nine mobile mouth-bearing animals began with flow and membrane history together in the new worlds. At the final census none of the 477 mobile mouth-bearing animals had both. The pairing was absent at every census in the earlier worlds. A census can miss animals born between samples.

At ticks 600, 2,400, 4,200 and 6,000 we [reopened 24 saves](sensory-commands.jsonl). All 2,064 sampled motor means checked against the restored weights and observations matched exactly. With the earlier rules, 23 of 125 animal observations with multiple groups and an inspectable command had a single command change by at least 5% when either of two groups was withheld separately. With the new rules it was 49 of 400. These represent 17 and 44 distinct individuals. The absolute number rose while the fraction within this group fell. Animals recur across samples and share ancestry. The counts cannot establish a fitness advantage.

The six unmodified runs used native WebGPU for water and included readback at every step. Aggregate throughput was 102.5 ticks/s under rules 138 and 95.1 under 139. Elapsed time per living cell per tick was 4.58 and 4.54 microseconds respectively. Timings exclude loading, saving, drawing and census work. Populations diverged and some runs shared the machine with other tests. Treat these as operating measurements.

## Reproduce

Use the native WebGPU environment described in the [project guide](../README.md#reproduce-a-run). The first command writes full saves under a fresh directory. The last command reconstructs the starting world from its seed.

```sh
mkdir -p artifacts/senses
node scripts/sensory-families.mjs artifacts/senses/runs > artifacts/senses/census.jsonl
node scripts/measure-family-commands.mjs artifacts/senses/runs artifacts/senses/census.jsonl
node scripts/separate-family-rules.mjs 138
node scripts/separate-family-rules.mjs 139
node scripts/replay-one-stroke.mjs
```
