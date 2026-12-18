# What happens when two bodies meet?

From rules 68 a cell can hit another animal's cells and the struts between them. Both bodies respond on the same tick. Central impacts transfer motion. Off-center hits can turn the mesh. The local impulse can flex a limb on its next integration. Empty space between branches remains open. The simulation assigns no action or reward for hitting, dodging or following.

![Replay at tick 3065. The original animals have 31 crossing links. The same animals in the new simulation turn and stay apart.](images/shared-impact.jpg)

Both sides show the full simulation of Cove, 4×, seed 7319. The right side changes the impact rule after the identical observation at tick 3030. Each uses its own subsequent water, metabolism and neural decisions. The colored trails follow centers of mass. The second encounter in the comparison, #4867 and #4051, takes place near the lower wall. In another case, #4941 and #4741, the two trajectories agree through tick 3017. At tick 3034 these animals had ten simultaneous link crossings with the earlier response and zero with the new one.

## Reading a crowded contact

![Two encounters from the same 8× recording, before and after giving adjacent membranes a shared boundary.](images/contact-surfaces.jpg)

The luminous membrane around an isolated cell extends to 1.54 times its physical radius. That made an animal drawn later cover parts of its neighbor, even when the solid cells barely overlapped. Both sides above use the same recording of seed 1321, tick 1500. The first pair, #7010 and #5681, had about 1.6% of the smaller body's solid area in common. For #7929 and #10499 beside the rock it was about 2.4%. Neither pair had crossed links.

In the magnified Natural view, WebGL adds one smooth distance field per visible animal and rock. Subtracting the animal's own contribution locates the neighboring surface. The colored rim bends inward where the two would overlap. The organ stays visible even when the meeting point would lie inside it. Struts soften over a solid cell. The pass reuses the geometry already on the GPU. Canvas uses a narrower rim when zoomed in.

This is a visual approximation. The field describes cells and rocks. It omits struts, and at a three-way junction neighboring contributions can add up. Use the selected cell's measured contact and pressure to tell when physical contact occurred. To check for tangles, examine the actual links. In the same 8× run, #8032 and #7340 first developed three crossed links at tick 1932. That tangle persisted until #8032 died at tick 2083.

## When a fork closes

![The same fork at tick 1950 opened to 45 degrees in the original replay and 69 degrees when the joint could yield.](images/yielding-fork.jpg)

A single shove can clear one side of a fork by driving the other side through the trapped animal. From rules 74 a loaded terminal rod can yield at its attachment during contact. The solver follows a chain back toward the hub, considers the deepest eligible pressure relative to the combined contact radii and allows one branch per animal to turn. Both animals must be free of fixed or remembered rock support. A free chain can pivot. Where elastic joints exist, none of their bending energies, *k* × (1 − cos angular error), may increase. Each turn is limited to 0.1 radians and the arc at the farthest branch point to 40% of the smaller endpoint radius.

Recentring the mass and removing the best fitting rigid rotation leave the shove and spin to the ordinary impact calculation. The shape change preserves rod lengths and adds no second kick or touch signal. A fixture from this encounter checks the joint energies, the moving cell paths and 65 spring orders including the original.

Both images show #8032 in teal and #7340 in gold, extracted from full 8× native WebGPU runs of seed 1321. Replaying the rules 72 save from tick 1931 with only this joint response enabled gave identical incoming positions and velocities at tick 1932. Each run then proceeded independently. Here a crossing means that the interiors of two finite links intersect at the end of the tick. The opening is the angle at the indicated fork, measured toward its two arms.

| Ticks 1932–2082, this pair | Original | Joint can yield |
| --- | ---: | ---: |
| Ticks with mechanical contact | 151 | 126 |
| Ticks with crossed links | 151 | 0 |
| Deepest disk overlap as a fraction of combined radii | 84% | 19% |
| Opening at tick 2082 | 28.7° | 67.3° |

A separate pair at a rock still crossed at tick 2082. Starting at tick 1800 instead gave zero crossed pairs anywhere in this basin across 285 completed ticks, compared with 155 pair-ticks in the original. Those two starts share the same history and cannot establish a general rate.

