# Can a creature learn to use a muscle?

Rules 14 let a flexible connection acquire the ability to shorten. Every such connection has its own neural output. A creature can pull two cells together and let them spring apart. The same physical forces act on both cells in opposite directions. Water, contacts and attachments affect what the movement accomplishes. There is no assigned gait, target angle or contraction schedule.

## What is inherited

Each flexible spring starts with a contraction fraction of zero in a new world. At reproduction the mutation rate and the existing boolean gene mutation chance determine whether to perturb a spring. The perturbation is uniform from −0.18 to +0.18, with the result bounded between 0 and 0.30. A repeated body segment copies the source spring gene. Ordinary growth during life currently creates passive links.

The recurrent controller senses strain relative to the original resting length. A contractile connection adds a sampled motor command with a mean and a spread. Its identity follows the two organ identities and their roles. A new connection receives its own motor parameters. A matching connection can receive a quarter of a parent's learned parameter changes through the existing inheritance mechanism. Activation, held commands and working memory start afresh.

## Mechanics

Excitation follows the positive part of the hyperbolic tangent of the sampled command. The muscle holds the command between decisions. Its activation rises with a 45 ms time constant and relaxes with a 75 ms time constant. Loss of neural tissue removes excitation. The weaker endpoint's aging factor limits tension.

The maximum stroke is the smaller of the inherited fraction of resting length and the gap between the two cell surfaces at rest. Activation scales the spring stiffness times this stroke, with a limit of 1,200 world units per second squared at the lighter endpoint. The original resting length stays available to the strain sensors. The creature pays 0.0025 energy per unit of tension per second, plus 0.0007 energy per unit of positive shortening work. Holding a position costs energy. Passive stretching gives no refund. These are simulation coefficients.

## Controlled tests

Run the experiment from the repository root.

```sh
node node-harness/muscleAssay.mjs --start 1001 --seeds 96 --training 1200 --evaluation 360 > muscle-results.json
node --test node-harness/tests/contractileSprings.test.mjs
```

The free hinge has two rigid links and a flexible span in still water. With the same frozen neural parameters and seeds, the span varied from 6.33 to 8.12 units with active force. Disabling only its active force left it at 8 units. The body moved less than 0.002 units overall. Internal motion by itself made little forward progress.

The second fixture fixes two cells and lets a photosynthetic cell move across a light boundary. A contraction brings it into light in one experiment and away from light in the other. Only the muscle can act. Net energy is the learning signal. Capacity and lifespan are enlarged to avoid saturation and senescence. Growth, reproduction during training and genetic mutation are disabled. The paired controllers begin with identical parameters and sample from matched random streams.

After 1,200 ticks, the learned and frozen parameters are tested on fresh bodies at a different offset from the light boundary. Each evaluation uses a new stream of random samples for 360 ticks with no further training. A second comparison uses offspring of the trained and frozen parents. Both offspring have identical innate parameters. The numbers are mean differences in net energy across 96 matched seeds per condition, with paired standard errors.

| Light placement | Trained adult gain | Adult wins | Offspring gain | Offspring wins |
| --- | ---: | ---: | ---: | ---: |
| Contraction reaches light | 11.18 ± 3.32 | 62/96 | 3.67 ± 0.93 | 68/96 |
| Relaxation reaches light | 69.46 ± 2.64 | 96/96 | 25.02 ± 1.85 | 96/96 |

The adult changes in mean activation were +0.050 and −0.307 respectively. The easier direction combines better lighting with lower effort. Each environment stays fixed during training. A stable preference can solve this test. It leaves open whether a creature can respond to a changing cue, coordinate several actuators, or gain a reproductive advantage in open water.
