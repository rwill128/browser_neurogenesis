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

Two selected encounters from full 4× Tidelands worlds under rules 210. Each condition starts at tick zero. Only the named hunter's use of the new signal changes. Existing senses, motion, feeding and every other animal remain active. These are cumulative credits from the named victim, before expenses.

| Seed and hunter | Target | Through tick | Normal | Signal off | No steering from prey | No jaw aiming from prey |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 502223776, #40 | #162 | 380 | 108.17 | 0 | 0 | 131.91 |
| 1321, #81 | #33 | 340 | 68.43 | 0 | 0 | 0 |

The swimmer #40 began with 89.55 units between the sensing fang and the target cell. The first meal at tick 293 paid 42.84. Keeping the ordinary jaw rhythm paid more in this encounter. Jet #81 had neither eyes nor neurons. Its first payment at tick 274 came from the same cell toward which it started steering. It had spent 5.94 on locomotion at that point. A separate socket test in `preyJaw.test.mjs` checks insufficient reach, a rock, depleted motor budget, kin protection and an off-axis target.

## Did the meal change reproduction?

In seed 502223776 a third founder, #85, began 61.98 units from #172. It reached the same cell with the same feeding fang after spending 22.05 energy on motion. Its first bite landed at tick 501. Under rules 210 it drew 254.89 energy from #172 before producing two offspring at tick 660.

I replayed through tick 1,600 with the prey contribution to thrust disabled only in #85. It drew nothing from #172 and produced one offspring at tick 1,116. Removing the entire prey signal gave the same outcome. A separate control let #85 steer, land the bites and debit #172 normally but discarded just those meals before #85 could store them. #85 survived without offspring. Later movements and interactions can diverge after the first changed payment. This measures the outcome of that intervention over a limited interval.

## Whole worlds

Rules 209 and 210 used the same seeds, default adaptive controller and normal-size bodies. Each row pools cumulative observations from tick zero including surviving animals. Outside income excludes immediate family. Coverage means those receipts met the cost of all feeding fangs and self-injury, excluding the rest of the body. A prey-majority parent has at least one offspring and more lifetime intake from live prey than from light and other food combined. These are early measurements of mixed populations.

| Through tick | Rules | Prey share of intake | Fang owners | Fed outside family | Covered outside family | Prey-majority owners | Prey-majority parents |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 3,600 | 209 | 0.309% | 329 | 44 | 22 | 3 | 0 |
| 3,600 | 210 | 0.604% | 300 | 78 | 47 | 9 | 1 |
| 9,000 | 209 | 0.867% | 816 | 325 | 142 | 5 | 0 |
| 9,000 | 210 | 0.792% | 629 | 270 | 127 | 9 | 1 |

The early comparison covers seeds 17, 1321 and 502223776. The longer one covers 1321 and 502223776. Prey share fell from 1.050% to 1.031% in seed 1321 and from 0.633% to 0.518% in seed 502223776. None of the prey-majority descendants reproduced by tick 9,000. The new ability helps some individuals close a gap but the data do not establish a self-sustaining predatory lineage.

## How much a bite can reach

Rules 211 let a feeding fang draw liquid through an open wound from directly connected cells. Both the initial penetration and a lodged fang can draw it. The quantity available from each neighbor depends on the current length, girth, conductivity and damage of the joint. A short, thick connection that moves energy efficiently through a creature can now expose more of it to a bite. No second hop is allowed. Duplicate links expose only the best path to that cell. A cut, disconnected tissue or unbroken armor stops the draw.

Each donor loses its share of the actual payment. Later contacts see the remaining stock. Receipts cannot be spent again during the pass. A depleted cell can still release its stored toxin when liquid flows through it. Mechanical penetration, self-injury and thorn damage still use only the struck cell. Earlier saves retain their original rules.

### Two generations on the shore

These trials used 4× Tidelands, seed 502223776, adaptive movement, standard body size, WebGPU and the same starting conditions within each comparison. The focal animal survived in each replay through tick 1,600. The controls for #178 begin at its birth, leaving the parent's entire approach intact. Forfeit removes the named victim's payment to just the named hunter, while the victim still loses its reserves. The other control removes only the steering force contributed by the prey signal.

| Hunter | Change | Energy received from #172 through tick 1,600 | Offspring by tick 1,600 | First birth |
| --- | --- | ---: | ---: | ---: |
| #85 | None | 557.50 | 2 | 622 |
| #85 | No prey thrust | 0 | 1 | 1,125 |
| #85 | Forfeit | 0 | 0 | — |
| #178 | None | 822.59 | 2 | 1,231 |
| #178 | No prey thrust | 160.69 | 0 | — |
| #178 | Forfeit | 0 | 0 | — |

