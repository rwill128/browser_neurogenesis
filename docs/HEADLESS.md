# Long runs without a browser

Run from the repository root with Node 22.12 or newer. The command uses the app’s continuous physical world and CPU fluid solver. Every body, spring, brain, particle, rock and reproductive carrier runs at every tick. There are 60 ticks per simulated second. Large runs can take much longer than simulated time.

```sh
node scripts/run-world.mjs --out ./runs --ticks 3600 --seed 1321
node scripts/run-world.mjs --out ./runs --forever --checkpoint-every 600 --keep 5
node scripts/run-world.mjs --out ./runs --resume ./runs/run-XXXXXX/tick-000000000600-1.ngz --ticks 1200
```

Use the exact `file` path from a checkpoint event in the last command. Each invocation makes its own `run-…` directory under `--out`, including when resuming. A resumed run restores the habitat, scale, controls, observations, random stream and learned state. `--ticks` counts **additional** steps, so 1,200 steps from tick 600 end at tick 1,800. The CLI can reopen CPU checkpoints from the app. WebGPU checkpoints require the browser and a compatible GPU.

| Option | Default | Meaning |
| --- | --- | --- |
| `--ticks N` or `--forever` | Required | Run a finite number of steps or continue until stopped. Zero steps saves the initial state. |
| `--out DIR` | Required | Parent directory for an isolated run. Use a filesystem that supports hard links. |
| `--scale` | 8 | 8, 12 or 16, starting with 3,712, 8,352 or 14,848 full bodies. |
| `--habitat` | basin | basin, twilight or rapids |
| `--seed` | 1321 | Nonnegative integer for a new run |
| `--resume FILE.ngz` | None | Load instead of creating a world. Omit seed, habitat and scale. |
| `--report-every N` | 120 | Progress interval in completed steps since launch or resume |
| `--checkpoint-every N` | 1200 | Save interval in completed steps. Zero disables automatic intermediate saves. |
| `--keep N` | 3 | Number of recent checkpoints kept from this invocation. Zero retains all. |
| `--no-stdin` | Off | Ignore input, useful for background jobs. |

## Stopping and recovery

Press Ctrl+C or send SIGTERM. Wait for the `stopped` record with the final checkpoint path. The runner finishes the current tick or stream before exiting. Saving pauses the world, flushes a temporary file, and publishes the completed `.ngz` without replacing an existing name. Only then can an older save rotate out. The runner never scans previous runs for files to delete. A forced kill, disk error or memory exhaustion can interrupt a save. Reopen the latest complete `.ngz` and ignore any hidden `.partial` file.

Allow room for the retained files and an additional save. A four-tick 8× test with seed 1321 produced a 155 MB checkpoint. Later populations and trained networks can be larger. Watch `rssBytes` and available disk space. On a machine with sufficient RAM the Node option `--max-old-space-size=12288` before the script name raises the heap limit to 12 GiB. It does not limit total process memory.

## Interventions

Send one JSON object per line on standard input. An optional `at` specifies the **absolute completed tick** when the command runs, before the next step. Unscheduled commands run at the next available boundary. Commands at the same tick run in input order. Closing stdin lets the simulation continue.

```sh
node scripts/run-world.mjs --out ./runs --ticks 3600 <<'JSON'
{"op":"set","at":300,"light":35,"food":160}
{"op":"feed","at":450,"x":400,"y":360}
{"op":"shade","at":600,"x":720,"y":490}
{"op":"stir","at":750,"x":400,"y":360,"dx":8,"dy":-3}
{"op":"save","at":900}
{"op":"status","at":900}
{"op":"set","at":1200,"light":100,"food":100}
JSON
```

`set` accepts light, food, current and mutation from 0 to 200. The three brushes use world coordinates. The `ready` event gives width and height. Send `{"op":"stop"}` to save and exit. Rejected commands leave the world unchanged. The checkpoint includes applied interventions. Pending input belongs to the process, so supply future commands again when resuming. The last event reports how many remained unapplied.

## Reading the measurements

Standard output and `progress.jsonl` contain one event per line. The `ready`, `progress` and `stopped` events include instantaneous body, point, spring, particle and field counts. Throughput includes saving since launch, excluding initial creation or loading. Median and 95th-percentile step durations cover the latest 120 steps and exclude saving. The trained count means at least one policy update and makes no claim about behavioral improvement.

Regional population changes, births, deaths and crossings update as they happen. Energy and maternal-line counts use the most recent regional census, every 15 ticks. The divergence report carries its own observation tick, every 120 ticks. Requesting more frequent progress never advances either census. Effective founder counts use inverse Simpson diversity of retained equal-parent pedigree weights. The observer retains up to eight contributions per body and reports unresolved mass separately. Divergence evidence distinguishes provisional changes, contemporaneous reproductive branches and replacement. Those observations alone cannot establish reproductive isolation.

Run `node --test node-harness/tests/headlessRun.test.mjs` for checkpoint continuation, command timing, failed writes and rotation tests.
