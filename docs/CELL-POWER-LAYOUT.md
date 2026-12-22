# A common layout for active cells

A first drop in power used to give a living cell an extra property. A bud growing out of sequence acquired a different one. Every subsequent read of position, energy or sensory information had to deal with more combinations of properties. Checkpoint 418 reserves room for both on construction and on compatible restores from rules 155 onward.

The hidden power sample begins undefined and the reader still defaults to full power. It never enters a new save. A real growth marker, including zero, keeps its place in the original byte order. For an old or extended header the reader preserves any explicit power value. Code enumerating live keys can now see an unused growth marker. Archive writers must keep using `pointFields`. Extra slots also use some memory and initialization time.

In a Node 24 inspection of two archived populations, 5,253 of 24,780 and 3,062 of 12,868 cells had calculated power below one. After sampling, the most common V8 layout covered 24,711 and 12,818 cells, up from 19,452 and 9,756. All 3,665 bodies re-encoded byte for byte after the check. These counts depend on runtime and object history.

## Whole-world tests

Each row compares checkpoint 417 → 418 in milliseconds per tick. Both sides resumed the same full world with hardware WebGPU and three workers, warmed up for 75 ticks and alternated in 15-tick blocks for 300 measured ticks each. We reversed launch order and repeated. Rules 168 were active in both 12× runs and 166 in the 16× run.

| Seed | Scale | Start | Living at end | Launched first | Mean | 95th percentile | Mean reduction |
| --- | --- | ---: | ---: | --- | ---: | ---: | ---: |
| 1338 | 12× | 24,000 | 2,455 | 417 | 89.51 → 86.45 | 96.37 → 93.75 | 3.42% |
| 1338 | 12× | 24,000 | 2,455 | 418 | 104.69 → 101.00 | 114.36 → 108.83 | 3.53% |
| 1339 | 12× | 27,000 | 1,234 | 417 | 48.27 → 46.83 | 53.29 → 52.06 | 2.98% |
| 1339 | 12× | 27,000 | 1,234 | 418 | 52.97 → 50.61 | 62.06 → 58.73 | 4.46% |
| 1340 | 16× | 12,365 | 2,326 | 417 | 104.87 → 99.34 | 112.52 → 107.73 | 5.28% |
| 1340 | 16× | 12,365 | 2,326 | 418 | 107.74 → 102.64 | 118.32 → 113.03 | 4.74% |

Mean time per tick fell 2.98–5.28% in these runs. Other study worlds were running on the same machine. The paired comparisons omit rendering and file I/O and cannot predict a particular user's frame rate. All drift batches finished on time. Both launch orders and both builds produced identical complete final saves in each world.

| Seed | Tick | Bytes before compression | SHA-256 |
| --- | ---: | ---: | --- |
| 1338 | 24,375 | 213,846,253 | `7a9de2de193aa2b2b0ef4b5b1b7ceb683c8fe54cd9cdf44a76b8718e2a485741` |
| 1339 | 27,375 | 128,064,815 | `b7df1b87ca26f93938b2300c11a31b5d0d16945ab97a2b8c34f0a0b273c988d2` |
| 1340 | 12,740 | 245,578,840 | `c3dd83190f1ab908be175720215145fc122360a2f5ddd0d0ca4ba4d330516e19` |

To repeat, create the two rules 168 histories with [the continuation procedure](GRIP-HISTORY.md) and the 16× archive with [the light experiment](WASH-LIGHT.md). Run these commands at checkpoint 418, setting `w` to each indicated save.

```sh
node --test node-harness/tests/powerSlots.test.mjs
d=artifacts/slots-study
mkdir -p "$d/previous"
git archive 2ede82c0 scripts sim-server/public sim-server/package.json | tar -x -C "$d/previous"
w=next/tick-27000.ngz
node scripts/bench-restored-worlds.mjs "$w" "$d/previous" . --parallel --warmup 75 --ticks 300 --block 15
node scripts/bench-restored-worlds.mjs "$w" . "$d/previous" --parallel --warmup 75 --ticks 300 --block 15
```