At tick 501 #85 took 95.54 in its first bite. It had taken 251.21 before the births of #177 and #178. The latter started just 6.31 units from a target cell and first drew from #172 at tick 721. Proximity alone enabled some feeding. Prey-directed motion increased the payoff even for an animal born that close. This is a selected encounter. The replay tests the benefit of an inherited response and does not establish that the offspring learned it.

### Whole-world comparison through tick 9,000

| Seed | Rules | Share from prey | Fang owners | Covered outside family | Majority from prey | Parents with a majority from outside prey |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1321 | 210 | 1.031% | 389 | 81 | 5 | 0 |
| 1321 | 211 | 0.656% | 212 | 33 | 3 | 0 |
| 502223776 | 210 | 0.518% | 240 | 46 | 4 | 1 |
| 502223776 | 211 | 1.479% | 212 | 69 | 11 | 2 |
| Pooled | 210 | 0.792% | 629 | 127 | 9 | 1 |
| Pooled | 211 | 1.066% | 424 | 102 | 14 | 2 |

The last column requires over half of all intake from live prey outside immediate family. Family meals remain in the denominator. Under rules 211, #85 itself took 440.84 energy from #177 and fails this stricter test. Its offspring #178 earned 64.9% of all intake from two outside victims and had two offspring. Its grandchild #475 on a different branch through #347 earned 51.2% from outside prey and also had two offspring. Neither of the two counted parents fed on immediate kin.

Gross prey energy per thousand ticks of living fang tissue rose from 12.85 to 23.54. Total fang exposure fell from 3.97 million to 2.63 million cell ticks. Fewer owners broke even in absolute terms, although the fraction rose from 20.2% to 24.1%. Both 211 runs reconciled all recorded prey transfers and had zero removals for physics instability. These results show that hunting can support reproduction in a particular family. It remains rare, and the poorer outcome in seed 1321 merits a longer comparison across more seeds.

## Holding a turn between decisions

Rules 212 fix a mismatch between movement and sampling. A fang may issue a new command only every two to six ticks. In 210 and 211 it kept the extension command but lost its aiming angle after one tick. A slow socket could spend energy starting a turn, then spend more undoing it. Each fang now retains its own requested angle until its next decision, even when another fang is sampled in between. A decision without usable prey returns it to its inherited motion. Contact reflexes still act each tick. The angle costs local work to reach, obeys the original speed and bend limits, and survives a save. Offspring inherit the control genes only.

In a stationary test with a target 0.95 radians off axis, every tested founder interval (2, 3, 5 and 6 ticks) missed for 18 ticks under 211. Under 212 all four fed on tick five, matching a fang that decided every tick. Blocking the path with rock, protecting the relative, shortening the tooth or exhausting its work budget still prevented the bite.

### A strike across a save

In 4× adaptive Tidelands, seed 1321, #146 turned a fang into the lowest cell on #158’s outer ring. The three payments at ticks 274, 275 and 277 totaled 65.99 energy. The same founder took zero from #158 through tick 360 under 211. In two separate replays under 212, removing only #146’s prey-directed thrust or only its prey-directed jaw aim also yielded zero. This encounter shows that both actions mattered here. It does not demonstrate learning.

A separate 212 run with the default floor on and zero introductions saved at tick 273. A fresh WebGPU process reproduced all six pending angles, their actual bends and #146’s receipts through tick 291.

### Four paired Tidelands worlds

All comparisons used full 4× adaptive WebGPU worlds with introductions off. The two 9,000-tick tests used the pilot motor change. The two additional seeds ran through tick 6,000 with the save support included. No bodies were removed for numerical instability. After the trajectories diverge, compare totals by world. IDs in the two populations can refer to different animals.

* Prey share includes all live prey energy, including family meals, divided by total intake.
* Owners paid for at least one feeding fang. Outside excludes parents, children and siblings. Contact counts owners that made outside contact, fed counts those that received energy, and 3+ counts owners that fed on at least three distinct outside animals. These include partial lifetimes. Contact alone tells us nothing about pursuit.
* Covered counts owners whose outside receipts paid all fang operating costs and self-wounds. Majority parents reproduced and obtained over half their total intake from outside prey.
* Self and net are energy per 1,000 ticks of living fang tissue. Net subtracts operating costs and self-wounds from outside receipts. It excludes costs elsewhere in the body, such as locomotion.

