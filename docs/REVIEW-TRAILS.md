# Smaller Food & reserves recordings

The current viewer opens both the original and compact versions of [Food & reserves](FOOD-AND-RESERVES.md). **Use an up-to-date viewer to inspect a new recording.** An earlier rules 130 viewer can draw the water and animals, but will report a read error when you select an animal in a compact group. For a standalone viewer, [rebuild the offline file](../README.md#build-one-offline-file). Earlier worlds without energy histories keep their original recording layout.

## Smaller water and region maps

Checkpoint 435 changes how each map is stored. [The filter](../sim-server/public/observatory/reviewMaps.mjs) separates the two four-channel textures and both bytes of each region label into ten planes. Within each plane the first row is literal. Each later byte records the difference from the byte directly above it, modulo 256. The independent gzip member has a four-byte `UP10` tag. The reader checks the member length against the actual world dimensions before decoding and checks the tag while it writes into the final display buffer. A legacy map can start with those same bytes and still read correctly.

Each frame is self-contained. The writer needs one temporary map plus the tag during compression. An older viewer rejects a new frame on length. Update the viewer or rebuild its offline file. The change applies to recordings of earlier rules as well. Live packets and resumable saves have the same layout as before.

### Replaying the same seven observations

Archipelago 1341 at 24×, rules 168, sampled ticks 18,000, 18,043, 18,044, 18,046, 18,074, 18,103 and 18,160. A new hardware WebGPU run with three helpers matched the original endpoint digest. Every map decoded byte for byte. The description, geometry and inspector groups also matched, covering all 57,501 individual observations. The selected chloroplast on #30802 showed the same cleaning activity and mouth dye as the live viewer on all four checked ticks, including a backward seek and return.

| Stored bytes | Original | Filtered |
| --- | ---: | ---: |
| Seven maps | 124,432,875 | 53,723,123 |
| Complete recording | 649,040,637 | 578,330,878 |

In headless Chrome 159, alternating which file opened first over 14 paired seeks, median frame read time including validation went from 235 to 260 ms. The median separate lookup of #30802 took 25 and 22 ms respectively. Other simulations were running. The storage saving has a decoding cost here. Most remaining bytes are inspectors, 490,129,201 in this file.

## Inspecting one animal

Checkpoint 436 keeps each group of up to 64 animals independently readable. The writer groups common fields such as food history, joints and surface measurements by name so nearby values have more in common. Only known fields present on every animal in the group can move. A missing field stays missing. The writer leaves a null in each vacated slot to preserve property order and moves the values into two tables called `fieldsV1`, one for the body and one for development. It uses gzip level 4 for inspectors. The rest of the frame still uses level 1.

The reader checks the selected ID against its energy history, accepts only the listed keys with the exact group length, checks the placeholders and restores a single row. It still reads ordinary arrays and groups with only `trailsV1`. Groups shorter than eight keep their earlier layout. If placeholders would put the group over its existing 16 MiB raw limit, the writer retries without them.

In a second capture at the same seven ticks, stored inspectors fell from 490,129,201 to 412,831,307 bytes. The complete recording took **501,032,982 bytes**, down 22.8% across both changes. All 57,501 decoded inspections matched their originals, including energy histories. All seven frames matched the original description, geometry and decoded maps. The endpoint digest was unchanged. In 14 paired Chrome reads the median separate lookup of #30802 went from 18 to 20 ms. Both viewers for this comparison used the new reader. The two files differed in inspector encoding.

## Storing histories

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
