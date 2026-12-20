# What can a fang reach?

At tick 4,892, animal #775 still had 707.11 energy. Its second cell had only 1.17 left for a fang to take. All six payments in the preceding six steps had gone to the same sibling, #833.

![The struck cell is ringed in orange in Cell reserves. It holds 1.17 while the fullest cell holds 44.82.](images/local-reserves.jpg)

In a new world choose **Ecosystem → Population → Watch bite**. Follow the animal that lost energy. **Organism → Recent bites** shows the direction of transfer. **Cell reserves** shows each live cell just after contact, when the difference between the highest and lowest amounts reaches 0.01. The fraction of each circle filled compares its reserve with the fullest cell. The orange ring follows the lowest reading, which can move to another cell. Earlier saves retain their original feeding rules.

## A finite meal

Rules 110 keep [the contact solver](FANG-LOADS.md). The rounded projection has a measurable width and direction. A joint can move the tip even if the cell centers barely move. A stationary or separating tip supplies no work. While the tip presses inward, friction can contribute additional wear. Hardness increases the work required at every width. The simulator stores one coating thickness per cell and has no representation of a crack.

The change is what can be taken **after** the layer gives way. Rules 109 capped the amount per tick and drew it from the entire body. Now each cell initially holds an equal share of the animal's available energy. The first payment materializes those shares. Only the cell in contact pays. Two attackers hitting one cell in the same step draw from the same balance, in the established geometric order.

The [withdrawal calculation](../sim-server/public/full-sim/js/classes/livingSurface.mjs) multiplies the local balance by two fractions.

- The first is feeding strength divided by the maximum base plus bonus, adjusted for local dye and the fang's own coating, capped at one. The inherited gene for tip width also contributes to feeding strength. The two traits remain coupled.
- The second is 1 − exp(−work remaining after coating loss / (0.00025 × contact diameter)). This is a chosen extraction curve. Motion can enable a transfer. The energy received must already be present in the victim.

The victim's opening stock and the receiver's available room still bound the total transfer. An animal cannot hand on a meal received during that same contact pass. The ordinary accounting for storage still applies. In the [controlled width test](../node-harness/tests/cellMeals.test.mjs) a straight impact at the same work with diameters 1.496 and 2.424 produced 1.62 times as much wear with the smaller diameter, at both tested hardnesses. A sideways glide without approach produced zero wear.

## Refilling through the body

At the next contact pass the [distribution](../sim-server/public/full-sim/js/engine/circulation.mjs) reconciles with the current body total. Net expenses reduce shares proportionally. Net gains fill available space. A missing cell cannot create or destroy energy in this distribution. A full body, an above-capacity newborn or a body with no previous positive balances divides the stock equally.

Each live spring then exchanges a fraction of the difference between its endpoints, simultaneously across the mesh. The fraction is ⅛ × min(1, (sum of radii / distance)²) divided by the larger endpoint degree. The degree divisor bounds total outgoing flow. This step runs even on an unarmed animal far from any attacker. Reserves survive saves, replay and camera changes. Children inherit no parental depletion pattern.

This is a distribution of access for biting. Light, meals, maintenance and reproduction still use a whole-body energy budget. A gain can refill an isolated cell through that budget. The links do not model blood vessels or directional pumps.

Two replays withheld only the victim's exchange along springs **after** the first transfer. Other tissues and all other animals still ran.

| Seed 7319, 8× Archipelago | Ordinary | Exchange withheld |
| --- | ---: | ---: |
| #755 cell 6 just after #824 took 48.66 at tick 3,995 | 31.49 | 31.49 |
| Same cell at tick 4,010 | 49.04 | 32.30 |
| #755 total at tick 4,010 | 675.40 | 675.40 |
| #775 cell 2 just after #833 took 20.49 at tick 4,887 | 24.17 | 24.17 |
| Cumulative payments to #833 through tick 4,925 | 60.43 | 44.62 |

In the second ordinary replay the first six meals were 20.49, 12.28, 6.44, 3.90, 1.96 and 1.21. The withdrawal ledger checks every payment against the local balance. The ordinary recording and the independently audited continuation through tick 4,925 had identical full state digests.

## Did the animal learn to do it?

Both animals were direct children of #22. The replay starts with the fang already in reach. Across ticks 4,878–5,557 the fang of #833 reached the same neuron on #775 on 610 ticks. On 399 ticks there was inward motion and on 284 energy changed hands. Total intake from #775 was 307.63.

