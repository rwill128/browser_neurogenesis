# What does one motor do?

[Watch #773 catch a rock](outlet-773.html). Its fourth cell has both a swimmer and a gripper. In the ordinary run, this cell latches onto fixed rock 12 at tick 6,512. When its swimmer cannot push, its gripper still works but never catches the rock. The jet on the other side keeps firing.

[![Two copies at tick 6,530. Cell 4 grips the rock in the ordinary copy. Its counterpart misses.](images/outlet-773.jpg)](outlet-773.html)

In the 120 ticks after the split, #773 gripped the rock for 70 ticks with both motors, zero with swimmer 4 blocked and 51 with jet 16 blocked. The swimmer’s effect on attachment was much larger in this encounter. That result alone cannot tell us why the brain used it.

## Try this on a living animal

1. Choose **Organism → Run an experiment → Two futures → Block propulsion**. Pick a jet or swimmer on the body or by number. The **All jets & swimmers** option retains the whole-body experiment. You can also open a trial directly from **Cell support** for a motor on the branch at risk.
2. Choose **Run both**. Two temporary worlds run in succession from the same completed tick. The second copy closes the chosen outlet after charging for its command. Its mass, springs, other functions, neural commands and potential grip remain. All neighbors, water and further learning continue to run. The live world stays at the split until the dialog closes.
3. Choose a meal, grip or first push under the two views. A gold circle follows the chosen motor. Its arrow shows the direction of a real push, with fixed length. The slash marks the motor that cannot push. A white cross identifies a cell with a physical grip. The ticks in the grip count require attachment to a rock.
4. Choose **Motion** to see the paths in one coordinate system. **Save interactive replay** keeps both timelines in a local HTML file. It opens offline and contains just the measurements and artwork needed to replay this experiment.

The number in the picker belongs to the opening pose. The trial follows the same physical cell through renumbering. If the motor falls off, the intervention ends. Its last push can occur before that step’s shedding pass. If the mesh changes before the world pauses, pick the motor again.

## What the motion view measures

The comparison tracks the same set of opening cells in both worlds through the final tick both animals are alive. It leaves out the selected motor and later buds. The gap measures the distance between the two average positions in units of the opening mean cell diameter. Each path unwraps successive movements across the world edges. An arm breaking off cannot move the average by itself. The separate path-length ledger follows the center of the entire living body.

Relative turn is the best planar rotation from the blocked pose to the ordinary pose, centered on those same cells. Clockwise angles are positive. Shape match normalizes the length of the summed dot and cross products by the two shapes’ centered lengths. A rigid rotation or uniform change of scale preserves 100% match. A poor match means a single angle describes the bending body poorly. One remaining point gives no orientation. No shared surviving points means no path comparison.

## How often did it matter here?

I inspected 300-tick continuations starting at ticks 5,200, 6,000 and 6,500 of four Archipelagos under rules 143. I picked ten animals with multiple motors, including catches and misses, **after** seeing those runs. Each of the 26 motors got its own 120-tick comparison. These are selected encounters, several from the same animal. Their proportions cannot estimate the ecosystem-wide prevalence of a behavior.

[All 26 comparisons](data/outlets.csv) include unchanged and unfavorable outcomes. Blocking one motor reduced loose-food intake in six, increased it in one and changed it by less than 0.005 in 19. Time gripping a rock decreased in six, increased in two and stayed the same in 18. #893 and #819 never caught a rock or took loose food in any copy. #893’s swimmer 10 still shifted the other cells’ final position by 7.41 cell widths.

The ordinary run measures actual pushes. The other run counts requests intercepted before contact with the water. These numbers can differ because later sensory input and activity respond to what just happened.

## Reproduction

Use the [same native Archipelago saves](SUPPORT.md#repeating-the-comparison). For a given starting save, the runner tests each opening motor of each specified animal. It checks that the ordinary recordings agree across outlet choices, writes an interactive HTML replay for every pair and prints a JSON summary per line.

```sh
node scripts/replay-outlets.mjs --native-gpu --out films 6113-8/6500.ngz 773 950 893 819
node scripts/replay-outlets.mjs --native-gpu --out films 1321-4/6000.ngz 303
node scripts/replay-outlets.mjs --native-gpu --out films 1321-4/5200.ngz 282 210
node scripts/replay-outlets.mjs --native-gpu --out films 8053-4/5200.ngz 4
node scripts/replay-outlets.mjs --native-gpu --out films 9461-4/6000.ngz 189
node scripts/replay-outlets.mjs --native-gpu --out films 9461-4/5200.ngz 213
```
