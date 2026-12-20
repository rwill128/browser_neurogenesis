# Can a creature use a current that has stopped?

A particle keeps moving after a pulse of water has passed. An animal at a fixed feeding site can feel the pulse and later experience perfectly still water. If the particle is out of sight, the last reading alone cannot say which way to reach.

## Inspect a choice

In **Ecosystem → Find an organism**, select **Responding to sensory history**. Pause on a match. Under **Organism → Sensory history**, choose **Track command**. The mint ring follows that actuator by its inherited material identity. Amber marks the sensor whose omission most changes the command. The probe holds all other normalized signals fixed and recalculates any combinations. A muscle has two highlighted endpoints. The input may change with each decision.

The viewer reconstructs the recurrent mean, keeps the sampled noise and compares the actual motor command with the one obtained by muting the learned sensory projection. **Direct only** appears when removing just the combinations changes the displayed level or bearing. Two effects can cancel, so the intermediate command can differ even when **Actual** and **Muted** agree. The same nonlinear decoder maps both to a scalar level, grip state, or a two-dimensional effort vector. A turn can count even if effort is unchanged. The finder threshold is 0.05 of full scale, using Euclidean distance for a vector. It applies only to sampled commands. Pinning follows the same output through later changes and gaps. A lost output ends the trace.

The additional six-second plot uses one pair per observed decision, with a vertical line joining the same draw. Its height is effort or channel level. Arrows in the water also show the direction of a vector. A requested command can differ from the impulse actually delivered to the water. The comparison has no effect on the animal and gives no estimate of future fitness.

## What evolves

Starting with rules 33, each body inherits a set of receptor families, a sensory half-life and a learning rate. Through rules 138 an initial body drew one family or none. [From rules 139](SENSORY-FAMILIES.md), the nine families can vary independently in a starting body and segregate independently at pollination. Local pigment, pigment seen at a distance, contact and pressure, flow relative to the body, light and sight can each be gained or lost. A family needing eyes is silent until the relevant tissue exists. Mutation can change sensitivity to the recent past independently of the tissue itself.

Each expressed channel maintains its own average and deviation power. The signal is the current reading minus the *prior* average, divided by the estimated deviation plus 0.001, then bounded with tanh. The first reading centers the receptor. The combined signal has length at most one. Every available motor mean can receive that signal. New connections start at zero. There is no built-in association between a sense and an action.

The ordinary recurrent network and local neural tissue still process the original readings. The extra weighted signal shifts the mean of a stochastic motor command before sampling. Its scale comes from the recurrent network. Metabolic maintenance counts each additional synapse and two adaptive quantities per channel, scaled to the connections of a hidden unit.

## When the effect of one signal depends on another

From rules 39 each initial body has an even chance of carrying an optional wiring seed. At reproduction a mutation can add, remove or replace it. With two to four selected channels, the additional features are all distinct pairwise products. With five or more, eight independently ranked groups each take up to six physical channels. Each group uses alternating positions to form two signed sums and multiplies them. A lone changing receptor cannot generate a product. Group membership and signs follow the seed and receptor identities. A wider network still has at most eight extra connections per motor mean.

For six inputs there are 15 distinct pairs and nine cross terms per group. Each signed product of sums is scaled by √(15/72). Five inputs give the same ratio of distinct pairs to cross terms. The resulting vector is bounded to length one, independently of the direct signal. A connection to any available motor begins at zero. The controller learns the sign and magnitude of the effect from its own returns. Extra connections and projected values count toward neural maintenance. No reward depends on whether a creature uses this circuitry.

A learned combination can pass to offspring through matched tissue or sit dormant until the last receptor and motor grow. It requires the same allele, projection number, ordered receptor names and complete motor pair. A hash ranks names but cannot establish a match. Losing a participating organ can invalidate a learned combination. Reordering surviving organs preserves matching connections. See the [controlled test of conditional decisions](CONTEXT-LEARNING.md) for the comparison with individual signals and the limits of this design.

## What an individual learns

The score for an active connection is the sampled motor deviation from its mean times the previous sensory signal. This is the Gaussian mean score scaled by the variance. The prior score trace decays by the ordinary discount factor every settled tick. Idle effectors can still earn delayed credit. They add no new score. A response to a new reading cannot receive credit for energy already earned.