In a separate continuation we disconnected only #833's mechanical outputs after tick 4,877. This interrupted jet and swimmer recoil and wake, direct pulls, active shortening and grip. The animal retained its momentum, sensing, controller, command costs and passive body. The two siblings still touched on 292 ticks versus 166 in the ordinary continuation. Yet the fang reached #775 on just 54 ticks and took 50.93. The other animal was actively pulling too. The intervention identifies a contribution of active motion to alignment in this encounter. It does not isolate which motor mattered or tell us how they first met.

The [learning replay](../scripts/replay-fang-learning.mjs) compares the controller at tick 4,877 with its own weights at tick 4,532, immediately after the last change in sensory wiring. Three earlier growth events prevent a direct comparison with the birth network. The matched interval covers 35 updates. We kept the later pose, recurrent state, history and world fixed at the fork. In both frozen branches training ran but parameter writes were reverted. Each row pairs identical motor noise keys within this one animal. Other animals retained their own noise.

| Motor noise | Normal learning | Frozen at 4,877 | Frozen at 4,532 |
| --- | ---: | ---: | ---: |
| Original | 307.63 | 304.27 | 316.27 |
| 1 | 217.01 | 232.12 | 288.97 |
| 2 | 0 | 0 | 248.24 |
| 3 | 62.80 | 154.36 | 81.45 |
| 4 | 246.40 | 279.11 | 284.53 |

These are gross transfers from #775 through tick 5,557. The earlier frozen weights took more in four of five comparisons. These are five variations of one selected encounter. They provide no clear evidence of improved feeding from those updates. The animal could also spend or lose that energy, and eating more was never a controller objective.

## Three matched starts

Each native 8× Archipelago began with 704 organisms and ran through tick 9,600. Gross prey intake counts every incoming transfer, so one unit can pass through multiple animals. The two rightmost columns count nonfounders by cumulative share of light, food including seeds, and prey at death or cutoff. Observation times differ. The two rules can diverge after the first meal.

| Seed | Rules | Gross prey | Alive | Births | Any prey | At least 20% | At least 50% |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1321 | 109 | 2,686 | 224 | 428 | 69 | 0 | 0 |
| 1321 | 110 | 6,179 | 367 | 632 | 32 | 3 | 0 |
| 2015 | 109 | 1,886 | 220 | 395 | 52 | 0 | 0 |
| 2015 | 110 | 4,122 | 144 | 315 | 27 | 2 | 0 |
| 7319 | 109 | 1,245 | 131 | 458 | 37 | 0 | 0 |
| 7319 | 110 | 13,482 | 168 | 425 | 67 | 8 | 3 |

Gross predation rose from 0.219% to 0.833% of intake across the three starts while fewer descendants took any prey. Four of the 13 reaching 20% had an admitted child. No parent and child among the nonfounders both reached 20%. The three above half all died without an admitted child. #824 lost more to bites than it received. #918 took only three meals, all from its parent. All 314 payments to #833 came from #775, across three different target cells. #833 lived to age 2,340 and took 68.2% of its gross intake from prey.

Mixed diets also warrant attention. Both #865 and its direct child #958 used the inherited fang at locus/407/2 on different animals with no recorded common ancestor with the attacker. The parent fed before #958 was born, and #958 had two children. Neither depended predominantly on prey. Following such families prospectively would avoid selecting just the most dramatic meals.

In seed 1321, alternating native runs of rules 109, 110, 110, 109 averaged 13.22, 13.28, 13.42 and 13.27 ms per tick over ticks 61–240. This is an early timing check. It cannot establish the cost in a mature world full of previously bitten animals.

## Reproduce

Use the [native setup](HEADLESS.md). Run the first command with each seed and rule above. The terminal groups include all nonfounders. The age-window analysis separately uses strict majorities. Save to new paths for each run.

```sh
node scripts/audit-fang-diets.mjs --rules 110 --native-gpu --scale 8 --seed 7319 --ticks 9600
node scripts/audit-surfaces.mjs --rules 110 --native-gpu --scale 8 --seed 7319 --ticks 3985 --save before.ngz
node scripts/audit-surfaces.mjs --resume before.ngz --native-gpu --ticks 892 --save contact.ngz
node scripts/audit-surfaces.mjs --resume contact.ngz --native-gpu --ticks 48 --record cell.ngv --record-every 1
node scripts/replay-fang-learning.mjs before.ngz contact.ngz
```

The learning replay checks both ordinary state digests on the reference backend. The earlier withdrawal and motor controls above were separate instrumented experiments. A recorded world contains the ordinary trajectory only.
