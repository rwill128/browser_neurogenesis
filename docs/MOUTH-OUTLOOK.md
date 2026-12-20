# Can the brain predict a meal several steps ahead?

[Watch three encounters at mouth 10 of #736](motion-736.html). Drag back one tick before the near miss in C. The reading rises to 99.1% before the mouth moves. During the movement the gap widens. In A, a falling reading precedes a catch because a different grain takes over. The replay tracks particles by identity. The brain only receives the strength at each mouth.

Those are selected examples from rules 135. In a [comparison at the same mouth](MOUTH-MOTION.md), we matched signal strength and reserve room and required one intact grain from the previous tick with no competing signal. Immediate payment was rare in both directions. Within 12 ticks that mouth had taken food from that grain on **25.65% of rises and 1.99% of falls**. This was useful information about later outcomes even when the strongest reading was a poor guide to the next tick.

## See the new forecast

In a new world use **Ecosystem → Find an organism → Learning → 12-step energy forecast**. The finder selects animals whose latest pair of completed estimates differ by at least one energy unit. Follow a match to see both estimates. A newer result can replace the displayed one. The age shows how many steps have passed since the last outcome in the window. The animal is shown at the current tick.

![Organism 731 in the recorded world at tick 3300 with its two estimates and the measured return](images/outlook-731.jpg)

At tick 3,300 of 8× Archipelago 7529 the most recent completed comparison for #731 had settled 18 steps earlier. Its strongest mouth reading had risen from 47.1% to 75.6%. The estimate from strength alone was +67.47. The second estimate, which included change, was +85.77. The measured outcome was +88.85. At tick 4,200 the same animal showed a rise from 26.6% to 70.8%. The second estimate was +80.20 and the outcome was **−3.55**.

The numbers are discounted changes in whole-body energy feedback relative to the usual reserve-limited estimate. They include other meals, attacks, activity and maintenance. The animal cannot identify the source of an outcome from this comparison.

## What changes in rules 136

* The [controller](../sim-server/public/full-sim/js/classes/Brain.js) keeps its individual mouth inputs. For this additional prediction it samples the strongest mouth only while its reading is strictly between zero and full contact. It retrieves the previous reading from that mouth’s own neural column, averaging the previous readings for exact ties. With no previous observation the change is zero. Following growth, new neural columns begin silent. A switch of particles, or growth of a mouth, can look like motion.
* Two [online estimates](../sim-server/public/full-sim/js/classes/mouthOutlook.mjs) start from zero in each brain. One fits strength alone. The second fits strength and its signed change. For signal h and prior p, the inputs are x = h × min(1, available room / 32) and y = x × tanh(8 × (h − p)). Either sign can earn a positive or negative association. The repeated exposure of a single mouth to adjacent particles is indistinguishable from a single particle passing by.
* The forecasts are fixed before any new motor draw. The training target starts **after** the current step. It sums the next 12 settled rewards minus their own usual predictions, discounted by the animal’s inherited credit decay to powers 1 through 12. The existing [immediate estimate](MOUTH-FORECAST.md) handles the original step. A brain replacement loses unfinished predictions. A controller reset discards pending histories. A saved world carries unfinished histories forward.
* After a full window, each model fits the outcome using its current weights. The update is 0.3 × residual × input divided by one plus the sum of squared inputs. We cap residuals, weights and predictions at ±128. These limits, response curve and 12-step window are modeling choices. The fit gets no particle coordinates, target identity, future sensing or instruction to pursue food.
* The inherited forecast weight scales the second estimate. The [recurrent policy](../sim-server/public/full-sim/js/classes/recurrentLearning.mjs) and direct temporal connections subtract it once from the original action’s score. Earlier actions keep their full delayed credit. Held steps can inform prediction but supply no new action score. The comparison estimate never trains the motor policy. Learned movement connections can still pass to descendants. The private fits start afresh.

## Accuracy on different worlds

Three new native WebGPU 8× worlds ran to tick 2,400. We then observed 1,800 more ticks. The [independent audit](../scripts/audit-outlook.mjs) reconstructed the outcome from later rewards and verified both estimates against their issued values. We excluded the opening forecasts already underway and stopped enrollment in time for all 12 subsequent outcomes. Of 9,905 eligible starts, 9,886 completed with uninterrupted feedback. We left the other 19 unscored.

| Window | Complete | Zero correction | Strength alone | Strength and change | After inherited weight |
| --- | ---: | ---: | ---: | ---: | ---: |
| 4621 | 2,511 | 48.04 | 42.46 | 41.88 | 44.88 |
| 7529 | 2,697 | 45.31 | 38.65 | 38.51 | 39.18 |
| 9241 | 4,678 | 35.35 | 31.18 | 30.66 | 32.23 |
| Pooled | 9,886 | 41.68 | 36.41 | 35.99 | 37.71 |
| Fresh motor draw | 8,650 | 42.32 | 36.93 | 36.50 | 38.19 |
| Held | 1,236 | 36.92 | 32.56 | 32.12 | 34.10 |
| Room below 32 | 3,270 | 13.30 | 13.86 | 14.04 | 13.16 |

Values are root mean square error in energy units. Groups overlap. The improvement from adding change is small. Performance on limited room got worse before weighting. The two models also have different numbers of parameters. Overlapping windows can count one payment repeatedly. They do not represent independent trials.

## Does crediting the forecast help?

In a [separate whole-world comparison](../scripts/expectation-cohort.mjs), 113 opening animals had an active learner, 60 prior settlements, at least 10 energy units of room, a particle eye, a mouth and a jet or swimmer. Both copies still made and fitted both forecasts. In the second, only the longer correction to these individuals’ action scores was withheld. The immediate learner, sensory feedback, other animals and offspring continued as usual. In the ordinary runs, 2,624 of 127,059 fresh choices had a nonzero longer correction.

| Seed | Animals | Loose food, ordinary / withheld | Survivors | Living offspring |
| --- | ---: | ---: | ---: | ---: |
| 4621 | 35 | 18,035 / 18,848 | 21 / 20 | 28 / 30 |
| 7529 | 40 | 23,064 / 23,770 | 23 / 25 | 22 / 21 |
| 9241 | 38 | 16,259 / 17,934 | 18 / 21 | 19 / 24 |
| Total | 113 | 57,359 / 60,552 | 62 / 66 | 69 / 75 |

Totals use unrounded values. Of the original 113, 45 ate more loose food with ordinary credit, 40 ate less and 28 tied. The ordinary group spent 4,167 energy on jets, swimmers and muscles versus 3,952. Their losses to fangs were 229 versus 829. There were 70 versus 76 distinct offspring admitted during follow-up, some potentially from earlier investments. The worlds share interactions within each treatment. **There is no demonstrated advantage for pursuit or survival.** Better predictions alone do not establish useful steering.

One timing risk deserves a direct control. A large positive forecast can reduce the current movement’s score before the rewards that would justify it arrive across a training boundary. Later eligibility still receives those rewards, but the weights may already have changed and each update can clip independently. Compare the timing of these updates on the same decisions before changing reward amounts or energy costs.

## Performance and playback

Six alternating pairs of native WebGPU 8× openings used seed 4093, 60 warm-up ticks and 240 measured ticks with a viewer packet every third tick. Both rules performed 1,528,449 cell updates per trial. Median throughput was 41.22 ticks/s at checkpoint 319 and 40.70 at 320. Median packet preparation was 7.52 and 7.51 ms. Each version repeated its own digest. This excludes rendering and does not measure mature, crowded worlds.

A 24× opening with 6,336 animals and 65,035 cells saved at tick 240. The restored and uninterrupted simulations produced identical state digests 60 ticks later, with 3,996 animals, 42,234 cells and 70 matches in the finder. The three recorded 8× worlds agreed with both their independent audits and ordinary cohort continuations at tick 4,200. The recordings contain 31, 7 and 7 samples. The finder and panel also worked in Chrome with CPU fallback and in the offline build.

## Reproduce

Use the [native setup](HEADLESS.md) with ROOT pointing to this repository and an empty working directory.

```sh
for seed in 4621 7529 9241
do
  node "$ROOT/scripts/audit-surfaces.mjs" --native-gpu --rules 136 --scale 8 --seed "$seed" --ticks 2400 --save "$seed.ngz"
  node "$ROOT/scripts/expectation-cohort.mjs" --native-gpu --resume "$seed.ngz" --ticks 1800 --outlook-only > "$seed.cohort.json"
  node "$ROOT/scripts/audit-outlook.mjs" --native-gpu --resume "$seed.ngz" --ticks 1800 > "$seed.outlook.json"
  interval=300
  if [ "$seed" = 4621 ]; then interval=60; fi
  node "$ROOT/scripts/audit-surfaces.mjs" --native-gpu --resume "$seed.ngz" --ticks 1800 --record "$seed.ngv" --record-every "$interval"
done
```

To see the two examples from #731, open the 7529 recording and select samples 4 and 7. Enter **731** in the recording’s organism field.
