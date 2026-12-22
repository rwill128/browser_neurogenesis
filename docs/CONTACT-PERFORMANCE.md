# Keeping repaired animals fast

Checkpoint 450 changes how the engine stores temporary injuries and meals. It leaves the rules at 174. The speedup depends on the population and its history.

## Diagnosis

A 12× Archipelago with seed 1339 reached tick 18,000 with 1,328 living bodies, 13,877 cells, 4,909 births, 5,165 deaths and no physics removals. By then 209 individuals had lost tissue, 175 replacement buds and nine braces had formed, and 254 different organisms had grazed. These event counts are cumulative. At that instant 70 living animals still had a history of grazing, and 19 others had a repair plan.

In Chrome 159, those 89 exceptional records were enough to produce 81 different V8 layouts on restore. A single read of a common property such as the list of cells has to handle all those layouts. That can slow every animal. Reserving the two fields in the existing optional record gave all 1,328 bodies one layout. The 13,877 points also shared one layout after reserving storage for lodged fangs and nectar. A separate prototype with just the cell change reduced median time only from 58.57 to 57.60 ms in one pair. Most of the gain came with the body change.

A sampling profile on the original build found 1.1% of wall time between the end of the synchronous step and completion of the fluid work. WebGPU runs concurrently with organism updates. This measures the remaining wait, not GPU utilization. All times below come from separate trials without the sampling profiler.

## Compatibility

Use `bodyFields`, `pointFields` and the existing specimen codec for archive membership. Looking up a field on the live object can find a reserved slot even when it has never held a value. Completed repairs release their job lists. An empty slot alone adds no bytes to the save.

An initial implementation failed on a fresh 8× Archipelago with seed 1321. At tick 100 one body wrote the same two fields in reversed order. Previously, when a body paid for growth for the first time during a repair, the archive kept the repair plan’s original field position for later injuries. On a body restored with either new field, the old decoder used plain properties and could forget that position. The corrected writer preserves both histories. It matched the original byte for byte at ticks 0, 1, 50, 100, 210, 390 and 640 on that seed.

## Method

Chrome on Apple Metal, adaptive rhythms, WebGPU water on one worker plus two drift workers per world. Two separate Chrome processes stepped one world at a time, alternating which went first after each matched block. No drawing, file I/O or browser automation time enters the sample. The rest of the machine was in use. Each pair has to agree on tick, byte length and SHA-256 of the complete uncompressed final checkpoint before reporting timings. Treat small changes as noise.

The three fresh 8× worlds used 90 warmup and 300 measured ticks in blocks of 15. The mature 12× world used 85 warmup and 200 measured ticks in blocks of 20, twice with the launch order reversed. Each arrow compares 449 → 450 regardless of launch order. Ticks per second come from the reciprocal of mean tick time. No worker missed a drift batch. Absolute machine speed changed markedly between the two mature replays. Compare within each row.

| Seed | Scale | Start | First | Living at end | Mean ms | p95 ms | Ticks/s gain |
| --- | --- | ---: | --- | ---: | ---: | ---: | ---: |
| 1321 | 8× | 0 | 449 | 482 | 15.48 → 13.46 | 19.49 → 17.04 | 15.0% |
| 1339 | 8× | 0 | 449 | 456 | 13.86 → 13.16 | 17.73 → 16.78 | 5.3% |
| 1351 | 8× | 0 | 450 | 487 | 14.75 → 12.86 | 19.07 → 16.38 | 14.7% |
| 1339 | 12× | 18,000 | 449 | 1,347 | 51.72 → 41.73 | 56.20 → 46.26 | 23.9% |
| 1339 | 12× | 18,000 | 450 | 1,347 | 124.51 → 102.37 | 210.12 → 174.94 | 21.6% |

| Seed | Tick | Bytes | SHA-256 |
| --- | ---: | ---: | --- |
| 1321 | 390 | 42,079,061 | `22ddf0a692367c807f968c8e2a3e4344d22fcaf7f79d149e505df809d0012ccf` |
| 1339 | 390 | 41,285,529 | `21d2db3d418a15acdb784a3dd58b46e779801eb77af5f921ca77ef2a2c0ddcc5` |
| 1351 | 390 | 42,326,104 | `3893391fb136fb33fc1ea37f80dd809fc87b64de10d6c6112071d0684c876990` |
| 1339 | 18,285 | 134,553,988 | `bad54ef4e9de329731b577c82b823f8ac7d7c0e0b78fb7a84093e3e1eb711049` |

