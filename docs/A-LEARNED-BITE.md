# When a new fang changes its reach

Organism #22215 grew up with a fang that neither parent had. In one encounter, changes learned during its lifetime extended the fang just far enough to reach a neighbor. Less than half a simulated second later, those changes shortened its reach enough to miss the same neighbor. A later encounter with different prey came down to a single connection.

![Two independent replays against the same prey. Learning lengthened one bite and shortened the other.](images/same-prey.jpg)

## An inherited frame with a new use

In an 8× Tidal Basin, seed 7319 under rules 48, neither parent of #22215 had a fang in its inherited plan. The eight positions in the offspring match the pollen parent's frame. At the fifth site, a neuron in #18969 became a fang in the offspring. The animal still had neural tissue elsewhere. No behavioral program was added for this change.

![The fifth position in pollen parent 18969 and offspring 22215](images/new-fang.jpg)

A seed from #16183 and #18969 was present at tick 4,200, with material matching the animal admitted at 4,289. The seed's age places fertilization at 4,051. The match uses the parental pair, blueprint and inherited controller data. Seeds in this version lack persistent individual IDs.

The fang started with zero direct sensory-history weights. The recurrent controller and 210 nonzero inherited sensory-history coefficients elsewhere in the animal were already available. By tick 4,800 the animal had made 51 updates and 24 of the fang's 40 coefficients were nonzero. **It had yet to extract any energy from prey.** An energy change elsewhere in the animal can update the fang's connections. The first recorded transfer came at tick 4,845, when the reserve was already full.

Two early seeds link reproduction to this feeding history.

* At 4,516 pollen from #22215 helped form a seed with #18598. At 4,848–4,850 the animal drew energy from that same mate. The pair's offspring #27603 emerged at 5,184 with #18598's controller.
* At 4,644 #22215 formed a different seed with pollen from #22032. This embryo carried the new fang and 24 nonzero sensory-history weights for it before it had any experience of its own. It was still dormant at 5,400. Finding inherited weights in a seed establishes transfer into the embryo. No living carrier of this particular row appeared in the ten samples from 6,000 to 11,400. A short-lived carrier could have lived between samples.

Four observed grains of pollen also carried weights for the new fang. One was released at 4,953 and had reached region 12 by 5,400. Its 40 coefficients match the controller at release, including all 24 nonzero values.

## Find an encounter in your own world

Under **Ecosystem**, open **Bite decisions** once a qualifying encounter occurs. The list holds up to eight recent examples while the world keeps running. Choose **Show latest decisions** to update the list. **Track both now** follows the two animals if both are still present. The drawing retains the contact geometry even if they have since moved or died.

The observer checks fresh fang commands under rules 45 and later. It compares the current sensory-history weights with those first received at each connection, including links added during growth. It records when only one of those two reaches includes an eligible prey cell. If both reach something, it skips the decision even if one would reach more animals. The white dot marks the closest eligible cell. Energy taken and stored counts all prey reached by this fang before self-damage.

This short history starts when a display or recording first observes the world. It is separate from a physics save. A recording retains the examples present at each sample. Opening an older recording or converting isolated saves cannot recover the intervening contacts. In a 600-tick 4× CPU check with seed 1321 under rules 50, the full observer saw 66 qualifying events. Sampling the eight most recent events every 60 ticks retained 47 distinct ones. Use the viewer for examples and an every-tick replay for counts.

## Replaying one decision at a time

Each row starts from an independent copy of the original world immediately before a fresh neural command. The animal sees the same input and retains its current internal state, sensor histories, other motor outputs and keyed motor draw. Only the specified coefficients for this fang change during the forward pass. All subsequent mechanics and energy costs for the tick run normally.

| Tick | Prey | Fang weights | Nearest eligible center | Reach | Energy taken | Net reserve change over tick |
| ---: | ---: | --- | ---: | ---: | ---: | ---: |
| 5,115 | 25150 | Current | 5.117 | 5.567 | 1.609 | +1.299 |
| | | At birth | 5.117 | 3.701 | 0 | −0.302 |
| | | At 4,800 | 5.117 | 3.929 | 0 | −0.302 |
| 5,142 | 25150 | Current | 5.142 | 4.041 | 0 | −0.358 |
| | | At birth | 5.142 | 7.663 | 1.840 | +1.441 |
| | | At 4,800 | 5.142 | 6.284 | 1.688 | +1.309 |
| 5,400 | 25540 | Current | 7.043 | 7.160 | 1.790 | +0.693 |
| | | At birth | 7.043 | 5.226 | 0 | −1.080 |
| | | At 4,800 | 7.043 | 5.534 | 0 | −1.080 |
| | | Just the green dye link at birth | 7.043 | 6.358 | 0 | −1.094 |

The rings use the center distance at the actual contact test. The engine uses the prey position indexed in the grid. Its later position in a rendered frame can differ. The comparison keeps the random draw fixed **within** each tick. The two encounters 27 ticks apart have different draws, observations and body states.

![At tick 5400 a single connection changes whether the fang reaches prey 25540](images/learned-bite.jpg)

At 5,400 the normalized change in local green dye at the eye was +0.250919. A coefficient of +0.843284 added about 0.2116 to the fang's motor mean before sampling and activation. Returning just this coefficient to zero was enough to lose the bite. In a sham intervention, writing the birth values and immediately restoring the trained row before evaluation reproduced the entire ordinary world byte for byte. The dye sensor reads a mixture. This encounter does not establish which animal supplied the dye, whether the animal recognized prey or whether the change improved its fitness.

## How representative were the encounters?

We chose these decisions because the outcomes changed. From 4,801 through 5,400 the animal took energy 157 times on 130 ticks, including ticks on a held command. It took 313.087 energy in total. Only 169.298 entered the reserve before self-damage. The capacity limit absorbed the remaining 143.789. On 44 ticks with a transfer, the animal was already full.

There were 200 fresh bite decisions in that span. Of those, 44 led to a transfer. At the observed positions, comparing the trained row with its birth values added 18 contacts on 16 decisions and removed 15 contacts on 13 decisions. These instantaneous comparisons hold the past fixed. Summing the differences would give an unreliable estimate of the outcome of a different lifetime.

## Repeat the comparison

For a quick check, run these from the repository root with Node 24.

```sh
node node-harness/biteDecisions.mjs
node --test node-harness/tests/biteDecisions.test.mjs
```

The small fixture holds three recorded sets of inputs, motor values and contact positions. It recalculates the sampled command, contact, clipping and self-damage from the same pre-contact reserve. It excludes earlier costs of changing the action. The table above uses full world steps including those costs.

For the full experiment, install [native WebGPU](HEADLESS.md) and allow roughly 2 GiB for three temporary checkpoints, plus memory for an 8× world. Use the first command to regenerate the world, or the second if you already have its tick 4,800 archive.

```sh
node --expose-gc --max-old-space-size=12288 --max-semi-space-size=256 scripts/replay-learned-bite.mjs --from-seed
node --expose-gc --max-old-space-size=12288 --max-semi-space-size=256 scripts/replay-learned-bite.mjs path/to/tick-4800.ngz
```

The reference run used Node 24.24.0 and Dawn on an Apple M5 Max. Different GPU arithmetic can lead to a different evolutionary history. The script checks the ordinary world before running the comparisons. The tick 5,400 archive has 1,009,072,838 uncompressed bytes and SHA-256 `99dbc5f84e9c6f9ed754cb185826b0bd665488146cb00048a8884e17c179a227`. The eleven single-step runs include the three original decisions and the sham intervention. Temporary archives are removed on normal exit or a caught failure.
