# Does seeing another animal help a fang reach it?

Checkpoint 491 adds a way for an eye to start a stroke and steer it. Two encounters illustrate why it matters to measure approach and feeding separately. In one, sight made an animal follow another across open water but it never fed. In the other, less than one unit of extra progress made the difference between a meal and a near miss.

## What happened in the three profitable generations?

I went back to the *original* seed 1321 ledger from [checkpoint 490](FANG-ECONOMY.md). Its immediate-family check excluded parents, children and siblings. Every direct bite I could identify in these three lives was on a descendant of #55. The first qualifying meal for #590 was its own grandparent.

| Owner | First victim outside immediate family | All live prey intake | Intake with victim unknown | All feeding fang costs and self-injury |
|---|---|---:|---:|---:|
| #289 | #286, a sibling’s child | 1,090.48 | 55.83 | 463.23 |
| #420 | #236, a parent’s sibling | 797.10 | 84.10 | 286.82 |
| #590 | #289, a grandparent | 109.88 | 0.05 | 66.97 |

The old ledger omitted the victim identity on later withdrawals through embedded fangs. Even attributing **all** those withdrawals to unrelated animals would leave every owner short. The old audit did not save trajectories or sight histories. Fresh replays diverged before the relevant births. Reusing an ID from a rerun would misidentify the animal.

A separate rules 203 replay of the same seed illustrates another mechanism. From tick 6,000 through 6,800, I removed only the attacker's physical pull on the named victim, leaving the cost in place. Neither animal in either pair had an eye for other bodies or delivered a jet or swimmer impulse before feeding.

| Pair in the rerun | First feeding tick | Without that pull | Normal intake | Without that pull |
|---|---:|---:|---:|---:|
| #346 feeding on #55 | 6,592 | 6,712 | 74.49 | 104.57 |
| #363 feeding on #235 | 6,604 | 6,734 | 221.69 | 184.41 |

Pulling brought the first meal forward in both cases. Removing the attacker's pull on **everyone** instead gave ticks 6,715 and 6,599. Neighbors matter. These are examples of what can happen in a cluster, and cannot resolve how the earlier three animals moved.

## How the movement works

In a fresh rules 204 world with Adaptive or Genetic rhythms, look under **Organism → Eye responses**. Face the sighting at the top of the mint dial. The arrow shows what that eye alone requests at a sighting. Positive radial pushes toward it, negative pushes away. A sideways component can curve the approach. The inherited arrow remains visible when the current signal drops to zero.

Previously, steering by the sine of the angle difference gave no turn for a target directly behind the animal. The new response can start from rest or oppose a stroke. For each optical image, multiply the unit direction by the radial value, add its clockwise perpendicular times the lateral value, then weight by transmitted signal and proximity. Divide the sum by 0.2 plus summed optical signal. This keeps weak sightings weak. Multiple eyes can cancel. Combine with the rhythm's request, cap effort at one and apply learned turns and actuator offsets. Actual movement still requires powered tissue, and the usual energy costs, cooldowns, footing and water physics apply.

Both values mutate independently in the range −1 to +1. One eighth of newly initialized pairs are neutral. The other pairs draw a uniform signed radial value and a cubed signed draw for the lateral value to favor smaller sideways deviations. At a mutation, each value can move by up to 0.24 or, one time in eight, draw anew. These are tuning choices. The sign is independent of the animal's diet, fangs and eye type. The motor receives no target ID, edibility, family tree, future position or reward for getting closer. Identity appears only in the measurement tools. Older worlds keep their rules. Neural-only control keeps its own outputs.

## Testing whether sight changes an approach

At tick 6,000, find animals with a feeding fang and at least one swimmer or jet. Take the first tissue sighting per eligible observer over three ticks. Require three units of separation between cell surfaces. For each world, take the highest and lowest signed radial responses weighted by signal / (0.2 + signal), one per sign. This deliberately samples strong responses. It cannot estimate the prevalence of chasing.

Resume the full world independently for every condition. Require identical starting positions and first readings. In the silent and reversed copies, change just the new vector when the observer's eye sees the chosen animal. Keep its original input to steering, local reflexes, jaws and learning. In the blocked copy suppress the observer's jet and swimmer impulses after billing, leaving feet, muscles, attractors and drift. Begin interventions on the first image. Compare through the last common tick before either animal makes contact in any copy.

Each entry below is the observer's contribution to closing center distance over 300 ticks, in world units. Positive means closer. Each tick, average the two orders of moving the observer and the other endpoint. This separates the endpoints even on a curved path. Currents and changes in body shape can still move the center.

