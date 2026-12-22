# Reuse integrated cell positions during collision detection

Checkpoint 424 reads the endpoints and radii already measured when the spatial grid extends contact bounds. Each collision candidate still tests the full sweep from the start of the tick to the integrated position, including strut interiors, periodic crossings and new buds. Contacts still resolve in the original order. The change only affects the search before resolution. It adds one radius to each reusable shortlist row, without a second world-sized index.

The grid retains the original slots for the entire pass. Development may have removed a point or moved another into its place. A measurement is reusable only with active, updated bounds and a matching cell reference. A missing or changed cell uses the current pose, retaining an old start only if the same cell was found. Both ends of a strut must qualify. The assumption that indexed poses stay fixed ends at impact resolution. Revisit it if a future reproduction or growth step moves integrated bodies between measuring the bounds and gathering contacts.

## Measurements

Two private browser processes resumed each of four archived Archipelagos, one with the old solver and one with the change. Each ran 75 warmup ticks and 300 timed ticks in alternating blocks of 15. Both used hardware WebGPU and three workers. We repeated in reverse launch order. Rules were 168 except 166 in 1340. Measurements below are milliseconds per complete simulation tick before and after the change. Other worlds ran concurrently. Compare within rows.

| Seed | Scale | Start | Living at end | First launch | Mean | 95th percentile | Mean reduction |
| --- | --- | ---: | ---: | --- | --- | --- | ---: |
| 1338 | 12× | 24,000 | 2,455 | Old | 95.21 → 94.67 | 101.3 → 102.0 | 0.56% |
| 1338 | 12× | 24,000 | 2,455 | New | 104.37 → 101.94 | 119.3 → 113.6 | 2.33% |
| 1339 | 12× | 27,000 | 1,234 | Old | 46.04 → 45.43 | 51.7 → 50.8 | 1.32% |
| 1339 | 12× | 27,000 | 1,234 | New | 49.78 → 48.95 | 55.7 → 55.2 | 1.66% |
| 1340 | 16× | 12,365 | 2,326 | Old | 97.06 → 95.42 | 105.3 → 103.7 | 1.69% |
| 1340 | 16× | 12,365 | 2,326 | New | 101.33 → 99.66 | 110.4 → 108.7 | 1.65% |
| 1341 | 24× | 9,000 | 4,686 | Old | 215.54 → 212.44 | 242.5 → 239.2 | 1.44% |
| 1341 | 24× | 9,000 | 4,686 | New | 196.96 → 195.83 | 220.0 → 218.3 | 0.58% |

The complete final saves matched by byte length and SHA-256 across both orders and versions for each world. There were zero missed drift batches. One run increased tail latency. The 24× run still took around a fifth of a second per tick in these conditions. Faster contact discovery alone leaves most cost elsewhere. Memory use and very late, denser populations still need measurement.

## Repeat with an existing WebGPU save

```sh
node --test node-harness/tests/gridSweeps.test.mjs
d=artifacts/contact-comparison
mkdir -p "$d/previous"
git archive 6cb08e95 scripts sim-server/public sim-server/package.json | tar -x -C "$d/previous"
w=world/tick-9000.ngz
node scripts/bench-restored-worlds.mjs "$w" "$d/previous" . --parallel --warmup 75 --ticks 300 --block 15
node scripts/bench-restored-worlds.mjs "$w" . "$d/previous" --parallel --warmup 75 --ticks 300 --block 15
```
