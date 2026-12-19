# What did learning change for one family?

The [follow-up on finding plankton](FORAGING.md) replays individual encounters, changes only the food signals reaching a chosen animal and compares its acquired weights with the exact ones it received at birth.

At tick 9,600 in an 8× Archipelago, 508 animals were alive. Just three had eaten food during their lives and gained exactly zero energy from sunlight. They belonged to three consecutive generations. Each had four eyes connected to a recurrent controller, a jet, at least one swimmer and several mouths. None had eaten a seed or taken energy by predation yet.

We used the [same world](ARCHIPELAGO.md#two-families-in-the-same-sea) as the two contrasting shelf examples. Selection used the original save before inspecting the outcomes below. These are three related animals in one place, so a shared response could reflect a single inherited trait or environment.

| Animal | Parent | Age | Mouths | Prior decision ticks | Prior recurrent updates | Energy from eating |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| #966 | #883 × #810 | 4,428 | 3 | 4,428 | 442 | 4,061 |
| #1354 | #966 | 1,610 | 4 | 1,610 | 160 | 1,492 |
| #1509 | #1354 | 682 | 3 | 682 | 68 | 260 |

## Let the same animal live twice

Run the entire world forward normally. Reload it, turn on measurement, and copy the learned parameters back unchanged after training. Require this control to match the first run byte for byte. Then reload once per subject. After its first completed batch, withhold further changes to that animal's motor policy. Every other animal, including its offspring, continues learning.

The first shared batch settles actions already in the buffer. The two branches retain earlier learning, inherited coefficients, sensory history, eligibility traces, hidden state, ongoing forecasts and the same keyed exploration process. Traces can still span the split. Physical development and replacement of the active controller continue in both worlds. The comparison follows the living individual through those changes.

The [replay command](../scripts/replay-learning.mjs) runs the trainer and restores recurrent, local tissue and temporal projection coefficients in place before the next forward pass. It checks each fresh sample against the exploration draw for that animal, age and actuator port. A changed sample can still mean the same action. The experiment also records the reaction impulse the physical body receives after the water accepts the motor's request. Several impulses can cancel. Travel includes drift and changes in the center of the living cells during growth or loss.

### Outcome over the first 1,200 ticks

Each pair gives **ordinary learning / further updates withheld**. Energy is gross intake from eating, including seeds. The path is measured in world units. Death ends the subject's measurements. The ocean continues to tick 10,800 in every run.

| Animal | First changed recoil | First changed eating total | Energy from eating | Path length | Direct births |
| --- | ---: | ---: | ---: | ---: | ---: |
| #966 | 9,613 | 9,781 | 437 / 271 | 247 / 163 | 0 / 0 |
| #1354 | 9,611 | 9,786 | 932 / 986 | 266 / 208 | 1 / 1 |
| #1509 | 9,619 | 9,657 | 34 / 69 | 42 / 62 | 0 / 0 |

All three received the same sequence of exploration draws while both versions were observed. In each case, the first withheld change affected a sample, the body's recoil and its position on the same tick. Food intake diverged later. Several changes can contribute to a later encounter.

* **#966** gained 166.5 more energy from eating yet finished with almost identical reserves, 293.87 and 293.60. The number of ticks with intake fell from 118 to 47. Repeated small bites and a large meal have different effects on those counts.
* **#1354** gained 143.28 energy from seeds with learning and 66.39 without further updates. Its total intake was lower with learning. Both versions transferred 546 energy to offspring.
* **#1509** died at tick 9,830 with learning and at 10,048 without further updates. Its shorter exposure matters for both travel and intake.

### Following the children

Both versions of #1354 reproduced. The child in the ordinary world arrived only ten ticks before the comparison ended. In the other world a child had arrived 692 ticks before the cutoff. A census at that moment gives the two children very different opportunities to die. We extended all five runs to tick 12,000 after seeing the first outcome.

| Outcome for #1354 | Ordinary learning | Further updates withheld |
| --- | --- | --- |
| Parent at tick 12,000 | Died at 11,171 | Alive with 604 reserve |
| Direct child | #1822 at 10,790 | #1703 at 10,108 |
| Child at age 600 | Alive | Died at age 473 |
| Child at age 1,200 | Alive | Already dead |

The other parent, #966, died at the same tick in both worlds, 11,526. The larger early intake did not buy extra time. These outcomes show that online updates can change movement, encounters and subsequent reproduction. They do not establish that a particular visual cue caused a successful approach or that learning generally improves survival.

### A later census in the ordinary world

In the unmodified continuation, #1822 lived until tick 17,111 and contributed to six births, five directly and one through pollen. At tick 19,200 we could trace eight living descendants back to #1822 through the recorded admissions. Seven had gained energy entirely from eating and the eighth was 25 ticks old with no intake. The longest chain was #966 → #1354 → #1822 → #2816 → #3151 → #3358 → #3546. No version with updates withheld was followed this far.

Meanwhile, the [two families pictured on contrasting shelves](ARCHIPELAGO.md#two-families-in-the-same-sea) had no living descendants in the record that started at tick 9,600. A dormant embryo or an earlier relative outside that record could still contribute. The presence of a new family in a suitable habitat does not guarantee that it will persist.

## Reproduce a comparison

Use a save with rules 99 or later and one or more living animals with recurrent motor outputs. Make a fresh directory name for recordings. Use the same backend as the save, omitting `--native-gpu` for CPU. The [headless runner](HEADLESS.md) can create a save from seed 1321 at 8× in the Archipelago. This experiment used rules 103 on native WebGPU. Device and runtime differences can change which animals are present.

```sh
node scripts/replay-learning.mjs --resume WORLD.ngz --native-gpu \
  --id 966 --id 1354 --id 1509 --ticks 2400 \
  --record-dir ./paired --every 120 > comparison.json
```

Omit both recording options for numerical results only. For the first comparison use `--ticks 1200`. In the Observatory open `active.ngv` and then `frozen-1354.ngv` and inspect #1354 at the same sample in each. The entire map is available. Each recording includes the start, every requested sample and the endpoint. An event between samples can be absent from the recording. The measurements run every tick.

The command reports the first differences while both versions were under observation. A null entry means there was no such difference in that interval. A frozen branch's changed batch count describes changes it prevented. Child records distinguish direct births, seed parents and pollen donors. A contribution made before the save may germinate later, even after death. The later commitment count excludes the first affected tick because some reproductive events run before motor control. The same new ID can refer to different children once worlds diverge.

The SHA-256 of the uncompressed initial checkpoint was `b3e18fb4f15198b657a34d9ff8e5ad837dba3bca9e7b1a82909a4085f3f08754`. The ordinary and instrumented controls matched at tick 10,800 (`ebc0b42638a43b736919ba60784f52f12fe82eea4986e5cdf542fa3723e728b3`) and again at tick 12,000 (`da6756023c2edb8d170eae2d5cea32636b4efb537b5ef595acd75a3e4b48ca3c`).
