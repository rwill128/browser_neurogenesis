# How much could the next action change the reward?

**In 96 of 97 first meals, the animal still ate on the same tick under every tested draw. One catch really did depend on that tick’s choice.** This makes a nearby meal useful evidence for predicting immediate income, but treating it as guaranteed would miss a real physical effect. Earlier actions can also determine which meals come within reach.

## Change one decision

We used the three rules 134, 8× Archipelagos from [the meal study](MEAL-COHORT.md). At tick 3,600, 234 animals met the same opening criteria for mobile mouths, propulsion, chemical receptors and recurrent energy-change learning. The [replay](../scripts/forecast-draws.mjs) took two samples.

- For each animal, take the first decision with any freshly sampled action. All 234 occurred by tick 3,604. None paid loose food in any copy.
- Separately, take each animal’s first tick of loose food income through tick 3,840 in ordinary play. This selects successes and cannot count misses that a different draw might have turned into meals.

We replayed each history with the original exploration key and keys 0, 1 and 2. Only that animal’s newly sampled actions on that one tick used the alternate key. Held commands, previous learning, other animals and water dynamics all continued normally. We checked the same inputs, hidden activations, output distributions and forecasts, verified the draws and read the actual reward at the next settlement. All 331 histories settled in all four copies. All three observed runs matched the untouched tick-4,200 digests.

| Across the four draws | First fresh decision | First paid tick |
| --- | ---: | ---: |
| Histories | 234 | 97 |
| Jet or swimmer effort vector changed by at least 0.05 | 138 | 43 |
| Gross loose income changed by any amount | 0 | 5 |
| Payment changed to a miss | 0 | 1 |
| Median reward range, energy units | 0.0191 | 0.0063 |
| Share of reward variance within the same history | 0.505% | 1.648% |
| Share of applied forecast error within the same history | 1.083% | 0.422% |

Six paid ticks had only held commands. Four of the five income differences were under 0.04 energy. The single catch switch accounts for **99.75%** of the paid sample’s variation within histories.

For each history, the mean squared forecast error equals the variance across its four rewards plus the squared distance from their mean to the forecast. We averaged each term with equal weight per history. The last two rows divide the first term by pooled reward variance and mean squared forecast error respectively. These finite samples do not establish how much the animal could predict. The four-draw mean uses information unavailable when choosing.

For the first fresh decisions the old baseline, learned estimate and inherited blend had mean squared errors of 1.012, 0.360 and 0.563. For the payment-selected sample the same values were 2,693, 2,715 and 2,710. Rules 134 learn the correction from past rewards. The blend adjusts immediate credit while earlier traces retain their original baseline. These measurements cannot establish a benefit to later feeding or survival.

## The exceptional catch

In seed 8219 at tick 3,629, mouth 4 of #728 already overlapped the plankton by 0.02515 world units before movement. The controller sampled jet 5 and repulsor 11. After movement, the signed gaps at the feeding pass were −0.00082, +0.01726, +0.01162 and −0.00355 for the original and three alternate keys in order. Both overlaps paid 66.57. Both missed particles remained in the water 120 ticks later. The forecast was 1.05 in every branch. Rewards were 67.68, 1.12, 1.12 and 67.68. This was a close interception. Varying several outputs together cannot assign it to one actuator.

Competition mattered too. In seed 6727 at tick 3,672, #714 took the same 65.43 loose food in every copy. Its loss to #808 varied from 10.85 to 15.32 and its reward ranged from 51.62 to 56.16. In the opening sample #739 alone accounted for 93% of the variation within histories. It lost 6.81–9.66 to #813 at tick 3,601.

## Reproduce

Use [the same native saves](MEAL-COHORT.md#reproduce) and run from the repository root. The replay checks its own untreated control. Add `--expect HASH` to check an independent terminal digest.

```sh
for seed in 3911 6727 8219; do
  node scripts/forecast-draws.mjs --resume "$seed.ngz" --native-gpu \
    --window 240 --through 4200 --keys 0,1,2 > "$seed.draws.json"
done
node scripts/forecast-draws.mjs --resume 8219.ngz --native-gpu --id 728 --window 29 --follow 120
node scripts/forecast-draws.mjs --resume 6727.ngz --native-gpu --id 714 --window 72 --exchanges
node --test node-harness/tests/forecastDraws.test.mjs
```

To pool worlds, concatenate their `rows` and call the script’s exported `forecastStats` on rows with `fresh` and `paid` separately. The two groups can overlap in other runs. `--follow` identifies the first paid grain in the original run and tracks that same object in each branch. `--exchanges` records fang transfers between the chosen decision and settlement.
