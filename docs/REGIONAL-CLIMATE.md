# Regional climate and the return of Bank 4

Checkpoint 452 introduces rules 176. In one 4× Archipelago the same bank emptied twice. A migrant arrived during the first recovery. A seed crossed from another bank during the second. In both cases, the returning population bred locally. These are two observations on one seed. The timing alone cannot tell us whether a recovery caused a return.

## Finding a return

- **Environment** follows the center of the view. The small map shows the reduction in sunlight in amber and the reduction in incoming plankton in teal. Select a spot to move there. Compare now with 6,000 ticks ahead. White dots are always the current residents. The map refreshes its climate every 60 ticks. The numerical forecast uses the displayed tick.
- **Ecosystem → Compare regions** shows conditions at each regional marker and counts local births over the current period of continuous occupancy. A marker samples one point in a region that can span different conditions.
- **Ecosystem → Recolonization** distinguishes major habitat banks from named regions. The latter divide the entire ocean. Banks are fixed connected components on the undepleted starting map, ranked by area. A bank needs nutrients ≥0.58, light × nutrients ≥0.13614 and area ≥40,000. Smaller islands and the intervening water can support life too. A single return can appear in both surveys.
- **Visit site** centers the original arrival location at the displayed tick. The supply table measures that point throughout. Last low is the most recent local minimum during the vacancy, if any. Percentages are fractions of the corresponding slider setting. They exclude rock shadows, shading from nearby organisms and any change to the slider itself.
- **Watch return** appears in a recording with samples during the vacancy and between arrival and confirmation. It jumps to a recorded sample shortly before the arrival, centers the camera and starts playback. Recorded ticks can be far apart. A live checkpoint cannot reconstruct earlier frames.

To try this on an existing world, use **Worlds → Try regional climate on a saved world**. Opening normally preserves the saved rules. An optional rules 174 copy starts at the saved tick, with the existing 3,000-tick transition to sharing sunlight. A rules 175 copy finishes its current synchronized decline and recovery before the fronts begin. Converting a world starts the settlement surveys at the saved tick. Earlier vacancies cannot be inferred.

## What changes physically

The same finite local solar budget still applies to leaves. A smooth, periodic field of delays, from zero to 18,000 ticks, shifts the existing [resource schedule](RESOURCE-EPOCHS.md) across the water. Every location initially waits at full supply, then goes through the same seeded lows. Light and incoming food alternate locally. Each falls over 7,000 ticks and recovers over 5,000. One shore can be losing sunlight while another is short of new plankton. Local delays are fixed, so the relative order of fronts repeats. Long-term geological drift proceeds independently.

Leaves, eyes, reproductive sensing and sprouting receive the local sunlight. Each proposed plankton arrival samples conditions at its own coordinates. Existing food, carcasses and dormant seeds retain their previous rules. No population threshold, extra mortality, scripted movement or restocking is involved.

The delay field is computed once per world. Each point samples four neighboring delays across the wrapped seam, rounded to the nearest tick. The rolling history stores two resource multipliers per tick for 32,768 ticks. A step adds one pair regardless of map area. Reverse playback and restores rebuild only the needed interval. The survey shares the final position walk and stores one record per place, total confirmations and the eight most recent confirmations per survey.

A return requires a previously occupied area to have **no living center for 1,200 consecutive ticks**, followed by **at least 600 ticks of uninterrupted occupation and a local birth**. Dormant seeds do not count as residents. A direct parent must be present before and after the birth. A two-parent birth must have local fertilization, launch and germination during the new occupation. The earliest entrant is recorded separately, breaking ties by ID. That individual can leave or die before somebody else reproduces.

## Two returns on seed 1321

Both were observed on Bank 4 in a 4× Archipelago using Adaptive rhythms. The bank survey started from earlier checkpoints at 6,000 and 24,000. The second checkpoint was taken during the first occupation. Its bank survey could observe the second vacancy without knowing the first.

| Event | First return | Second return |
| --- | --- | --- |
| Last occupant gone | 8,240 | 25,040 |
| Empty ticks | 3,906 | 2,342 |
| First arrival | #859 crossed into the bank at 12,146 | #2973 sprouted at 27,382 from a Bank 2 seed |
| Conditions at that site | Sun fell from 44% to 25% at 10,564 and recovered to 43% by arrival | Incoming plankton recovered from 38% to 93% by arrival |
| First local birth | 14,004 at 83% sunlight | #3213 born to #3081 at 28,461 |
| Later observation | Seven residents at 18,000 | Eight residents at 30,000 |

