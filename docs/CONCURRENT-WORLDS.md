# How much work can two copies of the same world do?

Two visible Chrome simulations together advanced **75% more ticks per second** than a single simulation. Each copy averaged 71.5 ticks/s while sharing the machine, compared with 81.6 ticks/s alone. The next question is how much of that spare capacity one interacting population can use.

Checkpoint 350 measured the engine from checkpoint 349 on an 18-core Apple M5 Max with Chrome 159.0.8154.110 and hardware WebGPU on Metal. Every run loaded the same [Archipelago save from the first controller study](FIRST-CONTROLLER.md), seed 1321, rules 146, world size 4×, tick 4,830. **4× playback** separately raises the viewer's target from 60 to 240 ticks/s. At 1× the clock can conceal spare capacity.

| Test | Session | One world, ticks/s | Two worlds combined, ticks/s | Mean per world in pair, ticks/s |
| --- | --- | ---: | ---: | ---: |
| Live viewer | 1 | 92.8 | 132.0 | 66.0 |
| Live viewer | 2 | 70.3 | 154.0 | 77.0 |
| Live viewer | Both | **81.6** | **143.0** | **71.5** |
| Engine alone | 1 | 120.4 | 145.3 | 72.6 |
| Engine alone | 2 | 87.1 | 236.4 | 118.2 |
| Engine alone | Both | **101.1** | **180.0** | **90.0** |

The engine alone gained 78% in aggregate. Both experiments varied considerably between sessions. Other work on the machine was uncontrolled, including the end of a separate run during the first viewer test. The numbers measure independent copies of this world only. They cannot predict a speedup for one world or for a much larger population.

## What went into the averages?

[Per-copy timings](data/concurrent-worlds.csv) include slow blocks. Skip rows marked `warm=True`. Group by `group, session, block, worlds`. Each block contributes the sum of `end - start` over its copies and the maximum of `offset_ms + elapsed_ms`. Divide total ticks by total block seconds for each condition. This counts the time until both copies finish. For example, the viewers advanced 3,179 ticks in 38.980 seconds alone and 5,610 in 39.242 seconds together.

- **Live viewer.** Two isolated browser contexts kept both pages visible to Chrome. Each session began with an excluded warm-up pair. Each block reloaded the save, ran for two seconds, then sampled the displayed tick counter over approximately 6.5 seconds. The second session reversed the sequence of solo and paired runs. The counter updates on display frames, so tick intervals differ. An earlier unsynchronized pilot is excluded.
- **Engine alone.** Three separate Chrome processes each advanced 215 warm-up ticks. In each of six rounds, one process ran solo and the other two ran together over exactly the same 155 ticks. Solo duty rotated and the order alternated. Each tick included the wait for water to settle. All six uncompressed checkpoint streams across the two sessions at tick 5,975 had the same SHA-256 digest, `24298f5b40a8015a1857a2446783e1fb24d63d2f58fef642daef8534f04747ee`. This checks the saved end state. It does not check every intermediate decision.

## Where does one world spend time?

A separate 450-tick Chrome profile after 100 warm-up ticks covered tick 4,930 to 5,380. The population grew from 174 to 200 animals and from 2,201 to 2,469 physical cells. Of 3,523 active V8 samples, 64.3% included `SoftBody.updateSelf`, 29.9% included `Brain.process`, 12.6% included physical updates and 8.2% included eye updates. These are overlapping call stacks. Gathering brain inputs alone accounted for 10.0% of active samples within the brain processing figure.

The profiled tick averaged 9.52 ms inside `world.step()` plus 0.47 ms waiting for water, with a 27.9 ms 95th percentile overall. A separate run without sampling averaged 6.95 ms plus 0.40 ms, with a 9.3 ms 95th percentile. Water runs on the GPU while the CPU updates bodies. The final wait measures only the remainder, so it cannot establish GPU utilization.

The [creature loop](../sim-server/public/full-sim/js/engine/stepWorld.mjs) advances one body before the next. An earlier movement can affect what a later animal observes or where it has room to grow. Test independent calculations first. Compare sensory inputs, actions and saved states against the existing order over identical ticks, and time the entire world including synchronization and data transfer.

## Reproduce

Use Node 24, Chrome with hardware WebGPU and the development dependencies in `sim-server`. The optional Dawn package is needed only to generate the input save. From the repository root, start a local viewer server in a separate terminal.

```sh
python3 "Start Neurogenesis.command" --no-browser --port 8000
```

Use the printed port if it differs. Run these commands sequentially. The engine and profiler launch their own loopback servers.

```sh
npm install --prefix sim-server --no-save --package-lock=false webgpu@0.6.2
node scripts/audit-grown-motors.mjs artifacts/bench 146 1321 4830
save=artifacts/bench/1321-146-4830.ngz
node scripts/bench-concurrent-viewers.mjs "$save" 4830 8000 6500 4 2,1,1,2,2,1
node scripts/bench-concurrent-worlds.mjs "$save" 6 155
node scripts/bench-concurrent-worlds.mjs "$save" 6 155
node scripts/bench-concurrent-viewers.mjs "$save" 4830 8000 6500 4 1,2,2,1,1,2
node scripts/profile-browser-world.mjs "$save" --out artifacts/bench
node scripts/profile-browser-world.mjs "$save" --out artifacts/bench --no-profile
```

The concurrency scripts print one JSON record per block. Each profiler run saves a summary and per-tick timings in a fresh directory. The sampled run also saves the full CPU profile for Chrome DevTools.