The initial prototype also matched the complete rules 168 save of seed 1338 after 285 additional ticks from 24,000. In a population of 2,450 that predated grazing and regeneration it made little difference, 88.03 → 87.45 ms. The optimization does not upgrade the rules of archived worlds.

## Repeat the comparison

Run at checkpoint 450 with Node 24, Chrome and Playwright. The launch script and the benchmark both use the public simulation. The old tree is isolated under ignored artifacts. The fresh command uses the same explicit seed, controller, habitat, scale and rules on each side.

```sh
base=artifacts/performance-449
mkdir -p "$base"
git archive 82917db8 scripts sim-server/public sim-server/package.json | tar -x -C "$base"
node scripts/bench-restored-worlds.mjs --seed 1321 --scale 8 --rules 174 "$base" . \
  --parallel --warmup 90 --ticks 300 --block 15
```

For a mature comparison, use the same local WebGPU save in both trees. To grow a comparable population, run the first command below and point `save` at its last checkpoint. GPU arithmetic and performance may differ across machines.

```sh
node scripts/run-world.mjs --out artifacts/history-450 --webgpu --scale 12 --seed 1339 \
  --habitat archipelago --controller adaptive --ticks 18000 --checkpoint-every 6000
save=$(find artifacts/history-450 -name 'tick-000000018000-*.ngz' | head -1)
node scripts/bench-restored-worlds.mjs "$save" "$base" . --parallel --warmup 85 --ticks 200 --block 20
node scripts/bench-restored-worlds.mjs "$save" . "$base" --parallel --warmup 85 --ticks 200 --block 20
```

## Throughput in the full app

Two pairs of runs opened the same tick 18,000 save in separate, clean Chrome sessions. Each used the regular local launcher with its own origin, a 1500 × 940 viewport, the steady camera, display enabled, the 4× speed setting, WebGPU and three workers. The table lists the actual run order. The worker can finish more than one tick before the viewer reads the next timestamp. The windows therefore have slightly different endpoints. Use the engine tests above for exact state comparisons.

| Build | Measured ticks | Ticks/s | Frames/s | p95 frame gap | p95 update gap |
| --- | --- | ---: | ---: | ---: | ---: |
| 449 | 18,090–18,270 | 4.16 | 16.15 | 120.4 ms | 274.3 ms |
| 450 | 18,091–18,272 | 5.17 | 17.75 | 124.5 ms | 221.6 ms |
| 450 | 18,091–18,271 | 5.33 | 14.23 | 129.0 ms | 224.9 ms |
| 449 | 18,090–18,271 | 4.27 | 15.85 | 121.1 ms | 261.5 ms |

The two comparisons yielded 24.3% and 24.8% more simulation ticks per second. Frame rate went up in one comparison and down in the other. The long frame gaps remain an issue.

The update gap measures time between deliveries by the simulation worker. The frame gap measures time between animation frames, including idle frames. A long frame gap can still make panning feel uneven even when the solver itself is faster. Profile packing the full world, applying a snapshot, uploading the water textures and drawing the visible bodies separately before changing the display schedule.

Run the local launcher in each checkout with a separate port, then supply its port to the 450 benchmark script.

```sh
node scripts/bench-viewer.mjs --port "$port" --parallel --habitat archipelago --scale 12 \
  --speed 4 --steady --warmup 90 --ticks 180 --resume "$save"
```

## Other experiments

Three independent prototypes were compared to checkpoint 450 on the same 12× save. They all matched the final 134,565,016 bytes at tick 18,270 with 1,350 living bodies. Each ran only once with 90 warmup and 180 measured ticks. The timing includes the same worker setup as the other engine tests. None of these prototypes is enabled.

| Prototype | Mean ms | Median ms | Decision |
| --- | ---: | ---: | --- |
| Reserve optional spring fields | 58.32 → 61.54 | 45.72 → 44.96 | The isolated force loop improved, but the world took longer on average. |
| Indexed storage for optional body fields | 129.54 → 122.22 | 129.69 → 126.78 | Promising. Retest against memory cost and with reversed launch order. |
| Delay reef queries and check for live neurons earlier | 132.35 → 128.73 | 132.91 → 129.66 | Small change. Separate the two effects before attributing a gain. |
