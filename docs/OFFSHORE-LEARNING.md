# Did continued learning help the offshore recruits eat?

**For #801 the benefit was large in the recorded life and much smaller under other motor draws.** With continued learning it took 825.93 energy from 17 grains. Keeping the controller weights after its first training batch gave it 587.93 from eight. Across five alternative sequences of exploration, continued learning added one grain in one pair. The other four pairs had equal catch counts.

We followed three [offshore recruits](OFFSHORE-FORAGING.md) from birth through age 600 in two 8× Archipelagos under rules 137. All had one jet. An earlier [physical intervention](OFFSHORE-MOTION.md) showed that turning or withholding thrust could change intake. Here the jet stays connected to both the body and water. We change whether later training can revise the controller.

## One birth, six pairs

Each pair starts twice from **the same admission**. Both animals retain inherited weights, sample their first actions and complete their first training batch. After that, one retains each update. In the other world the same trainer runs, but we immediately restore the previous recurrent, local and sensory-history coefficients and their update counters before the next forward pass. Memory, forecasts, credit traces, organ development, costs and all other animals continue normally. Later observations can diverge. The intervention follows the subject through remodeling and leaves offspring free to learn.

The original key is the world seed. We fixed five additional keys, 0 through 4, before running the comparisons. They change only this animal’s exploration from birth. Each pair shares the random draw for every matching age and physical output. A changed mean or spread can turn that same draw into a different action. Changing the key can also change the experience in the first shared batch. This probes sensitivity to the whole sequence of exploration.

Each entry gives **continued updates / later changes withheld**. We count each grain once, on its first payment. A push is an actual jet recoil. Reserves are measured at age 600.

| Animal | Motor key | Grains | Loose energy | Pushes | Reserve |
| --- | ---: | ---: | ---: | ---: | ---: |
| #801 | 4621 | 17 / 8 | 825.93 / 587.93 | 254 / 324 | 936.28 / 729.63 |
| #801 | 0 | 2 / 2 | 163.83 / 163.83 | 406 / 240 | 370.67 / 321.75 |
| #801 | 1 | 3 / 2 | 246.10 / 163.80 | 408 / 294 | 400.57 / 329.59 |
| #801 | 2 | 5 / 5 | 420.51 / 420.51 | 502 / 256 | 550.45 / 567.80 |
| #801 | 3 | 2 / 2 | 163.80 / 163.80 | 118 / 288 | 337.70 / 349.59 |
| #801 | 4 | 2 / 2 | 163.83 / 163.83 | 206 / 236 | 333.02 / 336.78 |
| #922 | 9241 | 14 / 14 | 1,055.26 / 993.01 | 307 / 287 | 1,280.20 / 1,220.06 |
| #922 | 0 | 12 / 13 | 828.10 / 933.13 | 310 / 302 | 1,035.74 / 1,155.64 |
| #922 | 1 | 12 / 10 | 871.24 / 730.66 | 250 / 304 | 1,088.47 / 955.39 |
| #922 | 2 | 7 / 14 | 505.37 / 1,024.54 | 158 / 320 | 715.53 / 1,249.33 |
| #922 | 3 | 12 / 15 | 857.86 / 1,072.44 | 184 / 291 | 1,067.80 / 1,296.33 |
| #922 | 4 | 12 / 10 | 800.15 / 733.46 | 256 / 295 | 1,012.15 / 960.52 |
| #1021 | 9241 | 2 / 3 | 107.86 / 145.66 | 238 / 279 | 334.27 / 370.51 |
| #1021 | 0 | 2 / 3 | 86.80 / 145.58 | 345 / 319 | died / 371.94 |
| #1021 | 1 | 2 / 3 | 86.89 / 145.68 | 268 / 296 | 113.39 / 365.25 |
| #1021 | 2 | 2 / 2 | 107.28 / 107.15 | 179 / 265 | 283.94 / 334.51 |
| #1021 | 3 | 1 / 2 | 67.10 / 108.14 | 374 / 282 | 321.84 / 326.97 |
| #1021 | 4 | 4 / 2 | 164.56 / 107.24 | 330 / 306 | 361.07 / 335.03 |

