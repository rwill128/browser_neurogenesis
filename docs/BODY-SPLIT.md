# The swimmer that stayed attached

At tick 15,620 in Archipelago 1333, a neuron reached the end of its life. Its owner, #4271, lost an eye, a swimmer and another neuron in the same tick. All three had grown since birth. They were still within their lifetimes, but their only connection to the rest of the animal ran through that neuron.

![A gold cross marks the expired neuron and three violet rings show the branch that detached](images/body-split.jpg)

**Ecosystem → See split** takes you to a living animal that recently lost a branch. The diagram shows its cells and springs immediately before the split. The largest connected piece stayed together. The number beside the diagram counts cells at that instant, even if the body has since grown. Reserve loss includes energy above the smaller body's capacity. Detached tissue can also become food. You cannot infer the energy of the food from this number.

In Natural at 125% zoom or closer, the marks stay where it happened. They fade over 54 ticks, or 120 for the selected animal. Reduced motion hides the marks. The diagram stays in the live inspector while you keep that animal selected, until another split replaces it. Pause and go back to Ecosystem to cycle through other survivors. **Cell support** lets you test a possible future split.

A viewer observing rules 158 or newer retains up to 16 splits from the last 240 ticks, including animals that since died. Only survivors are offered for following. A world save starts a fresh observation when loaded. A recorded frame can include the recent list, subject to the recording size limit. Seeking shows only what the frame captured. The observation has no effect on the springs, reserves, controller or saved world.

## When a branch takes a grip with it

In 24× Archipelago 1341, a repulsor on #41507 grew from an emitter. At 25,795 the emitter wore out. The repulsor was only 4,302 ticks old, well below its wear limit of 6,403. Losing the emitter cut its last connection to the body.

![The expired emitter sits between the remaining eight cells and Repulsor 10. The detached tip sent 144.05 energy and received 8.66.](images/grip-split.png)

The repulsor had been attached to a jet on #28330 since tick 23,849. At 25,794 it sent another 0.06556 energy. One tick later that connection was gone. Earlier, the same tip had received 166.29 energy from a different animal, #43713. The two encounters did not overlap. These totals cannot tell us where a particular unit of energy came from.

**See split** now flags lost grips. Numbers on the diagram identify the cells immediately before the cut. Each listed grip reports total energy received and sent over its own uninterrupted lifetime. The separate drop in body reserves measures the cost of the split itself. A grip can end even if no energy ever passed through it.

The viewer checks which removed cells were attached at the end of the preceding tick. It matches the actual cells even if the other body has already lost or renumbered its own cells. A partner might also have died or detached on the same tick. The feature covers splits that shed a branch. Simple wear of an end cell and release without a split do not produce this panel. Older recordings lack these details.

## What if the arm had another connection?

![The original body, the body with a second path around the missing neuron, and a control with another spring on the same side](images/three-springs.jpg)

These three views show tick 15,638. The middle copy kept the branch. Its swimmer was still gripping #4755. Over the 340 ticks after the neuron expired, the swimmer pushed water on 305 ticks and drew 17.47 energy through the grip. It stayed attached on all 340 ticks. Neither end washed the other. The eye detected something on 324 ticks. The eye's activity alone cannot establish that it guided the swimmer.

Together the body's swimmers delivered 25.31 units of impulse to water, compared with 20.33 in the original and 19.97 with the comparison spring. The center of the body traveled **less** with the retained arm, 17.01 units versus 24.47 and 24.61. Currents, attachment and changes of shape all affect that measurement. The original center jumped 6.77 units on the split tick alone, before this travel interval.

## Four independent 12× worlds

We started at tick 15,000 in each world and ran three separate continuations through 15,960. Each row follows one opening animal. Triples are in the order **original / same-side spring / spring across the joint**. Loss is the reserve debit attributable to shedding on the tick the selected joint disappeared. The timing can differ among copies.

