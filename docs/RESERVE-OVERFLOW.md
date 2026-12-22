# Sharing a full cell's surplus

A cluster of chloroplasts can fill several cells at once. Each spills its excess through joints into the nearest cells with room. Once those are full the next ring can receive a share. Rebuilding those rings used to require scanning every spring for every ring of every overflowing cell.

Checkpoint 412 reads the mesh once on the first spill in a settlement. For bodies with 2–32 cells, one 32-bit word per cell holds its neighbors. Each successive ring combines the current cells' neighbors and removes cells already visited. The lowest remaining bit comes first, even when the last cell occupies the sign bit. This preserves the exact order of floating-point additions and payments.

Only the scratch storage survives between settlements. A change to a joint or a shed limb takes effect at the next call. Larger bodies retain the original traversal with no size limit. Ordinary circulation still uses the length and conductance of individual springs. No controller, fluid, energy budget or save rules changed.

## Measured cost

In 6,796 captured settlements from three populations, 1,429 had surplus to distribute. The number of spring visits for finding room fell from 210,059 to 20,244. Each resulting reserve matched its original Float64 bits. The sample measures the settlement work alone, with the surrounding water fixed.

For the full comparison, each arm resumed the same Archipelago in a separate headless Chrome process with WebGPU water and two drift workers. Both ran 75 warmup ticks and 300 measured ticks, alternating in blocks of 15. Each tick includes waiting for water. The second run reversed launch order. Times below are milliseconds per tick on this machine. Arrows always run from the previous algorithm to the new one.

| Seed, start | Scale | Living at end | Mean, first run | Mean, reversed | p95, first run | p95, reversed |
|---|---:|---:|---:|---:|---:|---:|
| 1338, 18,000 | 12× | 2,344 | 78.04 → 77.06 | 79.17 → 77.43 | 83.31 → 83.43 | 85.27 → 84.69 |
| 1339, 18,000 | 12× | 980 | 35.07 → 34.57 | 34.90 → 34.32 | 40.00 → 39.80 | 39.58 → 39.01 |
| 1340, 12,365 | 16× | 2,326 | 88.32 → 87.04 | 89.24 → 87.49 | 95.24 → 94.80 | 97.12 → 94.75 |

Mean time fell 1.25–2.19%. The slow end of the distribution varied, including one small increase. The first two worlds used rules 168 and the last used 166. The base was checkpoint 410. Checkpoint 411 changed the wash display and observational data. Both launch orders in all three comparisons matched the independently measured [eye study](FOOD-EYES.md) at the end of 375 ticks. No drift batch missed its deadline. These timings exclude rendering and file I/O. A population with few saturated cells will see little benefit.

| Seed | Uncompressed bytes | SHA-256 at the last tick |
|---|---:|---|
| 1338 | 191,509,242 | `9d80d8d9bb262eff1da95de30fa2e27d7b59330cd5cee9bd0c73a31abb06786e` |
| 1339 | 112,118,265 | `dd5fa3082a27e59a4df98f89daebbc529f1499456d1be59b549ecb7d973a8764` |
| 1340 | 245,578,840 | `c3dd83190f1ab908be175720215145fc122360a2f5ddd0d0ca4ba4d330516e19` |

## Repeat a comparison

Use a new output directory, Chrome with hardware WebGPU and Playwright Core available to Node. The short regression also exercises mesh sizes beyond a single word, missing ends, parallel springs and rewiring between calls.

```sh
node --test node-harness/tests/spillGraph.test.mjs
d=artifacts/overflow-study
mkdir -p "$d/previous"
git archive 147a7bd4 scripts sim-server/public sim-server/package.json | tar -x -C "$d/previous"
node scripts/clasp-evolution.mjs "$d/life" 12 1338 18000 3000 --rules=168 --history >"$d/life.log"
w="$d/life/tick-18000.ngz"
node scripts/bench-restored-worlds.mjs "$w" "$d/previous" . --parallel --warmup 75 --ticks 300 --block 15
node scripts/bench-restored-worlds.mjs "$w" . "$d/previous" --parallel --warmup 75 --ticks 300 --block 15
```
