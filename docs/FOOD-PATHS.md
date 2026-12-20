# Did swimming keep this animal near food?

[Follow #743 in two copies of Archipelago 9461](paths-743.html). Choose **Food along both paths**. With propulsion, the animal took 182.43 energy from three particles. Blocking its jets and swimmers left it with 31.60 from one. Yet at a radius of 24, its ordinary route passed through **less** food in both worlds.

![Two positions on the same moving food field. The solid teal circle follows the ordinary path and the dashed orange circle follows the blocked animal.](images/paths-743.jpg)

The teal ring marks the ordinary animal’s position at the same tick. The orange diamond tracks the animal whose propulsion is blocked. The picture uses the water in that second world throughout. The teal route is a measurement. It neither moves water nor takes food from this world.

Choose **Ordinary path +138.6 at +154**. At tick 1,623, only the teal circle contains food. Then switch from **24** to **48**. Each radius asks a different question about the same point in time. The wider circle includes particles far beyond reach. The bodies, their meals and the underlying simulation stay unchanged.

## Try it in the Observatory

Select an animal with a mouth and a swimmer or jet in a live local world. Choose **Run an experiment → Two futures → Block propulsion**. Run both, then select **Food along both paths**. The tab appears when both copies reached a feeding pass on at least one common tick. The slider, meal jumps and frame numbers are shared with **Bodies**. Save the replay to use the same controls offline.

The [sampler](../sim-server/public/observatory/localSupply.mjs) sums the remaining energy of indexed loose food whose center falls inside a circle of radius 12, 24 or 48 around the body center. It reads the grid after body integration and before the animal's first mouth can take a bite. Previous consumers can have taken a share. Seeds, living tissue, expired food and scraps still waiting to enter the feeding grid are excluded. The particle dots are bounded to 160 for display. A shared grain is drawn once and contributes once to each circle. The totals include all qualifying particles, even if partly eaten.

An empty circle contributes zero. Missing feeding passes, including time after death or loss of the last mouth, are excluded from both averages and interrupt consecutive runs. Nearby energy is a repeated measurement of stock. A grain sitting still for ten ticks appears in ten measurements. The animal can digest it only once, possibly in several portions.

## Check both routes in both worlds

The [comparison script](../scripts/compare-food-paths.mjs) replays nine births chosen by anatomy and location in [three 8× worlds](PAIRED-TRIALS.md#nine-births-selected-before-their-first-meal). It records the ordinary route, follows both routes through the blocked world, then replays the original to measure both routes in the ordinary water. The original world digest must match the unobserved reference through tick 600 after birth, even if the animal dies sooner. All 18 ordinary runs and all nine blocked runs matched their earlier whole-world digests.

The last two columns show how much more energy was near the ordinary route on average at radius 24. A negative value favors the blocked route. Each subtraction uses the **same water at the same ticks** for both positions. The first two columns count actual intake across each life up to 600 ticks.

| World | Animal | Ate normally | Ate with motors blocked | Route difference in ordinary water | Route difference in blocked water |
| --- | --- | ---: | ---: | ---: | ---: |
| 6113 | #735 | 288.38 | 304.24 | -151.73 | -17.84 |
| 6113 | #737 | 160.60 | 182.17 | -46.42 | -24.06 |
| 6113 | #741 | 33.36 | 43.08 | -0.33 | 0.42 |
| 8053 | #727 | 40.11 | 94.49 | -7.19 | -3.93 |
| 8053 | #731 | 122.76 | 247.51 | -86.75 | -37.17 |
| 8053 | #779 | 42.32 | 9.22 | -5.82 | 2.83 |
| 9461 | #741 | 382.35 | 122.22 | 17.12 | 9.37 |
| 9461 | #743 | 182.43 | 31.60 | -30.10 | -34.42 |
| 9461 | #804 | 507.23 | 338.75 | 22.18 | 37.76 |

For #743 the ordinary route encountered food on 234 of 600 passes in blocked water, including 112 consecutive ticks. The blocked route had food on 317 passes, including 198 consecutive ticks. The ordinary animal moved 169.5 units and the blocked animal moved 14.3. A longer path could encounter fresh grains even when the surrounding circle holds less. This comparison cannot isolate that explanation from wake, body rotation, changes to other animals or luck.

For #741 in world 9461 the ordinary route had more nearby food at 24 units and less at 48 units in both water fields. For #779 in world 8053 even the direction of the difference at 24 depends on the water field. In 6113 the two versions of #741 died at ticks 1,704 and 1,718, leaving 367 paired feeding passes. All others had 600. None had offspring during these windows.

**Four of nine took more food with propulsion.** This tests the physical contribution of propulsion over these intervals. It leaves the controller, motor charges, muscles, currents and collisions active. It cannot establish a learned preference for rich patches. Compare the [visual learning controls](VISUAL-HISTORY-TRIALS.md).

## Reproduce

Use [native WebGPU](HEADLESS.md) and the [admission manifest](PAIRED-TRIALS.md#reproduce-the-cohort). The [recorded output](food-paths.jsonl) includes counts of distinct paying particles, movement costs, survival, offspring, occupied ticks and longest continuous runs at all three radii.

```sh
node scripts/enroll-foragers.mjs admissions > enrollment.jsonl
node scripts/compare-food-paths.mjs admissions enrollment.jsonl > food-paths.jsonl
```

For the example, load `admissions/9461-743.ngz`, find #743 and choose 600 ticks. Three comparisons in Chrome (#743, #741 in 9461, and #779 in 8053) reproduced the native intake and occupied-tick counts. The largest difference in mean supply was below 0.000001. The WebGPU backends can differ in the last digits, and longer chaotic continuations need their own checks.