| Archipelago and individual | Initial cells | Tick of loss | Extra cells retained at that instant | Reserve loss | Living cells at 15,960 |
| --- | ---: | --- | --- | --- | --- |
| 1330 #4022 | 14 | 15,375 in all | 0 / 0 / 2 | 390.20 / 390.35 / 195.55 | 8 / 8 / 7 |
| 1331 #3368 | 16 | 15,351 / 15,372 / 15,333 | 0 / 0 / 2 | 40.08 / 44.30 / 0 | 6 / 11 / 7 |
| 1332 #4572 | 24 | 15,086 in all | 0 / 0 / 3 | 51.28 / 51.30 / 0 | 0 / 0 / 0 |
| 1333 #4271 | 11 | 15,620 in all | 0 / 0 / 3 | 188.36 / 188.86 / 0 | 8 / 8 / 12 |

- #4022 lost the two extra cells at 15,722, a reprieve of 347 ticks. All three copies had one direct child, first in the supported copy at 15,746. None of those children reproduced in the window.
- #3368 kept a mouth and emitter. The mouth collected no food after the split. This copy ended with 166.87 energy, versus 204.40 in the original and 330.50 with the same-side spring.
- #4572 kept two neurons and an eye. That eye registered no sightings. The supported animal died at 15,276, twenty ticks before the others. All its offspring came from seeds fertilized before the fork, at 11,734 and 12,135. The second seed also sprouted in the same-side control. One first-seed offspring reproduced in each modified world.
- #4271 finished with 639.09 energy, versus 535.34 and 536.86. No copy reproduced. No copy of #3368 reproduced either.

### Selection and limits

Of 7,257 animals, 16 had a matching pair of spans before full clearance checks. Eleven passed both. The selector required an inherited cell with at most 1,200 wear ticks left, at least 120 before the next predicted loss after it, and at least two additional cells at risk. These are estimates before further renewal. Both proposed spans had to fit in 4–9 units and agree in length within 0.5. The shortest clear local span across the joint had to keep at least two extra cells connected. Both it and the comparison link needed to clear the animal itself, foreign bodies and rocks at the fork. We took the eligible joint with least remaining wear in each world, breaking ties by ID.

The intervention added one passive spring at its current length at the opening. Both added springs used the same material within each world. The same-side control joins two cells in a single future piece. Neither modification changed the inherited blueprint or charged construction energy. Both can change movement, circulation, later growth, contact and renewal before the loss. Each world continues to simulate every animal. These deliberately selected examples establish a physical possibility. They do not estimate prevalence, the value of an inherited trait or an advantage to larger bodies generally.

### Repeat the measurements

Use Chrome, WebGPU, playwright-core and FFmpeg. Start with fresh directories. For 1330 and 1331 use rules 158, for 1332 and 1333 use 159. The film commands below use 1333. Use the same archive for each arm.

```sh
node scripts/clasp-evolution.mjs islands 12 1333 15000 3000 --rules=159
node scripts/replay-brace.mjs islands/tick-15000.ngz 960 observations
for arm in original control support
do
  node scripts/record-basin.mjs --resume islands/tick-15000.ngz --brace "$arm" \
    --camera follow --follow 4271 --start 554 --ticks-per-frame 1 --span 53 \
    --seconds 10 --fps 16 --width 1024 --height 768 --out "$arm.mp4" --metadata "$arm.json"
done
```

In the JSON, `slot` on a contact or an activity record matches `branch[].index` in the opening mesh. A branch is a fixed set of cells. Later additions are excluded. `afterLoss` starts after the loss tick because muscle and sensory work precede senescence. A cell's disappearance during that tick does not erase work already done. Positive contact flow means the branch sent energy. `frames` ends with the last live body sample. The replay follows births through the full window, including sprouts after a parent died. The film and parallel observation agreed on cell count, branch count, joint presence, loss tick and extra spring presence on all 480 recorded frames. Treated worlds cannot be resumed from this experiment.
