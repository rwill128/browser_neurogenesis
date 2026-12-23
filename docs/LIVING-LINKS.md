# When a limb takes the hit

Checkpoint 464 adds rules 183 to new worlds. Older saves retain their original mechanics. In **Natural**, zoom past 48% and use **Find an organism → Living links**. Try **Complete outer ring**, **Frayed link** or **Severed brace**. The last option needs a recent tear where both endpoints remain on the same animal. Pair any of these with a tissue filter.

## A new perimeter at birth

![Parent 237 with open arms and offspring 276 with a six-sided loop through the corresponding purple cells](images/living-links-birth.png)

At tick 4,752 in 4× Tidelands, six sites on #237 had no links across their row. In #276 the corresponding six sites formed a closed loop. The parent had already grown five other cells. The two pictures show their living poses at the same tick, fitted separately. Both animals had an inner ring. Look at the outer purple cells.

A mutation can add or remove a whole row of connections, or change a single span. Rotation and reflection can carry the organs and link material together. An individual copy can diverge. Dividing a ray can split a perimeter segment to admit the new arm. The proposed links must fit, satisfy the length limits and clear the other cells. Irregular bodies can still grow ordinary branches and braces. Pollen can transfer a link's material when both endpoints belong to a shared inherited tract.

## What changes in a fight

A fang or thorn meets the first reachable cell, filter or strand along its projected tip. Its own supporting link is exempt. A different limb of the same animal can get in the way. An open gap can expose a cell behind it. A link absorbs the load at the actual hit position and transfers it to its two ends. The attacker can spend energy pressing the tip, experience recoil and wear the weapon. It gets no food from cutting a link.

- **Blue** shows remaining coating. A strike wears it before doing structural damage. A gold flash locates the hit. Strands fray at the deepest wound and carry less tension and energy. A partial cut can tear under stretch. A complete cut needs no extra pull.
- **Amber ends** pull apart for 24 ticks when another route keeps the cells together. Otherwise the separated branch is shed. Regrowth follows the existing repair process and costs energy. The brief recoil is a display event included in recordings. Reloading a world preserves the broken mesh and repair state and starts with no pending recoil animation.
- **Orange barbs** wound on impacts that dissipate energy. Pressing two stationary surfaces together provides no cutting work. Charged tips show pink. A violet flash marks contact, even when armor absorbs it. The barbs have no feeding channel. Venom comes from a finite supply refilled at the expense of the two connected cells.
- **Green links** claim the same limited sunlight as nearby chloroplasts, including their own. The exposed length matters. Stretching beyond resting length adds no pigment. Dark water, shadows, damaged fibers, barbs and coating reduce the yield.

Thickness, flexibility, conductivity, armor, barbs, venom capacity and photosynthetic tissue are separate inherited values. Thickness affects clearance and strength. Flexibility controls axial stiffness while the existing pivot trait controls bending. Transport depends on thickness, conductivity, distance, branching and injury. The inspector reports the ongoing cost of maintaining all the links at their current resting lengths. Growing tissue, repairing it and replenishing venom have separate costs.

## One cut changed where an animal drifted

In a CPU replay of 4× Tidelands seed 1322, #177 struck its parent #153 with a fang. One support frayed at tick 1,075 and tore at 1,076. A second was cut through at 1,100 and removed at 1,101. There were 18 fang contacts between this pair by tick 1,250. The parent kept all nine cells.

The replay control suppressed only the structural damage from that second finishing blow. Tip position, work, contact, recoil and the first break were unchanged up to the intervention. Later movement was free to diverge.

| Observation for #153 | Ordinary run | Final cut suppressed |
| --- | ---: | ---: |
| Links at tick 1,250 | 13 | 14 |
| Center at tick 2,100 | 639, 1041 | 800, 1169 |
| Lifetime sunlight intake by 2,100 | 759.21 | 546.79 |
| Particle intake by 2,100 | 15.47 | 15.47 |
| Reserves at 2,100 | 287.16 | 88.10 |
| First tick absent | 2,622 | 2,253 |

The animal with the missing brace survived 369 ticks longer in this encounter. Both produced one brood. A single replay cannot establish that losing a brace generally helps. In another CPU control, 4× Archipelago seed 1338, #44's own thorn cut a support at tick 496. Removing just that wound prevented loss of a neuron and 28.29 energy at tick 497.

## Which shapes lasted

![Six selected descendants at tick 24000 with seven-sided outer loops, branching limbs and an open filter](images/living-links-survivors.png)

The pictures favor distinct examples with many links. The counts below cover every living body. Both worlds used adaptive control, hardware WebGPU and three helper workers. No physics removals were reported.