In an independent 4× CPU replay from tick 900, the original pair #312 and #1099 stayed clear, but two other animals crossed for seven ticks through tick 1240. Neither had used the new joint response. The world total went **up** from three to seven crossed pair-ticks. Changes to one encounter can change which animals meet later. The test of the fork isolates a specific failure. Other contacts can still tangle.

## Finding the next persistent tangle

The [optional end-of-step audit](HEADLESS.md#do-animals-pass-through-one-another) tracks every pair after the terrain and birth passes. It separates episodes already in the starting save from new ones. A pair can have several crossing links on one tick. Each such link intersection counts once, but the pair contributes only one pair-tick.

The audit replayed the original 8× save above, ticks 1932–2085, with no rule changes. It found #7340 and #8032 at tick 1932, then #6881 and #11023 at tick 2082. The first episode lasted 151 ticks. The second was still open at the end. Across 1,203,022 living body-ticks the audit counted 155 crossed pair-ticks and 986 individual link intersections, agreeing with a separate scan of every completed step. The deepest disk overlap was 84.01% between cells 1 and 11 of the first pair at tick 1940. Four warmed 8× snapshots with 7,966–8,511 animals took a median of 8.7–10.1 ms per scan on the test machine. The ordinary runner skips the scan.

## Where the old force went

Formerly, an animal finished integrating before it searched for other animals. It left a small force on a touched cell for the **next** integration. Its neighbor could see a different geometry on its own turn. A cell could also fit between two neighboring disks without meeting any resistance from the link.

The grid still serves sensing, food and [passive feeding](CONTACT-FEEDING.md). The fang's capture surface extends beyond the solid core. Its original ordered search, one draw per fang per opponent, reserve limits and touch feedback remain intact. A bite can precede a bounce. The previous per-cell repulsion search is skipped for new worlds.

## One shared mechanical pass

1. Save each actual starting center while expanding the existing grid bounds. Water, grips and constraints can change the implicit Verlet velocity, so subtracting this velocity from the final position would give a different path. Include surviving cells at both ends of the step and new tissue at its first pose.
2. Cover each swept body box with tiles. Enumerate each overlapping pair once. An unusually large envelope checks all possible partners directly instead of occupying thousands of tiles. No animals are culled by the display or distance from the viewer.
3. For disks, solve for the first impact along the relative motion, including a complete pass through a neighbor in one tick. For a cell against a moving strut, check the closest point on the finite span and solve for the material point where a change of side occurred. The strut radius is 32% of the smaller endpoint radius. Its two ends share loads in proportion to their distance from contact.
4. Split the response into translation, rotation and deformation. Keep 9% of the deformation component. The same projection measures the approach speed and distributes the impulse. Effective inverse mass includes the **square** of that fraction. For freely moving bodies the impulses are equal and opposite. The normal coefficient of restitution is 0.43 above 0.035 world units per tick. Slower contacts dissipate their incoming normal speed without a bounce. A fixed support absorbs its reaction.
5. Resolve velocity once. Allow a loaded branch to yield where its joints permit. Four alternating passes reduce penetration, closing 88% of the outstanding linearized gap per visit. Move and turn a free mesh without stretching its springs. Update both Verlet coordinates so movement to clear space adds no speed. Recheck the walls before the ordinary reef pass. New offspring first take part on their next physical tick.

## When a body changes shape

Rules 69 check the space along a proposed link as well as the disk at its end. At tick 958 in a 4× trial of seed 7319, a branch on #1096 grew through a link on #309. Both tips had room. The two animals remained threaded through the end of the trial at tick 1200. The new check rejects that placement while still allowing growth into clear water elsewhere on the animal.

The same geometry applies to starting positions, direct births and germination. A seed keeps a small map of its own links while asleep. It can test a position without waking its brain or moving the embryo. The placement index includes living bodies at their current positions and a separate set of accepted offspring awaiting admission. The check describes the moment of placement. A neighbor may still move into the site later in the same tick.

## When contacts disagree

Four passes can clear one contact and push another cell across a link. A final check uses the rotated positions, including where the tip of one strut has slipped just inside another. The correction is positional. A cell may travel around a free end. If the same strut already crossed a surviving link at the start of the tick, the bodies can separate without being pushed back into that tangle.

A remembered grip on a rock can also undo an earlier correction. A hold that would drag another cell inside that rock gives way. The gripper can still make fresh contact at its actual position. A failed hold leaves the motor command alone.

## Cost of finding the contacts

For each candidate pair, the engine makes two short lists of cells whose sweeps can reach the other body’s box. It reuses those coordinates for both disk and strut tests. A strut may span a gap between two distant endpoints, so the strut tests still examine the entire opposing mesh. A remembered endpoint index is a hint. The solver checks the point’s identity against the current grid and searches again if a limb has grown, died or changed order.

On a 4× CPU fork of Cove at tick 3900, running both searches on the same 100 measured poses took a median 4.20 and 3.56 ms of CPU time per tick, respectively. The second search was faster on 98 poses. This measures discovery alone. The full tick also integrates the animals, water and ecology. The checks compared contact order, participating cells, intersection fractions, normals, reach and remaining travel. A separate test of 4,800 changing configurations matched all 1,196,094 contacts.

## Tests and limits

An offline comparison starts with all 2,394 organisms from rules 67 at tick 3900. The control reproduces the original trajectory. In a second process, use the same saved state and switch only the contact rule for the following 300 ticks. The trial changes later births, resource access and movement. It does not isolate the contribution of any one evolved trait.

| Observation over 300 ticks | Earlier push | Shared impacts |
| --- | ---: | ---: |
| New episodes of crossed links | 1,763 | 2 |
| Pairs with crossed links at tick 4200 | 173 | 53 |
| Deep cell overlaps per tick | 59.76 | 3.61 |

An episode starts when any strut crosses a strut in another body whose links were clear on the preceding tick. Deep overlap means a center distance below half the combined radii. **163 pairs already had crossed links at the fork.** A contact solver can hold a pre-existing tangle in place. A separate rules 68 start of seed 7319 had one new crossing episode through tick 1200. Existing saves retain their own rules. The fork is a diagnostic comparison.

This is a discrete approximation. A correction can push a different limb into a neighbor outside the original candidate list. A moving strut can change sides twice within a step. Rotation and position projection can leave angular momentum error, especially in deep multi-contact tangles. A rock or wall can exchange momentum with a body. Check those cases separately from the isolated tests.

```sh
node --test node-harness/tests/bodyImpacts.test.mjs node-harness/tests/contactBounds.test.mjs
node scripts/run-world.mjs --out artifacts/impact-check --scale 4 --seed 7319 --ticks 1200 --checkpoint-every 300 --review-every 60 --no-stdin
```

## What the animal feels

From rules 70, an impact contributes to the existing contact and pressure inputs of each struck cell. The collision solver records the normal speed change on that side of the collision, in world units per tick. A hit three quarters of the way along a strut sends three quarters of its reading to the far end and one quarter to the near end. A resting contact with no impulse still sets the contact bit. There is no second collision search.

At the next neural evaluation a cell reports any touch from feeding, rock or body. For pressure it takes the stronger of rock pressure and `tanh(2 × sum of body readings)`, using the rock scale of 30 world units per second at 60 Hz. After the animal acts, that tick’s collision pass replaces the readings. This preserves input dimensions and the mapping of inherited connections. The simulation gives no reward for pressure. The neurons can use it in the context of that animal’s other sensations, memory and experience.

In **Find an organism**, choose **Touching another body**. An orange ring marks each struck cell in the selected animal. **Body contact** reports the strongest such cell and its normalized body pressure at the displayed tick. A later action can reflect a touch that has already ended. A sampled recording can miss it altogether. A checkpoint retains the full precision needed to resume. A recording reserves one of 257 fractional values in each existing flag word for absence or 8-bit pressure. The finder reads this alongside coordinates, without constructing the shapes of unselected animals.

A 4× CPU run of seed 7319 over 900 ticks supplied 48,605 neural evaluations after contact. Repeating each forward pass with the same policy state and motor noise, masking only the two body contributions, gave 48,685 matched jet and swimmer commands. With touch, 12,672 had higher effort, 12,914 had lower effort, 403 moved from idle to active and 509 moved from active to idle. The transitions are subsets of the effort counts. Replaying without the observation code produced the same final checkpoint hash. This measures immediate sensitivity. Establishing whether the animals learn useful responses requires a longer intervention.

## A learned response to a collision

At tick 294 of a 4× Tidal Basin, Cell 6 of #562 felt a swimmer on #537. Both of #562’s blue cells were jets. The one that felt the impact reported 12% pressure. On the next tick the **other jet**, Cell 4, fired at 93% effort.

![Two views of the same encounter. With the reading available Jet 4 fires. Hiding only that reading leaves Jet 4 idle.](images/learned-touch.jpg)

Would it have fired anyway? Four copies of the same save let us change the sensory reading and the strength of two connections independently. All four keep the physical collision, the animal's prior experience, memory and the same exploration draw. The only input difference is the latest touch and pressure on Cell 6.

| Jet 4 effort at tick 295 | Contact sensed | Contact hidden |
| --- | ---: | ---: |
| Current brain | 93.19% | 0.00% |
| Restore two learned connections to their initial strengths | 20.75% | 21.18% |

The two connections carry changes in touch and pressure relative to recent experience into the effort command for Jet 4. Both started at zero. By this decision their weights were 0.8874 and 1.1753. The animal retained the same cells and neural layout through all 29 core updates and 18 sensory history updates. Restoring just these two weights almost eliminated the response to this particular collision.

The change in travel was modest. With subsequent contacts enabled in both runs, the two positions of #562 were **0.59 world units apart** at tick 331. This was a striking instance selected after watching many motor decisions. It demonstrates a learned change in the command. It leaves open what reinforced the change and whether it helps #562 reproduce.

### Reproduce the four decisions

Run `node scripts/replay-learned-touch.mjs` from the repository root. The script seeds the CPU simulation under rules 70 with seed 7319. It identifies both inputs and the motor by their inherited addresses, verifies the pre-action save in each replay, and checks the actual sensory vectors, sampled commands and water output. Reference hashes were recorded on Node 24.24.0 on Apple silicon. Cross-platform math differences can invalidate an exact replay.

To keep the save and both unmodified-weight recordings, run `node scripts/replay-learned-touch.mjs --record touch-replay` with a new directory name. Allow about 260 MB. Open each recording separately in **Worlds → Open recording**. Find #562 at tick 294 and advance one sample to see the decision. The `sensed.ngv` recording keeps the touch and `hidden.ngv` removes that one reading after the first frame. Both cover ticks 294 through 331. The save keeps the original reading.

## Can offspring use a learned connection?

![Two recorded encounters. Parent #562 and offspring #2141 each sensed a collision on Cell 6. Jet 4 effort was higher with that signal in both replays.](images/inherited-touch.jpg)

The first offspring of #562 was born at tick 60, when both weights were still zero. The second had no working brain at birth. The third, **#2141**, was born at tick 1184. It had an eye where its parent had an attractor. The two inputs on Cell 6 and the output on Jet 4 still had matching inherited addresses.

At that birth the parent's weights were 1.4049 for touch and 2.0198 for pressure. The offspring inherited **6.74% of each**, exactly matching its retention gene before its first learning update. Its own experience then changed the weights.

| Connection to Jet 4 | At birth | Just before tick 1380 |
| --- | ---: | ---: |
| Change in touch on Cell 6 | +0.0947 | −0.1464 |
| Change in pressure on Cell 6 | +0.1362 | +0.2726 |

At tick 1379 Cell 6 felt a collision. Four copies of that save isolate the effects of the sensory reading and the two contributions that came from the parent. Subtracting those contributions at decision time preserves the offspring's later changes to both weights, including the reversal in the first row. All four copies use the same random draw for Jet 4.

| Jet 4 effort at tick 1380 | Contact sensed | Contact hidden | Effect of sensing contact |
| --- | ---: | ---: | ---: |
| Current brain | 37.23% | 22.54% | +14.69 points |
| Subtract the two inherited contributions | 27.69% | 31.71% | −4.02 points |

In this decision the inherited share changed even the **direction** of the response to touch. The physical effect was small. With both weights intact, sensing or missing that one touch put the animal's centers only 0.042 world units apart at tick 1416.

We selected this example after screening 435 jet decisions from this animal. Of the 56 immediately following a body contact on Cell 6, subtracting those two inherited contributions changed 14 efforts by more than five percentage points. The median absolute change was 0.056 percentage points. The screen re-evaluated individual decisions with identical exploration noise. Only the selected decision received the four full replays above. These measurements leave open how the offspring would develop without that inheritance from birth and whether either response leads to more descendants.

Run `node scripts/replay-learned-touch.mjs --offspring` to reproduce the birth check and the four decisions from seed. Add `--record offspring-replay` to keep the save and two recordings with the learned weights intact. Allow about 430 MB. Find #2141 at tick 1379 and advance one sample. Each recording ends at tick 1416.

## A second contact with a rock

In a 4× CPU run of seed 1321 under rules 69, a new crossing lasted 35 ticks. At tick 1512 the ordinary body pass had already left the tip of #2043 on the correct side of a strut of #1845. Two cells of #1845 then met moving rock #65. Translating that entire animal twice drove its opposite side through #2043.

From rules 71, after a first contact a free mesh can turn about its center of mass while clearing the same rock. The turning share depends on the contact arm and moment of inertia. The normal translation covers the depth left after rotation. Both Verlet positions move together so the correction adds no speed. A grip, contact with a different rock or a proposed pose that clips a local rock or wall keeps the translation fallback. The solver checks nearby rocks only on these secondary contacts.

Replaying the same save from tick 1511 with only this part changed kept the tip on the original side at tick 1512 (signed distance +0.391 instead of −0.103). Across the next 60 ticks, crossed body pairs summed over ticks fell from 35 to zero. Shallow disk overlaps rose from 847 to 867. Neither branch had a disk overlap deeper than half the combined radii or a residual rock penetration above 0.0000001 units. This addresses one source of tangled limbs. A crowded animal pressed from several directions can still slip through another mesh.

## When there is room beside a rejected birth site

At tick 769, #407 in a 4× CPU basin of seed 1321 had room between cells for a child under rules 68. The nearest cell surfaces were 1.85 units apart. A link of the child nevertheless crossed a link of its parent. They remained crossed through tick 810. Starting from the same state at tick 768, the rules 69 clearance check rejected the site. Both remaining choices intersected other animals. No child was admitted and the parent retained its energy.

From rules 72, a completely blocked brood gets one local search with the last viable embryo in the final attempt. The earlier positions and sibling opportunities take precedence. The search checks six directions around each of up to three rejected sites, up to two units or the diameter of the smallest cell, whichever is smaller. The directions rotate with the proposed sites. There is no additional random draw. The inherited spawning range, full clearance checks, nutrient charge and energy transfer still apply. A fully blocked birth keeps its cooldown. Seeds retain their own landing and germination process.

In the replay, #1605 fitted two units from the second proposal. Parent and child remained alive and their links stayed clear of each other at all 42 samples through tick 810. The parent had 96.28 energy after paying for the birth. In a separate geometry audit of 208 rejected broods, 43 had an admissible shift with this search. The accepted offsets averaged 0.43 units farther out. These were independent placement checks on the original poses. Additional births can change the occupancy of later sites and alter selection.

### Turning on the first contact

A second example exposed a limit of waiting for the second hit. In a 4× run of seed 7319 under rules 70, rock #44 moved #756 twice at tick 1006. Its first correction left only 0.75 units between a neighboring tip and a strut. Changing the second movement alone still took the strut across #1012.

From rules 73 a free body can turn on the first hit as well. A turn may leave one existing overlap for the immediately following cell only if it improves on both the starting pose and straight translation. The solver checks that this cell will actually hit the same rock first and that even its fallback translation would leave the whole body clear of local rocks and walls. Otherwise it rejects the proposed turn. This extra check is local to an animal already touching a rock.

Replaying ticks 901–1042 from the same save with just the reef pass changed eliminated the 35 crossed pair-ticks. Deep disk overlaps dropped from four to zero, while total disk overlaps rose from 2,231 to 2,242. In a separate stress test with 31,861 synthetic poses, all 7,398 contacts deferred to the next cell were handled without a skipped cell or a residual local correction. Tight gaps can still compress a mesh.

## When the old grip no longer fits

An animal can remain attached at the same point on a moving rock while a neighbor approaches from the other side. Returning the whole animal to the remembered hold after resolving its collisions could drag its links through the neighbor.

From rules 75, the contact pass records each touching partner of an animal carrying a grip. When the motor still requests that hold, the reef pass checks the current links against those neighbors. It tests the proposed endpoint pose and the path of each tip in the opposite link's frame. Existing intersections can still separate. A blocked hold lapses. The regular swept contact can attach the animal again where it actually touches the rock. No motor output is changed. These lists expire at the end of the reef pass.

Two native 8× replays of seed 1321 start from rules 72 saves with only this grip check enabled. The incoming positions and previous positions of both animals matched exactly on the first tick of each comparison.

| Animals | Rock | Ticks | Ticks with crossed links, original → revised | Closest cell surface gap on first tick |
| --- | --- | --- | ---: | ---: |
| #8025 and #10323 | Fixed #70 | 2122–2145 | 24 → 0 | −2.310 → +0.040 |
| #9500 and #14787 | Drifting #566 | 2390–2410 | 3 → 0 | −0.580 → +0.172 |

The second gripper caught the rock again at tick 2390, held through 2392, stayed in passive contact for three ticks and gripped again from 2396 through 2410. Negative gaps mean compression. Other pairs still crossed in these windows, including a tangle that predated each save. The check covers animals in actual contact earlier in that tick. It cannot catch a new neighbor first encountered during a rock correction.

Four separate 8× geometry replays used saved poses extrapolated by one velocity step. The grip check used five to nine link tests between pairs of bodies per replay. The checks together took about 0.013–0.032 ms on the test machine. Timing fluctuations in the full pass exceeded that difference. This measures the extra work in isolation.

## Pressure from a drifting rock

![The same turn at tick 2112 with and without a small displacement of the free neighbor. The coral marker identifies a link crossing.](images/pressure-from-a-rock.jpg)

Under rules 76, a rock turning one animal can also displace a free neighbor. The ordinary impact pass supplies the touching pairs. If the completed turn would create a new link crossing with exactly one neighbor, the solver checks which tip went through a finite span. It tries to put that tip back on its original side, allowing a margin up to the smaller of its previous clearance and the strut radius. The shift cannot exceed the depth of the rock correction or the radius of the cell that met the rock.

A receiver with rock support, a fixed point or an earlier transfer that tick cannot move this way. The solver checks the proposed path against rocks, bounds and other recorded contacts. A third body can still be compressed. The receiving animal translates as a unit. Moving its current and previous positions equally preserves its velocity. The original rock turn and impulse stand. Regional tracking waits until all moves have finished, so an animal earlier in the population can give way too.

The comparison starts at tick 2081 of the 8× native seed 1321 save. Both branches keep the saved rules 72 outside the terrain pass. Both use the first-turn and grip corrections. Only the right side adds the pressure transfer. The diagram shows the six tracked animals and mobile rock #314, with all other animals still simulated.

| Over 160 steps through tick 2241 | Transfer off | Transfer on |
| --- | ---: | ---: |
| Crossed ticks for #6881 and #11023 | 96 | 0 |
| New crossing episodes in the basin | 1 | 0 |
| Pair-ticks from the tangle already there at launch | 1 | 1 |
| All overlapping cell pairs summed over steps | 12,948 | 12,893 |
| Overlap deeper than half the combined radii | 3 | 3 |
| Worst overlap among the six pictured animals | 20.9% | 35.0% |

The rock pressed #6881 against #11023. The second animal moved with that pressure on 35 ticks. Its maximum disk overlap with #12013 increased from 0.290 to 0.671 world units. At tick 2178 #6881 lost six cells in **both** branches, opening a wide gap and ending the original crossing. The important interval is the 96 steps before that loss. Neither the eventual separation nor survival establishes a fitness benefit.

Across four 8× snapshot benchmarks the median paired increase in body and reef time was about 0.43 ms, mostly from observing positions after the reef pass. Those ordinary poses required no transfer. A separate warmed replay of the first successful transfer took about 0.027 ms. A blocked transfer leaves the original terrain response intact. Contacts first encountered during the correction, conflicting supports and tight multi-body tangles remain possible.