| Seed | Observer → seen animal | Normal | Silent | Reversed | Water propulsion blocked |
|---|---|---:|---:|---:|---:|
| 17 | #105 → #444 | 5.75 | −10.02 | −11.67 | 10.25 |
| 17 | #331 → #348 | −0.99 | −0.75 | −0.55 | 1.38 |
| 1321 | #263 → #112 | 21.03 | −0.51 | −7.28 | 8.77 |
| 1321 | #364 → #263 | −5.52 | −2.65 | 10.50 | −2.56 |
| 1322 | #251 → #380 | −2.62 | −5.94 | −13.11 | −2.62 |
| 1322 | #340 → #383 | 4.54 | 3.97 | 7.43 | 0.84 |
| 502223776 | #227 → #351 | −1.04 | −1.16 | −1.28 | −1.04 |
| 502223776 | #203 → #282 | −30.36 | −29.22 | −24.15 | −26.15 |

**None of the eight contacted the named animal during these 300 ticks.** #251 and #227 produced no measured jet or swimmer recoil. #105 progressed farther with water propulsion blocked. A favorable path on its own is weak evidence of swimming toward prey.

### #263 followed #112 and lost it

In the normal run #112 moved 11.45 units away while #263 contributed 21.03 toward it. Removing just the direct response to #112 erased that progress. Blanking the entire image of #112 had nearly the same effect. The closest distance from the edge of a feeding fang cell to the other animal, excluding the projecting point, fell from 45.39 to 22.25 at tick 6,477. With the direct response off it never fell below 43.49. The common window ended at 6,674 and no copy fed on #112. Attractor forces also acted between the animals later in the normal replay.

The positive eye's radial and sideways values (+0.678 and +0.858) were already present in #56, then #219, #263 and its child #364. The other eye had the opposite radial sign. #364 was actually moving away from its parent in the second trial. This is evidence that a heritable response changed an approach. The recording cannot establish selection for that response or learning during life. In the main run #263 took 68.64 from prey against about 170 in fang costs.

### #434 reached #330 at the shore

This separate case was selected **after** seeing a feeding record. In seed 17, #434 first saw #330 at tick 5,992. Resume at 6,000 and observe for 400 ticks. In the extra masked control, blank the winning optical image of #330 for all of #434's responses. Keep #330 in the world. This starts after the original sighting and preserves the history of both animals.

| Copy | Observer contribution through tick 6,162 | Fang cell gap at 6,162 | First meal from #330 | Received by 6,400 |
|---|---:|---:|---:|---:|
| Normal | 15.49 | 0.49 | 6,163 | 50.36 |
| Direct response off | 15.42 | 0.77 | 6,166 | 39.80 |
| Direct response reversed | 14.64 | 1.99 | None | 0 |
| Water propulsion blocked | 3.83 | 15.44 | None | 0 |
| Image of #330 masked | 14.66 | 1.92 | None | 0 |

#330 contributed another 7.82 units to closing the distance in the normal run. There were no measured field forces between the pair before contact. Sight affected the final alignment. Most of the approach survived masking, and removing just the new response still allowed a meal. Across its whole life #434 received 248.21 from two unrelated animals, paid 131.43 for its fangs, had two offspring and relied heavily on light.

### Two siblings with different outcomes

I resumed the tick 6,000 save to tick 8,299. All three earlier meals of #434 reproduced with the original individuals, times and amounts. Two later feeding events gave very different answers in the next 300 ticks. These were chosen retrospectively.

* **#434 and #470** were already 0.42 units apart at the first recorded sighting. They made contact at 8,303 in every copy. #434 received 197.85 normally and 173.36 with direct thrust from this image disabled. Masking the whole image actually increased the payment to 296.94. This second meal needed no visual pursuit.
* **#633 and #601** started close. #633 was born at 8,274 and had seen #601 before the save. Its 13th cell was an eye with radial +0.647 and lateral −0.004, inherited from parent #251 and also present in sibling #434. Normally #633 stayed alongside #601, touched it at 8,379 and fed at 8,467. At tick 8,378 the gap from its feeding fang cell was 2.49. With just the new push from this sighting silenced the gap was 7.49 and it never made contact. Reversing the push, masking the image or blocking propulsion also eliminated feeding through tick 8,599.

The last comparison is the clearest example of **holding position long enough to feed**. The normal replay yielded 73.23 in that window. In the original run, #633 eventually took 96.13 from #601 and 134.95 from a different animal it had never seen before feeding. Its lifetime fang bill was 78.88. The two siblings had the same parent, #251, which got no energy from live prey. The benefit depends on the encounter.

## Four paired worlds

I ran eight full 4× Tidelands worlds with Adaptive rhythms for 18,000 ticks each, using WebGPU and three workers. Each pair used the same seed and differed in the rules. All eight finished with zero removals for unstable physics. The audit reconciled energy from direct strikes and subsequent withdrawals with the animal and cell totals. The new ledgers record the first positive optical image of each victim and the time and amount received, even for a lodged fang.