| Seed | Ticks | Rules | Prey share | Owners | Contact | Fed | 3+ | Covered | Majority parents | Self | Net |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1321 | 9000 | 211 | 0.656% | 212 | 63 | 58 | 5 | 33 | 0 | 8.74 | -10.34 |
| 1321 | 9000 | 212 | 2.894% | 318 | 156 | 153 | 33 | 91 | 2 | 18.63 | -1.33 |
| 502223776 | 9000 | 211 | 1.479% | 212 | 94 | 93 | 26 | 69 | 2 | 3.59 | +12.59 |
| 502223776 | 9000 | 212 | 1.989% | 265 | 138 | 134 | 30 | 100 | 7 | 6.21 | +17.19 |
| 17 | 6000 | 211 | 1.084% | 162 | 62 | 59 | 10 | 40 | 1 | 4.51 | +0.51 |
| 17 | 6000 | 212 | 1.499% | 156 | 56 | 56 | 6 | 33 | 0 | 8.48 | +0.91 |
| 1467904446 | 6000 | 211 | 1.028% | 277 | 69 | 66 | 10 | 38 | 1 | 14.79 | -15.37 |
| 1467904446 | 6000 | 212 | 1.561% | 305 | 96 | 93 | 18 | 58 | 1 | 17.64 | -12.76 |

All four worlds gained prey share and improved net energy per fang tick. Self-wounds rose in all four too. In 17, fewer owners covered their costs and the count feeding on at least three victims fell. In 502223776, counting only lives that ended before tick 9,000 reverses the net comparison (+15.84 to +9.85). Survival and reproductive success over many generations remain open questions.

To reproduce the individual comparison, use the commands below and repeat the 212 run with `--mode no-thrust` and `--mode no-jaw`. For the table use the audit commands below with rules 211 and 212, saving each time horizon in separate directories. Run `node scripts/fang-encounters.mjs DIR` for costs and unique victims, then `node scripts/compare-fang-economy.mjs DIR_211 DIR_212` for diet and reproduction.

```sh
node scripts/prey-course.mjs --rules 211 --seed 1321 --ticks 360 --id 146 --target 158 --mode normal
node scripts/prey-course.mjs --rules 212 --seed 1321 --ticks 360 --id 146 --target 158 --mode normal
```

## Reproduction commands

Run from the project root with Chrome WebGPU. The default trial uses rules 210. Use each of the modes `normal`, `off`, `no-thrust`, `no-jaw` for individual comparisons. The survey records the first positive payment per pair only if there were at least two recent motor samples directed at that animal. Approaches can switch target cells. Keep the selective survey separate from the whole-world ledger.

```sh
node scripts/prey-course.mjs --seed 502223776 --ticks 1800
node scripts/prey-course.mjs --seed 502223776 --ticks 380 --id 40 --target 162 --mode normal
node scripts/prey-course.mjs --seed 1321 --ticks 340 --id 81 --target 33 --mode no-jaw
node scripts/record-basin.mjs --rules 210 --controller adaptive --scale 4 --habitat tidelands --seed 1321 --camera fixed --x 812 --y 1617 --span 61 --width 720 --height 960 --start 183 --fps 30 --seconds 5.2 --ticks-per-frame 1 --bites --prey-pair 81,33 --prey-mode normal --out artifacts/strike.mp4 --metadata artifacts/strike.json
for mode in normal no-thrust forfeit; do
  node scripts/prey-course.mjs --rules 210 --seed 502223776 --ticks 1600 --id 85 --target 172 --mode "$mode"
done
for mode in normal no-thrust forfeit; do
  node scripts/prey-course.mjs --rules 211 --seed 502223776 --ticks 1600 --id 85 --target 172 --mode "$mode"
  node scripts/prey-course.mjs --rules 211 --seed 502223776 --at 622 --ticks 978 --id 178 --target 172 --mode "$mode"
done
mkdir -p artifacts/{before,after,draw}
for seed in 1321 502223776; do
  node scripts/audit-weapon-returns.mjs artifacts/before/w$seed.json $seed 9000 4 209
  node scripts/audit-weapon-returns.mjs artifacts/after/w$seed.json $seed 9000 4 210
  node scripts/audit-weapon-returns.mjs artifacts/draw/w$seed.json $seed 9000 4 211
done
node scripts/compare-fang-economy.mjs artifacts/before artifacts/after
node scripts/compare-fang-economy.mjs artifacts/after artifacts/draw
```
