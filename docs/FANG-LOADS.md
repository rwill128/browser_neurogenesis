# Ten ticks of contact

**Does a cell know the shape of the fang?** No. The simulation uses the fang’s size and an inherited trait to set the diameter of a rounded end. When it projects beyond the cell, that diameter ranges from about 21% to 78% of the cell’s diameter. The target can feel pressure. Neither animal gets a label for the shape or the motion. [See the inputs after two actual contacts](#what-reached-the-two-brains).

Rules 104–108 explicitly favored a narrow tip against hard coating and a wide one against soft coating. Those were design choices. From rules 109 onward hardness increases the work needed to remove any coating. At the same thickness and hardness, halving the width halves the required work. Changing the width can also move the contact point or cause a miss.

[See how a wound changes a bite under rules 133](CONTINUOUS-COATING.md) or [inspect the rules 132 readings in both brains](#what-reached-the-two-brains). The original ten-tick comparison predates rules 125. [Local coating](LOCAL-COATING.md) explains how wear now stays on the part of a cell the fang touched. The rounded tip and friction calculations below still apply.

In seed 1321, the same fang on #372 reached the same cell on #659 for ten consecutive ticks under both rules. The two worlds started with the same seed. The pose at each later tick could change in response to the new physics.

![The earlier rule took 2.640 energy. With joint reactions the target retained 16.17% coating.](images/joint-reaction.jpg)

The cell started the encounter with 19.98% of a full layer. Under rules 108 it lost the last coating at tick 117 and paid 2.640 energy through tick 119. With rules 109 the tip pressed inward on ticks 110 and 111. Eight more ticks in reach produced no further wear or meal. The target kept 16.17% of a full layer. No one had to classify the interaction as a scrape, puncture or attack.

## Does sensing a hit change the next push?

[Watch a bitten jet and swimmer](bite-response-435.html) or run **Motor test after a bite** under Movement and contact. The comparison removes a single reading at one physical cell while keeping the impact and training in place. In [81 first-strike trials](BITE-RESPONSE.md), one missed direction reading turned a jet command by 2.08°. Most effects were tiny. No trial changed survival over the next 120 ticks.

## Compare the collision with the two brains

Under **Ecosystem → Find an organism → Movement and contact**, choose **Both brains after a bite**. Pause, then follow a match. In **Last bite on coating** the gold circle is the rounded tip. The mint arrow indicates relative motion along the surface before friction. The white line across the bars marks the work needed to clear the patch under the tip. Exactly 100% leaves no work for feeding. The two percentages here compare work with the cost of removing coating. Farther down, the percentages under **Motion energy lost** show how closing and friction divide the total work.

![The gold circle and arrow at impact, the coating threshold, and readings from cell 11 on number 96 and cell 6 on number 791 one tick later](images/bite-inputs-791.jpg)

The [observer](../sim-server/public/observatory/biteInputs.mjs) follows the two physical cells into the next tick and copies selected entries from the neural input vector. It checks their positions in the controller’s wiring after growth. The cell numbers in the table refer to the sensory tick. A replacement in the same position cannot stand in for a lost cell. The brain gets the numbers in its column. It receives no opponent ID, tip width, friction reading, cost of wear or attack label.

**Touch** can come from feeding, an impact, a rock or recent coating loss. **Pressure** can combine several contacts. Forward and sideways are the components of that pressure in each animal’s own frame. Sideways pressure is distinct from sideways speed in the diagram. **Intake** combines food received at that cell. **Energy change** includes costs and gains everywhere on the body. Both are normalized inputs. A dash means the channel or reading was unavailable. An actual zero is shown as zero.

The finder requires both records for the latest coated contact displayed for that animal, within the last 60 ticks. A new hit can replace it before its own feedback arrives. One-sided results remain available by ordinary inspection. Recording from rules 126 onward can preserve both inputs even when the viewer skips the contact tick. The observer starts at the first displayed or recorded frame. Old films cannot recover inputs they never recorded.

We recorded 11 consecutive ticks of the 8× Archipelago encounter below. All 11 state digests agreed with the earlier recording pass. Both animals’ inputs at tick 2,948 matched a separate replay of the collision. In six alternating pairs of 8× openings with seed 4093, median native WebGPU throughput was 41.27 ticks/s before adding these observations and 40.78 with them. Each trial warmed up for 60 ticks, timed 240 and captured a display packet every third tick. Median packet time was 7.46 and 7.52 ms. All 12 end digests agreed. This measures opening populations without browser rendering. In a 24× run with seed 4517, 6,336 starting animals and 65,035 cells, a tick 240 save reproduced tick 300 exactly.

## What did #791 feel?

[Replay one contact with and without friction, then try 17 widths](fang-96.html). In 8× Archipelago 4517 under rules 135, fang 11 on #96 landed on cell 6 of #791 at tick 2,947. The coating was already uneven. The contact spanned 45.1° with 11.46% of a layer left on average. The same span on the opposite side held 81.66%.

At the original diameter of 1.518, inward motion supplied 0.005106 work. Clearing this part of the rim took 0.006511. Friction supplied another 0.001966 and #96 drew 10.69 energy from #791. In a second full run we disabled friction for just this contact. The inward push left 2.47% of a full layer and no energy changed hands through that fang. Both runs started with the same controller inputs, actions, pose, reserves, coating and random state. The instrumented original matched an untouched world after the contact and again one tick later.

At tick 2,948 **both cells reported touch in both runs**. On #791 the pressure reading was 0.172 with friction and 0.180 without. Its normalized energy change was −0.764 and −0.034 respectively. These inputs can include other events. The animal has no direct input for the shape of the tip or the frictional work. Whether the animal can learn to infer either from experience remains open.

In a separate test we kept friction enabled and changed the fang gene during the contact pass. At diameter 1.539 the tip drew 4.97 energy. At 1.553 the tip covered more intact coating and drew zero. At 0.689 it fit into a bare gap and drew 8.07. The narrowest tip took less than the original because the same gene affects the feeding rate. This experiment does not isolate diameter from feeding rate.

We chose this encounter because friction affected the outcome. To put it in context, we counted every projecting tip doing positive work against some coating during ticks 2,401–3,000. The last column asks whether inward motion alone fell short of leaving any work for feeding, holding prior wear and approach fixed. Only the selected contact above received the two full replays.

| Seed | Loaded tip contacts on coating | Transferred energy | Needed friction to transfer energy |
| --- | ---: | ---: | ---: |
| 4517 | 294 | 137 | 32 |
| 7433 | 490 | 15 | 2 |
| 9109 | 81 | 18 | 6 |
| Total | 865 | 170 | 40 |

These are repeated contacts. Just 12 of 865 had hardness at least 75%. Nine of those 12 transferred energy and all nine had enough inward work to do so. The observations cannot establish a general advantage against hard coating or deliberate use of sliding.

To reproduce, use the [native WebGPU saves at tick 2,400](MOUTH-FORECAST.md#reproduce). Sum the four hardness bins in the final row under `loads.coatedTips` for each 600-tick run.

```sh
for seed in 4517 7433 9109
do
  node "$ROOT/scripts/audit-surfaces.mjs" --native-gpu --resume "$seed.ngz" --ticks 600 > "$seed.contacts.jsonl"
done
node "$ROOT/scripts/audit-surfaces.mjs" --native-gpu --resume 4517.ngz --ticks 546 --save at2946.ngz
node "$ROOT/scripts/audit-fang-width.mjs" --native-gpu --resume at2946.ngz --id 96 --cell 11 --compare-friction --genes 0.2,1,2,3,4,5,6,6.25,6.4,6.5,7,8,9,10,12,14 --html > fang-96.html
```

## What moves

The [tooth](../sim-server/public/full-sim/js/classes/livingSurface.mjs) is a massless rounded projection. Its axis is the normalized sum of unit vectors pointing from each live support toward the fang. One support gives full reach. If the sum has length below one, the available extension of the tip center falls in the same proportion. When the tip fits inside the cell the engine falls back to the core. The first exposed cell, folded limbs, struts, rocks and periodic images use the same search as before.

At first tangency the [solver](../sim-server/public/full-sim/js/engine/toothLoad.mjs) computes how quickly the surfaces are closing. This includes the change of the tooth axis as the joints move. It treats the extension at the instant of contact as fixed. For the target it estimates the local rotation from the velocities of attached cells, fitting one angular velocity by least squares. That rotation affects sideways slip. A free disk without rotational support can transmit a central force but carries no frictional torque. A projection that already overlaps the target at the start of its search has no resolved point of tangency and supplies no work.

1. The solver computes how each connected point contributes to the normal and sideways contact velocities. It uses those same coefficients to send the reaction back to the points, weighted by inverse mass. A turning limb can drive the tip inward while the centers move apart.
2. It arrests positive normal approach without rebound. A second impulse resists residual sliding while keeping normal speed zero. Its magnitude is at most 0.45 times the normal impulse. Each contact reads velocities after preceding impulses in the [stable contact order](../sim-server/public/full-sim/js/engine/fangPass.mjs). Positions stay fixed during this pass. The next step carries the velocity changes into the mesh. Fixed supports can absorb momentum.
3. The decrease in kinetic energy pays for coating wear. The cost per full layer is 0.015 × contact diameter × (1 + 3 × hardness). Narrow tips concentrate the same work over a smaller width. Hardness resists both normal and frictional wear. These are chosen material parameters. Rules 109–124 use one coating amount per cell. From rules 125 the work depends on the average material under the tip. There is no simulated cut, crack, stored elastic energy in the tooth or independent tooth mass.
4. In rules 109, the work remaining after coating removal sets the fraction of the old feeding capacity available on that tick. The fraction is 1 − exp(−remaining work / (0.00025 × diameter)). A full attacker still pushes and can wear a coating. Only a positive feeding budget enters the bite ledger. The meal comes from the target's existing reserve. Dissipated motion energy never becomes food.

Under **Ecosystem → Population → Watch bite**, select an animal and inspect **Recent bites**. The arrow shows relative slip after arresting normal motion and before friction. The displayed speeds are instantaneous rates in world units per tick. The controller receives ordinary local impact and touch feedback. The counterfactual omits friction for this contact alone.

## What reached the two brains

[Replay #746 against #780 at 20 fang widths](fang-746.html). This rules 132 encounter took place in the 8× Archipelago, seed 8219. Select **Original** for the measured fang. The bar compares mechanical work with the amount required to remove the coating at that width. The right panel shows the entire rim before the hit. The pale bars measure coating and the gold line marks the sections the tip touched.

![The projection and slip shown beside the actual animals, with matching gain and loss of 2.44 energy](images/contact-746.jpg)

On ticks 3,237 and 3,238 fang 3 on #746 wore away some of the coating on swimmer 2 of #780. At 3,239 the tip was 2.416 world units across. It pressed inward at 0.0416 units per tick, with 0.0785 units per tick of sideways slip before friction. The tip covered six of 32 sections, with only 0.81% of a full layer on average. The opposite patch still had 34.57%.

Stopping the approach supplied 0.000237 work. The patch required 0.000441. Friction contributed another 0.000313. **The fang took 2.44 energy from the cell.** An independent fork started at 3,238 and removed friction from only that tooth against that cell for one tick. The geometry and closing work matched. The patch kept 0.374% coating and the fang took zero. The target's reserve supplied the meal. Mechanical work only determined access to it.

We repeated the test on the [continuous coating of #729](CONTINUOUS-COATING.md) in rules 133, also in seed 8219. At tick 3,785 fang 3 on #749 took **30.615 energy** from photosynthetic cell 4 on #729. Without friction, 0.504% of a full layer remained on that patch and the fang took zero.

**Both animals still felt contact in every replay.** Each struck animal's energy-change signal switched sign. These are the actual neural inputs one tick after each strike, at 3,240 and 3,786.

| Cell | Friction at this hit | Pressure | Forward | Lateral | Intake | Whole-body energy change signal |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Fang 3 on #746 | Ordinary | 0.04700 | 0.00420 | −0.04681 | 0.70932 | +0.35849 |
| | Removed | 0.04247 | 0.00380 | −0.04230 | 0 | +0.13039 |
| Swimmer 2 on #780 | Ordinary | 0.04509 | 0.03327 | 0.03044 | — | −0.11076 |
| | Removed | 0.04075 | 0.03006 | 0.02751 | — | +0.13202 |
| Fang 3 on #749 | Ordinary | 0.10796 | 0.06685 | −0.08477 | 0.96837 | +0.98573 |
| | Removed | 0.09596 | 0.05942 | −0.07535 | 0 | +0.11217 |
| Photosynthetic cell 4 on #729 | Ordinary | 0.16326 | −0.01843 | 0.04453 | — | −0.98458 |
| | Removed | 0.15554 | −0.02617 | 0.04316 | — | +0.12182 |

Pressure combines impacts at that cell. Forward and lateral are components in the animal's body frame. The joints couple sideways and inward motion, so removing the sideways impulse can also change the normal impulse and the pressure reading. Intake encodes the cell's gross intake divided by one plus that amount. A dash means the cell has no intake channel. The last column includes the whole animal's other earnings and expenses. Neither animal receives a friction reading or a wound category. These two selected contacts show what reached the controllers. They do not establish that the animals learned to exploit the difference. [See the same swimmer later in the encounter](RECEPTOR-PLACEMENT.md).

### Replay a single contact without friction

Start at the end of the preceding tick. Cell numbers start at one. For the following two examples use the [checkpoint creation commands](CONTINUOUS-COATING.md) for `old.ngz` and `before.ngz`.

```sh
node scripts/replay-fang-friction.mjs --resume old.ngz --native-gpu --attacker 746 --fang 3 --prey 780 --target 2
node scripts/replay-fang-friction.mjs --resume before.ngz --native-gpu --attacker 749 --fang 3 --prey 729 --target 4
```

The [replay](../scripts/replay-fang-friction.mjs) checks that the observed ordinary world matches the untouched checkpoint digest after both ticks. It compares the animals' earlier inputs and sampled actions, poses, velocities, coating and closing work across runs. Only the selected contact loses friction. The solver recomputes recoil, wear and payment, then resumes ordinary physics for the next tick, even if the same fang hits again. Read `original.next` and `frictionless.next` for the two sensory samples. A missing sample is `null` if that brain didn't sample the tissue on the following tick.

### Where the approximation shows

This section describes rules 132. [Compare the same bite under both methods at 43 widths](arc-746.html). Rules 133 integrate the overlap at each end of the tip.

All 20 widths reached the same cell. Raising the fang gene from 6.25 to 6.5 widened the tip from 2.358 to 2.411 units. It included a sixth, bare section and the average thickness dropped. Intake rose from 0.81 to 2.46. At 2.943 units the seventh section was thick enough to block feeding altogether. **Whole sections produce abrupt changes.** Width also affects the feeding rate. The hardness slider holds contact geometry and the measured motion fixed and recomputes only the coating left.

In a separate 24× world with seed 8219 through tick 480 there were 1,372 loaded contacts by projecting tips against coating. Of the 384 that drew energy, 107 had insufficient closing work to pay for the layer on their own. That is a per-contact calculation holding all earlier wear fixed. Repeated contacts on the same cell count separately.

To inspect the recorded bite in the app, open the film below, seek to sample 4, track #780 and select **Organism → Recent bites → Last bite on coating**. To regenerate the width comparison, start each branch from the end of tick 3,238.

```sh
node scripts/audit-surfaces.mjs --rules 132 --seed 8219 --scale 8 --ticks 3236 --native-gpu --save pre.ngz
node scripts/audit-surfaces.mjs --resume pre.ngz --native-gpu --ticks 5 --record contact.ngv --record-every 1
node scripts/audit-surfaces.mjs --resume pre.ngz --native-gpu --ticks 2 --save contact.ngz
node scripts/audit-fang-width.mjs --resume contact.ngz --native-gpu --id 746 --cell 3 \
  --genes 0.2,1,2,3,4,5,6,6.25,6.5,6.75,7,7.5,8,9,10,11,12,13,14 --html > fang-746.html
```

## Did sliding matter?

### Two recorded contacts

**Organism → Recent bites → Last bite on coating** shows the last eligible coated contact in the observed window, up to 60 ticks. Gold gives the mechanical work lost as the surfaces close. Mint gives the additional loss to friction. Compare the two numbers with **Work to clear coating**. They divide the mechanical loss, while the meal comes from the victim's reserves. Earlier films that stored only the total cannot show this split.

| [Change #497’s tip width](fang-497.html) | [Turn #735’s coating](rim-735.html) |
| --- | --- |
| ![A glancing hit with 83.8 percent of the work from friction](images/bite-497.png) | ![A hit with enough closing work to clear the coating even without friction](images/bite-727.png) |
| **Friction enabled feeding.** In rules 120 at tick 174, stopping the approach supplied 0.000298 work toward a cost of 0.00171. Friction added 0.00154. Holding pose and prior damage fixed, closing alone would have left 1.6% coating. | **Closing already sufficed.** In rules 125 at tick 2,872, closing supplied 0.00380 work against a local cost of 0.000747. Friction added 0.00243. On the opposite patch even their sum fell short. |

Both examples came from the 8× Archipelago with seed 4093. They illustrate two possible outcomes. They were selected for clarity, so they cannot measure how often friction matters. The first world kept one value for the entire cell. The second tracked the [coating around its rim](LOCAL-COATING.md). For a controlled width comparison use one replay at a time.

We also tested the inspector’s prediction with the entire world running. A separate test build set the tangential impulse to zero in [toothLoad](../sim-server/public/full-sim/js/engine/toothLoad.mjs) for only the selected fang on the next tick. Each trial started one tick before contact. The solver still computed the same closing work and slip. The matched trials agreed on the target cell, geometry, starting coating and clearance cost. With the intervention off, the observed and unobserved runs ended at identical world digests.

| Selected fang | Ordinary meal | Meal with friction disabled | Coating left without friction |
| --- | ---: | ---: | ---: |
| #497, cell 5 | 10.57021 | 0 | 1.575% |
| #727, cell 12 | 50.71298 | 50.71152 | 0% |

The second bite was already close to the fang's intake limit. Here 39% of the work from friction accounted for a difference of only 0.00146 in the meal. Neither experiment can tell us whether the animal learned to slide or tried to attack.

The [original wear calculation](https://github.com/rwill128/browser_neurogenesis/blob/187a4c9164c852be8d256fc662a841d0c68cb454/sim-server/public/full-sim/js/classes/livingSurface.mjs#L129-L141) assigned two bonuses called `puncture` and `rake`. The current solver uses neither. It models a round contact and energy lost to impact and friction. The rule for converting work to wear is still a design choice. Nothing classifies a wound or infers what a creature intended.

To open the first recording in the viewer, run these commands, open bite.ngv, advance to the second sample and track #497.

```sh
node scripts/audit-surfaces.mjs --rules 120 --seed 4093 --scale 8 --native-gpu --ticks 173 --save start173.ngz
node scripts/audit-surfaces.mjs --resume start173.ngz --native-gpu --ticks 4 --record bite.ngv --record-every 1
```

### Measuring repeated strikes

For a [bite observed from both brains](MEAL-FEEDBACK.md#what-an-animal-learns-from-a-bite), follow #372 and #294 in the same rules 116 replay. The observer measures the mechanical work. Each controller samples its own tissue.

In a fresh rules 112 Archipelago, **fang 12 on #106** contacted #479 at tick 87. The pale coating was at 43.5% of a full layer. Stopping the approach alone would have left 28.4%. Friction supplied 66.3% of the motion energy lost in the contact. Together the two contributions removed the coating and #106 took 21.8 units of energy from the struck cell.

![The short gold projection on the lower left arm of 106 meets a cell on 479. The side panel shows the measured speeds and work.](images/fang-12.jpg)

To reproduce this hit, run `node scripts/audit-surfaces.mjs --rules 112 --seed 4093 --scale 8 --native-gpu --ticks 87 --record bite.ngv --record-every 87`. Open the film, seek to its last sample and track #106. Under **Recent bites** look for the gold tip at first contact and the mint arrow showing slip. Rings on the animal mark the maximum reach of each fang in its current pose.

Through tick 2,400 the same world had 545 recorded strikes on coated cells. Of 68 that removed the last coating, 13 would have left material in place without friction on that strike. The calculation keeps the approach, earlier wear and shape fixed. A second run collecting the measurements every tick matched the checkpoint digest.

## Does tip width actually change a bite?

The old inspector picked “hard” or “soft” at 50% inherited hardness, even before any contact. Its wording made two wear bonuses sound like physical cuts. In the original rules 104–108 the solver measured sideways motion of the cell centers, then applied two chosen wear terms. The broader fang retained a quarter of its sliding term even when the surfaces had zero relative sideways speed. A hard coating increased the narrow tip term. Neither term detected a cut. Old saves retain that rule.

For the strike above, we changed the expressed fang gene on #106 for one contact pass in 15 forks of the tick 86 world, including the original. Every setting reached cell 12 on #479. **Increasing the rounded diameter from 1.707 to 1.761 units left 0.57% of a full coating on the cell and blocked the entire meal.** Both contacts began with 43.5% coating and 3.51% hardness. This was a relatively soft surface.

![Fifteen replays of the same strike. The original bar barely passes the white threshold. A slightly wider tip falls short.](images/fang-width.jpg)

| Gene | Diameter | Motion energy lost | Work to clear coating | Energy taken |
| ---: | ---: | ---: | ---: | ---: |
| 0.2 | 0.818 | 0.015205 | 0.005897 | 22.77 |
| 5 | 1.598 | 0.012971 | 0.011526 | 34.77 |
| 5.666 (original) | 1.707 | 0.012678 | 0.012307 | 21.80 |
| 6 | 1.761 | 0.012532 | 0.012699 | 0 |
| 14 | 3.062 | 0.009373 | 0.022082 | 0 |

The same gene changes potential intake. That helps explain why the smallest tip took less than the one with gene 5. Changing the diameter also changes where contact occurs and the forces acting through the joints. These measurements describe one encounter. They cannot establish an optimal width for a lineage.

### How often did friction change the outcome?

The [three rules 113 Archipelagos](BODY-MAP.md#whole-worlds) recorded 2,696 feeding attempts against coated cells by tick 2,400. In **57 of 195** cases where the strike wore off the last coating, closing alone would have left a positive amount. This compares one contact at a time with its own starting pose and material. The corresponding counts were 12 of 54 in seed 4093, 16 of 51 in 6101 and 29 of 90 in 8123.

The denominator is the recorded feeding attempts that cleared a coating. Another eight contacts removed the remaining coating when no feeding budget was available. The physical solver still applies those forces. The observer keeps them out of the meal count. To repeat the calculation, compare `strikes.motion.breaksFromSlide` with `strikes.breached` in the last row of each run.

Under **Recent bites → Last bite on coating**, compare **Motion energy lost** with **Work to clear coating**. The latter is the remaining fraction of coating multiplied by the work per full layer at that diameter and hardness. At equality all coating is gone and the bite still has no work left for feeding. The animal receives local physical feedback. The panel does the accounting for the observer.

To make the interactive comparison, save the tick before contact. The [audit](../scripts/audit-fang-width.mjs) reloads the same world each time, checks that the unmodified replay preserves the world digest, and changes one gene only during contact resolution. Every branch searches for an exposed cell and resolves competing contacts again. Other poses can yield a miss or a different target. Omit `--html` for numeric records.

```sh
node scripts/audit-surfaces.mjs --rules 112 --seed 4093 --scale 8 --native-gpu --ticks 86 --save at86.ngz
node scripts/audit-fang-width.mjs --resume at86.ngz --id 106 --cell 12 --genes 0.2,2,3,4,5,6,7,8,9,10,11,12,13,14 --native-gpu --html > width.html
```

### Can a wider tip get through a hard coating?

[Replay the bite at 17 widths](fang-336.html) in a browser. Try gene 2, the original fang and gene 7. The widths are alternate runs of the same encounter. The animal cannot identify the shape of an incoming fang. The solver measures the motion of the surfaces. Even when friction matters, the only damage stored for this cell is how much coating remains.

**Yes.** At tick 223 of seed 4093 under rules 113, fang 5 on #336 hit cell 8 of #457. Hardness was 86.26% and 20.19% of a full coating was present. The original fang left 2.00% and took nothing. In 16 other replays we changed the expressed gene of that fang for the contact pass of that tick only. The three narrowest tips missed. **A wider tip** struck the same cell at a less glancing angle and took 29.25 energy.

![The wider projection at gene 7. Closing alone would leave 12.37% coating. With friction, the work exceeds the white mark.](images/hard-coating.jpg)

| Fang | Diameter | Angle from head-on | Closing work | Total work | Required work | Energy taken |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Gene 2 | 0.901 | Miss | — | — | — | 0 |
| Original | 1.339 | 63.7° | 0.00401 | 0.01311 | 0.01455 | 0 |
| Gene 7 | 1.561 | 58.2° | 0.00657 | 0.01777 | 0.01696 | 29.25 |

The wider contact needed more work to remove the same thickness. It also stopped a faster inward approach, 0.274 versus 0.218 units per tick. Slip was slightly slower, 0.588 versus 0.601. Friction accounted for 63.0% of the successful hit's total work. Without friction, 12.37% of a full layer would have remained. The same gene also alters feeding capacity, so the size of a meal cannot be attributed to diameter alone.

The organism has no sensor for a sharp point or a scrape. A tip is a rounded extension aimed by the springs attached to the fang. If the springs pull it inside the cell, the solver uses the cell's full diameter. That core can still push. It cannot transmit friction. A projecting tip also needs a target with rotational support to transmit friction. Sliding by itself causes no wear without a closing impulse.

The [offline comparison](../scripts/fang-width-report.mjs) offers two different experiments. Select a row to inspect a full replay in which the solver recomputed contact at that width. Move the hardness slider to recompute coating left on **this one contact** with thickness, width and motion fixed. Only the two coating estimates change. Earlier damage, construction cost, intake and subsequent motion stay as recorded. The unmodified replay reproduced the original world's digest.

```sh
node scripts/audit-surfaces.mjs --rules 113 --seed 4093 --scale 8 --native-gpu --ticks 222 --save at222.ngz
node scripts/audit-fang-width.mjs --resume at222.ngz --id 336 --cell 5 --native-gpu --genes 0.2,1,2,3,4,4.25,4.5,4.75,5,5.1,5.2,5.5,6,7,10,14 --html > hard-coating.html
```

Across three 8× runs, we grouped loaded tips by the target's hardness at contact. The table counts projecting tips that dissipated motion against positive coating, including impacts when an animal had no room to feed. The last column counts positive transfers where closing work alone would have been at or below the required work. A projecting tip may hit the same cell many times.

| Hardness | Contacts | Took energy | Required friction to take energy |
| --- | ---: | ---: | ---: |
| Below 25% | 163 | 43 | 12 |
| 25% to below 50% | 374 | 56 | 13 |
| 50% to below 75% | 1,824 | 66 | 27 |
| 75% to 100% | 365 | 30 | 5 |

These are reporting intervals. The simulation uses continuous hardness. Differences in poses, earlier wear, reserves and repeated contacts prevent a causal comparison of the four groups. Repeat the first command with 2,400 ticks, omit `--save`, and use seeds 4093, 6101 and 8123. Sum `loads.coatedTips` from the final rows. All three final digests matched the earlier runs.

### An earlier encounter under rules 109

At tick 1,763 in an 8× Archipelago with seed 1321, #731 took 0.08 energy from #441. The tip was 39.5% of the fang cell’s diameter. The two surfaces approached at 0.0117 units per tick and slipped sideways at 0.035. Stopping their approach accounted for **28.9%** of the motion energy lost. Friction accounted for **71.1%**. With only the first contribution, about 0.1% of a full layer would have remained, enough to block this bite.

![The gold and mint bar separates closing from friction on the hit by 731. The lower bar shows coating loss.](images/fang-friction.jpg)

These percentages describe the loss of kinetic energy at this contact. They cannot divide up the meal, tell us what the animal intended, or show that its surface was cut. A coating is a single amount per cell. A narrower contact spends less work to wear off the same amount. It leaves no local hole.

The observer stores the solver’s normal work before friction. Multiplying the final normal impulse by half the approach speed would give a wrong answer when the joint reactions couple the two directions. A saved film without the measurement shows only the total. Replaying rules 109 from seed 1321 with this observer produced the original checkpoint digest through 2,400 ticks.

## Where is the tip now?

Select an animal and zoom in under **Natural** with **Bite feedback** on. Numbers identify the fang cells listed in **Organism → Fang reach**. Each amber ring marks the rounded end at maximum extension for this pose. The diameter comes from cell size and a heritable value. The cell's attached joints set the direction and extension. If they oppose one another strongly enough, only the cell itself can make contact.

![Fangs 1, 3 and 8 on animal 422 in the 8× world. The panel gives diameter and distance beyond the rim.](images/fang-reach.jpg)

Watch cell 1 at the upper right. Its tip measured 1.31 units across. It reached 1.69 units beyond the cell at tick 105 and only 0.16 units at tick 118. It folded inside at ticks 119–121, then emerged 0.24 units beyond the rim at tick 122. Cells 3 and 8 retained their full extension. This change in geometry requires no special motor command. The [inspector](../sim-server/public/observatory/fangView.mjs) uses the same [projection](../sim-server/public/full-sim/js/engine/fangPass.mjs) as the solver. The ring is a measurement overlay. Neighboring cells, struts and rocks can intervene before a tip gets that far.

The earlier strike diagram shows the location at first tangency, which can lie closer to the fang. Older recordings without the new reach measurements still show any recorded strikes. A saved 8× continuation from tick 5,982 to 6,034 produced the same whole-world digest before and after the display change.

To reproduce these 27 observations, use the [native runner](HEADLESS.md), open the recording and follow #422.

```sh
node scripts/audit-surfaces.mjs --native-gpu --rules 111 --scale 8 --seed 1321 --ticks 100 --save start.ngz
node scripts/audit-surfaces.mjs --native-gpu --resume start.ngz --ticks 26 --record pose.ngv --record-every 1
```

## Checks in the full world

Three native 8× Archipelagos through tick 2,400 started with 704 organisms each. Earlier worlds made 3,109 payments. In 1,193 of those, four signs agreed on separation. Both the projected center velocities and the change in center positions pointed outward, center distance increased and overlap decreased. Using only center velocities would have included 450 more payments during increasing overlap. A single center test misses joint motion.

| Seed | R108 gross intake from prey | R109 geometric contacts | R109 with inward motion and reaction | R109 payments | R109 gross intake from prey |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1321 | 884.25 | 746 | 419 | 101 | 101.02 |
| 2015 | 2,010.29 | 1,298 | 658 | 331 | 299.89 |
| 7319 | 1,379.26 | 1,262 | 662 | 290 | 205.03 |

At tick 1,673, #729 and #155 had a center velocity of −0.00862 along the contact normal but the turning tip approached at +0.00258. The bite paid. In seed 1321, the largest difference between measured kinetic loss and solver work was below 1.3 × 10⁻¹³. The largest local momentum residual was below 9.4 × 10⁻¹³. The [mechanics tests](../node-harness/tests/toothLoad.test.mjs) also check torque, moving supports, fixed targets, seams and duplicate links. Recording the same world through tick 2,400 reproduced the full state digest `755184149a5e08d589d8eb9b889517292270eab47a0489eeb81c1c53c6b54d9d`.

The early 8× timing check used seed 1321, 60 warmup ticks and 180 measured ticks in alternating order. Rules 108 averaged 15.63 and 13.12 ms per tick. Rules 109 averaged 14.67 and 13.27 ms. The variation is larger than the difference between means.

## A cost to predators

In seed 2015 through tick 9,600, gross predation dropped from 37,532 to 1,886 energy. The two runs ended with 231 and 220 animals. Of the 434 versus 395 nonfounders, 18 versus zero had at least 20% of cumulative intake from prey by death or cutoff. At age 600 the count was 15 of 367 survivors versus zero of 332. Neither population established a sustained majority-predatory lineage. The populations diverged, so these outcomes do not isolate a single coefficient.

[Rules 110](CELL-RESERVES.md) limit a meal to the struck cell and let linked cells share energy between contacts. Keep repeated stationary contact unproductive. Count both the shares of intake and the absolute amounts. A short life with a single meal can have an impressive percentage.

## Repeat the measurements

Use the [native runner](HEADLESS.md). The load ledger includes all geometric contacts. The strike ledger includes only those with a feeding budget. The `examples` array in `loads` shows the first eight complete coating removals. The replay uses a separate save path and includes every step.

```sh
for seed in 1321 2015 7319
do
  for rule in 108 109
  do
    node scripts/audit-surfaces.mjs --rules "$rule" --native-gpu --scale 8 --seed "$seed" --ticks 2400 > "$rule-$seed.jsonl"
  done
done
node scripts/audit-surfaces.mjs --rules 109 --native-gpu --scale 8 --seed 1321 --ticks 102 --save approach.ngz
node scripts/audit-surfaces.mjs --resume approach.ngz --native-gpu --ticks 24 --record contact.ngv --record-every 1
```

Open the recording and enter **372**. Tick 110 is sample 9. Use rules 108 and different file names to see the earlier encounter.

## How often does friction matter in older colonies?

We followed three [rules 115 Archipelagos](DIRECTIONAL-EYES.md#whole-worlds) from tick 2,400 through tick 9,600. Of 145,830 fang contacts, 76,217 dissipated motion energy. Of those, 44,882 involved a projecting rounded tip and a cell that still had some coating. Only 2,032 of those tip contacts took food. For 626 of the 2,032, stopping the closing motion alone would have left no work for feeding.

| Hardness of struck coating | Loaded tip contacts | Took energy | Needed friction to take energy |
| --- | ---: | ---: | ---: |
| Below 25% | 3,891 | 366 | 90 |
| 25% to below 50% | 7,348 | 497 | 155 |
| 50% to below 75% | 16,680 | 477 | 159 |
| 75% to 100% | 16,963 | 692 | 222 |

Read the last row of each continuation's audit under `loads.coatedTips`. A contact counts as needing friction when the actual payment was positive and the measured normal work was at most the cost of clearing the starting coating. At equality the coating disappears and no work remains for a meal. Keep the starting pose and previous wear fixed. The counts include repeated hits. They cannot establish that harder coatings attract attacks, that an animal deliberately slides its fang or that an actual puncture occurred.

## Can either brain identify a scrape?

Neither brain receives an attack label. Whether either can infer sliding from its other inputs is untested. In the [rules 120 replay of #497](fang-497.html), the gold circle is the rounded end of a fang. Its radius comes from the fang cell’s radius and one inherited value. Its direction and extension depend on the live joints. A tooth is a contact shape attached to a cell. It has no independent mass, sharp edge or actuator.

The [contact solver](../sim-server/public/full-sim/js/engine/toothLoad.mjs) uses the motion of the two surfaces where they meet. A closing contact can do work. Sideways slip can add work through friction when both sides have support. The [coating model](../sim-server/public/full-sim/js/classes/livingSurface.mjs) divides that work by a chosen material cost proportional to contact diameter and a hardness factor. Rules 120 stored **one thickness per cell**. A bite from the opposite side found the same depleted coating. The brain can receive touch, impact and changes in energy. It receives no tip diameter, friction reading or wound category.

At tick 174, #497’s fifth cell contacted cell 10 of #674. Hardness was 88.03%, but only 1.906% of a full layer was present. The original tip measured 1.647 units across. Closing alone would have left 1.575% coating. With friction the animal took 10.57 energy. All 19 variants reached that same cell. At diameter 1.708, 0.025% of a layer remained and no energy changed hands. The much narrower 0.726 tip got a smaller meal than the 1.275 tip. The gene also changes feeding capacity.

We chose this contact because friction changed the outcome. During the first 600 ticks, 50 contacts with projecting tips did work on positive coating with hardness at least 75%. Seven took energy. This was the only one of those seven where closing alone fell short. This sample includes repeated strikes. The instrumented and untouched worlds had identical checkpoint digests. The [earlier replay of #336](fang-336.html) shows a different pose in which widening the tip helped.

```sh
node scripts/audit-surfaces.mjs --rules 120 --seed 4093 --scale 8 --native-gpu --ticks 173 --save at173.ngz
node scripts/audit-fang-width.mjs --resume at173.ngz --id 497 --cell 5 --native-gpu --genes 0.2,1,2,3,4,5,5.5,6,6.25,6.5,6.75,7,7.5,8,9,10,12,14 --html > fang-497.html
```