Each tick contributes the energy surprise times the decayed trace plus twice the surprise times the current score, following the [immediate and delayed credit rule](DELAYED-CREDIT.md). The prior reward baseline and the recurrent learner's running return power supply the reference and scale. At the training boundary the step has length at most twice the inherited learning rate, with each coefficient bounded to ±3. The signal, trace and unspent updates survive a save and a compatible tissue remap.

The sensory settings survive even when the only neural core dies. An offspring with matching sensor and motor endpoints receives a [heritable fraction](CONTEXT-LEARNING.md#when-inheriting-more-hurts) of each available learned coefficient (one quarter before rules 43). The remaining sensory statistics, unfinished rewards and current actions stay with the parent. Pollen captures its donor at emission. The recipient contributes at fertilization. The same segregation draw selects the controller and its timing, learning and retention settings independently of the structural frame. Through rules 138 this included the entire set of sensory families. From rules 139 each family switch can come from either parent, including one without a living brain. A connection for a matching developmental site can wait for both ends to grow. It is applied once.

## A controlled feeding experiment

Run the production controller, actuators, energy bookkeeping and particle integrator in a chamber. These commands use 96 independent starting networks each.

```sh
node scripts/check-temporal.mjs --first 2800 --count 96 --trials 120 --held 40
node scripts/check-temporal.mjs --first 4500 --count 96 --trials 120 --held 40 --flow
node scripts/check-temporal.mjs --first 4500 --count 96 --trials 120 --held 40 --flow --carry
```

Two fixed cells support a feeding cell on a contractile spring. An upstream pulse moves a particle and stimulates a stationary receptor for three ticks. The animal cannot see the particle. At the decision, the script checks equality of **every instantaneous input** across opposite pulse directions. After the action, the test keeps or reverses the remaining lateral momentum. The paired trials share geometry, noise and sampled motor commands. Erasing hidden state and receptor history immediately before the choice eliminates all directional advantage.

Train for 120 ten-tick encounters, then freeze learning and use 40 unseen geometries per network. One control trains on unrelated pulse directions and continuations. Another uses the ordinary recurrent policy alone. Matched offspring and siblings receive the same recurrent inheritance through the ordinary birth constructor. The sibling's additional coefficients are then cleared while retaining their metabolic cost. Neither child trains before testing.

| Training condition | Capture | Shuffled training | Recurrent alone | Untrained child | Matched sibling |
|---|---:|---:|---:|---:|---:|
| All families, rate 0.18 | 74.10% | 41.48% | 34.40% | 27.66% | 15.03% |
| Flow, rate 0.12 | 67.72% | 40.55% | 33.36% | 23.27% | 14.27% |
| Flow, rate 0.12, memory carried between episodes | 37.16% | 22.15% | 22.76% | 16.60% | 13.23% |

Raw captures include any general improvement at reaching food. To isolate use of the past, take half the difference in captures between aligned and reversed trajectories, then subtract the same quantity after shuffled training. For inheritance, first take the difference between child and sibling in each training condition. Uncertainty below is one paired standard error across starting networks.

| Condition | Learned use of history | Transmitted use of history |
|---|---:|---:|
| All families | +32.66 ± 2.15 points | +7.73 ± 0.48 points |
| Flow | +28.96 ± 2.03 points | +5.69 ± 0.43 points |
| Flow, memory carried | +12.93 ± 1.69 points | +2.74 ± 0.46 points |

Every condition resets body posture and reserves. The first two also clear short-term neural state and credit between encounters. The third keeps them during training. This substantial difference matters when extrapolating to continuous life. Timing is regular, the food passes close by, and the spring can reach it. An exploratory free-swimmer comparison showed very little benefit. The experiment demonstrates a capability under favorable conditions. How often it improves survival or reproduction in a freely evolving population remains unresolved.

## What changes in open water?

In an 8× native GPU world under rules 39, seed 1321, a snapshot at tick 600 had 4,211 living bodies. Of those, 1,861 had product inputs and motors, 1,524 had at least one nonzero product weight, and 976 of those had a sampled command available for comparison. For 97, muting only products changed at least one command by 0.05 or more. For example, #3628 had a learned combination of visual signals. Its first swimmer commanded 69.3% effort, versus 65.6% without the combinations, with a 47° difference in direction. The two comparisons used the same draw.

At tick 1,200 the same counts were 5,415 living, 2,287 wired, 1,954 nonzero, 1,490 sampled and 193 with a change at least 0.05. These are two observations of one evolving population. A difference in a motor command does not establish higher survival or reproduction.

### One newly expressed fang in an 8× basin

[Two encounters with the same prey](A-LEARNED-BITE.md) went in opposite directions 27 ticks apart. The comparison follows the animal from its parents through a dormant seed of its own and isolates one dye connection in a later encounter. Both a small input fixture and full-world replays are available.

### Earlier direct-link study

![Two measured encounters at a shared spatial scale with ordinary and muted fang reach](images/sensory-encounters.png)

Run `node scripts/replay-encounters.mjs` to reproduce both encounters from their world seeds. Each uses an unedited 4× CPU Tidal Basin under rules 34. At tick 480 the script saves the world, then advances four separate copies for one tick. The copies keep the same motor noise and identical initial sensory readings. Only one body's direct sensory contribution changes.

* In seed 1061, animal #892's fang reached 7.235 units. The nearest prey cell was 5.386 away. Without the contribution from changes in color at an eye's target, the fang reached 5.262. The difference was enough to take 2.223 energy from #54. The eye was looking for particles. This example cannot establish that the animal was tracking #54.
* In seed 2026, #664 had updated its sensory connections 47 times. Changes in local dye shortened its reach from 9.164 to 7.848. The other cell was 8.959 away. Muting the contribution allowed #664 to take 0.643 energy. It was near capacity and only retained a net advantage of 0.384.

In both encounters muting just the fang's row reproduced the change in transfer. Restoring that row while leaving all the others muted restored the original transfer. We picked these encounters because the outcomes went in opposite directions.

### Eight-world trial

![Energy changes across eight full worlds with paired exposure and untreated controls](images/sensory-field.png)

The experiment followed 3,513 bodies plus 848 untouched controls. We fixed the eight seeds, enrollment and 120-tick horizon before reading the trial outcomes. We included bodies present at both ticks 360 and 480 with nonzero direct sensory weights at enrollment. Each pair of worlds began from the same save. For each enrolled individual, an independent draw reserved 20% for controls. A fair coin chose which copy of each remaining individual would retain the ordinary sensory contribution. The other copy kept receptor adaptation, recurrent processing and existing credit from earlier decisions but contributed no new direct sensory score while muted.

The endpoint was change in stored energy, adding back allocations to offspring and assigning zero final reserve to a dead individual. Giving each world equal weight, the mean ordinary-minus-muted difference was **+0.345 energy** over two simulated seconds. A nominal 95% interval across the eight world means ran from −0.455 to +1.145. Five seeds favored the ordinary contribution. An average advantage remains unresolved.

Each animal moves among others whose choices can change. Under rules 34 the random draw sequence was also shared across the world. Identical random cursors at matched choices fell from 94% on the first tick to 11.8% by the twelfth. At the end, untouched pairs differed by an average absolute 7.88 energy, compared with 8.65 for the treated pairs. This limits interpretation of any one individual's trajectory after the initial intervention.

## Can a seed pass on control of an organ it has yet to grow?

At tick 3,600 in the 4× WebGPU run of rules 34, seed 1321, a drifting embryo carried learned connections from #2923. Its other parent was pollen donor #3908. The embryo's pending connections, developmental program and sensory timing matched the later living child #5214. Both parents and the policy source matched as well. This identification uses the unique match in that archive because a dormant embryo has no permanent individual ID yet.

At tick 4,996, aged 891 ticks, #5214 issued its first command to a newly grown jet. The jet had the same recorded material origin as #2923's earlier jet. Twelve inherited connections that were still dormant in the child at ticks 4,200 and 4,800 now linked target colors to angle and thrust. At the first decision, keeping these twelve connections changed the angle from 0.451870 to 0.499142 radians and the magnitude from 0.097477 to 0.090250. The independently inherited growth site had a 12-attempt window, matching the pollen parent's limit. #2923 had a one-attempt version. Either parent's program could also have mutated.

To audit an interval from your own run, substitute two sequential saves and their actual tick difference. For a CPU archive omit the GPU flag.

```sh
node scripts/audit-growth.mjs FROM.ngz --ticks 600 --native-gpu --expected TO.ngz
```

The observer duplicates the controller immediately before its first decision after a transfer. The unmodified duplicate must reproduce all raw outputs, sampled actions, physical commands and the random cursor. One comparison removes every newly delivered learned change. The `muteTemporal` comparison removes only newly delivered sensory links. When any are combinations, `muteProducts` removes those alone while leaving the individual links intact. The audit checks that the sum of inherited weight times measured receptor response explains each changed sample in that comparison. The live world must finish with the original uncompressed checkpoint hash.

In the selected interval from tick 4,800 to 5,400, 11 of 12 observed first decisions changed a command when all newly delivered learning was removed. Four involved direct sensory transfers. Removing just those links changed a jet command in #5214 and dye commands in #4538, #6807 and #5795. All 15 changed samples in those comparisons agreed with the predicted shifts to within 1.12 × 10⁻¹⁶. The interval was chosen for likely transfer events, so it cannot estimate their usual frequency. A new receptor starts centered on its first reading and a motor may be cooling down. An unchanged first command can still be followed by later effects. A transfer before the observer attached is outside its coverage.

### What did a newly inherited combination do at its first opportunity?

The same audit replayed ticks 601–1,200 of the rules 39 run above. It captured 39 first decisions after expression. In seven, a combined connection arrived during growth. Removing just those connections changed a command numerically in five cases. The differences were very small. Two dye commands changed by less than 0.000000001 on a 0–255 scale. The largest angular difference, a jet on #5953 at tick 1,002, was 0.00059 radians, about 0.034°. A new receptor starts centered, and a new output may be on cooldown.

The uninterrupted run and the observed replay ended with the same uncompressed SHA-256 digest, `ecf8c0555f05ede1990f97d8ae98b6dffc16e3f78982b7e1039236a0ec390689`. The first-decision comparison verifies physical delivery. The much larger effects seen on some older controllers could reflect their own learning, inheritance at birth, or both. Establishing a durable benefit from learning transmitted during growth needs a longer comparison.

### Do the same connections matter later?

To follow each delivery of learned combinations beyond the first decision, add a limit in controller steps. This example uses two saves 1,200 world ticks apart.

```sh
node scripts/audit-growth.mjs FROM.ngz --ticks 1200 --native-gpu --expected TO.ngz \
  --follow-products 240 > growth.jsonl
```

A second set of weights begins with just that delivery zeroed. It receives the same subsequent gradients as the living controller, including the full normalization and independent clipping. Growth keeps only the same receptor combinations and motor addresses. At each sampled command the observer reconstructs the output and the keyed draw and checks the shift against the individual terms. All other learned weights, observations, neural states and rewards are held at their observed values. This isolates the remaining contribution of the inherited change in the situations the animal actually encountered. A different choice could have changed its next experience and training. The audit cannot predict that alternative lifetime.

Each `product-history` line pairs with the first decision by individual ID and age. Its tick records when observation ended. `steps` includes cooldown, `exposed` counts steps when an affected motor was sampled, and `over1` and `over5` count steps where at least one command changed by at least 0.01 or 0.05. Magnitudes and colors use a 0–1 scale. Jets and swimmers use the distance between the two command vectors. A grip is binary. The peak entry gives the observation age, step offset, signed turn in radians where applicable, and contributing signal and weight values.

In the rules 39 run, ticks 601–1,800 contained 79 first decisions after inherited changes appeared during growth. Sixteen included combinations. Thirteen of those had a nonzero initial effect. Five reached a difference of 0.01 at some point and one reached 0.05. Nine observations lasted all 240 steps, five reached the end of the archive and two lost all tracked connections during development. The replay matched the original uncompressed SHA-256 digest `7c1ea93faa085d59a036d0fe1e4ab53f65c02b8a5b843c300914c3ded744dd4b`.

At tick 1,644, #8965 expressed 32 inherited combination weights at age 87. The largest initial command change was only 0.00022. By tick 1,756, after 11 updates, eight of those weights shifted the green channel of its emitter from 51.73% to 46.49%. Their summed contribution was −0.209672 before the sigmoid. That difference appeared in a color command. The amount of dye released and any benefit to the animal are separate questions. Two other animals, #6682 and #6417, showed zero change on the first step and later differences of 0.026 and 0.019 in their swimmer and jet commands.

### When a decision crosses a threshold

In the next 1,200 ticks of the same archive, 18 of 76 observed deliveries included combinations. Six reached a difference of at least 0.01 within the window and two reached 0.05. Eleven windows reached 240 steps. Five ended with the interval, one lost the controller and one lost the body. The uncompressed digest at tick 3,000 was `1a0bc17b2f64985cb30b1c8e6d2aab3b6a4c6ed71ff02226df50ef74b4e98f0d` in both runs.

At tick 2,130, six inherited combination weights arrived at a new grabber in #11731. The first sample shifted but stayed on the same side of the grip threshold. Two hundred steps and twenty learning updates later, a shift of 0.017168 took the sample from −0.014195 to +0.002973. It flipped the decision in just one of 48 opportunities. A separate replay through tick 2,400 confirmed the positive draw and a closed grip at tick 2,330. The nearest rock was still 50.64 units from the cell surface, and the cell made no reef contact over the observed interval. The command alone cannot establish successful anchoring.

## Dormant links during growth

The selected organism's panel counts dormant sensory links separately, including the subset fed by combinations. Each is one nonzero inherited change held for a matching receptor or motor. Neither a dormant coefficient nor its appearance in this list means it affected a command. Some will never turn on.

Rules 40 retire a missing address after the corresponding paid build finishes, including its whole maturation queue. An obstructed bud keeps its chance while it waits. A failed growth attempt does not consume a visit. A future muscle can still join a new cell to an older living anchor. If one necessary input becomes impossible, its whole combination is removed, while independent signals can still arrive. A permanent program halt releases the remaining dormant data. Ancestral names inside an address never count as evidence that its outer build is finished.

Applied to a copy of the rules 39 snapshot at tick 1,800, the check reduced stored sensory links from 60,302 to 45,606 and combined groups from 2,061 to 1,445. Of 5,790 bodies, 364 had smaller records. The saving was 3,641,495 of 418,727,452 uncompressed living-body bytes. Old worlds keep their storage rules. Some future addresses may still be unreachable for other reasons such as placement or energy.

A second check replayed the same 8× world from tick 600 to 1,200 with pruning enabled, retaining the old header for comparison. The two endpoints had 1,378 accumulated sensory deliveries on the living controllers. All 5,415 living bodies matched byte for byte after excluding dormant rows and their proofs. Trimming both endpoints once at the end still left differences in 14 living bodies, all in the middle of a later build when cleanup deliberately waits. Fourteen of 1,166 drifting embryos also had different dormant records. Once those were excluded the embryos matched, and all remaining checkpoint frames agreed, including water, particles, pollen and ancestry. This check covers one interval.

## Separate inherited responses from later learning

In **Ecosystem → Find an organism**, select **Inherited sensory response**. This comparison is available for worlds created under rules 45 and later. Pause on a match and select **Track command** under **Sensory history**.

![Jet 7 on organism 6605 with four evaluations of one command](images/inherited-response.jpg)

At tick 1,200 of an 8× WebGPU basin with seed 1321, #6605 had completed 22 updates. The arrows at Jet 7 use the same readings, current recurrent state, motor scale and random draw. Only the sensory history projection changes.

| Reading | Strength | Bearing | Calculation |
| --- | ---: | ---: | --- |
| Actual | 63.0% | 101° | The command the organism sampled |
| Inherited | 58.5% | 36° | Restore each active sensory history link to the value it received |
| Direct only | 64.9% | 115° | Keep current direct weights and omit combinations |
| Muted | 59.6% | 143° | Remove the sensory history projection |

The finder tests **Inherited** against **Muted**. It requires a difference of at least 0.05 of full command range, including direction for a jet or swimmer. It can find an inherited effect even when later learning cancels it. At tick 600, #3136 would have commanded Grip 2 on with the inherited weights. After 50 updates the actual command was off, as was the muted command. A command alone cannot establish that a grip took hold.

The diagram hides alternate readings that agree at display precision. A cell can arrive long after birth. Its matching weights enter the record at first expression. Remaining cells keep their values through reordering. New links start at zero, and a missing endpoint removes that link from the comparison. The reference goes into the save, stays out of the learning calculation and never travels through pollen. Offspring receive a fraction of the parent's current weights. The viewer does not rewind the animal's posture, internal state, experiences or other forms of learning. This comparison answers a question about one command.

At tick 1,800 in that run, 590 of 6,111 living organisms met the finder criterion. The reference arrays used 4,605,784 bytes across 3,149 active controllers. At ticks 600, 1,200 and 1,800, removing only the measurement fields and normalizing the rules number in a test copy reproduced the rules 44 checkpoint hashes exactly. The compressed file at tick 1,200 grew from 595,514,099 to 597,726,411 bytes.

## Can a grandparent's learning still change a command?

![Two Jet 7 commands in the same recorded decision on organism 29299](images/two-births.jpg)

In one 8× Tidal Basin (WebGPU, seed 1321, rules 43), a new cell in #24555 added a light input. A new material address starts with zero learned weights. By tick 4,200 the animal had trained all ten connections from that input. Its five-tick-old offspring #26954 had completed no updates. Nine matching connections had transferred. The tenth output, a grip, was absent. In total all 72 nonzero weights on the child exactly matched corresponding grandparent values at that snapshot times the inherited retention of 0.9848049233082099. The first birth preceded the recording by five ticks. The other 63 weights may include earlier learning.

After 29 updates, #26954 reproduced at tick 4,491. All 99 received weights on #29299 matched the recorded parent values times the same retention. The grandchild learned for 30 more updates. At tick 4,800 it fired three jets. The full native replay from 4,200 reproduced the uncompressed world checkpoint at 4,800 byte for byte.

Two comparisons isolate what survived those updates. In the first, clear the 72 received weights on #26954 before its first update. In the second, clear just the nine from the new light input. In both, apply the same subsequent numerical changes and the same second transfer. Hold the final sensory readings, recurrent contribution, heading and exploration draw fixed. The table gives absolute differences from the measured directions. A large turn on a weak jet can still produce very little force.

| Jet | Recorded strength | Clear all 72 | Clear just the nine |
| --- | ---: | ---: | ---: |
| 5 | 67.23% | 36.72° | 2.65° |
| 6 | 2.08% | 22.52° | 1.50° |
| 7 | 99.85% | 26.82° | 0.18° |

The clearest effect specific to the new cell was on Jet 5. The large Jet 7 change in the image reflects the entire inherited starting vector. Only the recorded jets pushed the water. A freely swimming animal with different starting weights would experience different feedback and could learn differently. This comparison cannot establish a survival benefit or the frequency of such effects.

In another family in the same world, #6207 learned 182 nonzero weights. Six successive descendants had a zero learning rate for sensory history while their other neural learning continued. At tick 6,000, #40338 still carried 48 matching weights. Removing them shifted its swimmer command by only 3.72 × 10⁻¹³ of full range. Counting surviving connections alone would miss how far their influence faded.

### Check the numerical evidence

Run `node node-harness/twoBirths.mjs` with Node 24. The [fixture](../node-harness/fixtures/two-births.json) includes the controller layouts, transfer values, measured changes and actual decision. The [verifier](../node-harness/twoBirths.mjs) checks both transfers, the digest covering 601 controller observations, the final weights and all three recorded jet directions against their water impulses. It also reports signed angles in screen coordinates and the distance between normalized command vectors.

Each stored change is the difference between successive observed weights. The measurements reproduce the factual trajectory exactly. For the cleared trajectory, every endpoint weight agreed within 10⁻¹⁵ with an independent copy updated during replay. Neither path reached the clipping boundary. The verifier uses the independently recorded endpoint for the final calculation. This compact evidence omits the world state and training gradients. The archive hashes identify the source files and require the full checkpoints to verify.

## Which new cells changed a command?

In **Development**, track a growth site, then choose a build. The rings locate the surviving cells from that payment. When one of their sensory channels had a visible learned effect, the mint ring marks the affected actuator. For a swimmer or jet, the mint arrow shows its actual command. The coral arrow shows a replay using the original strengths of the direct links from that build for one type of signal.

The viewer groups receptors by the build that made the cell and the quantity sensed. It tests each group against the commands sampled at this observation. It restores the group's direct sensory history weights to the values they had when received. A link that arrived with zero strength is distinct from a link whose history was never recorded. This leaves other direct links, combined signals, neural state and the random draw fixed. For a vector, the comparison includes both direction and magnitude. The panel shows the largest command difference for that build when visible at the displayed precision. No observation is inferred for an unsampled motor or a missing cell. The arrows show requested directions, which can be opposite to the impulse in the water.

![Two directions on the older swimmer beside the four newly grown cells on organism 8997](images/learned-build-8997.jpg)

In the 8× WebGPU Tidal Basin under rules 47, seed 7319, a growth instruction passed from #5223 to #6392, #7628 and #8997. The same three weights for one, two and four cells survived those births. Its expression seed changed in #6392. At tick 2,400, #8997 had one cell in its second build and three more queued. The sequence was a chloroplast, a neuron, a swimmer and a chloroplast. All four were alive at tick 3,000.

At that tick an older swimmer received a command at 93.4% exertion and a world bearing of 278°. Each row below repeats that same choice, restoring only the direct connections from local light changes in the indicated cells.

| Source | Receptors | Replayed exertion | Replayed bearing |
| --- | ---: | ---: | ---: |
| First build | 2 | 74.0% | 263° |
| Second build | 4 | 87.9% | 292° |

The two groups shifted the bearing in opposite directions. All 40 direct weights from the second group's light receptors to the ten output means began at zero and changed in life. These four cells had acquired influence over an older swimmer. This single decision tells us neither whether the turn was beneficial nor whether the same acquired response reached any offspring.

A floating embryo at tick 3,000 matched the entire growth program, inherited frame, temporal and dispersal genes and both parents of #16724 at 3,600. It carried #8997’s growth site with a changed age window and slightly different weights. The pollen donor #9594 contributed the seven-cell frame and the neural policy, including 49 nonzero direct links and 56 from combined signals. This offspring received growth instructions from #8997 without the swimmer response measured above.

Run `node --test node-harness/tests/buildLearning.test.mjs` for a replay from the saved specimen. The test checks both effects against the original named inputs, the angular difference, the applied motor command and an independent vector difference. It also checks that inspection preserves the encoded organism.

## Following dye through a current

Choose **Dye** in the map menu. **Find dye** visits the cell with the largest individual RGB channel in this frame. This can be a mixture left by many animals. **Enhance** applies a fixed curve to the peak channel and scales all three channels together. The same faint concentration gets the same contrast across habitats and recordings. The numeric readings stay on the unmodified 8-bit display scale. A zero can include faint traces lost to rounding.

At a distance, the **Dye** map shows water and rocks. Choose **Life** to put the organisms, food and drifting reproductive cells back over the same water. Tap the water with **Inspect** to zoom into a plume. Anatomy appears automatically at 0.45 CSS pixels per world unit, regardless of device resolution. A selected organism keeps its location marker at every scale. Only drawing and picking change. The entire world continues to interact.

Choose **Measure light**, then tap two places. Watch a plume move through this fixed line, or step through a recording. The estimate integrates the distance inside each crossed fluid cell using the eye solver. Rocks are opaque. The measurement uses the end-of-tick field and displayed positions. An animal's eye samples the full-precision field during its decision, and the illumination at its target is a separate factor. A line drawn on a recording cannot by itself identify an emitter, recover a decision or establish signaling.

In a 24× recording with 48,317 living organisms at tick 1,260, a line across 1,745.9 units of water gave an estimated 62% transmission. Both WebGL and Canvas gave the same reading when toggling **Life** and **Enhance**. This describes one path in one frame. Tracking the organisms that contributed to a particular mixture would need additional evidence.

### Two neighbors at tick 3,628

In the 4× CPU Tidal Basin (seed 7319, rules 58), #3440 saw tissue on #3270 over a distance of 13.49 units. Full-precision path transmission was 82.76%. Including illumination at the target gave a received signal of 0.68468. At this tick #3440 sensed the water before #3270 emitted again.

In a paired replay, removing only the previous tick's pigment deposit from one of #3270's cells reduced blue at the target from 29.795 to 29.149. The target was in a neighboring fluid cell. With advection of dye alone turned off for that pass, the same deposit contributed 0.286 units of blue, compared with 0.646 under the actual current. The comparison kept the original actuation, energy payments and water forcing. Suppressing all 27 preceding releases from this cell raised the received signal to 0.70536. The animal still saw the same target.

At tick 3,620, substituting the eye inputs from the corresponding 19-release omission changed the jet direction by 0.57° with the same controller state, weights and draw. This measures one sensory effect on a command. The comparison leaves open whether the change affected survival or reproduction.

## Knowing which command was issued

Two animals may see the same water and feel no contact despite having issued opposite grip commands. In rules 60, the next observation includes a copy of what each motor actually commanded. This is often called an *efference copy*. The controller can learn how the result of its own action depends on earlier actions and the surrounding conditions. A command to close a grip can be followed by no contact at all.

The input for each grip is +1 for closed, −1 for open and zero before the first command. A jet or swimmer supplies the forward and lateral components of normalized thrust in the body's frame **when issued**. The components stay constant through a turn until a new command. A dye emitter supplies three color settings and effort. A muscle supplies excitation. Other organs supply their effort. Those settings range from zero to one. These are the commands before contact, load, aging, water forces or other constraints affect the outcome.

The new connections into the recurrent network start at zero. This preserves the starting weights and random draws on the older channels. Each command costs one held value and one connection per hidden unit, using the same reference cost as the sensory connections. Selection can change the weights through mutation and partial inheritance of learned changes. A new organ starts with an empty reading. Surviving organs keep their readings through a change in body shape, keyed by material and role. A muscle must retain both endpoints. A living animal's save includes the held commands. Neither a newborn nor a pollen grain inherits the parent's last action.

### One grip on a drifting rock

In a 4× CPU basin, seed 7319, we compared decisions at tick 1,201 with the same observations, recurrent state, policy and exploration draws. For the alternate calculation we restored just the input weights from prior commands to their innate values. Of 747 newly sampled grips, three switched sides of the closing threshold. These are two calculations of a single decision. They say nothing by themselves about contact or reproductive success.

A follow-up screened ticks 1,201–1,800 for bodies with a grip due at or near a rock. Of 6,246 grip samples on those bodies, 35 switched. Two of the changed grips had contact at the start or end of the tick. Organism #1566 kept its hold on fixed rock #51 at tick 1,678. In a paired replay using the alternate grip it released. Organism #1768 brushed drifting rock #127 at tick 1,683 and kept its grip open. With the alternate choice it caught the rock.

For #1768 we replayed the decision four ways. Both calculations began with the same prior neural state. We kept the ordinary hidden state and substituted only the indicated motor outputs for this decision, before sampling. All later choices and the rest of the world ran normally.

| Outputs replaced for one decision | Grip on rock #127 | Rock position difference after 60 ticks |
| --- | --- | ---: |
| None | Open | 0 |
| Just this grip | Closed | 0.50692 units |
| Other outputs only | Open | 0.00047 units |
| All outputs | Closed | 0.50671 units |

We then used the same method with only the learned weights from cell 1’s previous grip command restored to their innate values. The sampled command for cell 11 changed from −0.00596 to +0.00372, enough to close it. The difference after 60 ticks was 0.50666 units. This is a selected near-threshold case. It shows a physical consequence of a learned connection. It does not establish that grabbing, releasing or carrying this connection was advantageous.

Run `node --test node-harness/tests/commandFeedback.test.mjs` for initial conditions, costs, cooldowns, motor readings, growth, muscle replacement, pollen, later expression and saved state.
