# Did a descendant use the same membrane response?

![The same inherited patch on two repulsors, each washing a different partner](images/shared-wash.jpg)

At tick 9,000 in 12× Archipelago 1337, select #2972 and open **Organism → Living grips**. Both white rings mark the position supplied by its seed parent #2278. The two repulsors slow cleaning by up to 41% as their own local reserves empty. Choose **Inspect seed parent** to see the other contact.

The consequences depend on what they touch. Replaying from tick 6,000 through 9,000 showed one wash on #2421’s chloroplast at tick 8,854. It cost #2278 just 0.022 energy and cleared the last trace of dye. Its offspring #2972 spent 11.92 over 871 washes on #2846’s fang from tick 8,052 through 9,000. Neither grip passed energy through pores. The ledger in the picture covers the attachments still present at that tick.

The two portraits use one scale. They require a living parent, a verified contribution to the child's plan and a unique matching cell on both bodies. Cell numbers can change, and the descendant can grow a different kind of tissue at that position. One comparison appears at a time, preferring a site that washed, then one that exchanged energy, with priority within each group for work in both generations. Older recordings without the extra site records still open.

## What did the cleaning change?

![The same red fang at tick 8,441. The washed fang is at 81% activity. With the same energy payments but the dye left on, the fang is at 27%.](images/cleaned-fang.jpg)

In **Natural** or **Dye**, zoom in until the cell interiors are clear. A colored stain rises with the fraction of activity lost to dye. Cyan marks fangs and thorns, amber marks mouths, red marks chloroplasts and violet marks swimmers and jets. The level falls as the coating clears. The cleaner can help remove bound dye on its partner while both are still in a plume. It does nothing to the plume itself. A cell can also be short of energy, fouled or damaged, so an empty stain does not guarantee full function.

At tick 8,051 the fang was at 26% activity. We replayed every tick twice using the same physical repulsor, the same fang and the same debit schedule. In both runs the two cells stayed attached and the cleaner could pay every bill. On the right, each debit left the bound material in place. The picture includes labels and measurements added for comparison. The stain itself is visible in the simulator.

| Through tick 8,495 | Original | Same price, dye left on |
| --- | ---: | ---: |
| Paid washes | 444 | 444 |
| Energy spent | 6.689 | 6.689 |
| Final bound dye | 0 | 0.524 |
| Final fang activity | 100% | 34.5% |
| Ticks pressing on the cleaner's armor | 70 | 80 |
| Energy taken by this fang from the cleaner | 0 | 0 |
| Energy exchanged through pores | 0 | 0 |

The tooth had more power available. It still had to extend, make contact and penetrate the surface to feed. A push counts only when the solver measured load from this tooth on this cleaner cell. The 445 camera frames per run include the opening pose. Both filmed replays matched the independent observations, including the full contact and payment records.

For the parent, we followed the washed chloroplast for 500 ticks from tick 8,853. It collected 148.20 energy from light compared with 147.73 when washes were ineffective. Its owner had only 0.008 room at the start and lost the entire difference to storage limits. Ineffective cleaning left enough dye for 179 attempts, costing 2.72 instead of 0.022. Both partners still had identical reserves and the same children across these two runs at tick 12,000. Turning off both directions of washing changed the children. That broader test also changed what the other animal spent.

### Did the two animals leave descendants?

After the 444 matched payments we let both worlds run freely to tick 12,000. Each row follows the same pair from tick 8,051. Births count new conceptions that resulted in living offspring entering the world, including pollen contributions.

| What changed | Cleaner died at | Fang owner died at | Cleaner’s offspring | Fang owner’s offspring |
| --- | ---: | ---: | ---: | ---: |
| Original | 10,314 | 11,062 | 1 | 2 |
| Same payments, leave coating for 444 ticks | 10,270 | 10,939 | 0 | 1 |
| Leave coating for every attempt in this direction, recalculate cost | 10,250 | 10,923 | 0 | 1 |
| Disable washing in both directions for this pair | 10,300 | 10,938 | 0 | 1 |

None of these young reproduced. In the original, pollen from #2467 fertilized the cleaner’s seed and it sprouted at tick 9,020. In each intervention #3150 supplied pollen and the seed never sprouted. This is one related pair in one world. Once their movements diverge, contact with other organisms, pollen and food can change too. The replay isolates a direct effect on fang function much more clearly than it explains why the animals lived longer.

### Replaying the two encounters

