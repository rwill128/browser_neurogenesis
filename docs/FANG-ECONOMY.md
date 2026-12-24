# Can an animal afford several feeding fangs?

Checkpoint 490 changes the cost of feeding fangs in new worlds. In four 4× Tidelands runs, **51 of 734 animals that maintained multiple fangs over their lives paid for all of them from living prey outside their immediate family**. Under the old price, 7 of 548 did. Those counts include the energy lost when a fang punctured its owner's tissue.

One family in seed 1321 managed this for three consecutive generations. Each animal below had offspring, and each fed outside its immediate family before the next listed birth.

| Animal | Generation | Fang cells over its life | Prey outside immediate family | Fang costs plus self-injury | Light intake | Children |
|---|---:|---:|---:|---:|---:|---:|
| #289 | 1 | 5 | 969 | 463 | 7,379 | 4 |
| #420 | 2 | 6 | 650 | 287 | 4,132 | 3 |
| #590 | 3 | 5 | 110 | 67 | 1,027 | 1 |

The most important qualification is how much sunlight they still needed. Across the four new worlds, **no animal with a majority of its recorded intake from live prey produced offspring**. That held even when counting animals still alive at the end. This is progress for mixed diets. A self-sustaining population of specialized hunters remains elusive.

## What changed

In [the previous study](FANG-RETURNS.md), ordinary upkeep and renewal made up 89% of a feeding fang's operating costs. Rules 203 give a feeding fang a smaller living root and charge for maintaining the portion that is extended. These are tuning choices. The multiplier on ordinary base upkeep is

```
0.10 + 0.10 × inherited reach × actual extension at the start of the tick
```

A withdrawn fang pays 10%. At full extension a standard fang pays 20% and a double-length fang pays 30%. The same local conditions, recycling and age-dependent renewal still apply. A failed motor command cannot change the price until the fang moves. The full cell remains in the mesh, with its mass, circulation and collisions. Movement, pressure, repair, defense, self-injury and the amount a bite can extract use the existing rules. No change to fixed thorns or to ordinary cells with a surface thorn.

Look in **Organism → Fang mechanics** for each fang's base upkeep as a percentage of an ordinary cell under the same conditions. This quotes the next step using the displayed extension. A saved world keeps its own rules when resumed.

## How often feeding paid

I ran the same four seeds at rules 202 and 203, each for 18,000 ticks with adaptive rhythms, hardware WebGPU, parallel fluid updates and two drift workers. Both groups started with 704 animals. The old worlds recorded 4,982 births and ended with 2,042 animals. The new ones recorded 5,119 births and ended with 2,177. Neither group lost animals to unstable physics. These are fresh runs, including the baseline. The same seed does not guarantee identical later trajectories.

The main comparison follows animals from birth or initialization through death. Each denominator includes animals that never fed. An animal qualifies once it has paid upkeep on at least one feeding fang. Sum costs for every fang it maintained, including those it shed or regenerated. A cell count over a lifetime can exceed the number present at any one moment.

| World seed | Covered costs from outside prey, old | Covered costs from outside prey, new | Of those, had a fang-bearing child after first outside meal, old → new |
|---|---:|---:|---:|
| 17 | 4 / 235 | 19 / 312 | 1 → 7 |
| 1321 | 5 / 349 | 38 / 472 | 1 → 23 |
| 1322 | 3 / 170 | 7 / 183 | 0 → 1 |
| 502223776 | 5 / 120 | 5 / 128 | 0 → 3 |
| **All** | **17 / 874 (1.9%)** | **69 / 1,095 (6.3%)** | **2 → 34** |

| Completed lives | Old | New |
|---|---:|---:|
| Took any food from live prey | 235 | 301 |
| Fed outside immediate family | 197 | 258 |
| Covered all fang costs from any live prey | 19 | 90 |
| Covered from outside prey and had children | 15 | 53 |
| Covered from outside prey and had a child after first such meal | 9 | 41 |
| Covered from outside prey and a later child independently did too, both lives complete | 0 | 5 |
| Got over half of recorded intake from live prey | 5 | 7 |
| Of those, became parents | 0 | 0 |

Outside prey excludes parents, offspring and siblings, including shared pollen parents. A genetically similar stranger can count. An offspring born after a meal may have originated from an earlier seed or pollen release. The birth timing alone cannot tell us what paid for it. For a child to count as fang-bearing it must have paid for a fang itself, even if the parent had already died. To establish a chain, every member has to cover its own bill and every birth has to follow the parent's first outside meal.

