# Shared storage for eyes and feeding cells

In an 8× Archipelago at tick 6,003, V8 used three layouts for 3,628 active cells. There were 2,539 ordinary cells, 642 feeding cells and 447 eyes. The physical solver iterates across them together. The first uptake or eye update used to extend a cell’s property list. Reserving four slots on construction and compatible restore lets those loops read a single layout. Only mouths and fangs accumulate feeding state. Only eyes use the seed coat reading.

The slots start as `undefined`. Zero intake, a negative eye reading, a contact without a meal and an unused slot retain distinct meanings. Existing `pointFields` logic skips unused slots and preserves the order of populated fields. A recognized header from before rules 134 keeps its earlier layout. Unusual sparse records with explicit undefined values or unknown order keep their own fields. Headerless embryos use the full optional tail. Code inspecting a live point should check the values, since even a non-feeder can now own an empty feeding slot.

## Cost and measurements

On Node 24.24 on the test Mac, the property backing store gained 48 bytes per ordinary cell and 24 per eye or feeder. At the measured proportions this would add about 19.5 MiB for 500,000 live points. This extrapolation covers only the extra slots. Browser object sizes, total heap use and seed bank costs can differ. The on-disk representation is unchanged.

For the final Chrome WebGPU comparison, both versions loaded the same 8× rules 139 Archipelago at tick 6,000, warmed for 108 ticks, then alternated 24-tick blocks for 288 measured ticks apiece. All times include water settlement and exclude drawing, world loading and checkpoint I/O. Columns list milliseconds per tick in the order **previous → shared**. Reversing setup also reverses which copy runs first in each matched block.

| Seed | Started first | Mean | Median | 95th percentile |
| --- | --- | ---: | ---: | ---: |
| 8053 | Previous | 16.96 → 16.80 | 16.65 → 16.50 | 20.40 → 20.00 |
| 8053 | Shared | 24.44 → 25.54 | 17.60 → 16.90 | 56.10 → 58.60 |
| 9461 | Previous | 52.41 → 49.35 | 50.85 → 48.35 | 67.90 → 63.00 |
| 9461 | Shared | 55.55 → 55.26 | 55.50 → 53.95 | 67.60 → 69.90 |

Machine load changed sharply during these runs. The median improved in all four comparisons, while one mean and two tail measurements worsened. A separate Chrome worker comparison on 9461 measured 12.98 → 12.78 ms per tick, with 22 of 28 blocks faster. Two identical copies differed by 0.8%. Expect a modest effect in the browser. There is no reliable improvement in tail latency here.

In a separate native WebGPU test with 96 warmup ticks and 16 pairs of 24-tick blocks in each order, mean step time fell by 3.76% on restored 9461 and 4.54% on restored 8053. On a fresh 9461 it fell by 1.58%, comparable to the 1.60% difference between two unchanged copies. Each comparison verified matching complete checkpoint digests in its own runtime. The two runtimes can diverge.

## Reproduce the Chrome comparison

Use [the rules 139 census saves](SENSORY-FAMILIES.md#reproduce) and the [Chrome setup](../README.md#reproduce-a-run). Run these commands at checkpoint 333 with a fresh output directory. The harness discards timings on a checkpoint mismatch.

```sh
base=artifacts/layout-base
mkdir -p "$base"
git archive 2066bfc9c323f39dc249fa7e758f1c22e6f8ec35 scripts sim-server/public/full-sim/js sim-server/public/observatory sim-server/package.json | tar -x -C "$base"
for seed in 8053 9461
do
  save="artifacts/senses/runs/$seed-139-6000.ngz"
  node scripts/bench-restored-worlds.mjs "$save" "$base" . --warmup 108 --ticks 288 --block 24
  node scripts/bench-restored-worlds.mjs "$save" . "$base" --warmup 108 --ticks 288 --block 24
done
```

Complete uncompressed Chrome checkpoints at tick 6,396 were identical in both orders.

| Seed | Living | Bytes | SHA-256 |
| --- | ---: | ---: | --- |
| 8053 | 490 | 94,924,878 | `a9c9d68e497dc6538120bcea18d1558039a8fb5445a4b2856ee17745605673a8` |
| 9461 | 369 | 84,428,538 | `4a7682fab6921791d5c276b845a9858c275efd39d0c7a121a4c32366dac2afca` |
