# When does the meal enter the update?

**In one quarter of the decisions followed by loose food, the first training update came before the first bite.** This matters because rules 136 subtract the animal’s forecast of the next 12 steps in that first update. The batch can include at most nine of those steps. The remaining rewards can still affect the action through its [eligibility trace](../sim-server/public/full-sim/js/classes/eligibility.mjs).

In seed 4621, #709 sampled two swimmers, a jet and a repulsor at tick 2,919. Mouth 3 sensed a grain. At tick 2,921 the trainer had just one later result. Including that result and the immediate forecast gave this choice a scalar of +0.060. Subtracting the longer forecast changed it to −0.728. Later **in that same tick**, mouth 3 took 57.09 energy from that grain. Its reward settled at tick 2,922.

[Watch two more encounters, frame by frame](timing-731.html). In 9241, #844 made a new swimmer stroke at tick 3,883. The initial score at 3,886 changed from +0.69 to −7.31 with the forecast. The same grain paid 72.78 a tick later. The next update added +72.13 to the raw credit for that command. #844 came from the broader survey. In 7529, [#731](timing-731.html#731) initially rested, then started a stroke before the meal. Neither example isolates which action caused the catch. The identity of the grain is available only to the observer.

The two clips show 86 measured poses across the choice and feeding phases. The observer checked each depicted mouth reading against particle geometry. During the broader search, seven other readings appeared to miss nearby food. All seven involved six new grains created [after the spatial index was filled](../sim-server/public/full-sim/js/engine/stepWorld.mjs). Each grain first became available to the sensor and the feeding pass on the next tick. Checking only indexed particles reproduced the neural values on both ticks in all seven cases. Both end digests still matched.

## The fixed opening cohort

