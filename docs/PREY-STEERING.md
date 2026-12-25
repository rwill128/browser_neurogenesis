# Can a moving fang catch prey?

In a new adaptive or genetic world choose **Ecosystem → Watch chase**. The coral brackets mark the target cell and the arrow at the fang shows the prey contribution to the last movement command. The tracker requires repeated commands, movement of the body and fang toward the original target and a shrinking gap to the same cell. Currents can contribute. Inspect **Organism → Inherited rhythm → Prey steering** for the animal's settings.

## What an animal can do

Rules 210 add a switch and three independently inherited weights. On a fresh motor decision, the nearest working feeding fang and eligible foreign cell within 96 world units supply a displacement and the cell's incoming velocity. A fang that spares kin skips close relatives and similar surfaces. Passive thorns supply no signal. Like the mouth signal, this works in darkness and through rock. Physical contact still requires a clear path. Targeting uses the opening spatial grid so an earlier worker completing its turn cannot give a later animal advance knowledge.

- Lead projects the cell's current displacement per tick over −30 to +30 ticks.
- Approach pulls the command toward that bearing or pushes it away. Cross weights its perpendicular. Both range from −1 to +1.
- A swimmer, jet or foot must deliver the force. A mixed feeder shares one bounded thrust between prey, food and the rest of its rhythm. Learned corrections and jet mounting offsets still apply.
- A positive approach can turn and extend the selected fang toward the target's current position when close. The rotation is limited by the socket, available work and motion per tick. Armor, recoil, intervening tissue and self-wounds still apply. Steering away leaves the ordinary bite response intact.

The initial switch has an 80% chance of being on. Independently, 80% of initial weight sets favor approach, with modest cross and 6–18 ticks of lead. Offspring can change each setting or inherit it through either parent. Both recorded examples below are founders. They demonstrate that these responses can work without waiting generations for a useful combination. They do not show that learning or natural selection produced the response.

## Controlled replays

Two selected encounters from full 4× Tidelands worlds. Each condition starts at tick zero. Only the named hunter's use of the new signal changes. Existing senses, motion, feeding and every other animal remain active. These are cumulative credits from the named victim, before expenses.

| Seed and hunter | Target | Through tick | Normal | Signal off | No steering from prey | No jaw aiming from prey |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 502223776, #40 | #162 | 380 | 108.17 | 0 | 0 | 131.91 |
| 1321, #81 | #33 | 340 | 68.43 | 0 | 0 | 0 |

The swimmer #40 began with 89.55 units between the sensing fang and the target cell. The first meal at tick 293 paid 42.84. Keeping the ordinary jaw rhythm paid more in this encounter. Jet #81 had neither eyes nor neurons. Its first payment at tick 274 came from the same cell toward which it started steering. It had spent 5.94 on locomotion at that point. A separate socket test in `preyJaw.test.mjs` checks insufficient reach, a rock, depleted motor budget, kin protection and an off-axis target.

## Whole worlds

Rules 209 and 210 used the same seeds, default adaptive controller and normal-size bodies. Each row pools cumulative observations from tick zero including surviving animals. Outside income excludes immediate family. Coverage means those receipts met the cost of all feeding fangs and self-injury, excluding the rest of the body. A prey-majority parent has at least one offspring and more lifetime intake from live prey than from light and other food combined. These are early measurements of mixed populations.

| Through tick | Rules | Prey share of intake | Fang owners | Fed outside family | Covered outside family | Prey-majority owners | Prey-majority parents |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 3,600 | 209 | 0.309% | 329 | 44 | 22 | 3 | 0 |
| 3,600 | 210 | 0.604% | 300 | 78 | 47 | 9 | 1 |
| 9,000 | 209 | 0.867% | 816 | 325 | 142 | 5 | 0 |
| 9,000 | 210 | 0.792% | 629 | 270 | 127 | 9 | 1 |

The early comparison covers seeds 17, 1321 and 502223776. The longer one covers 1321 and 502223776. Prey share fell from 1.050% to 1.031% in seed 1321 and from 0.633% to 0.518% in seed 502223776. None of the prey-majority descendants reproduced by tick 9,000. The new ability helps some individuals close a gap but the data do not establish a self-sustaining predatory lineage.

## Reproduction commands

Run from the project root with Chrome WebGPU. Use each of the modes `normal`, `off`, `no-thrust`, `no-jaw` for individual comparisons. The survey records the first positive payment per pair only if there were at least two recent motor samples directed at that animal. Approaches can switch target cells. Keep the selective survey separate from the whole-world ledger.

```sh
node scripts/prey-course.mjs --seed 502223776 --ticks 1800
node scripts/prey-course.mjs --seed 502223776 --ticks 380 --id 40 --target 162 --mode normal
node scripts/prey-course.mjs --seed 1321 --ticks 340 --id 81 --target 33 --mode no-jaw
node scripts/record-basin.mjs --rules 210 --controller adaptive --scale 4 --habitat tidelands --seed 1321 --camera fixed --x 812 --y 1617 --span 61 --width 720 --height 960 --start 183 --fps 30 --seconds 5.2 --ticks-per-frame 1 --bites --prey-pair 81,33 --prey-mode normal --out artifacts/strike.mp4 --metadata artifacts/strike.json
mkdir -p artifacts/{before,after}
for seed in 1321 502223776; do
  node scripts/audit-weapon-returns.mjs artifacts/before/w$seed.json $seed 9000 4 209
  node scripts/audit-weapon-returns.mjs artifacts/after/w$seed.json $seed 9000 4 210
done
node scripts/compare-fang-economy.mjs artifacts/before artifacts/after
```
