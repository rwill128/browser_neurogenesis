# One growth site, three generations

![The same growth site produced five different links on three living relatives at tick 2,400](images/shared-site.jpg)

In 12× Archipelago 1334 the same instruction reached 8.659 world units in all three bodies. #453's emitters closed against a chloroplast and a jet. Its child #1601 added a spring from an emitter to an eye. On #1672 the instruction supported a jet with another jet and a thorn with a mouth. Each picture preserves the real orientation and scale. The centers have been moved apart and the five closing springs labeled. Numbers identify cells at this instant. The two children were each born **before** their parent made its first purchase. The shared instruction was present before the corresponding structures appeared.

In **Find an organism** choose **Added springs from a shared site**. Gold rings mark tips, mint lines mark springs. Select a miniature to change bodies while keeping the growth site in view. **More** cycles through other living carriers with a surviving connection. The panel uses known parents and grandparents when available. A shared site ID alone says nothing about which parent supplied the growth program or whether the reach changed. Older recordings can lack the reach value.

## What changed when the jet grew its spring?

Start from the tick 1,200 save of 1334. Change one purchase on #1672. Allow all further purchases, births, movements and contacts to proceed. The material control pays the same price and deposits the same tissue at the two endpoints while omitting the spring. The skip control keeps the energy and omits both the material and the spring. No controls run in the app.

| Jet at tick 1,926 | Ticks pushing | Ticks gripping at jet | Food energy, whole body | Children admitted by tick 4,200 |
| --- | ---: | ---: | ---: | ---: |
| Ordinary growth | 672 | 613 | 1,027 | 2 |
| Material only | 764 | 660 | 1,224 | 3 |
| Skip purchase | 754 | 298 | 1,276 | 3 |

The jet and its neighbor stayed 6.43–6.88 units apart with the spring and 5.95–8.19 with material alone. Motion differed one tick after construction, before the jet next fired at 1,940. Both controls admitted an extra child. In separate replays changing only the thorn's support at tick 2,000, neither control admitted another child. Both ended with 13 cells against 11 ordinarily. The supported thorn never inflicted a paid wound in these comparisons. All six versions kept the tested tip and its owner alive to tick 4,200.

The jet skip replay also led to a different encounter. A **different thorn** on #1672 wounded its child #1771 thirteen times between ticks 3,459 and 3,508. The child lost 111.07 energy. The parent received none. Between 3,750 and 4,002 a chloroplast on #1771 spent 3.59 energy washing dye and traces of mucus from that very thorn. Physical cell identity was checked across all contacts. The first stroke raised thorn activity from 19.90% to 21.05%. No later wound by that thorn was observed before the run ended. This is one deliberately altered trajectory. It gives a reason to check the incidence in ordinary worlds.

The two unmodified replays agreed throughout their common window on position, energy and living cells, with cumulative intake differences below 6 × 10⁻¹⁴ when rebased. Repeating the three jet runs with additional weapon and wash observers reproduced the original frames, births, grips and wounds. Later encounters diverge across treatments. These trials cannot establish a typical fitness effect.

## What reached the next generation?

Two independent 12× adaptive Archipelagos ran to tick 18,000 with WebGPU and three helpers. We counted the first purchase of a given site by each parent before conception or pollen release, then followed that program into each admitted child. Each child can contribute several sites. A child's own repeated purchases count once per site. The R161 cross chooses opposite sources for the frame and growth program. Reconstruct that choice from the separate fertilization draw and check it against the recorded frame where available.

| Observation | 1336 | 1337 |
| --- | ---: | ---: |
| Animals ever present | 10,528 | 8,476 |
| Completed tips with one stem | 6,920 | 5,631 |
| With a nearby candidate | 2,153 | 1,570 |
| Within inherited reach | 354 | 290 |
| Added springs | 278 | 228 |
| Distinct builders | 216 | 188 |
| Added tips that participated in living grips | 82 | 54 |
| Added tips that paid to wash a partner | 7 | 2 |
| Spring still attached after original root lost | 34 | 11 |
| Child and source-site opportunities after purchase | 253 | 181 |
| Same site present | 237 | 175 |
| Reach unchanged | 218 | 156 |
| Also completed a single-stem tip | 64 | 81 |
| Also had a candidate within reach | 33 | 27 |
| Also bought a spring | 29 | 23 |
| Of these, inherited via pollen | 2 | 1 |

Distance alone leaves affordability, obstruction and intervening movement unresolved. Of 60 unchanged child sites with a reachable candidate, 52 added a spring. Many other inheritors never reached this point. Young animals and pending seeds have less observed time. Multiple sites in one family are correlated. Each world supplies one evolutionary history.

In 1336 a reach of 9 persisted from #1726 to #1919 to #2315. They built an emitter, a repulsor and an eye with this same site. In 1337 #3642 had built at site-1198-0 before releasing pollen at tick 12,816. It fertilized #3525 at 12,824. #6740 sprouted at 14,580 and built from that site at 14,703 with the same reach of 6.876. A later mouth on #3642 survived losing its original root, taking in 58.33 energy during 604 further ticks. The matched replay needs to separate continued feeding from the cost of construction.

## Reproduce

Use separate new directories. The first two commands can take a long time. The survey records exact openings, paid edges, use and admissions alongside periodic saves. For the illustration and controls, save 1334 at intervals of 1,200.

```sh
node scripts/support-families.mjs a 12 1336 18000
node scripts/support-families.mjs b 12 1337 18000
node scripts/support-descent.mjs a/history.json b/history.json
node scripts/support-families.mjs c 12 1334 2400 1200
node scripts/replay-tip.mjs c/tick-1200.ngz 1672 1926 4200 jet
node scripts/replay-tip.mjs c/tick-1200.ngz 1672 2000 4200 thorn
```

For each admission, compare the release or conception tick (`at`) to the intervention tick. Only strictly later releases can have been initiated after construction. Site numbers in replay output are local indices for physical cells and differ between runs. Compare them by owner, role, origin and time.
