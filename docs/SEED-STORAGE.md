# A living world and its seed bank

A [drifting or resting seed](SEED-TRAVEL.md) can outlive both parents. A run can therefore hold many more embryos than live organisms. Seeds retain the body, brain, inheritance and actual reserve formed at fertilization, including any later [feeding losses](SEED-FEEDING.md). They are never rerolled at germination.

## Storage

The simulation keeps the seed's motion, trial clocks, parent IDs, actual geometry for placement, heritable dispersal traits and current energy directly accessible. A mouth can take energy without constructing a live body. The rest of the embryo is held as a private compact representation of the ordinary body frame.

- Identical schema headers and recurring parent vectors can share bytes. A bounded cache finds candidate vectors. A byte comparison decides whether a match is exact. Eviction only affects future lookups.
- Long runs of positive zero need only a length. Signed zero, short rows and subnormals retain their exact representation. Common lists of input and output names use private arrays of immutable strings.
- A reserve can change from an integer to a fractional value or back after feeding. Saving inserts the correct numeric tag and value directly into the reconstructed frame.
- On restore the stored body already contains its own copies of the parents and neural labels. No second live copy is needed for ordinary parent records. Ancestry queries can still read the IDs. When germinating, the decoder restores both parent graphs.

The compact buffer alone is **not a save file**. The writer emits the same self-contained version-one frame as before. Checkpoint size is unchanged. Emitting some frames takes longer because the writer reconstructs the omitted data. A seed's first direct inspection through the engine's embryo accessor also reconstructs a full body. The normal viewer uses the small carrier description.

## Measurements

Node 24.24.0, native WebGPU, rules 84, synchronized after each completed tick. Values are decimal MB of JavaScript heap in use plus ArrayBuffer backing storage after collection, in separate processes. These are observations on this machine. Resident and GPU memory are different quantities.

| Archipelago | Tick | Living | Dormant | Earlier MB | Packed MB |
| --- | ---: | ---: | ---: | ---: | ---: |
| 4× seed 1321, continuous run | 12,000 | 967 | 3,504 | 238.3 | 202.0 |
| 4× seed 1321, restored | 12,000 | 967 | 3,504 | 228.7 | 170.9 |
| 4× seed 1321, restored | 18,000 | 1,447 | 7,591 | 355.8 | 240.0 |
| 4× seed 1321, restored | 24,000 | 2,024 | 13,432 | 518.8 | 326.7 |
| 8× seed 7319, restored | 6,000 | 2,179 | 2,497 | 516.1 | 465.9 |

The 4× tick 24,000 cohort included 1,825 partially eaten seeds. Isolating its dormant records gave 404.7 MB before and 212.8 MB after. Reconstructing and re-encoding every embryo reproduced all 296,977,536 payload bytes. Emitting those frames alone took 79 and 143 ms of main-thread CPU time respectively, excluding compression and file I/O. Full checkpoint streams matched at load and after 180 further ticks. The 8× streams also matched after 90 ticks.

The update loop rejects nutrient-depleted germination sites before testing shade and placement. A stationary seed still enters the feeding index. A rock can still move it. In a separate 15,136-seed test with blocked sites, 441 mouth locations and 300 measured ticks, mean main-thread time for those carrier phases went from 2.48 to 1.40 ms. In two populated worlds the whole-tick change was about 0.5%, within timing noise.

## Checks

Run the focused checks from the repository root.

```sh
node --test node-harness/tests/dormantSeeds.test.mjs node-harness/tests/seedMealReplay.test.mjs node-harness/tests/seedMouthContact.test.mjs node-harness/tests/runnerMemory.test.mjs
```

For a paired [headless run](HEADLESS.md), use the same map, seed, solver and observation times. Compare the complete decoded checkpoint streams, including after resuming. Watch the living census, seed count, heap and buffer storage together. A stable headcount alone says little about the remaining memory budget.
