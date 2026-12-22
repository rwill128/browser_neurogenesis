# Four generations around one rock

In Deep basin 26 of 12× Archipelago 1339, four living generations had obtained 77–92% of their usable intake from loose food. They all had one food eye with identical inherited responses. The extra eye on the younger two looked for other animals. None of these four had a living neuron at the start of the recording. This is a test of inherited sensory control.

![At tick 18,000, the mouth of 5138 grips a swimmer on its parent 4870 immediately above the rock.](images/forager-4870.jpg)

The lower pink animal near the rock is #4870. Its child #5138 has been holding on with mouth 5 for 59 ticks. That contact can pass energy both ways. The older #4132 has four grips with two neighbors. Only #4602 starts this window without a living grip. These are initial conditions. Attachments may change.

## Does seeing the particle help?

We followed the same 375 ticks in nine whole worlds. One was unmodified. In each of the other eight we changed a single animal's reaction to loose food. On every real sighting, we either suppressed that eye's target signal during the motor decision or rotated its bearing by half a turn while preserving its strength. Both treatments retain the eye, its costs and exposure, chemical sensing, seed and other animal sightings, and the normal collisions and mouth contacts. The original signal is restored immediately after the motor pass.

| Animal | Particles seen before first payment / particles eaten | Ordinary intake | Signal muted | Bearing reversed | Largest center shift with reversal |
|---|---:|---:|---:|---:|---:|
| #4132 | 14 / 15 | 476.209 | 476.218 | 476.204 | 0.498 |
| #4602 | 8 / 10 | 304.424 | 293.110 | 304.458 | 0.316 |
| #4870 | 13 / 31 | 596.637 | 597.062 | 596.642 | 0.036 |
| #5138 | 18 / 30 | 232.392 | 232.491 | 232.392 | 0.002 |

Each particle is a distinct live object. The first column requires a sighting by the same body on an earlier tick within the window. A mouth can take multiple payments from one particle. Intake sums the credited energy. Center shifts compare the same animal with its unmodified position at motor decisions, in world units.

**Seeing a meal first was common. Steering toward it made little difference here.** Reversing the bearing changed motor commands in all four animals. The largest absolute intake difference under reversal was 0.035 energy. Muting the signal also changed drive. Only #4602 lost substantial intake. It had a child in that treatment, so a change in its closing reserves also reflects reproductive spending. None of the four had a child in the ordinary run.

This is one selected family in one patch. We cannot disentangle current, crowding, attachment, orientation, attraction and feeding geometry from these observations. Test independent food specialists, distinguish free motion from sustained attachment, and follow longer than this window before drawing a general conclusion.

## How typical were these bodies?

![Ten living meshes at the same scale. Top row shows the food specialists. Middle row compares developmental additions. Bottom row compares a particle-feeding parent and child with a photosynthetic neighbor.](images/feeding-families.png)

The plate uses the recorded positions, radii and spring endpoints at 18,000. Lifetime shares compare loose food, seeds, live prey and light after excess light was discarded. The colored tissue key is specific to this diagram.

Across two rules 168 Archipelagos, seeds 1338 and 1339, the medians were 10 and 11 living cells. Of 2,302 and 960 residents, respectively, 124 and 51 had just one to three cells. Every such resident had a larger inherited plan. Of 5,655 admissions in the last 6,000 ticks across both worlds, none began with a one-to-three-cell plan. The examples demonstrate one way to persist with larger bodies. The samples do not settle whether those forms persist over much longer runs.

## Faster searches with the same eyes

For directional eyes, a near object can be directly behind the aperture. When the spatial index permits, the simulation now checks visibility as it finds progressively closer candidates within the previous distance plus a motion allowance. If nothing is visible, it searches the full range with the full rock list. An eye with no previous hit goes straight to full range. Original ordering decides equal distances. Moving points retain their expanded bounds. Seam crossings keep their periodic search.

The second change skips a shadow query when a target falls below the detection threshold even in completely unshaded light. It uses the directional aperture, pigment, power and age, and an upper bound on receptor gain. It rejects strictly below the threshold. This relies on reef and canopy transmission being at most one. Revisit it if a surface can amplify light.

Each pair below resumed the same WebGPU world in two private Chrome processes with three water helpers each. Warmup took 75 ticks and measurement 300. The first process alternated every 15 ticks. We repeated with launch order reversed. Times are milliseconds per full tick, with both columns ordered from original to optimized regardless of launch order.

| Seed, start | Size | Final living | Mean, first run | Mean, reversed | 95th percentile, first | 95th percentile, reversed |
|---|---:|---:|---:|---:|---:|---:|
| 1338, 18,000 | 12× | 2,344 | 81.12 → 79.04 | 82.32 → 79.61 | 87.13 → 84.97 | 89.11 → 84.99 |
| 1339, 18,000 | 12× | 980 | 35.47 → 34.95 | 35.58 → 35.01 | 40.30 → 40.15 | 40.26 → 39.85 |
| 1340, 12,365 | 16× | 2,326 | 89.91 → 88.65 | 90.97 → 88.95 | 97.25 → 96.30 | 98.98 → 96.73 |

The 16× archive uses rules 166. Mean tick times fell 1.4–3.3% on this machine. All six comparisons produced identical ending world streams. A separate capture of 1339 matched **3,750 eye samples**, 1,500 motor observations and every ordered sighting, contact and loose-food payment in the family. With and without instrumentation, the entire world at 18,375 matched SHA-256 `dd5fa3082a27e59a4df98f89daebbc529f1499456d1be59b549ecb7d973a8764`.