## What changed?

* **#801** took its first meal before either branch could diverge. With the original key, the first training batch finished at tick 3,341. Commands, thrust and position first differed at 3,351 and loose income at 3,362. The online animal made 254 pushes and took 72 payments. Its counterpart made 324 pushes and took eight payments. Partly eaten grains can pay repeatedly.
* **#922** caught 14 grains in each original branch. Changing the motor key to 2 reversed the income difference. Continued learning yielded 505.37 against 1,024.54, from seven versus 14 grains.
* **#1021** took fewer grains with continued learning in four pairs and more in one. With key 0 its center traveled 130.94 units and the animal died at age 574. Its counterpart traveled 36.70 units over 600 ticks and still had 371.94 in reserve. The trial did not isolate the cause of death. With key 4, continued learning instead raised intake by 57.33 and left 26.04 more in reserve.

Across the 15 alternative pairs, the animal with continued learning caught more grains in four, fewer in six and the same number in five. All 18 pairs completed the first shared batch at age 11. The first difference in coefficients and sampled commands came at age 21. Across all 42,593 draws while both animals were observed, the exploration noise and output identities matched. Animals surviving to age 600 retained 59 policy updates with continued learning or one with later changes withheld. None of the three recruits had a child admitted in any branch during follow-up. The one early death is included with all receipts through that tick.

Loose income counts positive transfers from plankton and detritus, separately from whole seeds, prey and light. Only plankton contributed to loose income in these runs. The particle count uses object identity within one world. Equal counts need not refer to the same objects. Reserve reflects all costs and gains. For example, under key 0 both versions of #801 earned 163.83 from loose food. Only the online animal also took 44.77 through its fang. Under key 3 only the comparison animal fed through its fang, taking 31.93.

The three animals were chosen after watching their original lives. #1021 is #922’s direct child, and its starting world always contains the ordinary history of its parent. These are paired outcomes for three individuals. They do not estimate a population average or establish deliberate pursuit. A change in the path of a mouth, a change in the flow carrying the food, or interactions with neighbors can all change a catch.

## Reproduce

Use the [native WebGPU setup](HEADLESS.md) in an empty directory with `ROOT` pointing to the checkout. The first command in the function makes an ordinary save at admission. Skip it if that exact save is available.

```sh
birth_pair() {
  node "$ROOT/scripts/audit-surfaces.mjs" --native-gpu --rules 137 --scale 8 \
    --seed "$1" --ticks "$3" --save "$2.ngz" > "$2.start.jsonl"
  node "$ROOT/scripts/replay-offshore-learning.mjs" --native-gpu \
    --resume "$2.ngz" --id "$2" --ticks 600 --expect "$4" > "$2.learning.json"
}
birth_pair 4621 801 3330 02ac2f44ac7d877c40d109a7411a20d0a4bdba3d89062ca4089127775131f4c0
birth_pair 9241 922 4079 5cd81efbcef08767d97b25a5cb0a1984e42c9fbfa060248a6ce2eed39a75d569
birth_pair 9241 1021 4978 3e61c71620d0701e1110b353934c083c0907e3c1cd4534ba9f219be8697d72e8
node --test "$ROOT/node-harness/tests/replayOffshoreLearning.test.mjs"
```

The [script](../scripts/replay-offshore-learning.mjs) checks each opening digest, recomputes every fresh sample from the addressed noise and checks the observed original world against an independent whole-world end digest. Omit `--expect` to run that uninstrumented control locally. Repeated `--motor-key N` options replace the five alternatives. Each row of `pairs` gives `active` and `frozen` outcomes. The `first` fields give the first differing tick while both animals were under observation. A null value means no observed difference over that common interval.