These counts use **completed lives** of feeding fang owners. Unrelated means the animals have no common founding ancestor through either seed or pollen. This conservative test makes no changes to in-world kin recognition. One pair counts once, regardless of repeated bites. Prior sight requires an image of that individual strictly before the first payment. The interval could be thousands of ticks. This is an opportunity for visual pursuit, not proof.

| Seed | Fang owners | Covered fang costs from unrelated prey | Unrelated feeding pairs | Of those, seen first | Covered costs from those seen first |
|---|---:|---:|---:|---:|---:|
| 17 | 374 → 281 | 8 → 18 | 39 → 38 | 5 → 13 | 2 → 8 |
| 1321 | 472 → 353 | 19 → 21 | 203 → 137 | 4 → 6 | 0 → 0 |
| 1322 | 204 → 252 | 5 → 5 | 14 → 35 | 3 → 9 | 0 → 0 |
| 502223776 | 136 → 116 | 2 → 0 | 7 → 13 | 1 → 1 | 1 → 0 |
| **Rules 203 → 204** | **1,186 → 1,002** | **34 → 44** | **263 → 223** | **13 → 29** | **3 → 8** |

The fraction seen first rose from 4.9% to 13.0%. All eight cases under the new rules covering costs from those prey were in seed 17. Three were founders. The other five shared ancestor #119. Even within a world these observations are correlated. The number of parents covering fang costs from all unrelated prey went from 26 to 25. Including animals still alive puts that comparison at 34 to 41. There were 5,053 and 5,087 births respectively.

**Overall prey intake fell from 0.590% to 0.430% of recorded energy intake**, with declines in three of four seeds. Neither set produced a parent getting most of its food energy from prey. A fang can cover its upkeep while the cost of locomotion, sensory tissue and the rest of the body still depends on other food. The next question is whether repeated encounters repay the extra movement across unrelated families. Compare siblings with identical opportunities, count unsuccessful approaches, and measure chase costs before changing bite power.

## Repeating the checks

The Chrome harness requires WebGPU and Playwright. Use an empty output directory. New runs can diverge. Always compare branches from the same saved opening and verify the initial image, pedigree and actual payments before using an ID from this report.

```sh
out=artifacts/pursuit-replication
mkdir -p "$out/before" "$out/after"
for seed in 17 1321 1322 502223776
do
  node scripts/audit-weapon-returns.mjs "$out/before/w$seed.json" "$seed" 18000 4 203
  node scripts/audit-weapon-returns.mjs "$out/after/w$seed.json" "$seed" 18000 4 204 2400 6000 9000 12000 15000
  node scripts/approach-bearing.mjs "$out/after/w$seed.json.6000.ngz" 300 >"$out/approaches-$seed.jsonl"
done
node scripts/family-pursuit.mjs kin "$out/before" "$out/after"
node scripts/compare-fang-economy.mjs "$out/before" "$out/after"
```

The original ledgers, saves and movies stay local. These commands refer to those specific files.

```sh
d=artifacts/pursuit491
node scripts/family-pursuit.mjs owners artifacts/fangeconomy490/after/w1321.json 289 420 590
node scripts/family-pursuit.mjs pull "$d/family/follow6000.ngz" 346 55 6800
node scripts/family-pursuit.mjs pull "$d/family/follow6000.ngz" 363 235 6800
node scripts/approach-bearing.mjs "$d/after/w1321.json.6000.ngz" 1200 263
node scripts/approach-bearing.mjs "$d/after/w17.json.6000.ngz" 400 --mask 434
node scripts/approach-bearing.mjs "$d/second.ngz" 300 --mask --target 470 434
node scripts/approach-bearing.mjs "$d/second.ngz" 300 --mask --target 601 633
```

For the shore recording, run the following with `arm=normal` and `arm=mask`. Pair the rendered frames by tick. The trace marks the most recent optical ray to the named animal. The gap measures the nearest fang **cell**, so the point can feed while the displayed gap is positive.

```sh
arm=normal
node scripts/record-basin.mjs --resume "$d/after/w17.json.6000.ngz" \
  --camera fixed --x 2114 --y 508 --span 124 --sight-pair 434,330 --bearing "$arm" \
  --width 840 --height 920 --fps 24 --seconds 8.375 --ticks-per-frame 2 \
  --out "$arm.mp4" --metadata "$arm.json"
```

For the open-water clip, use seed 1321, pair 263,112, center (833, 146), span 158, 14.04 seconds and arms `normal` and `silent`. For the sibling clip, use `second.ngz`, pair 633,601, center (2182, 513), span 88, 6.29 seconds and the same two arms. In the captured clips, both centers and the gap matched the independent movement traces at all 201 frames per shore run, all 337 frames per open-water run and all 151 frames per sibling run.