## Reproduce

Use a fresh directory and the private Chrome harness. The optional last argument of the family comparison enables the eight interventions. Without it, the script runs only the two ordinary histories for comparison.

```sh
d=artifacts/food-eyes
mkdir -p "$d/previous"
git archive 444815e4 scripts sim-server/public sim-server/package.json | tar -x -C "$d/previous"
node scripts/clasp-evolution.mjs "$d/life" 12 1339 18000 3000 --rules=168 --history >"$d/life.log"
w="$d/life/tick-18000.ngz"
node scripts/bench-restored-worlds.mjs "$w" "$d/previous" . --parallel --warmup 75 --ticks 300 --block 15
node scripts/bench-restored-worlds.mjs "$w" . "$d/previous" --parallel --warmup 75 --ticks 300 --block 15
node scripts/compare-eye-family.mjs "$w" "$d/previous" . 375 "$d/trials" >"$d/family.json"
node scripts/record-basin.mjs --resume "$w" --camera follow --follow 4870 --span 76 --seconds 6.3 --fps 20 --ticks-per-frame 3 --width 1200 --height 880 --out "$d/foragers.mp4" --metadata "$d/foragers.json"
```

## Did it chase that meal?

In the **Field guide**, open **Did it chase that meal?** Choose **First sight**, **Near miss**, then **Meal** to follow the approach. The circles are the actual mouths of #7751 during the feeding pass. Gold shows a drifting grain and its previous positions. The views use a shared camera and the same scale. The dashed ring marks a mouth held by another animal. Other body parts are omitted from this view. Every animal and all the water kept moving in both worlds.

![Mouth 10 catches the grain in the original and misses when sight of earlier food is suppressed.](images/food-comparison.png)

In Deep basin 29 of 12× Archipelago 1338, a jet on #6965 held mouth 10 of #7751 for the whole 375 ticks. We observed zero energy crossing this grip in either direction. #7751 had one neuron. We selected this encounter for a closer look after a broader comparison of eye signals showed a missed meal.

1. On tick 18,001, the eye was looking at a different particle. Muting that earlier signal changed the excitation of a muscle between cells 5 and 4 from 0.1930 to 0.2842. The jets received new commands on the following tick.
2. The gold grain entered at 18,026 in the same place with the same velocity and random motion in both runs. It encountered different local currents immediately. At first sight its position already differed by 3.46 world units. The initial food stocks also differed by about 0.39, consistent with a difference in nutrients at the launch point.
3. When eye 2 first saw it at 18,069, mouth 6 was 2.31 units away and mouth 10 was 6.95 away. Mouth 6 missed by 0.79 at its closest approach. Mouth 10 made contact at 18,084.
4. During that approach the grain's movements closed 9.097 units of the gap to mouth 10. The movements of mouth 10 opened the gap by 2.033 units. We measured each change in the order the solver moves the two objects. This tells us how the gap closed. Several animals and the background current could have contributed to the water movement.

### Changing one signal at a time

Each replay starts from the same tick 18,000 save. A hidden signal is withheld during motor choice while the optical scan, water and collisions still run. The inherited response retains any adjustments already transmitted at birth. It substitutes those values for acquired offsets at the food eye's neural readout while allowing learning to continue. The sham makes the same substitution with a copy of the current values. The sham and ordinary world ended byte for byte identical.

| Signal for #7751 | Closest edge gap | Energy from this grain | Who ate it | Reserves at 18,375 |
|---|---:|---:|---|---:|
| Ordinary | −0.111 | 89.620005 | #7751 at 18,084 | 492.205 |
| Same-value substitution | −0.111 | 89.620005 | #7751 at 18,084 | 492.205 |
| Inherited food response | −0.111 | 89.619943 | #7751 at 18,084 | 492.197 |
| Earlier food hidden through 18,068 | 1.905 | 0 | #5415 at 18,296 | 403.135 |
| This grain hidden | −0.171 | 89.619813 | #7751 at 18,084 | 492.306 |
| Both hidden | 1.908 | 0 | #5415 at 18,297 | 402.791 |
| This grain's bearing reversed | −0.159 | 89.619847 | #7751 at 18,084 | 491.953 |

A negative gap means the surfaces overlapped during the feeding test. The normal meal added 89.62 to spendable reserves. Total energy rose by 89.38 that tick after other work and income. The observed animal caught this grain even with all 16 sightings of it hidden or reversed. Earlier responses to other food mattered more. This example gives no evidence of learned pursuit of this grain. Test freely moving animals and additional unrelated groups before estimating how often learning helps.

### Reproduce the recordings

Use a fresh output folder with the same hardware WebGPU setup as the grip studies. The replay checks each full ending world, meal receipt, grip identity and sensory timing against measurements. The export checks all 2,625 recorded ticks before retaining the first 100 in each run and the later meal outcomes. Positions are rounded to 0.00001 world unit. The Field guide requests this 18 KB recording only on opening the comparison.

```sh
node scripts/replay-eye-meal.mjs life-1338/tick-18000.ngz eye-meal
node scripts/make-food-plate.mjs eye-meal plate.json
cmp plate.json sim-server/public/observatory/foodPlate.json
FOOD_REPLAY=eye-meal node --test node-harness/tests/replayEyeMeal.test.mjs node-harness/tests/foodPlate.test.mjs
```
