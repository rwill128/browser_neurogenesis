# A mouth that lets more energy out than in

![The same organism has two mouths that restrict opposite directions of energy transfer. Its third mouth slows its cleaning as reserves fall.](images/grip-responses.jpg)

In **Organism → Living grips → Cell responses**, compare the three mouths of #1403 at tick 4,003 in 12× Archipelago 1337. The second cell restricts outward flow by 40%. Cell ten restricts incoming energy by 29%. The third cell slows its cleaning by up to 79% as its own reserves fall. The jet on the same animal cuts back on cleaning when full. A surface can have neither response, either one or both.

## Two independent traits

A cleaning patch spends energy from its cell to reduce the dye, venom, toxin and mucus on the particular cell it grips. It can [restore feeding](SURPLUS.md) or [strengthen an attacker](WASHED-THORN.md). The cleaner can be hurt. There is no automatic repayment. Energy crossing a grip requires permeable surfaces at both ends.

In new worlds from rules 162, each cell inherits two numbers between −1 and 1. Both can mutate at birth. A zero keeps the original behavior. A new site without a recipe gets an independent 50% chance of zero for each trait. Otherwise its initial value is uniform on that interval. Corresponding patterned sites share the initial draw. The two mutations use a separate random stream from previous traits. Transferring an organ through pollen copies both values. A cell can carry a silent response if its pore is sealed or it lacks a cleaning patch.

- **Cleaning** uses the cell's fill fraction, limited to the interval from empty to full. A positive value cuts the maximum rate by that fraction of the missing supply. For example, +0.8 at one-quarter full leaves 40% of the ordinary rate. A negative value instead slows secretion as the cell fills. Both cells sample before either one pays. Activity, surface recognition, material and local energy still limit the actual work. The unit price stays fixed.
- **Energy** still diffuses from the fuller cell toward the emptier cell, relative to capacity. Both payments settle first. A positive value restricts inflow and a negative value restricts outflow. If one end blocks 60% of outgoing flow and the other blocks half of incoming flow, 20% of the original conductance remains. The donor's reserves and the recipient's storage space can reduce the actual transfer further.

These reactions need no brain, species label, memory of a bite or knowledge of kinship. Existing saves continue to use their original rules.

## Two ordinary 12× worlds

We observed every settled grip between ticks 3,001 and 6,000. Both observers reproduced the independent uncompressed saves exactly. A grip here means one pair of actual cells over consecutive ticks. Multiple simultaneous grips can join the same animals. Contacts already underway at 3,000 contribute only what we observed.

| Measurement | Archipelago 1336 | Archipelago 1337 |
| --- | ---: | ---: |
| Grips | 1,337 | 1,107 |
| Cell pairs summed over ticks | 259,615 | 260,045 |
| Cells transferring energy | 466 | 354 |
| Cells both sending and receiving | 174 | 119 |
| Grips with actual transfers in both directions | 87 | 58 |
| Energy moved in either direction | 4,085.26 | 6,037.50 |
| Energy at the same balances with both pore restrictions removed | 7,315.53 | 10,142.92 |
| Grips with opposite net direction under that calculation | 15 | 8 |
| Energy spent washing | 73.81 | 22.22 |
| Cost at the same openings without the cleaning response | 75.30 | 22.75 |

The comparison recalculates one contact at a time from its actual starting balances. The next tick still uses the ordinary result. Summing these estimates can count the same unspent reserves many times. A sustained change requires a separate replay.

## What happened when we let more energy in?

At tick 3,213 a fang on #1756 gripped mouth 8 of #583. Neither cell had a cleaning patch. The mouth restricted inflow by 95.62%. We selected this conspicuous instance of a reversed net transfer after looking at the results. We replayed only this pair of cells with the restriction removed, then with its direction reversed. Other interactions, stored genes and inheritance remained intact. Opening reserves and positions matched. Neither animal wounded the other.

| Outcome | Original | Unrestricted mouth | Restrict outflow instead |
| --- | ---: | ---: | ---: |
| Ticks of mouth–fang contact | 787 | 495 | 495 |
| Net energy into #583 through tick 3,707 | −2.18 | 42.87 | 51.37 |
| Energy stored in #583 at 3,707 | 549.0 | 593.3 | 601.8 |
| Food intake of #583 through 5,684, lifetime | 1,026.2 | 963.4 | 951.5 |
| Death tick of #583 | 6,345 | 5,685 | 5,800 |
| New offspring of #583 admitted through 6,000 | 0 | 0 | 0 |
| New offspring of #1756 admitted through 6,000 | 2 | 3 | 3 |

Energy first differed at 3,213. Horizontal position of #583 first differed at 3,514 and its food total at 3,590. In the ordinary run, the mouth later received 5.10 in total and sent 7.23 over this link. Other grips kept the two animals attached after this one ended at 3,999. The two controls each yielded one direct offspring, one via pollen and one via seed for #1756. The ordinary two were direct births. All relevant releases occurred after the intervention began.

The original #583 lived longer and still had zero recorded children on its last living tick. A longer life alone establishes no advantage to its descendants. The controls changed the path through a moving food field and subsequent encounters. Neither the proximate cause of death nor the evolutionary value of refusing energy follows from this example. Follow the next generation and test a sample chosen before knowing the outcome.

## Reproduce

Use fresh directories and Chrome with hardware WebGPU. The second study uses the same commands with 1336 substituted for 1337. The two indices in the pore replay identify one episode and cell in the 1337 observation file.

```sh
node scripts/clasp-evolution.mjs world 12 1337 18000 3000 --rules=162
node scripts/membrane-study.mjs world/tick-3000.ngz 3000 early world/tick-6000.ngz
node scripts/replay-pore.mjs world/tick-3000.ngz early/raw.json 93 149 treatments
node scripts/clasp-evolution.mjs tail 12 1337 7200 3000 world/tick-6000.ngz 583 1756 normal --rules=162 > tail.jsonl
node scripts/profile-browser-world.mjs world/tick-18000.ngz --warmup 70 --ticks 375 --out profile
```

The profile started measurement with 2,233 bodies and 22,434 cells. With other experiments running, Chrome recorded 9.23 ticks/s and 115 ms at the 95th percentile. Updating the spatial grid was the most sampled individual function at 4.38% of active samples. These timings measure a loaded machine with profiling and no rendering. Use a quiet machine for comparisons.

In a separate check of 1336, we set both new values to zero after initialization and mutation. Through tick 850 all pre-existing organism draws, the sampled ambient food stream and per-tick body and grip checks matched R161. The archives at 4, 600 and 850 matched after removing only the new fields and version. For legacy, neutral and active runs a fresh hardware WebGPU restore at 600 without extra workers reproduced all 250 remaining per-tick checks and the exact corresponding three-worker save at 850. In the active run #768 already reduced a wash on #427 at tick 47.
