# What does a new arm contribute?

[Watch a grain pass mouth 4](mouth-47-4.html). Choose **Close-up** and play from **First meal here**. The left animal takes 48.84 energy. On the right the grain passes through. Jump to **Mouth 13**. That arm grew after birth, while a different bud was obstructed. It catches the same grain 45 ticks later.

[![Two copies of animal 47 at the instant mouth 13 recovers the grain](images/mouth-47.jpg)](mouth-47-4.html)

Between contacts the grain shifted 28.85 world units and mouth 13 shifted 1.62. These are shortest distances between positions across a continuous world. Neither copy delivered a new propulsion impulse in that interval. The recording is consistent with food drifting into reach. It gives no evidence that #47 learned to pursue it.

## Try this in your own world

In **Organism → Run an experiment → Two futures**, choose **Block one mouth**. Click a numbered cell on the body. The experiment works on live saves from rules 137 onward, including animals without a brain.

Both worlds simulate the entire population and the water. One mouth in the second world can still touch food, digest compatible seeds and affect the shape of the body. It cannot take energy from plankton or remains. The block follows the physical cell through renumbering and ends when it is lost. Any changes in later reserves, actions, encounters and offspring are allowed to unfold. Closing the comparison returns to the paused original.

The wide gold ring marks the selected mouth. Blue brackets follow the first particle that fed this mouth in the ordinary copy. In the second copy, a blue plus marks intake by another mouth on the same animal. A purple plus marks intake by another animal. The arrows step through contacts and transfers. Each copy stops at death or the selected end tick.

## Six ways to repeat the same 600 ticks

In the 4× Archipelago with seed 8053 under rules 145, #47 began life with four mouths. Two more grew at ticks 1,022 and 1,084. We saved the world at 1,200 and blocked one mouth at a time. Without intervention, #47 took **1,476.99 energy** from loose food through tick 1,800. [All six comparisons](data/mouth-47.csv) started from that save.

| Mouth | Ordinary intake here | Change in total loose food when blocked | Particles later feeding this animal / distinct particles touched at blocked mouth |
| --- | ---: | ---: | ---: |
| 3 | 217.47 | −227.86 | 0 / 1 |
| [4](mouth-47-4.html) | 213.98 | +0.76 | 3 / 4 |
| 5 | 189.37 | −0.15 | 3 / 3 |
| 8 | 339.52 | −395.63 | 0 / 5 |
| [13](mouth-47-13.html) | 227.87 | −292.27 | 0 / 6 |
| 14 | 288.78 | −237.53 | 0 / 5 |

Mouth 13 recovered 158.76 energy across three grains that touched blocked mouth 4. [Blocking 13 itself](mouth-47-13.html) cost the animal more than that arm's own intake. A different early meal can change later movement and which other particles come within reach. The six differences cannot be added together. #47 had one offspring during each comparison.

The linked clips cover ticks 1,245–1,365. At the end of that shorter window blocking mouth 4 had cost 52.84 energy. By tick 1,800 the difference had almost disappeared. The length of the observation matters.

## Who else got the food?

![Mouth 14 is blocked and offspring 190 appears in purple as it takes a grain of plankton](images/mouth-190.jpg)

With mouth 14 blocked, #47 gave birth to #190 at tick 1,415. At 1,602 a grain touched mouth 14. Nine ticks later mouth 5 on #190 took 47.42 energy from that grain. The parent never took this energy. This was a later grain, separate from the first one marked in blue. The experiment establishes where the food went. It gives no indication of deliberate provisioning.

## How often did new cells work?

Across the [four Archipelagos](data/bud-order.csv) through tick 6,500, [40 cells](data/bud-function.csv) grew ahead of an obstructed bud. Seven of eight mouths took loose food. The eighth belonged to #75, which died 35 ticks after placement. None of the four fangs obtained prey or seeds. One of five propulsion cells delivered a measurable push. Exposure times vary, several cells share an owner and the audit measures only food intake and propulsion. A zero for another cell type says nothing about its sensory, structural or metabolic value.

The four silent motors belonged to three animals. None had an active controller on any observed tick after placement. The fifth had a matching output on all 1,204 observed ticks and pushed on 750 of them. These five motors all happened to grow in one world. To separate absence of neural tissue from loss or delayed development, follow each animal from birth and sample other worlds.

### Making room to reproduce

In the 4× Archipelago with seed 1321, #264 grew swimmer 16 at tick 5,297. Its first push came seven ticks later. [Three copies](data/swimmer-264.csv) began at tick 5,400. In one we blocked the swimmer's physical thrust and wake, leaving its commands and their cost in place. In another we kept the first training batch and rolled back later changes to the animal's policy weights. Its prior learning, memory and exploration stayed active.

| Through tick 6,600 | Ordinary | Swimmer 16 blocked | Later updates rolled back |
| --- | ---: | ---: | ---: |
| Distance traveled by center | 113.15 | 66.90 | 129.76 |
| Energy from light | 1,903.00 | 1,727.42 | 1,836.38 |
| Energy from food | 0 | 0 | 87.10 |
| Next direct birth | 5,969 | 6,015 | 5,969 |
| Additional offspring | 1 | 1 | 1 |

At tick 6,000 the blocked copy appeared to have lost a birth. At 5,969 both animals already had more than the required 1,023 energy. The ordinary one found space on its tenth check. With the swimmer blocked, none of 20 checks found space. The next attempt worked on its third check 46 ticks later. The experiment shows a change in when birth was possible. It does not establish that the animal was steering toward open space or that later training helped it reproduce.

The later learning comparison changed the route. The 87.10 energy from food came from [13 paying strikes](data/swimmer-264-bites.csv) by fang 13 on #123 between ticks 6,559 and 6,597. That encounter occurred only after the original 600-tick window. All three copies still ended with the same number of additional offspring.

## Reproduce

Use the [native WebGPU setup](HEADLESS.md). To keep the larger replays out of the project, run the commands in the project root with a separate output directory.

```sh
mkdir -p /tmp/branches
node scripts/audit-bud-function.mjs --csv > /tmp/branches/cells.csv
node scripts/replay-mouth-growth.mjs /tmp/branches --full
node scripts/replay-swimmer-growth.mjs /tmp/branches
```

Open `full-47-14.html` and choose **Offspring #190**. The short recordings compare every overlapping pose, mouth event and reserve against the longer trials. All six ordinary copies match the uninterrupted world digest at tick 1,800. Before the first payment the replay checks the contact number, tick, particle position, size, stock, identity fields, reserve and capacity. Within each copy the tracker follows individual objects. It counts repeated contacts with a particle separately from distinct particles. Another animal's meal counts only after the chosen cell has touched that same particle.

The cell audit checks all four original rules 145 digests. The swimmer test checks its ordinary copy through both 600 and 1,200 ticks against uninterrupted simulation. [The separate timing experiment](BUD-ORDER.md#is-it-worth-waiting-for-space) varies when a second branch can grow. The normal growth rules and save format are unchanged.

On the development Mac, four native WebGPU replays of mouth 4 from tick 1,200 for 300 ticks per copy took 2.64, 3.24, 1.25 and 1.49 seconds. Each measurement includes restoring both worlds and capturing both paths. It excludes initial file reading, serialization and drawing. The four serialized results matched byte for byte. The same experiment in Chrome opened on tick 1,276 and jumped to 1,321 in the live app, offline build and both downloaded replays.
