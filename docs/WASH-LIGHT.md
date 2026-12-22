# Does washing pay?

Open **Field guide → Does washing pay?** and try turning off just #5118. It still gets washed by #6184. Now try the opposite. Each switch selects a replay of the whole Archipelago with that animal allowed or prevented from paying to wash this particular partner. The switches leave the running simulation alone.

![At 246 ticks, #5118 has 0.446 more energy than in its replay without washing. Its partner has 0.290 less.](images/wash-light.jpg)

A cell with the inherited ability can spend its own energy to remove a little bound dye, mucus, venom or toxin from the cell it grips. In these two encounters only dye came off. Dye on a chloroplast reduces its energy from light. That makes washing potentially valuable to the recipient. The cost falls on the cell doing the washing. Either can also transfer energy through pores, but neither pair did so in these short windows.

## Same contact, different returns

These are selected examples of two-way washing in rules 166. Each pair held a single connection between chloroplasts throughout all four short replays. Values below compare both cleaners enabled with both disabled. Light is energy made through photosynthesis. Usable light excludes overflow. Changes are in energy units per body over the entire interval.

| World | Animal | Extra light | Extra usable light | Spent washing partner | Change in final reserves |
| --- | --- | ---: | ---: | ---: | ---: |
| 1339 · 12× | #5118 | +0.513923 | +0.513923 | 0.068122 | +0.445802 |
| 1339 · 12× | #6184 | +0.081671 | +0.133632 | 0.429775 | −0.290272 |
| 1340 · 16× | #4522 | +0.911958 | +0.086076 | 0.086046 | 0 |
| 1340 · 16× | #7005 | +0.547494 | +0.218838 | 0.219237 | 0 |

**1339, ticks 21,355–21,600.** Both washed 246 times. Each did best in this interval when only its partner paid. Turning off #5118 alone gave #5118 an extra 0.509 and left #6184 down 0.365 relative to neither washing. Turning off #6184 alone put #5118 down 0.063 and #6184 up 0.074. Spending energy can free storage for the next harvest. With both washing, #6184 also sent 0.005871 less energy to others. This accounts for the apparent gap between usable light less cleaning costs and closing reserves.

**1340, ticks 12,366–12,600.** #7005 grabbed its parent #4522. The child washed 20 times, the parent five. Both refilled their stores. The graph enlarges the first 30 ticks, while the table reports all 235. At tick 12,485 a different cell on #4522 pierced a jet on #7005 with a thorn, draining 94.598 energy and taking none. At 12,500 the parent lost the thorn and its storage fell from 300 to 200. Both events happened in all four replays. No evidence here connects washing to that wound.

## Following the same individuals

Longer replays began at the same saved ticks with normal washing or neither animal allowed to clean the other, including any later links. Every other interaction was free to change. Even small perturbations can redirect an entire population. The further apart the replays get, the less a difference tells us about the first contact alone.

* **1339 to tick 24,000.** The pair held one or more grips for 2,187 ticks with washing and 1,536 without. #5118 died at 23,792 versus 23,680. #6184 survived in both worlds and had a child at 22,184 in each. Only the unwashed world admitted another child of #6184 at 23,221. That seed had already been fertilized at 20,164, before the experiment.
* **1340 to tick 15,000.** They held on for 288 ticks in both replays. The parent died at 12,686 in both. The child survived in both. With washing, #7005 released a seed at 13,643 that received pollen from #8707 at 13,655 and sprouted at 14,283. Without washing, no offspring of the two were admitted during the window.

None of the newly admitted offspring in either comparison had an admitted child by the endpoint. We cannot infer a selection advantage, kin preference or stable mutualism from these two pairs.

## Reproduce the comparison

Use an empty output directory and the project's WebGPU Chrome runner with parallel flow and drift. Starting from founding can take a long time. Existing rules 166 archives at 21,000 and 12,000 can replace the first two world runs.

```sh
mkdir -p artifacts/light
d=artifacts/light
node scripts/clasp-evolution.mjs "$d/w1339" 12 1339 24000 3000 --rules=166 --history >"$d/w1339.log"
node scripts/clasp-evolution.mjs "$d/w1340" 16 1340 15000 3000 --rules=166 --history >"$d/w1340.log"
node scripts/clasp-evolution.mjs "$d/a" 12 1339 21354 3000 "$d/w1339/tick-21000.ngz" --rules=166
node scripts/clasp-evolution.mjs "$d/b" 16 1340 12365 3000 "$d/w1340/tick-12000.ngz" --rules=166
node scripts/paired-light.mjs "$d/a/tick-21354.ngz" 5118 6184 246 "$d/costs-1339" natural neither onlyA onlyB reference
node scripts/paired-light.mjs "$d/b/tick-12365.ngz" 4522 7005 235 "$d/costs-1340" natural neither onlyA onlyB reference
node scripts/wash-contrast.mjs "$d" "$d/recorded.mjs"
cmp "$d/recorded.mjs" sim-server/public/observatory/washContrastData.mjs
node scripts/paired-light.mjs "$d/a/tick-21354.ngz" 5118 6184 2646 "$d/late-1339" natural neither
node scripts/paired-light.mjs "$d/b/tick-12365.ngz" 4522 7005 2635 "$d/late-1340" natural neither
```

The single-direction controls suppress the prohibited cell's cleaning after partner recognition, restoring it before pore flow. Each permitted wash still has to meet the physical and energy conditions. Disabling a wash removes both its cost and its effect. The [mouth experiment](SURFACE-CHEMISTRY.md) uses a different control that retains the cost.

The export checks full uncompressed endpoint digests against independent uninstrumented short replays, identical contact routes, actual incoming and outgoing payments, wounds and reserves. Across all short samples the largest accounting discrepancy was below 3 × 10⁻¹¹. Overflow is measured per body. Each site's retained harvest has bounds because the body does not assign overflow to a particular chloroplast. A dead body has no closing balance.

Both long natural replays matched the original full-world saves byte for byte after decompression. The 12× and 16× openings had 1,400 and 2,289 living organisms. Long natural trials took 162.6 and 297.1 seconds here while other jobs were running. The guide loads the recorded comparisons when opened. These instruments run only in private experiments. Rules, dynamics and save formats are unchanged.
