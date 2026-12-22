# The jet that slowed a drifting child

Open **Field guide → Watch a grip delay a thorn wound** in the observatory. Choose **Jet fires** and **Close-up**. The white arrow is the measured push on the body. Its length scales with impulse. The glow shows the energy remaining inside the jet.

![Tick 12,488. The wounded jet produces 14% effort against a 51% command. The jet whose wound came earlier can now deliver all 51%.](images/jet-stroke.jpg)

This is a follow-up to [the grip experiment](GRIP-THORN.md). In Archipelago 1340, #7005 was holding its parent and both were washing dye from their chloroplasts. The mechanical pull delayed a thorn injury to the child's jet by 38 ticks. Disabling washing alone left the timing unchanged.

## Why the jet stopped

The child had one jet, no swimmers and no living neurons. Its inherited rhythm repeated every 38 ticks. It sampled every other tick, holding the last command and angle in between.

- **12,485.** The jet fired before the parent's thorn took 94.598 energy from the jet. It ended the tick with 5.402.
- **12,486.** The jet could supply 4.07% of its command. The command itself was zero. The inherited baseline, rhythm and eye contributed 0.128, 0.441 and 0.020 to drive. Contact contributed −0.882. Pressure and recent coating damage counted together as one touch. With that input omitted from the same calculation the command would have been 53%. This calculation holds the other inputs fixed.
- **12,487.** Contact had cleared. The jet held its previous command. Neither silent tick incurred a stroke cost.
- **12,488.** The next command was 50.92%. The motor could supply 26.76% of that, giving 13.63% effort. The push was 1.393 impulse units.
- **12,496.** After eight weakened strokes, the motor could deliver a full command with 32.497 energy available.

## Did it move the animal?

Choose **Jet paths**. In each pane the three trajectories start at the same injury. Each dot follows the child's center of mass. Replay the ten subsequent ticks or step through them. Values are distances from the starting position in world units, so a turn back toward the start reduces the reading.

| Wound | Recorded | Outlet blocked | Motor restored |
| --- | ---: | ---: | ---: |
| Original at 12,485 | 0.618 | 0.767 | 0.436 |
| Grip disabled at 12,447 | 0.695 | 0.773 | 0.662 |

The outlet control pays the normal cost and then suppresses only that jet's contribution to water and recoil. The restored motor keeps the wound but bypasses the local power penalty for that motor and pays for the stronger strokes. Both interventions last ten ticks. The motor study runs on private copies of the original 16× world, with all animals, water, collisions and later decisions intact.

The three paths coincide for two ticks in the original and four without the grip. On the first active tick the displacement relative to the blocked jet equals recoil impulse times timestep divided by mobile mass to within 0.000000000002 units. This holds after integration and again after collisions. Over the original ten ticks the jet delivered 19.656 summed impulse and spent 0.02084 energy. The restored motor delivered 31.503 and spent 0.06077. The jet pushed against the child's drift in both encounters.

The original and blocked centers finished 0.195 units apart after ten ticks, 0.961 after one rhythm and 1.909 at the end of the recording. The jet cell itself is 3.013 units across. All six runs ended with the same energy for the child. There is no evidence here of deliberate braking or a survival advantage.

An earlier control changed power throughout the cell. It affected defense spending before the first stroke. The comparison shown uses only the motor intervention. It checks the capacity reads during billing and propulsion and stops on an unexpected read count.

## Repeat the measurement

Use the starting archive and ordinary recordings from [the thorn experiment](GRIP-THORN.md). The cell number on the command line starts at one. The study requires the R166 rhythmic controller with a single mobile jet, no swimmers or active neural correction and stable tissue identity throughout the window.

```sh
d=artifacts/light
g=artifacts/grip-thorn
j=artifacts/jet
node scripts/jet-trial.mjs "$d/b/tick-12365.ngz" 4522 7005 5 235 "$j"
node scripts/verify-jet-trial.mjs "$g" "$j"
node scripts/build-jet-replay.mjs "$g" "$j" "$j/guide.mjs"
cmp "$j/guide.mjs" sim-server/public/observatory/jetReplayData.mjs
```

The unmodified observation reproduced all 236 frames, the original energy ledger and the final full-world digest. Each treatment agreed through its first silent steps. The guide loads compact projections on demand. Neither the observer nor the controls run in a live world.

## Separate performance trial

Reusing bounds from the collision grid saved 4–9% of measured collision and bounds time on isolated CPU fixtures. Two orders of a paired Chrome WebGPU trial on 12× and 16× worlds gave much smaller effects. Each run used three helper workers, 60 warmup and 210 timed ticks. All six pairs produced identical complete save bytes.

| Seed | Change in mean tick time, original first | Change, candidate first |
| --- | ---: | ---: |
| 1338 | −0.67% | −0.93% |
| 1339 | +0.38% | +0.52% |
| 1340 | −0.83% | −0.95% |

That change remains experimental. The released collision loop is unchanged.
