# Did a descendant use the same membrane response?

![The same inherited patch on two repulsors, each washing a different partner](images/shared-wash.jpg)

At tick 9,000 in 12× Archipelago 1337, select #2972 and open **Organism → Living grips**. Both white rings mark the position supplied by its seed parent #2278. The two repulsors slow cleaning by up to 41% as their own local reserves empty. Choose **Inspect seed parent** to see the other contact.

The consequences depend on what they touch. Replaying from tick 6,000 through 9,000 showed one wash on #2421’s chloroplast at tick 8,854. It cost #2278 just 0.022 energy and cleared the last trace of dye. Its offspring #2972 spent 11.92 over 871 washes on #2846’s fang from tick 8,052 through 9,000. Neither grip passed energy through pores. The ledger in the picture covers the attachments still present at that tick.

The two portraits use one scale. They require a living parent, a verified contribution to the child's plan and a unique matching cell on both bodies. Cell numbers can change, and the descendant can grow a different kind of tissue at that position. One comparison appears at a time, preferring a site that washed, then one that exchanged energy, with priority within each group for work in both generations. Older recordings without the extra site records still open.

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
