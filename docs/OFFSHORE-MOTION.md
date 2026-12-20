# Did a jet help these animals feed offshore?

**All three took more plankton with their jets working than with the jets blocked.** Turning the jet around gave a different answer for each animal. One collected half as much, one managed just its first meal, and one actually collected more.

We replayed the first 600 ticks of three [offshore lives](LOCAL-RECRUITMENT.md#two-outcomes-after-a-deep-start) in two 8× Archipelagos under rules 137. Each animal began with one jet and no swimmers. #922 and #801 emerged from seeds. #1021 was born directly to #922. Each comparison starts at that individual's admission in the ordinary world, so changing the parent's movement cannot change which child enters the comparison.

## Plankton energy received

The angles are fixed clockwise offsets applied to every discharge. All other organisms and the surrounding water continued to evolve. Each number is gross energy from plankton through age 600 or death.

| World and animal | Ordinary | Blocked | +90° | +180° | +270° |
| --- | ---: | ---: | ---: | ---: | ---: |
| 4621 #801 | 825.93 | 77.36 | 77.36 | 77.36 | 772.40 |
| 9241 #922 | 1,055.26 | 470.50 | 586.10 | 524.79 | 372.77 |
| 9241 #1021 | 107.86 | 19.67 | 67.14 | 124.24 | 0 |

* **#801** had five mouths and no photosynthetic cells. All five replays paid 77.36 at tick 3,335, the tick of its first ordinary push. Only the ordinary and +270° cases collected more. The ordinary animal took 72 payments from 17 particles. The +270° animal took 211 payments from 25 particles for slightly less energy. A partly eaten particle can pay many times.
* **#922** first ate at tick 4,080, two ticks before its first push. Every turned jet produced a longer path than the ordinary jet. At +180° its center moved 85.85 units from birth, compared with 32.86 in the ordinary world, yet it took only half the plankton.
* **#1021** finished with 417.92 in reserve at +180°, above the ordinary 334.27. At +90° it died at tick 5,555, age 577. This was the only early death. Every living center remained at depth 0.82 or greater throughout observation.

## Movement and cost

Each pair gives **ordinary / blocked**. Pushes count applied impulses, including repeated applications of a held command. Path length sums the center's movement each tick, including displacement by currents and changes to the body itself.

| Animal | Pushes | Path length | Jet charge | Upkeep including jet | Final reserve |
| --- | ---: | ---: | ---: | ---: | ---: |
| #801 | 254 / 0 | 64.76 / 38.16 | 3.81 / 0.66 | 267.63 / 234.79 | 936.28 / 239.42 |
| #922 | 307 / 0 | 57.86 / 47.14 | 7.31 / 9.53 | 275.96 / 277.00 | 1,280.20 / 689.37 |
| #1021 | 238 / 0 | 45.67 / 36.83 | 7.49 / 14.72 | 355.82 / 382.67 | 334.27 / 224.42 |

The [replay](../scripts/replay-offshore-motion.mjs) leaves the brain's command and energy bill intact. Blocking sets the selected animal's outgoing motor flow to zero before either the water or the body receives a push. Turning changes the physical angle after the effort charge, then restores the sampled angle. The solver uses the new lever arm and ordinary limits, so the size of a push can change at equal effort. Coasting, muscle activity, collision and learning continue. Later sensations and commands can diverge, which explains why cumulative charges differ.

Upkeep includes base, sensing, motion and other organ charges. Reserve also reflects starting funds, light, storage, growth and losses. These animals took no energy from seeds, detritus or prey during the measured intervals.

## Did the body need to move, or did the jet bring food closer?

**In all three cases the wake helped when the body also recoiled. Alone, it helped only #801.** To separate the two effects, we repeated the same intervals with only one side of the jet working. Each animal still chose its own commands and paid for them.

* **Recoil only** gives the animal the ordinary force and torque for each accepted stroke but withholds that stroke’s direct impulse to the water.
* **Wake only** sends the same kind of discharge into the solver but skips the corresponding recoil against the animal.

![Cumulative plankton energy by age for three animals. The ordinary jet earned most in every case. Recoil alone ranked second. The wake alone fell below blocked for two animals.](offshore-motion.svg)

The steps show gross energy received, including repeated payments. Each panel has its own vertical scale. The ordinary and blocked runs matched the earlier full-world digests and all corresponding measurements.

| Animal | Blocked | Recoil only | Wake only | Both | Gain from adding the wake to recoil |
| --- | ---: | ---: | ---: | ---: | ---: |
| #801 | 77.36 | 419.47 | 163.80 | 825.93 | +406.46 |
| #922 | 470.50 | 670.93 | 466.03 | 1,055.26 | +384.34 |
| #1021 | 19.67 | 67.09 | 0.00 | 107.86 | +40.77 |

For **#922**, adding the wake without recoil reduced intake by 4.46. With recoil, adding the wake increased intake by 384.34, even though the total paths were almost the same length (57.86 units with both, 57.63 with recoil alone). For **#1021**, recoil alone yielded one payment at age 80. The ordinary animal ate at ages 79 and 286. With only the wake, it collected nothing despite 302 discharges. All three survived the full 600 ticks offshore in both split runs.

These artificial controls interrupt action and reaction. They measure the effect of removing a physical pathway over a whole trajectory. They cannot assign individual calories to steering or to food delivery. The wake can move the animal as well as the particles, and a moving body still pushes water through ordinary drag. Later sensations, commands, charges and neighboring interactions can all change. The receipts do not establish that different replays ate the same particles. The three histories were selected after observing them, and do not establish deliberate tracking or a learned strategy.

## Reproduce

Use the [native WebGPU setup](HEADLESS.md) and the rules 137 tick 2,400 saves from the [recruitment study](LOCAL-RECRUITMENT.md#reproduce). Set `ROOT` to the checkout. A save at the exact birth tick works too.

```sh
run_motion() {
  node "$ROOT/scripts/replay-offshore-motion.mjs" --native-gpu --rotate --split \
    --resume "137-$1.ngz" --id "$2" --born "$3" --ticks 600 --expect "$4" > "$2.motion.json"
}
run_motion 4621 801 3330 02ac2f44ac7d877c40d109a7411a20d0a4bdba3d89062ca4089127775131f4c0
run_motion 9241 922 4079 5cd81efbcef08767d97b25a5cb0a1984e42c9fbfa060248a6ce2eed39a75d569
run_motion 9241 1021 4978 3e61c71620d0701e1110b353934c083c0907e3c1cd4534ba9f219be8697d72e8
node "$ROOT/scripts/replay-offshore-motion.mjs" --chart 801.motion.json 922.motion.json 1021.motion.json > offshore-motion.svg
node --test "$ROOT/node-harness/tests/replayOffshoreMotion.test.mjs"
```

The script checks the full starting digest and first motor request across replays. The hashes above came from ordinary continuations without the measurement hooks. Omit `--expect` to compute that reference locally. Omit `--rotate` to skip the angle tests, or omit both `--rotate` and `--split` for just the ordinary and blocked pair. Particle numbers in the receipts identify individual objects within each replay only.

With `--split`, each accepted motor write must match the cell and capped velocity passed to the recoil step. The first accepted vector must also match the ordinary trial. The JSON distinguishes accepted discharges, calls sent to the water solver (`wakes`), and applied body impulses (`pushes`). A write does not guarantee a particular current after projection and mixing. Run one world at a time per process because the script temporarily wraps the shared propulsion methods.
