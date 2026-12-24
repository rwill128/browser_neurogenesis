# Archipelago at 4× speed

Checkpoint 492 addresses competition from abandoned local experiments. On this Mac, 13 headless Chrome instances launched from the repository had lost both their parents and their Playwright control pipes. Six busy renderer processes under one of those instances accounted for roughly eight CPU cores. I stopped only those disconnected project browsers. The regular Chrome session and the local simulation server stayed open.

## Measured effect

I reproduced seed 1467904446 with a fresh 4× Archipelago world, Adaptive rhythms, rules 204, WebGPU and three helpers on an M5 Max. At tick 1,920 the private world had 189 organisms and 2,618 cells. Its birth and death counts were each one lower than in the screenshot. This was a reconstruction, and the paused screenshot gives no timing sample.

For each measurement Chrome loaded the same private save, ran 80 warmup ticks and timed 240 ticks through tick 2,240 at 4× speed. The viewer used 1721 × 963 CSS pixels at device pixel ratio 2. Each condition ran twice. All eight final uncompressed saves had the same digest. No physics guard removed an organism.

| Viewer | With competing processes | After cleanup | Change in total ticks divided by elapsed time |
|---|---:|---:|---:|
| Visible | 66.1, 68.8 ticks/s | 95.2, 107.2 ticks/s | 67.4 → 100.9 (+50%) |
| Rendering off | 80.4, 74.3 ticks/s | 123.6, 114.0 ticks/s | 77.2 → 118.6 (+54%) |

Only the cleanup separates the two sets. The supervisor prevents a repeat of the leak when a runner exits. It does not make a tick cheaper. The desktop was in use and these short measurements cannot account for every change in load. A longer visible check after cleanup gave 93 ticks/s over 1,040 measured ticks. At fast forward the worker sends up to 30 ordinary visual updates per second. The lower-right meter reports **simulation ticks per real second**. One simulated second costs 60 ticks, so 4× requests 240.

An independent 360-tick Chrome profile started with 2,579 cells, 4,136 particles and 130 reproductive motes. The simulation step averaged 8.08 ms. Waiting for water after the step averaged another 0.30 ms. Water work overlaps the step, so the latter measures only the exposed wait. Movement preparation occupied 23% of active host samples, including 15% in the energy budget. Movement completion occupied another 19%. The profiler excludes the helpers. The visible viewer spent about 0.72 ms per tick preparing snapshots after cleanup.

## Process ownership

The WebGPU runner, profiler and recorder launch a small supervisor in Playwright's private process group on macOS and Linux. It passes the existing protocol pipes straight through to Chrome, forwards browser logs and watches its parent. If the owner disappears, it asks its own child to terminate and allows two seconds before forcefully ending that child. No browser search or global process cleanup runs at startup. Normal background saves and stops remain the runner's responsibility. Other platforms keep the original Playwright launcher.

To repeat the timing on any comparable hardware WebGPU save, replace the path and opening tick below. The original private save and logs stay under `artifacts/perf492`. Use a quiet machine. There is no need to recreate orphaned processes.

```sh
d=artifacts/perf492
node scripts/bench-rendering.mjs "$d/1920.ngz" 1920 --dpr 2 --warm 80 --ticks 240 --order on,off,off,on
node scripts/profile-browser-world.mjs "$d/1920.ngz" --parallel --warmup 80 --ticks 360 --out "$d/trace"
node --test node-harness/tests/superviseChrome.test.mjs
```