The first migrant had itself sprouted just outside the bank at 11,850. During that occupation, #1296 sprouted on the bank at 15,561 after a separate crossing from Bank 2 and had #1439 at 16,777. During the second occupation the first arrival, #2973, had its own child #3334 at 29,073. The distinction between first arrival and first successful parent matters.

## Persistence in a larger ocean

![Four banks under regional and synchronized climate](regional-climate.svg)

[Every 500-tick census and local direct birth count](regional-climate.csv) comes from Archipelago seed 3396761542 at 8×, with 704 initial organisms. Both runs used Chrome hardware WebGPU, three helpers and Adaptive rhythms. Both had finite local sunlight. The synchronized control ran to 26,000. The regional run continued through 72,000, resuming a checkpoint at 36,000. Neither recorded any physics removals.

From tick 2,000 through 26,000, three banks under synchronized climate and four under regional climate had residents at every census and direct births in every fixed 2,000-tick interval. At 26,000 the two worlds had 376 and 208 living organisms respectively. The extra bank, Bank 2, first recorded zero residents at 10,000 under synchronized climate and at 44,500 under regional climate. The initial wait means the two worlds received different cumulative supply over this window. One matched pair cannot establish a general survival advantage.

| Bank | Minimum sampled residents from 2,000 through 72,000 | Local direct births in that span | Living at 72,000 | Mainly light at 72,000 |
| --- | ---: | ---: | ---: | ---: |
| 1 | 24 | 1,220 | 73 | 68 |
| 4 | 6 | 935 | 15 | 15 |
| 10 | 10 | 457 | 15 | 14 |

All three recorded direct births in each of 35 consecutive 2,000-tick blocks. At the last sample their inherited form IDs did not overlap. Forms are trait groups that can include candidates. This does not demonstrate reproductive isolation. The extra Bank 2 had a different diet at 36,000, when eating supplied the most lifetime energy for 35 of 52 residents. On Bank 4, light led for 81 of 82. By 72,000, light led for 97 of 103 residents across the three persistent banks. Of 27 recorded cross-bank sprouts, four had offspring on the receiving bank by that point. No cross-bank pollination was recorded among 846 pollinations with both endpoints on known banks.

A 4× version of the same seed reached 90,000 ticks with 114 of 127 organisms on a single bank. The separate 4× seed 1321 reached 788 living organisms by tick 35,000 and ended at 449 at tick 48,000. Four were on Bank 4. Across that world 77 cross-bank sprouts produced 17 arrivals that later reproduced on their receiving bank. The local budget still permits dense blooms. Compare the duration of distinct diets, founder-independent forms, repeated successful crossings and body sizes across additional seeds before changing the budget.

The [Bank 2 follow-up](BANK-2.md) traces individual departures and meals through the collapse, tests the same population under changed currents and resource supply, and measures how much the surviving banks still depended on eating.

## Reproducing the measurements

Run from the project root with Chrome, hardware WebGPU and playwright-core available to the simulator.

```sh
node scripts/survey-climate.mjs --synchronized --ticks 26000 > synchronized.csv
node scripts/survey-climate.mjs --ticks 72000 > regional.csv
node scripts/survey-climate.mjs --seed 1321 --scale 4 --ticks 30000 > bank4.csv
```

Each row contains the census at that tick. The last columns count direct births during the preceding 500 ticks when the surviving parent and child were on the same bank at the end of the admission tick. These counts exclude sprouts and do not require the prior-tick check in the viewer. The outside column pools smaller islands and open water. The first block is (2,000, 4,000]. A 500-tick sampling interval can miss brief vacancies. The in-app observer checks every tick. Numerical differences between GPU implementations can change later descendants.

The regression suite passed 3,683 tests with 37 skips. The separate hardware pass had 44 passes and eight skips. Chrome checks covered regional copies, local and future forecasts, map navigation, bank and region switching, replay seeks and Watch return. The survey script reproduced the first 500 ticks of both archived censuses.