The diet denominator is recorded light, eating (including seeds) and live prey. Prey income includes meals taken through an embedded tooth and energy set aside for offspring. The fang bill covers ordinary upkeep, renewal, chemical protection, movement, pressure, resistance, cleaning, repair and self-injury. It excludes the rest of the animal, including locomotion and supporting joints. Seed income stays separate.

| Energy on completed lives | Old | New |
|---|---:|---:|
| Total fang operating cost before self-injury | 321,508 | 134,637 |
| Self-injury | 31,108 | 20,108 |
| Live prey, all | 38,619 | 42,883 |
| Live prey, outside immediate family | 31,941 | 34,236 |
| Seeds | 5,508 | 12,607 |
| Operating cost per 1,000 ticks of one fang | 36.79 | 9.88 |
| Outside prey intake per 1,000 ticks of one fang | 3.65 | 2.51 |

**Carrying fangs got cheaper. Finding food barely changed.** The proportion of owners ever eating outside their family rose from 22.5% to 23.6%. In the new worlds, 1,781 of 3,426 fangs never came within maximum reach of another animal's cell. Intake per fang per tick actually fell. At tick 18,000, 743 animals had fangs versus 403 previously. Seed 1321 alone accounted for 385 of the 743. In seed 502223776 the number of completed lives with a meal outside the immediate family fell from 17 to 9.

Including survivors, gross live prey rose from 0.288% to 0.399% of total recorded intake. At the cutoff, 151 of 1,918 owners had covered costs from outside prey versus 27 of 1,342 previously. Those balances can still change. The next question is whether animals in the successful families encounter prey more often or simply carry cheap fangs on bodies that already do well on light. Compare their approach, first contact, repeat feeding and offspring under matched controls before changing attack strength.

## Matched replays

I saved a separate seed 17 world at tick 2,400. During the next 1,800 ticks, 6 of the 56 opening fang bearers fed on live prey. I selected all three that took over 100 energy from prey outside their immediate family. This deliberately selects successes.

Each replay restored the same save and checked the focal animal's opening pose and reserves. Only that animal's treatment changed. One replay charged ordinary cell upkeep for its fangs. Another kept the lower price, wounds, armor loss and recoil but discarded food from live bites before storage, provisioning or meal feedback. Later behavior, contacts and the rest of the world could diverge.

| Animal | New price | Old price for this animal | New price without nutrition from bites |
|---|---|---|---|
| #33 | Child at tick 2,619, ended with 795 energy | Child at 2,665, ended with 718 | Child at 2,967, ended with 524 |
| #185 | Alive with 435 energy | Last alive at 3,329 | Last alive at 3,641 |
| #105 | Alive with 244 energy | Last alive at 3,432 | Alive with 108 energy |

The recording follows #33 from tick 2,400 through 2,639. It drew 25.7 energy from #120 on the first bite at tick 2,412. In the full observation it took 186.3 from prey, 1,270.5 from light and 211.7 from other food. Only #33 reproduced in this window. The other two cases show why the ability to afford a fang and the usefulness of its meals need separate tests.

## Reproduce

Use a new output directory, Chrome with hardware WebGPU, and Playwright Core available to Node. Run the local observatory server for the recording. The audit and replay scripts start their own private browser sessions.

```sh
d=artifacts/fangeconomy490
mkdir -p "$d/before" "$d/after"
for seed in 17 1321 1322 502223776
do
  node scripts/audit-weapon-returns.mjs "$d/before/w$seed.json" "$seed" 18000 4 202
  node scripts/audit-weapon-returns.mjs "$d/after/w$seed.json" "$seed" 18000 4 203
done
node scripts/compare-fang-economy.mjs "$d/before" "$d/after"
node scripts/report-weapon-returns.mjs "$d/after"/w*.json
node scripts/fang-payoff-trial.mjs "$d/seed17.ngz" 17 2400 1800 > "$d/scan.jsonl"
```

Choose IDs from that scan. For the local save used here the commands were

```sh
node scripts/fang-payoff-trial.mjs "$d/seed17.ngz" 17 2400 1800 33 185 105
node scripts/record-basin.mjs --resume "$d/seed17.ngz" --ticks-per-frame 1 --fps 24 \
  --seconds 10 --width 1120 --height 840 --camera follow --follow 33 --span 132 \
  --bites --out "$d/feeding33.mp4" --metadata "$d/feeding33.json"
```