Start with the normal 12× seed 1337 R162 archive from [the response study](GRIP-RESPONSES.md). Each output directory must be new. The first two commands recover the same instant from the earlier save. The short control requires 444 consecutive affordable strokes on the same two physical cells. The longer controls can change contact, payment and future partners.

```sh
node scripts/wash-at.mjs tick-6000.ngz 2052 2972 10 2846 4 child
node scripts/wash-at.mjs tick-6000.ngz 2854 2278 10 2421 9 parent
node scripts/grip-debits.mjs child 3949 444 same-price --follow-both
node scripts/grip-function.mjs child 3949 1150 child-follow normal inert-all unclean
node scripts/grip-function.mjs parent 3147 500 parent-follow normal inert-all unclean
```

The film uses one additional display byte per cell, about 1.31% more geometry at the median sampled frame. Nonzero traces, 10% inhibition and complete inhibition remain distinct after rounding. The exact measurement table for a selected animal still uses the original values. A viewer can open earlier recordings without the new layer. Only clients requesting it receive the extra bytes from a local runner.

## How often did this happen?

Two independent R162 worlds ran through tick 18,000. The six saves per world were 3,000 ticks apart. Rows about work count distinct positions on offspring where the relevant response was nonzero and inherited unchanged.

| Observation | 1336 | 1337 |
| --- | ---: | ---: |
| Births | 9,104 | 7,915 |
| Offspring seen in a save | 6,966 | 5,976 |
| Positions traced to a parent | 68,632 | 54,200 |
| Both response values unchanged | 65,037 | 51,351 |
| Offspring site passed energy | 1,021 | 361 |
| Both generations passed energy with different third parties | 301 | 54 |
| Of those, parent seen doing so before transmission | 101 | 14 |
| Offspring site paid to wash | 133 | 48 |
| Both generations washed different third parties | 11 | 6 |
| Of those, parent seen doing so before transmission | 5 | 0 |

An unchanged wash response crossed **11 parent-to-child steps** in each world before the last observed use on that path. We do not know if the cells in every intervening generation washed anything. A surface can be passed down without meeting a compatible partner. The observations in this table share relatives and local environments.

Reconstructing the mutation draws reproduced 253,518 individual values exactly across immediate births, pollen contributions and dormant seeds. The comparison omits direct births with unknown preceding sibling draws. See [membrane responses](GRIP-RESPONSES.md) for the underlying mechanics and replay controls.

## Reproduce the census

Use the checkpoint directory and JSON Lines log from each normal R162 run of `scripts/clasp-evolution.mjs`. The study reads the saved specimens and grip ledgers offline. It requires an adaptive WebGPU Archipelago with a constant mutation setting.

```sh
node scripts/response-inheritance.mjs results.json run-a run-a.log run-b run-b.log
node --test node-harness/tests/responseInheritance.test.mjs
```

Provide one or more directory and log pairs with distinct seeds. Use a new output filename. Every `tick-N.ngz` must have a corresponding log sample. The last save and last log sample must agree. Reports keep worlds separate. The reader validates the relevant records and checks saved grip rows against the log. It skips fluid planes and unrelated checkpoint sections.

## Reading the report

- `children` counts distinct admitted offspring alive in at least one save. `births` covers the full run. `observedReproducers` uses recorded offspring counts or an observed child, including contributions from pollen.
- `matched` counts offspring positions with a uniquely identified supplying parent and recipe. A pollen parent may provide either the base or an imported position. `informativeImports` counts imported positions where the two parents had different response values. `importedMatch` counts exact matches to the supplier after mutation.
- `draws` checks individual signed values against the addressed mutation draws. The check includes the last save's dormant embryos separately. Direct siblings share a draw stream. `unknownDirectPrefix` counts offspring excluded from that check because an earlier sibling could be missing. Any mismatch in a checked value fails the run.
- Within each response, `used` counts inherited, nonzero, unchanged positions whose living cells transferred energy in either direction or paid for washing. Each position counts once per child. A grip's cumulative ledger covers its uninterrupted attachment. `parentAlsoUsed` includes shared links. `differentPartners` requires distinct third parties. `parentUsedBeforeTransmission` additionally requires a parent observation before the birth, fertilization or pollen release that supplied that position.
- `longestPath` lists verified parent-to-child transfers of one exact response ending with observed use. Each row identifies a recipient, its supplier, its tissue role and whether the relevant work was observed. A missing observation leaves activity unknown.

Sampling favors long lives and long attachments. A response can be present during work without limiting its rate. Family size, proximity and time at risk vary. These counts cannot establish a fitness advantage.
