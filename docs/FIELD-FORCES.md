# Seeing a push while two animals hold on

![Two repulsors pushing different cells while another pair of cells stays attached](images/opposing-repulsors.jpg)

In **Ecosystem → Find an organism → Push and pull**, choose **Using a field on a grip partner**. Click Follow to frame the two animals. An orange ring marks a repulsor, violet an attractor. The dotted arc shows how far the cell can reach. The arrows show the direction of the force on each free end. A fixed end takes no force. The cells can still move together if springs, currents or other forces outweigh a push.

Click either label to see the actual source and target cells, command, available effort, force and reach for that pair. If one animal acts on several others, the finder selects its strongest qualifying interaction. **Both partners using fields** requires reciprocal action on the same tick. It can involve different cells. Keep watching after a force ends to see whether either animal uses the field again.

A field acts on the closest point of a different animal within range in the simulation’s contact grid. Binding is separate. The cell pays for available effort even with no target. At a given effort, force falls linearly with distance to zero at the edge of the field. Other than the fixed-end exception, the two cells receive equal and opposite forces. The movement that follows depends on the whole simulation.

## Did the push break the grip?

At tick 6,003 of the 8× Archipelago with seed 1329, repulsor 4 on #937 pushed mouth 7 on #1006 with a force of 1.53. Effort was 74.4% and reach was 19.81 units. Cells 8 and 9 held the animals together at a different contact. At 6,009, pictured above, each animal used its own repulsor on the other.

We replayed 480 ticks from just before the first pictured interaction. One intervention withheld the first push on both ends. Another withheld every push from that particular repulsor onto #1006, even if a different target cell became closest. A separate comparison withheld the first simultaneous force between two other animals, #1096 and #934. The searches, commands and costs ran normally. The first proposed vector, local reserves, target and bill for the source animal’s repulsors matched in all four replays.

**All four grips ended at tick 6,042** after 39 more attached ticks. The body centers began to differ at 6,004 when the first push was withheld. Removing the push changed motion but did not change release time in this example. The original cell pushed the partner on 51 ticks. With that force withheld throughout, there were 158 attempts. Once trajectories diverge, the same cell may have different opportunities to act. This was a visually selected example.

## Aging and reach

Rules 158 and earlier reduced the energy charge for aging attractors and repulsors while leaving their force and reach intact at a given command and local power. In new worlds under rules 159 the same age factor applies to all three. It declines from one to 0.2 over the final fifth of the cell’s effective lifetime. A controller can hold a high command while the aging cell delivers a weaker force. Old saves keep their original rules.

In seed 1329 an aging attractor on #715 pulled on #747 at tick 6,003. At full local power its 99.52% command yielded 23.04% effort. The cell was gone by the end of tick 6,048. The viewer shows a force only when both endpoints survive to the displayed frame. No arrow can follow a shed limb onto a replacement. Loading a save requires one new step to obtain the first observation. Older recordings omit these readings.

We checked 72 fixed poses across adaptive, neural and genetic controllers, with fresh and held commands. At the same age and supply, charges and commands matched the old rule. All new magnitudes matched the prediction within 1e−10, including 25 cases that fell outside the new range. The poses deliberately tested marginal targets. They do not estimate how common these changes are in a wild population.

## Playback and throughput

We recorded nine complete frames from tick 6,000 through 6,096. All 1,057 displayed forces matched the solver’s surviving cells and vectors across 14 seeks, including backwards. Comparing observed and unobserved replays at 6,096 gave identical decompressed checkpoints of 41,901,923 bytes. In an uninterrupted run the 8× world reached 18,000 ticks with 755 living organisms, 2,492 births, 2,441 deaths and generation 15.

Four Chrome WebGPU measurements resumed the same mature 12× world from 1331 at tick 15,000 with two other simulations running. At a steady camera and 4× requested speed, single-worker throughput in previous, current, current, previous order was 9.75, 9.65, 9.65 and 9.75 ticks/s. Snapshot intervals at the 95th percentile were 112, 120, 113 and 110 ms. All displayed about 60 frames/s. A separate 8× run with three helpers from tick 18,000 gave 21.44 ticks/s and a 54 ms interval. The population and setup differ, so those figures cannot establish a parallel speedup.

## Reproduce the observation

Use fresh output directories and Chrome with WebGPU.

```sh
node scripts/clasp-evolution.mjs artifacts/tide 8 1329 18000 3000 --rules=159
node scripts/field-trial.mjs artifacts/tide/tick-6000.ngz 937 4 1006 2 480 artifacts/first-push
node scripts/record-basin.mjs --resume artifacts/tide/tick-6000.ngz --camera follow --follow 937 --partner 1006 --span 58 --ticks-per-frame 1 --fps 14 --seconds 7 --width 1152 --height 864 --metadata artifacts/push.json --out artifacts/push.mp4
```

The trial arguments after the save are the source ID, one-based cell number, partner ID, intact prelude in ticks, observation length and output directory. The prelude leaves both animals untouched. Each arm starts from the same archive. Actor cell identity follows the physical point, even when other cells are shed.