| Tidelands | Tick | Living | Cells | With 12+ cells | With cross-links beyond the shoulders | Complete rings | Highest generation |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 4× seed 1321 | 0 | 176 | 2,124 | 88 | 11 | 9 | 0 |
| | 4,752 | 106 | 1,602 | 79 | 5 | 5 | 4 |
| | 12,000 | 156 | 1,972 | 82 | 8 | 8 | 9 |
| | 18,000 | 190 | 2,599 | 124 | 31 | 31 | 11 |
| | 24,000 | 226 | 3,254 | 146 | 68 | 56 | 13 |
| 8× seed 1322 | 0 | 704 | 8,237 | 318 | 47 | 29 | 0 |
| | 6,000 | 183 | 2,124 | 77 | 3 | 2 | 6 |
| | 12,000 | 178 | 1,894 | 59 | 5 | 1 | 10 |

In the 4× world, 36 of the 56 ring carriers at tick 24,000 shared the same seven inherited sites. Across 654 comparable direct births there were six increases and five decreases in the number of cross-links on matched rows. At tick 21,884 offspring #897 had six of its parent #697's seven perimeter links. Counting carriers as independent inventions would overstate the evidence.

At tick 24,000 every living animal was a descendant. The run saw 806 births and 756 deaths. Only 18 of 193 structural breaks occurred within one tick of an observed direct cut to that same link. Five of those 18 kept every cell attached. The others shed 18 cells in total. These are timing associations. Endpoint injury, later strain and repeated contacts confound attribution. The 8× world had 408 births and 934 deaths by tick 12,000. Its one remaining ring illustrates how different the two populations were. Scale and seed both changed.

The study counts complete rows in the inherited angular order with all the corresponding cross-links still present. The finder walks an actual loop through at least three living arms beyond their bases, independent of ray numbering. In #715 two cells on the seven-sided ring had lost their inward supports. The loop itself held them. Both measurements counted this body, giving 56 matches when loading the tick 24,000 save.

![The seven green segments of #715 close the loop even without inward connections at the upper left and lower right](images/living-links-715.png)

## Limits and performance

Each link has one shared coat and remembers its deepest notch. Separate distant cuts cannot be summed into a deeper puncture. An active bud reserves clearance at the widest possible size until it gets material. Sunlight is sampled at one midpoint per green link. The inspector estimates demand from displayed lengths because the recording omits resting lengths. The solver uses resting lengths as a cap.

On this Mac the alternating 8× comparison against checkpoint 463 used 100 warmup ticks and 240 measured ticks per world. Throughput fell from 50.7 to 44.2 ticks/s with mean cell counts of 7,954 and 7,946. The 95th percentile rose from 23.2 to 25.9 ms. This measures the full changes in both mechanics and workload with rendering off. The viewer adds eight bytes per spring and sparse injury marks.

Two questions remain. Does the successful seven-arm arrangement spread because it collects light, because it survives damage, or because of another inherited trait? How often does opening a gap improve access to food enough to offset exposure? Compare near relatives with the same site identities, include self-injuries, and separate short-term survival from reproduction.

The full Node suite passed 4,144 tests with 44 skips. After correcting the finder for the two missing supports on #715, 83 focused tests passed with three skips. The app loaded and advanced both the tick 4,752 and tick 24,000 saves in Chrome.

## Reproduce

Use the repository's Chrome setup with Playwright and WebGPU. The CPU replay and the WebGPU populations are distinct trials. The save flag writes resumable worlds at each requested sample. Use a new output directory for each run.

```sh
node scripts/study-links.mjs --first-ring --seed 1321 --ticks 12000 --out artifacts/links464/family
node scripts/study-links.mjs --seed 1321 --ticks 0,4752,12000,18000,24000 --save --out artifacts/links464/series
node scripts/study-links.mjs --seed 1322 --scale 8 --ticks 0,1200,6000,12000 --out artifacts/links464/big
node scripts/audit-link-strikes.mjs --seed 1322 --ticks 2700 --follow 153
node scripts/audit-link-strikes.mjs --seed 1322 --ticks 2700 --follow 153 --omit 1100:177:2:153:8
node scripts/record-basin.mjs --cpu --rules 183 --scale 4 --seed 1322 --controller adaptive --habitat tidelands --camera follow --follow 153 --span 32 --start 1040 --seconds 7 --width 1280 --height 800 --ticks-per-frame 1 --fps 16 --out artifacts/links464/cut.mp4
node --test node-harness/tests/link*.test.mjs
```
