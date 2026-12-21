# What can a plume do?

Start an **Archipelago** with **Adaptive rhythms**, **4×** size and seed **1321**. Switch to **Dye** and follow **#81** at 1×. Look under **Organism → Dye response**. This animal swims past a violet plume. Its swimmer weakens much more than its jet, then starts recovering as it moves away. It had no emitter of its own during the observation.

![Violet dye lingers behind organism 81. Its swimmer has lost 54% of activity and one jet has lost 3%.](images/dye-81.png)

In a fresh copy, follow **#111**. Its low cyan resistance lets its fang stop working within two simulated seconds. The rest of its body keeps moving with the water. Its eye is tuned closest to green, but its sensitivity overlaps cyan.

![The water sample indicates cyan. The organism panel shows complete inhibition of fang 5, 2% cyan resistance and a 17% receptor reading.](images/dye-111.png)

In any new world, use **Ecosystem → Find an organism → Dye chemistry**. Choose **Activity reduced by 10%+** or **Detecting dye at 5%+**. A close view in Natural or Dye shows colored arcs for lost activity, a violet line for weak muscles and a dot for an active receptor. A fully disabled fang loses its amber reach ring. The Dye map describes the water at the cursor or screen center using the displayed 8-bit sample. The panel reports what each tissue is still carrying from its own exposure. These can differ even if the water looks clear now.

## Six effects from one fluid

| Component | What happens under sustained exposure |
| --- | --- |
| Cyan | Fangs take less from living prey and compatible seeds. A fully blocked tooth cannot pierce a coating. Body collisions continue. |
| Amber, the yellow end of the wheel | Mouths process less plankton, debris and compatible seed material per contact. Leftovers remain available. |
| Violet, the magenta end | Swimmers and jets lose thrust. Contractile springs lose active tension. Passive elasticity, inertia, fluid motion and rock contact continue. |
| Red | Exposed chloroplasts turn less light into energy. A neighbor without chloroplasts has no corresponding vulnerability. |
| Blue | Bound inhibitors clear faster from the tissue in that water. Blue cannot distinguish relatives from predators. |
| Green | Tuned receptors can respond to it without direct inhibition or recovery. Like any dense dye, it can still reduce visibility. |

Rules 149 use the same moving RGB field for chemistry and sight. The emitter's inherited tint in either rhythm controller can vary around the wheel. A green trail and a blue trail can become an anti-fang plume where they mix. A sufficiently balanced red contribution can reduce this effect by bringing the mixture closer to gray. This is an abstract color model. It cannot track separate solutes of the same color or identify who released them.

Each cell samples the settled water before this tick's emissions. A muscle samples its midpoint. Subtract the gray component and resolve the remaining hue between adjacent primary and secondary colors. For example, the cyan component is the lesser of green and blue minus red. An inhibitor or recovery component must exceed one quarter of the chroma plus one density unit. For excess x above that threshold, strength is x / (x + 12). This permits two simultaneous effects and leaves weak but detectable trails below the activity threshold.

For each affected tissue, the simulation integrates a bound fraction L at 60 steps per simulated second.

```
binding = 3 × inhibitor strength × (1 − resistance)²
clearance = 0.25 + 3 × blue strength
change per second = binding × (1 − L) − clearance × L
available activity = max(0, 1 − L / 0.8)
```

No special protection goes to the emitter. Four inherited resistance traits can mutate and recombine independently. An organ pays 0.25 × resistance² energy per simulated second for its own defense, even in clear water. A receptor costs 0.04 per second while expressed. New worlds retire the old body-wide affinity bonuses, fertility penalties, overexposure drain and generic red-channel poisoning. Existing saves continue under their original rules. [The earlier green plume experiment](GREEN-PLUME.md) used rules 147.

## What can evolve or be learned?

In Genetic rhythms and Adaptive rhythms, each eye can express a separate, heritable chemical receptor. Its tuning is continuous. The named color in the inspector is the nearest swatch. Hover for the exact angle. A matching uniform cloud provides a concentration cue. Differences across neighboring water cells add a local direction. The eye receives no source location, sender identity, reward for following a trail or automatic avoidance reflex.

The chemical input has its own inherited drive, steering and recurrent connections. With active neural tissue in Adaptive rhythms it also has separate learned weights for concentration, forward and sideways gradients. Changes in energy after action supply feedback. Pollen and offspring can carry a retained fraction of those weights. They do not inherit the parent's dose or outstanding reward history. The original Neural controller keeps its original sensory inputs. Tissue effects apply in all three controllers.

A controlled test rewarded opposite turns for a green cue and a visual cue at the same eye. Swapping rewards reversed the learned turns. Freezing learning eliminated the difference. The test supplies these artificial rewards only in the harness.

In an unmodified CPU world, replaying #81's tick 57 decision with its chemical input muted shifted the stroke angle by **1.89°**. Resetting just that receptor's acquired readout and pending credit shifted it by **0.018°**. The unchanged replay reproduced the exact command. Most of this stroke's response therefore remained after resetting those learned weights. This single decision cannot establish better navigation, communication or fitness.

## Four complete worlds

Headless Chrome with hardware WebGPU, parallel flow and two drift workers. Counts cover unique individuals seen from tick 0 through 2,400, including those that died. Loss means at least one tissue lost 10% or more. Blocked means at least one reached zero activity. Detection requires 5% input. Weight changes and inherited offsets use a threshold of 1e-9 and can include signals below 5%.

| Size and seed | Observed | Loss | Blocked | Detected | Weights changed | Inherited offsets | Ticks/s, 148 → 149 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 4× 1321 | 228 | 70 | 8 | 39 | 27 | 10 | 289 → 279 |
| 4× 1322 | 224 | 56 | 7 | 51 | 30 | 9 | 437 → 439 |
| 8× 1321 | 792 | 204 | 28 | 127 | 52 | 6 | 158 → 153 |
| 8× 1322 | 753 | 202 | 24 | 119 | 68 | 4 | 171 → 168 |
| Total | 1,997 | 532 | 67 | 336 | 177 | 29 | |

Of 891 animals never observed with an emitter, 65 lost at least 10% of a tissue's activity and two lost all activity in a chloroplast. Six had a fang weakened by at least half and six had a mouth weakened by at least half. In the 8× seed 1322 run, #121 had only about 5% fang activity left at tick 533. Of the 480 non-emitters with receptors, 78 detected a plume at 5% or more.

Of the 1,106 animals observed with an emitter, 467 lost at least 10% of a tissue's activity and 65 had a complete block. Self-exposure is a plausible contributor. Emitter carriers may also differ in body size, vulnerable organs, age and habitat. The next comparison should replay matched encounters while withholding one donor's dye deposit, preserving its energy cost, and separately muting the receiver's chemical input. Check movement, successful bites, survival and reproducing descendants before claiming an advantage.

Repeated observations matched population, birth, death and unique category counts at every 120-tick checkpoint. Timing compares alternating ten-tick blocks, excluding the first 120 ticks and the observation code. It includes GPU settlement and excludes rendering. The populations diverged between rules. Both new 8× worlds had fewer births by 2,400 ticks, 88 versus 100 and 49 versus 58. Longer runs across more seeds are needed to assess persistence.

With Chrome and playwright-core installed, run from the repository root.

```sh
node scripts/bench-chemistry.mjs --scale 4 --seed 1321,1322 --ticks 2400 --compare
node scripts/bench-chemistry.mjs --scale 8 --seed 1321,1322 --ticks 2400 --compare
node --test node-harness/tests/{dye*,chemistryView,feedingSeparation,fangView}.test.mjs
```
