# Can a creature use a current that has stopped?

A particle keeps moving after a pulse of water has passed. An animal at a fixed feeding site can feel the pulse and later experience perfectly still water. If the particle is out of sight, the last reading alone cannot say which way to reach.

## Inspect a choice

In **Ecosystem → Find an organism**, select **Responding to sensory history**. Pause on a match. Under **Organism → Sensory history**, choose **Track command**. The mint ring follows that actuator by its inherited material identity. Amber marks the sensor with the largest individual effect among the direct links. A muscle has two highlighted endpoints. The input may change with each decision.

The viewer reconstructs the recurrent mean, keeps the sampled noise and compares the actual motor command with the one obtained by muting the direct sensory projection. The same nonlinear decoder maps both to a scalar level, grip state, or a two-dimensional effort vector. A turn can count even if effort is unchanged. The finder threshold is 0.05 of full scale, using Euclidean distance for a vector. It applies only to sampled commands. Pinning follows the same output through later changes and gaps. A lost output ends the trace.

The additional six-second plot uses one pair per observed decision, with a vertical line joining the same draw. Its height is effort or channel level. Arrows in the water also show the direction of a vector. A requested command can differ from the impulse actually delivered to the water. The comparison has no effect on the animal and gives no estimate of future fitness.

## What evolves

Starting with rules 33, each body inherits a set of receptor families, a sensory half-life and a learning rate. An initial body draws one family or none with equal probability. Local pigment, pigment seen at a distance, contact and pressure, flow relative to the body, light and sight can each be gained or lost. A family needing eyes is silent until the relevant tissue exists. Mutation can change sensitivity to the recent past independently of the tissue itself.

Each expressed channel maintains its own average and deviation power. The signal is the current reading minus the *prior* average, divided by the estimated deviation plus 0.001, then bounded with tanh. The first reading centers the receptor. The combined signal has length at most one. Every available motor mean can receive that signal. New connections start at zero. There is no built-in association between a sense and an action.

The ordinary recurrent network and local neural tissue still process the original readings. The extra weighted signal shifts the mean of a stochastic motor command before sampling. Its scale comes from the recurrent network. Metabolic maintenance counts each additional synapse and two adaptive quantities per channel, scaled to the connections of a hidden unit.

## What an individual learns

The score for an active connection is the sampled motor deviation from its mean times the previous sensory signal. This is the Gaussian mean score scaled by the variance. The prior score trace decays by the ordinary discount factor every settled tick. Idle effectors can still earn delayed credit. They add no new score. A response to a new reading cannot receive credit for energy already earned.

Each tick contributes the energy surprise times the decayed trace plus twice the surprise times the current score, following the [immediate and delayed credit rule](DELAYED-CREDIT.md). The prior reward baseline and the recurrent learner's running return power supply the reference and scale. At the training boundary the step has length at most twice the inherited learning rate, with each coefficient bounded to ±3. The signal, trace and unspent updates survive a save and a compatible tissue remap.

The sensory settings survive even when the only neural core dies. An offspring with matching sensor and motor endpoints receives one quarter of each available learned coefficient. The remaining sensory statistics, unfinished rewards and current actions stay with the parent. Pollen captures its donor at emission. The recipient contributes at fertilization. The same segregation draw selects the controller and the sensory settings independently of the structural frame. A connection for a matching developmental site can wait for both ends to grow. It is applied once.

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
