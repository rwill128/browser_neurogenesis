# Did learning help an animal catch what it saw?

[Watch #746](vision-746.html). Choose **All four**, then **2** under **Motor draws**. Click the first meal in the upper left to jump to tick 2,611. Mouth 8 has taken the grain. The animal on the right, which could not see this grain, catches it two ticks later. Switch back to **Original** without moving the clock. All four miss.

![The four recorded versions of #746 at tick 2611. The upper right still has a grain and the other three show a transfer to mouth 8.](images/vision-746.jpg)

The animal saw the particle from 42.23 units beyond the nearest mouth edge. In the top left replay, over the first 30 ticks the grain traveled 25.87 units toward the mouth along their initial line. The mouth moved 2.57 units away along that axis. The gap shrank to 18.96 units. The animal can affect water and its own motion, so this measurement alone cannot identify what caused the drift.

## An animal living entirely on loose food

[Watch #728](vision-728.html) in 8× Archipelago 4621. At tick 2,532 it had collected 493.23 energy from loose particles and zero from light, prey and seeds. Eye 3 saw a plankton grain at 98.4% depth. Both mouths missed it in every trial. With the original motor draws, the top left animal took 85.68 energy from other particles. Hiding the chosen grain increased that to 125.44. Using the earlier visual connections changed the comparison to 125.34 versus 82.15.

This is why the replays separate energy from the chosen grain and from all other loose meals. One image can alter an animal’s path and subsequent opportunities without leading it to the food it saw.

## What each control changes

The experiment starts at the same sighting in five independent copies of a saved world. A reference copy continues normally. The four shown in the recording cross two changes.

| Visual connections | Particle visible | Particle hidden from the eyes |
| --- | --- | --- |
| At sight | Use the strength of each connection just before this decision | Same strengths, with readings of this one particle blanked |
| As received | Use the strengths received when each connection first developed | Same received strengths, with readings of this one particle blanked |

These connections carry changes in visual input to the motor network. A newly grown connection can start with nonzero weights transferred from a parent. The earlier state includes those weights. Using all zeros would discard that contribution. For #728 all 126 weights began nonzero and changed. For #746, 24 of 42 began nonzero and all 42 changed.

The previous reward settles before the first decision. Only during the neural forward pass do we substitute the chosen weights. Each animal keeps its current sensory history, recurrent memory, body, reserve and learned connections elsewhere in the brain. The optimizer still runs. The living weight array is restored before motor sampling and inheritance. A change of controller or wiring ends the substitution. Hiding the particle removes its optical reading whenever an eye detects it. The real grain, its chemical traces, other sensory channels and physical feeding all remain active.

Each motor sequence uses matching random draws across the five copies. The original sequence is followed by five alternatives for the focal animal alone, starting at the sighting. The first choice in the at-sight copy must match the reference. The reference with the original draws must reproduce the unobserved whole-world digest. We verify the actual first sighting, including location, signal, mouth gap and particle identity, before every intervention.

## Nine animals, six motor sequences each

All five saved worlds were 8× Archipelagos under rules 138. Of 575 residents, 32 qualified. We required an age of at least 600 ticks, a stable recurrent controller with motor outputs, a particle eye, a mobile mouth and a mobile swimmer or jet. We also required recorded starting weights and a sensory history pathway devoted exclusively to vision. This avoids changing touch or chemical memory along with vision. No diet or capture criterion entered selection.

We observed 120 ticks of history. After that, 27 animals still qualified with the same controller and at least one policy update. Over the following 120 ticks, 16 saw a new loose particle outside their mouths with room for at least 10 energy. We took the first two per world, breaking ties by ID. Only one qualified in 8053. We followed all nine for 120 ticks starting at the sighting, including held actions and misses. Only #728 had previously lived entirely on loose particles.

**Just one of the 54 animal and motor sequence combinations produced a catch.** It was #746 on draw 2 in all five copies. None of the other 53 combinations produced a catch in any copy. No controller was replaced or remapped. A different animal, #466, finished the particle seen by #198 in 14 of its 30 continuations.

The table shows mean energy from **all loose food** over six sequences. In particular, #704 got food with its current visual connections and none with its received connections. Every bit came from particles other than the one we tracked.

| World | Animal | Reference | At sight | At sight, hidden | As received | As received, hidden |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 4621 | #728 | 114.39 | 114.39 | 120.04 | 98.59 | 91.40 |
| 4621 | #131 | 0 | 0 | 0 | 0 | 0 |
| 6113 | #43 | 23.88 | 29.71 | 11.83 | 17.74 | 11.87 |
| 6113 | #507 | 0 | 0 | 0 | 0 | 0 |
| 8053 | #722 | 24.77 | 24.77 | 24.77 | 24.77 | 24.77 |
| 9241 | #704 | 24.04 | 24.04 | 14.99 | 0 | 0 |
| 9241 | #746 | 16.93 | 24.44 | 33.59 | 36.62 | 33.58 |
| 9461 | #198 | 47.31 | 47.27 | 47.27 | 39.37 | 39.38 |
| 9461 | #730 | 110.43 | 138.42 | 127.19 | 114.23 | 126.72 |

Each motor sequence revisits the same animal and sighting. These are nine encounters, with frequent misses and only one exclusively particle-fed animal. **We still lack evidence of learned pursuit.** Detecting a benefit of acquired connections for this task would require a consistent increase in the advantage of seeing the target relative to hiding it. A broader strategy such as staying in food-rich water could help without targeting individual grains. This test cannot distinguish that possibility from incidental meals.

[All 270 continuations](visual-history-trials.csv) include movement cost, opening intake by source, first contact, first payment and the fate of the particle. Draw 0 uses the original sequence. An empty field means there was no such observation. Closest signed gap uses completed poses before the first positive transfer. Negative means overlap. A transfer can occur before another pose is recorded.

## Reproduce

Use [native WebGPU](HEADLESS.md) and the rules 138 birth saves from [the paired comparisons](PAIRED-TRIALS.md#reproduce-the-cohort). The two earlier saves below start at tick 2,400. The script rejects a different sighting, a mismatched exploration draw or a changed reference world.

```sh
for seed in 4621 9241; do
  node scripts/audit-surfaces.mjs --native-gpu --rules 138 --scale 8 --seed "$seed" --ticks 2400 --save "$seed-2400.ngz"
done
for file in 4621-2400.ngz 9241-2400.ngz admissions/6113-741.ngz admissions/8053-779.ngz admissions/9461-804.ngz; do
  node scripts/first-sight.mjs --resume "$file" --native-gpu --visual-receipt \
    --history 120 --search 120 --ticks 120 --limit 2 --draws 6 --film > "$(basename "$file" .ngz).jsonl"
done
sed -n '8,13p' 9241-2400.jsonl > 746.jsonl
sed -n '2,7p' 4621-2400.jsonl > 728.jsonl
for animal in 746 728; do
  head -1 "$animal.jsonl" | node scripts/show-first-sight.mjs --repeats "$animal.jsonl" > "vision-$animal.html"
done
```

The saved comparisons run offline. The original sequence plays directly. The five additional recordings use the browser’s built-in gzip decompression. In each recording only this animal and the chosen particle are drawn. Both copies in a row share a camera. The whole world continues to interact in every simulation.
