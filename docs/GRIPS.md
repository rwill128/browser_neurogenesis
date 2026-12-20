# Holding on to a rock

[Play three recorded encounters](rock-grips.html). The viewer follows one animal and one rock at a time, using their positions and the animal’s living mesh on every tick of a full 4× Archipelago run. The other occupants still affected the simulation. The same dot grid stays fixed as the rock moves. The signal plot uses the actual motor draws.

## What the brain controls

A cell can inherit a gripper alongside its main function. Starting with rules 142, a signal above +2 closes it and a signal below −2 opens it. At either boundary, anywhere in between, or while the motor is quiet, the previous state stands. Each change costs one motor activation. The animal still spends energy on living tissue and other actions. Losing its controller can leave a living cell stuck closed.

A closed gripper in open water has no purchase. On contact it can hook a rock. The rest of the body can flex around that point, and a drifting rock can carry its passenger. A hold can slip if keeping it would push tissue inside the rock or drag the body through another animal. The closed cell can catch again. In **Find an organism**, select **Gripping a rock** and pause. The **Organism** tab identifies each grip cell by its position in the living diagram.

The threshold uses the same coordinates as the motor’s Gaussian draw. With mean zero and a standard deviation of one, a draw has about a 2.3% chance of changing the latch. That rate changes as the policy changes. The learner gets the resulting state as command feedback. It saves the boundary that applied *before* each draw, so the later learning calculation and sensory comparisons can use the correct starting state. Older saves keep their original single threshold and the charge for remaining closed.

## Three ways a hold can go

- **#262** closed an eye’s gripper at tick 4,158, caught drifting rock 76 at 4,172 and opened at 4,296. The contact began between motor decisions.
- **#101** held fixed rock 17 from tick 2,998 through 3,711. This spanned 238 grip evaluations. At 3,712, maintaining the anchor would have pushed a different cell about 0.053 world units inside the rock. The grip slipped with the latch still closed. It caught again at 3,743.
- **#244** held rock 20 for 480 ticks. At tick 4,280, its gripper opened on a signal of −2.082.

Restoring the Archipelago at tick 3,000 and running to 4,400 gave the same final world digest as the uninterrupted run.

## What changed across three worlds

Each pair started from the same seed. The left number uses rules 141 and the right uses 142. A hold is an uninterrupted run of ticks in which one cell grips the same rock. Two simultaneous grippers count separately. Holds still in progress at the end count only for their observed duration.

| World | Seed | Ticks | Holds | Median ticks | Longest hold | Total ticks held across cells |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Archipelago 4× | 1321 | 6,000 | 72 → 64 | 7 → 15.5 | 163 → 714 | 850 → 3,748 |
| Tidal Basin 2× | 3344 | 2,400 | 187 → 65 | 6 → 12 | 210 → 1,054 | 2,581 → 4,508 |
| Fast Channel 2× | 6113 | 2,400 | 411 → 99 | 4 → 10 | 409 → 726 | 3,491 → 4,720 |

The worlds diverged after motor and energy changes. These counts show that uninterrupted holds lasted longer in these runs. An untrained motor can get that benefit too. Testing whether individuals learned when to latch will require replaying the same opportunities with and without learning while keeping the latch mechanics identical.

## Reproduce

With [native WebGPU](HEADLESS.md) installed, these commands regenerate the viewer and count the three pairs. The viewer checks the key events before replacing the recording because different devices can produce different histories.

```sh
node scripts/record-grips.mjs
for rules in 141 142
do
  node scripts/record-grips.mjs --census "$rules" 1321 4 archipelago 6000
  node scripts/record-grips.mjs --census "$rules" 3344 2 basin 2400
  node scripts/record-grips.mjs --census "$rules" 6113 2 rapids 2400
done
```