The [audit](../scripts/audit-credit-timing.mjs) followed the same 113 opening animals as the [original comparison](MOUTH-OUTLOOK.md#does-crediting-the-forecast-help) in three 8× Archipelagos. We counted one decision per tick with at least one fresh motor draw and a nonzero weighted outlook. We required an uninterrupted brain, input and output layout, and all 12 later settlements. This excludes choices already pending at the opening, near the end or interrupted by remapping, death or a reset. Of the 113, 85 supplied at least one qualifying decision.

| Seed | Opening animals | Decisions | Loose food by +12 | First receipt after first update |
| --- | ---: | ---: | ---: | ---: |
| 4621 | 35 | 622 | 446 | 92 |
| 7529 | 40 | 1,064 | 771 | 194 |
| 9241 | 38 | 859 | 471 | 137 |
| Total | 113 | 2,545 | 1,688 | 423 |

We counted the first positive loose food transfer anywhere on the body from issue through 12 ticks later, including partial bites. Of the 423 late receipts, 150 came during the update tick itself. In 274 the first receipt came from the grain that produced the strongest opening mouth signal, including 67 where a **different mouth** ate it. The observer alone tracked identities. Several decisions can precede the same bite.

The timing pattern also appeared when a jet or swimmer sampled positive effort. Of 1,267 such decisions, 860 preceded food and 212 of those paid after the update. Positive effort does not establish that propulsion caused a catch.

## What the score measures

The observer reads the actual [recurrent training batch](../sim-server/public/full-sim/js/classes/recurrentLearning.mjs). The scalar multiplying the action score includes twice the immediate reward error, plus the discounted later reward errors available in that batch, minus the inherited share of the longer forecast. Later errors use the ordinary reserve-limited baseline. Each complete 12-step sum matched the controller’s stored return exactly. In 1,145 of 2,545 decisions, more than half the sum of absolute discounted later errors arrived after the update. Considering only positive terms, this held for 570 of 1,660 decisions with any positive term.

| Root mean square error in energy units | Predict zero | Full forecast | Weighted forecast |
| --- | ---: | ---: | ---: |
| Available delayed return at first training | 34.50 | 29.74 | 30.06 |
| Complete delayed return | 45.85 | 38.36 | 40.10 |
| Available return for the 226 final rows of a batch | 0 | 25.67 | 15.08 |
| Complete return for those final rows | 45.96 | 36.91 | 39.58 |

With the immediate term included, subtracting the outlook reduced the scalar’s root mean square from 41.96 to 38.54 overall. **For the final rows it increased from 15.43 to 24.47.** Of the 423 decisions with late food, 415 had negative initial scalars. Holding the recorded history fixed and omitting only this subtraction would still leave 400 negative. The subtraction turned 17 negative and three positive.

These are arithmetic comparisons before normalization and clipping. Combining all 12 later terms at once would turn 290 of those 415 negative scalars positive. Actual learning carries credit into separately normalized updates alongside other choices. This study cannot establish a change in pursuit or survival. We tested that timing in a separate replay.

## Carrying the forecast into the next update

The [three-way comparison](../scripts/expectation-cohort.mjs) restores the same full world independently for each treatment. Only the 113 enrolled animals receive a different training calculation. The ordinary and withheld arms reproduced all six earlier end digests and all individual records. No food, cost, sensation, energy balance or forecast target changed by design. Altered actions can still change every later event.

In the third arm the final row’s weighted forecast estimates returns beyond the batch. The learner adds that estimate to the current update, discounted once per step back to each earlier action. The last action’s forecast subtraction therefore cancels at this update. Older actions can receive some credit early. The next update subtracts the advance from those actions’ eligibility traces as the observed rewards arrive. The first new action owes nothing. This applies to the central recurrent network and the direct temporal connections. The policy does not receive future observations.

In symbols, with discount g, advance B and n rows, row t (starting at zero) receives an extra B × g^(n−1−t). Credit for the incoming trace changes by B × g^(n−1) − previous B / g. The division accounts for the first decay already in the trace. [Tests](../node-harness/tests/carryWindow.test.mjs) check cancellation in raw units, including negative estimates, held steps, save and resume. Normalization, clipping, resets, lost tissue and changes to subsequent choices can prevent cancellation of the actual weight changes. An animal can also die before the next update.

| 8× seed | Advances | Loose food, ordinary / withheld / carried | Survivors | Living offspring |
| --- | ---: | ---: | ---: | ---: |
| 4621 | 74 | 18,035 / 18,848 / 19,214 | 21 / 20 / 21 | 28 / 30 / 27 |
| 7529 | 123 | 23,064 / 23,770 / 20,306 | 23 / 25 / 20 | 22 / 21 / 22 |
| 9241 | 109 | 16,259 / 17,934 / 18,696 | 18 / 21 / 22 | 19 / 24 / 22 |
| Total | 306 | 57,359 / 60,552 / 58,216 | 62 / 66 / 63 | 69 / 75 / 71 |

Totals use unrounded intake. These are distinct children admitted during follow-up and still alive at the end. The three treatments admitted 70, 76 and 73 children in all. There were 69 animals with at least one nonzero advance. Compared with ordinary learning, 42 took more loose food, 40 took less and 31 tied. Against withholding, the counts were 38, 47 and 28. **The effect reversed between worlds.** Eighteen animals with no advance themselves changed intake compared with ordinary learning. For example, #727 in 7529 dropped from 1,431 to 367 and died at tick 4,148. Other animals and their interactions matter. This experiment does not demonstrate learned pursuit. The third treatment remains a research option. Ordinary worlds keep rules 136.

## Reproduce

Start with the [three native saves and independent audits](MOUTH-OUTLOOK.md#reproduce). All three end digests matched at tick 4,200.

```sh
for seed in 4621 7529 9241
do
  end=$(node -p "require('./$seed.outlook.json').end")
  node "$ROOT/scripts/audit-credit-timing.mjs" --native-gpu --resume "$seed.ngz" \
    --ticks 1800 --expect "$end" --details > "$seed.timing.json"
  baseline=$(node -p "require('./$seed.cohort.json').arms.bypass.end")
  node "$ROOT/scripts/expectation-cohort.mjs" --carry --native-gpu --resume "$seed.ngz" \
    --ticks 1800 --expect "$end" --expect-bypass "$baseline" > "$seed.carry.json"
done
node --test "$ROOT/node-harness/tests/auditCreditTiming.test.mjs"
```

Pool the three `rows` arrays and call the exported `timingReport` on rows where `enrolled` is true. Use `first > age` for late receipts. Here `first` is a tick offset or null and `age` counts later settlements in the first batch. For positive effort require a `ports` entry ending in `/SWIMMER/0` or `/JET/0` with positive corresponding `draws` value. The broader `all` result includes later births and other residents. It contained 6,760 complete decisions across 236 animals, with 1,140 late receipts among 4,380 decisions followed by food.
