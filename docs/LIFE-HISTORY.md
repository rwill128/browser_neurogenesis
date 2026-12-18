# How much time did this organism have to learn?

Start a new world and select a living animal. **Organism → Life history** shows the choices its brain has made and the learning updates that followed. After it has a child, the left column holds the counts at that first birth. The right column keeps advancing. Click the child’s number to follow it if it is still alive.

- **Age in ticks** starts at admission to the living population. Dormancy does not count. The clock in the viewer advances a simulated second every 60 ticks. At 30 ticks per wall second, 900 ticks take 30 seconds to watch.
- **Decision ticks** count each tick on which the controller samples one or more new actions. Repeating a held command adds nothing. A fresh choice may produce little force.
- **Learning updates** count recurrent training steps with a nonzero gradient. The controller can collect ten feedback rows without an update. The lifetime count survives remodeling, loss of a controller and growth of a replacement. Neural activity reports the current brain’s count separately.
- **At first child** means an actual direct birth or a seed sprouting for either living parent. The first admitted sibling supplies the link. Releasing pollen and provisioning an embryo are earlier, distinct events. A pollen donor may keep learning between release and germination. Its later changes cannot have traveled in the original grain.

## Comparing newborns across generations

Open **Ecosystem → Time to first child** in a new world. Select a bar to follow everyone born during those 600 ticks, including seedlings and animals that have since died. Starting organisms are excluded. Each individual gets up to 1,800 ticks **from its own birth**. The first child, death before having a child, or reaching that age without offspring closes the observation. Someone who first becomes a parent later still counts as childless at 1,800.

The collapsed panel uses the most recent complete group with births. Look at the share still being tracked before comparing younger groups. Early parents can make an unfinished group look unusually fast. The three medians include only those who had a child during observation. Zero updates can mean a body lacked a working controller at the time. Even many updates cannot tell you whether learning helped it survive.

In one 4× Archipelago run with seed 1321 on the CPU, 34 newborns entered from ticks 6,001 through 6,600. By tick 8,400, 22 had a child, five died before having one and seven reached age 1,800 without one. The 22 parents had a median age of 930 ticks, 853 decision ticks and 85.5 learning updates at first child. Four had no updates. At 30 ticks per wall second the median wait was 31 seconds. These numbers describe one group in one run.

World saves keep unfinished observations and the latest six complete groups. Recordings retain the picture at each captured tick. Worlds and recordings created before this survey lack the birth histories needed to reconstruct it.

## A controller can come late

Use **Repeatable CPU run**, Archipelago, 4×, seed 1321, rules 96. Leave the water and controls alone. Two direct descendants of #177 began with the same seven roles in order, including three photosynthetic cells, an eye and three propulsive cells. Neither had a neuron. Their geometry and surroundings differed.

| Event | #294 | #321 |
| --- | ---: | ---: |
| Birth tick | 4,195 | 4,706 |
| Age at first fresh choice | 402 | 1,728 |
| Age at first learning update | 412 | 1,738 |
| Age at first child | 723 | 590 |
| Decision ticks by first child | 194 | 0 |
| Learning updates by first child | 32 | 0 |

At world tick 6,433, #321 already had two children. One tick later the controller first sampled an action. It had completed ten updates when the third child arrived at tick 6,543. In the same world, #186 sprouted at tick 1,143 and had its first child 772 ticks later, after 386 decision ticks and 77 updates. The simulation permits all of these sequences. No brain or minimum number of decisions is required to reproduce.

## What changed in rules 96

A new organism begins at the start of its reproductive cycle. The starting population no longer draws a head start. The inherited timing gene now contributes four times its value to the base wait. The existing surcharge for tissue mass and growing parts remains. A bud can lengthen a cycle. A small body can still mature sooner, without bypassing the shared development time. A full cycle opens direct reproduction if the animal has enough energy, space and local resources. A successful direct brood or provisioning a seed restarts it.

Pollen can be released during 30–85% of the wait. The release hazard per tick is multiplied by the former wait divided by the new wait, preserving the integrated hazard over a complete eligible window at fixed anatomy, apart from rounding to whole ticks. Receptivity still depends on allocation and energy. Donating pollen leaves the donor’s clock running.

Each cell can store 100 energy instead of 25. Starting reserves and offspring provision scale with capacity. Reproductive costs are paid by the parents. Intake, work and maintenance rates per tick remain the same, so a single meal fills less of a large reserve. Cell lifetimes now start between 4,640 and 6,440 ticks. The initial growth stages follow that longer span. Individual structures can still appear early, break or be replaced. A whole animal has no separate expiry timer. Physics, sensory sampling, action scheduling, feedback cadence, germination and water transport keep their own time scales. Earlier saves keep the rules they started with.

## Comparing the two clocks

In CPU 4× Archipelago seed 1321, the 176 starting organisms had matching starting positions, organ sequences and energy fractions. By tick 4,200 the median observed time alive went from 99.5 to 366.5 ticks, and the median recurrent updates went from 9 to 36. Twelve of the new starting animals were still alive. Among the 15 starting IDs with an admitted child in both runs by this time, median age at that first child rose from 212 to 1,132 ticks. Their median decision ticks rose from 112 to 793, and their median learning updates from 21 to 113.

The first 20 newborns after the start of each run were followed for 3,000 ticks or until death. These are different animals and families. The first-child medians below include only those that reproduced during that window.

| Observation | Rules 95 | Rules 96 |
| --- | ---: | ---: |
| Survived to age 3,000 | 0/20 | 15/20 |
| Had a child | 14/20 | 18/20 |
| Age at first child, median ticks | 468.5 | 980.5 |
| Time to watch at 30 ticks/s | 15.6 s | 32.7 s |
| Decision ticks by first child | 468.5 | 827 |
| Learning updates by first child | 46.5 | 96 |

Across all 175 new animals admitted by tick 5,400 under rules 96, 75 survived to age 3,000. Of 108 with a child in that window, 13 had never run a controller before the birth. A count of updates alone cannot establish that learning improved survival, navigation or reproduction.

In separate full WebGPU runs at tick 12,000, 4× seed 1321 went from 855 living organisms to 360 and 8× seed 7319 went from 1,260 to 387. A trial with a fivefold increase of the entire wait and triple storage left only two animals at tick 15,000 on the latter map. The chosen timing left 516. Some compact worlds remained dominated by one bank. These examples compare combined changes over limited horizons. They give no guarantee of long-term survival.
