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

## What feedback did the preceding action receive?

On a new world, open **Organism → Neural activity**. The latest feedback changes as the animal acts. **Last growth or reproduction cost** stays on the most recent interval in which the current brain encountered one of those charges. Its time is the animal’s age at that decision boundary. It can be much earlier than the latest sample.

Growth, direct reproduction, seed formation and pollen release run on their own clocks. A brain can influence the conditions for these events, but it has no command to spend that energy. In rules 98 a recurrent brain using energy feedback receives the following quantity when it closes the previous decision interval.

    reserve change + reserves transferred to offspring + automatic construction and release costs

The body pays the full cost once. Its energy sensors still see the full change. The extra terms enter only the learning signal and are measured from actual spending since the previous decision. Failed builds and failed placements contribute nothing. Provisioning ten offspring at once would enter as the total transfer and the actual overhead charged once. A new controller starts with the current totals. It cannot claim earlier investments.

Movement, ordinary upkeep, damage, predation, food intake and sunlight still change feedback through reserves. A saturated animal can receive no credit for surplus intake. Nothing rewards selecting a particular action, body shape, direction of travel or destination.

### Reading one seed payment

In the 4× CPU Archipelago with seed 1321 under rules 98, select #165 at tick 880. Its previous seed payment appears at age 867. The values below are rounded after calculating feedback.

| Energy in that interval | Amount |
| --- | ---: |
| Change in actual reserves | −449.353 |
| Transferred to the seed | +408.383 |
| Construction paid at fertilization | +40.838 |
| Feedback | −0.131 |

In a separate replay of the earlier policy through tick 1,200, 155 of 95,678 feedback intervals contained these charges. In 60 of those the old feedback was below −0.01 and the corrected value on the same events exceeded +0.01. Removing this source of negative feedback can change propulsion, survival and later births in either direction. A change in the learning signal by itself gives no evidence of an evolutionary advantage.

## Learning with full reserves

In new worlds from rules 101, compare **Expected before acting** and **Last energy feedback** under **Neural activity**. Both describe the same interval. The expected change is the brain’s recent average feedback, limited by the storage space available when it issued the command. A negative estimate stays negative. The readings round separately.

Suppose the average gain is 2 units but the animal has room for only 0.25. Storing 0.25 meets the estimate. Losing 1 produces a difference of −1.25. If the animal starts full, usually gains energy and stays full with zero feedback, the difference is zero. A meal, an injury or new storage capacity arriving after the decision cannot change that estimate.

The difference informs immediate and delayed learning, including sensory memory. Earlier choices may receive different credit when a later interval starts full. A decision made during a quiet spell can still receive credit for a later event. The running mean and the scale used to normalize the training step still use the original feedback and its uncapped average. This avoids magnifying the next small cost simply because so many estimates were zero. The simulation changes neither the animal's physical reserves nor the energy readings it senses.

In two independent runs of 4× CPU Archipelago seed 1321 through tick 1,800, rules 100 produced 698 ten-tick training windows spent entirely at capacity with zero feedback. All 698 changed recurrent weights. With rules 101, all 679 such windows left those weights alone and retained the trace of prior choices. The populations diverged. These counts measure a change in learning, not a survival benefit.

In a separate paired check, the same three animals each continued for 1,200 ticks from a saved state. Only the selected controller used the new estimate. All three survived in both branches with the same number of children. Two ended farther from the starting point and one ended closer. Motion includes drift. These trials do not establish purposeful navigation.

## Following a life path

Select an animal in a world started under rules 99 or later. In **Organism → Body motion**, choose **Show life path**. The camera frames its travels. Blue shows the trip from birth until the first live offspring. Green shows subsequent travel. Labels give ages in ticks. Click **Return to organism** to follow it again. A first-child marker locates the parent at admission, even if its seed sprouted on another island. The seed’s journey before germination is a separate map.

One body length is the maximum distance between the outer edges of two cells at birth, including the single-cell case. It remains fixed as the body grows or sheds tissue.

- **Path length** sums changes in the mean position of all living cells, using the nearest image across each world edge.
- **Farthest** retains the largest straight-line distance from birth by the shortest route around the world. A complete lap adds to path length even if the animal comes home.
- **By first child** freezes that maximum as of the first birth. It can be much greater than the distance from home at that moment.

The marker positions, exact sums and maximum are independent of display sampling. The map starts with one sample every 12 ticks. At 64 intervals it keeps every second sample and doubles the spacing. The marker for the greatest excursion and the first-child site survive that change. The map joins samples by straight segments, so small loops may disappear. Saved worlds retain this bounded history for each living body. The live display receives the path only for the selected animal.

An example from 4× CPU Archipelago, seed 1321, rules 99, is #33. At age 1,500 it had traveled 10.61 body lengths and reached 2.86 from birth. #128 reached only 0.46 lengths by its first child but reached 8.13 by age 4,200. Neither measurement isolates swimming. Shape changes, drift and contacts also move the center. The speed dial above the path uses the mass-weighted instantaneous velocity.
