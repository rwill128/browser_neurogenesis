# A swimmer that goes quiet on contact

In **Find an organism → Movement and contact → Opposite touch responses**, look for an animal with two swimmers or two jets that react in opposite directions. Open **Water impulses** and select one of those cells. Its signed touch response tells you what contact adds to the drive. When the motor actually samples contact, you can compare the command it issued with two calculations using the same other inputs.

![Swimmer 1 on #4418. At tick 15,281 it stopped. The shared response would have produced a 77% command.](images/swimmer-touch.jpg)

In Archipelago 1339, #4418 was born at tick 15,037. Its first swimmer inherited a change at locus/688/0. The shared response was +0.487. Swimmer 6 had +0.664 and swimmer 1 had −0.678. At 15,281 the other inputs added up to +0.522. Adding the local response cut the command to zero. With the shared response it would have been 76.5%. Leaving that term out would give 47.9%. The cells were touching even though the impact load was zero.

Only the issued command drove the recorded world. A command may still be weakened by local depletion. The arrow follows the actual push on water. All nine fresh readings during the 140-frame film matched the command and water transfer in an independent replay.

The inspector dates the latest contact sample. It follows the physical cell across renumbering, and a replacement starts without that history. A viewing recording keeps the sample. A full simulation save keeps the inherited traits and physical state and starts observing again on resume.

## What can evolve

Rules 168 apply to new worlds. In adaptive and genetic rhythms a site can strengthen, weaken or reverse the inherited response. Each starts with zero bias. At reproduction each site has a chance equal to one third of the mutation rate to add a uniform change within ±0.24, or within ±1 in one tenth of those cases. Bias is clipped to ±1. The expressed response is the shared term plus twice the bias, also clipped to ±1. Saturation and the size of random changes affect how often splits occur.

Sites can carry a silent change through a tissue change, seed, pollen tract or the loss of a cell. Growth copies the anchor's bias and mirrored construction copies the first side. A sampled reef contact, feeding contact, collision load or recent shell hit counts as touch. A living grip by itself is insufficient. Swimmers, jets, retractable fangs, emitters, force organs and latches can use their own site's term. A muscle samples the touched end or averages the two touched ends. The existing learned correction still receives a common contact input. The neural-only controller, passive feeding, actuation cadence and mechanical integration are unchanged.

## Two independent 12× worlds

The survey follows original motors that still have their original roles. It checks actual parental sites, including the donor on a pollen tract. The finder also includes live outgrowths. Each row counts bodies once regardless of how many qualifying pairs they have.

| Observation | 1338 | 1339 |
| --- | ---: | ---: |
| Alive at 18,000 | 2,302 | 960 |
| Opposite signs among bodies with two surviving original motors of one kind | 20 / 676 | 38 / 518 |
| Including outgrowths | 27 / 749 | 42 / 559 |
| Opposite signs at first living sample among eligible offspring | 33 / 1,772 | 74 / 1,527 |
| Same pair seen unchanged on the supplying parent | 12 / 33 | 33 / 74 |
| Both magnitudes above 0.1 | 9 / 33 | 32 / 74 |
| Reproduced during full 3,000-tick follow-up, opposite signs | 4 / 19 | 24 / 45 |
| Reproduced during full follow-up, other eligible bodies | 656 / 1,276 | 537 / 1,097 |

In 1339, #4418, #4595 and #5270 all carried the strong split at 18,000. Another change persisted through #2440 → #3369 → #3792 → #4352 → #5186. The opposing term dwindled to −0.0053 in #4352. Sign alone can exaggerate the effect.

Follow-up starts at first sight. It counts contributions initiated after that sighting with a child admitted within the window. Observations every 3,000 ticks missed 1,767 and 1,058 admissions entirely, including 164 and 197 that reproduced. Relatives share ancestry and circumstances. Ages, opportunities to move, habitats and body types differ. There is no consistent reproductive advantage in these observations.

## Did a motor use it?

For each fresh swimmer or jet decision during contact in 1339, substitute only the shared term. Each entry counts decisions, including repeated touches by the same motor. The final column counts changed decisions where the actual motor transferred a nonzero impulse to water.

| Ticks | Contacts sampled | Command changed | Started | Suppressed | Pushed water |
| --- | ---: | ---: | ---: | ---: | ---: |
| 9,001–12,000 | 151,961 | 5,069 | 19 | 256 | 4,654 |
| 12,001–15,000 | 175,834 | 7,979 | 252 | 600 | 7,124 |
| 15,001–18,000 | 258,898 | 18,116 | 592 | 1,839 | 15,061 |

Each complete replay matched the next archived world byte for byte. These counts cannot tell us how far an animal would have moved under a different command.

## Could one skipped stroke change who it met?

I ran the complete world three times. All three runs produced identical save bytes at 15,280. Immediately before billing, I changed only the effort and matching actuator magnitude of swimmer 1 for the decision at 15,281. The control left its angle, controller memory, grip, genes, springs and future decisions alone. The swimmer held its command for three ticks. The next sample was zero.

| Response used for one decision | Effort | Center separation from original after one tick | At 15,383 | Energy at 15,383 |
| --- | ---: | ---: | ---: | ---: |
| Inherited | 0% | 0 | 0 | 514.04 |
| Shared | 76.5% | 0.0349 | 8.46 | 510.75 |
| Local term omitted | 47.9% | 0.0210 | 4.76 | 514.25 |

With the shared response, this swimmer gripped #4415 from 15,295 through 15,299. That encounter never happened in the original. The two centers ended up about 2.4 swimmer diameters apart. Later differences include the consequences of new contacts, water flow and subsequent choices. All three animals were alive at the end of this short replay.

## Compatibility and cost

The full suite passed 3,669 tests with 32 skipped. Hardware tests passed 46 with five skipped. Replay seeks back to 15,281 recovered the same dated reading. Two older worlds produced identical save bytes with checkpoints 406 and 407 in both execution orders. Each used WebGPU and three workers with 45 warm-up and 135 measured ticks per run. Mean milliseconds per tick across the two orders went from 34.51 to 34.46 in 12× and 90.45 to 92.06 in 16×. Other studies ran concurrently. These short comparisons test compatibility and bound overhead on old rules. New populations can evolve different workloads.

## Reproduce

Use a fresh directory with WebGPU and three workers available. The observer runs the entire world. Compare its digest with the SHA-256 of the decompressed next save. For the film, cell numbers start at one at the first frame after warm-up.

```sh
for seed in 1338 1339
do
  node scripts/clasp-evolution.mjs life-$seed 12 $seed 18000 3000 --rules=168 --history > life-$seed.log
  node scripts/touch-survey.mjs life-$seed.log life-$seed/tick-*.ngz > survey-$seed.json
done
for tick in 9000 12000 15000
do
  node scripts/touch-strokes.mjs life-1339/tick-$tick.ngz 3000 strokes-$tick.json 4418
  gzip -dc life-1339/tick-$((tick+3000)).ngz | shasum -a 256
done
node scripts/record-basin.mjs --resume life-1339/tick-15000.ngz --camera follow --follow 4418 \
  --span 49 --start 244 --fps 20 --seconds 7 --ticks-per-frame 1 --width 1200 --height 880 \
  --out touch.mp4 --metadata touch.json --touch 1
node scripts/replay-swimmer-touch.mjs life-1339/tick-15000.ngz touch.json turns
```
