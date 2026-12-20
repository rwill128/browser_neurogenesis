# Smaller Food & reserves recordings

The current viewer opens both the original and compact versions of [Food & reserves](FOOD-AND-RESERVES.md). **Use an up-to-date viewer to inspect a new recording.** An earlier rules 130 viewer can draw the water and animals, but will report a read error when you select an animal in a compact group. For a standalone viewer, [rebuild the offline file](../README.md#build-one-offline-file). Earlier worlds without energy histories keep their original recording layout.

## What changes

Each `.ngv` frame still holds independent groups of up to 64 inspectors. The [writer](../scripts/review-writer.mjs) and [Chrome bridge](../scripts/inspection-groups.mjs) put the histories together at the end of each group, where gzip can compress similar values more effectively. No history refers to an earlier frame. The viewer can seek directly to an animal’s last appearance.

The [codec](../sim-server/public/observatory/reviewTrail.mjs) uses a bit per value to mark exact repeats in a column. It preserves every changed value as eight bytes, grouping corresponding bytes together before Base64 encoding. The reader expands only the selected history, checks the organism ID and validates the result against the same age, route and accounting rules as a plain history. Each history holds at most 65 rows of ten doubles. The group limit remains 16 MiB before gzip. Simulation checkpoints and live packets are unchanged.

## Measurement

The same 8× Archipelago frame at tick 7,200, seed 5417, contained 282 organisms and 11,946 samples. All 119,460 values matched exactly on readback.

| One frame | Original | Compact |
| --- | ---: | ---: |
| Complete recording | 3,565,646 bytes | 3,327,809 bytes |
| Added over the same frame without histories | 672,137 bytes | 434,300 bytes |
| Select one inspector in Chrome | 11.2 ms | 8.1 ms |
| Serialize and gzip all five groups in Node | 28.0 ms | 25.1 ms |

This saved 35.4% of the history overhead and 6.7% of the entire file. The timing medians cover 40 selections and 10 serialization passes per format, alternating formats after warmup. They exclude simulation and map rendering. Short histories offer less repetition. Keeping just the first row of each history for a size check made this frame about 1 KB larger with the compact format.

## Verify

Run from the repository root. The first command checks exact values, old and new groups, invalid histories and backward seeks. The second requires Chrome with hardware WebGPU and compares the browser’s recording bytes with the host writer’s output.

```sh
node --test node-harness/tests/reviewTrail.test.mjs node-harness/tests/energyTrail.test.mjs node-harness/tests/reviewFile.test.mjs
BASIN_TEST_WEBGPU=1 node --test --test-name-pattern='Chrome recording preserves' node-harness/tests/headlessWebgpuView.test.mjs
```
