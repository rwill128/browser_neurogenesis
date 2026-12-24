# What does a thorn earn?

Checkpoint 488 measures existing rules 201. The experiments run in private copies. No prices, contact rules, genes or starting populations changed in the ordinary simulator.

## Follow the food

In the [six-armed family](SHAFT-FORKS.md), #253 lived from tick 2,690 to 4,014 in 4× Tidelands seed 17. Its 18 dry thorns incurred 602.00 in ordinary upkeep, 5.33 for chemical protection, 22.74 for maintaining the points and 2.35 for toxin resistance. **632.43 energy, zero external cell contacts, zero link cuts, zero food from the thorns.** It had two children. The later success of mouths on those branches tells us little about the value of the original points.

I ran four full 4× Tidelands worlds for 18,000 ticks apiece with adaptive rhythms, WebGPU and parallel workers. There were 704 founders, 5,242 births and zero removals for unstable physics. The lifetime sample includes only owners that died by the cutoff. It favors shorter lives. It includes organs grown during life and those shed before death, counting each actual cell that paid upkeep once. A silent thorn allele on another tissue doesn't count.

| Seed | Thorn owners at start | At tick 9,000 | At tick 18,000 | Thorns on owners followed through death | Wounded another animal |
|---|---:|---:|---:|---:|---:|
| 1321 | 27/176 | 57/286 | 27/404 | 349 | 61 |
| 1322 | 33/176 | 13/349 | 37/596 | 255 | 21 |
| 17 | 32/176 | 97/306 | 193/701 | 1,488 | 340 |
| 502223776 | 29/176 | 12/231 | 29/375 | 162 | 13 |

The share fell in three worlds. Seed 17 contributed two thirds of all the thorns in the lifetime sample. Its success can reflect other inherited traits or favorable habitat. Nearby relatives share both, so these observations are clustered.

Thorns draw **zero direct income**. A wound can shed a particle if 40% of the loss amounts to at least 0.25 energy and the world can place it. The audit matches the actual impulse to the particle, then follows it to mouth and feeding-link uptake. An adjacent link barb using the same endpoint cannot claim the wound. Each receipt is attributed to the point that produced the fragment, including food set aside for offspring. A filter catch alone stays separate.

| Energy for the 2,254 thorns on 666 completed lives | Units |
|---|---:|
| Ordinary cell upkeep including renewal | 225,314 |
| Chemical protection and affinity | 4,246 |
| Maintaining the points | 9,623 |
| Toxin resistance | 5,674 |
| Making and replenishing venom | 2,822 |
| Cleaning | 650 |
| **Total tracked running cost** | **248,328** |
| Injury to own tissue, separate from upkeep | 30,345 |
| Energy removed from other animals | 59,202 |
| Of that, from parents, offspring or siblings | 22,473 |
| Wound particles eaten by the owner | 4,355 |
| Wound particles eaten by others | 9,479 |
| Wound particles caught in the owner's filter | 84 |

Totals use unrounded amounts. Ordinary upkeep also applies to the cell if it serves a different purpose. The comparison excludes construction, supports, armor, whole-body movement, lost opportunities to grow other organs, changes in access to light and any later meals from a victim's corpse.

* For 119 of 2,254 thorns (5.3%), the owner's intake of wound particles covered the point and venom costs. At 109 it also covered cleaning and toxin resistance. At **four** it covered all listed running costs. Pooling across each owner's thorns, 49 of 666 owners covered point and venom costs, 39 covered the additional cleaning and resistance, and none covered all listed costs.
* Including animals still alive at the cutoff gave 13 of 3,199 thorns covering all listed costs so far, and zero of 999 owners covering the whole set. There may still be value in defense or removing competitors.
* For comparison, 124 of 2,820 feeding fangs on completed lives covered their tracked running cost from live prey, 145 including seeds. That bill includes extension, turning, contact work and repair. This is gross food against running costs before self-injury. The first survey measured self-injury for thorns only. The current script also counts it on fangs.

## How often does a touch matter?

Only **457 of 2,254** thorns reached another animal's cells. 435 took energy from at least one victim and 294 did so outside the immediate family. Including coating wear, link damage and filter cuts, 466 affected another animal in at least one of those ways. Self-injury hit 111 of 666 owners. In 75 cases it exceeded the energy their thorns removed from all other animals combined.

The denominator matters. A contact begins when the projected point reaches an external cell as its first unobstructed target. Consecutive ticks against the same cell count as one episode. This excludes inactive tips, rocks, intervening tissue and a bump between the cell bodies alone.

Of 2,714 such episodes, 2,224 (82%) drained some energy. 1,757 drained at least one unit and 986 had a single hit that took at least 1% of the victim's then-current reserves. Among the 490 episodes with no withdrawal, 276 had no mechanical load and 199 wore coating. The remaining 15 registered load without measurable wear or withdrawal. Across 102,664 individual contact ticks, 50,955 drew energy. A stationary or separating thorn supplies no cutting work. Ordinary collision response can already have arrested the approach before this check.

A thorn's angle is inherited relative to the supporting joints. Its owner cannot time an extension. A fang can extend and turn. The solver checks the first obstructing cell, link or membrane, but two projected weapon tips can pass through one another. A longer fang can reach tissue without its own cell ever coming within stabbing distance.

## What difference did the points make to their owners?

I replayed each animal separately from the same world and checked its opening pose, local energy, venom, world random state and body energy. The comparison suppressed that animal's projected thorns from the start of the contact tick. It retained cell bodies, upkeep, venom synthesis, fangs and barbed links. Unused venom needs less replenishment. Both worlds kept running for 360 ticks. A sham run of seed 17 reproduced the original observations.

**Starting with a thorn strike.** Of 213 owners in eight saved worlds, ten had an external contact with mechanical work in the next 240 ticks. Seven removed energy from another cell. With thorns active, six ended with more energy, two with less and two tied. Both versions had the same nine survivors and one birth. No victim of a feeding fang was in this group. Eight of the ten came from two worlds. This measures use of an existing structure over a short interval.

**Starting with an incoming fang.** Across the same saves plus three later snapshots I found five cases in 360-tick search windows. In four, the nearest attacker cell was beyond even the maximum possible reach of any thorn at first contact. Positive gaps assume free aim and full support. A negative gap still requires alignment and a clear path.

| Seed and defender | Gap | Energy taken by fangs normally | With defender's thorns suppressed |
|---|---:|---:|---:|
| 1322 #192 | −1.20 | 21.62 | 21.62 |
| 1322 #287 | 13.57 | 61.60 | 61.60 |
| 23 #245 | 1.59 | 0.005 | 0.005 |
| 1321 #262 | 1.83 | 14.55 | 12.83 |
| 23 #467 | 1.05 | 33.22 | 33.22 |

None of the five defenders landed a thorn strike with measurable force during follow-up. None lost less to bites with points present. The sample is small and conditioning on incoming contact misses any attack prevented beforehand. There is no demonstrated reproductive advantage here.

**Blocking only self-strikes.** In seed 23, #394 inflicted 50.50 damage on #401, lost 49.22 to itself and ended with 438.13 energy. Suppressing all its points left 491.62. Suppressing only its own inward collisions left **527.42** while still inflicting 48.88 damage. The original obstruction stayed in the way. Movement and subsequent encounters changed too, so the 89.29 difference includes more than avoided wounds. This one example was selected because it hurt itself.

## Next experiment

Test whether a point can protect the tissue behind it by physically intercepting an incoming fang. Measure prevented feeding, harm to the owner and close relatives, and offspring over full lives. Separately test whether the same material can grow as a smaller protrusion on an existing cell. Ordinary cell upkeep was 91% of the bill. Raising damage on every touch risks amplifying the already large cost of striking relatives and oneself.

## Reproduce

Run from the project root with the Chrome WebGPU harness and Playwright available. Use fresh output paths. The report prints completed lives and then the full sample including survivors. The harness checks live-prey receipts and the simulation's existing point, motor and drive ledger independently of the per-cell observations.

```sh
mkdir -p artifacts/returns
for i in 1321 1322 17 502223776; do
  node scripts/audit-weapon-returns.mjs artifacts/returns/w$i.json "$i" 18000 4 201
done
node scripts/report-weapon-returns.mjs artifacts/returns/w*.json
THORN_SHAM=1 node scripts/trial-thorn-defense.mjs artifacts/forks487/seed17/3474.ngz 360 5 240
THORN_THREAT=1 node scripts/trial-thorn-defense.mjs artifacts/forks487/seed1322/4220.ngz 360 5 360
THORN_OWN_ONLY=1 node scripts/trial-thorn-defense.mjs artifacts/forks487/further/seed23/6517.ngz 360 1 10
node --test node-harness/tests/weaponAudit.test.mjs
```

The inputs are local saves from the [fork survey](SHAFT-FORKS.md). The eight seed/tick pairs were 17/3474, 1321/2421, 1322/4220, 502223776/10332, 42/1482, 1323/4400, 1324/1366 and 23/6517. Additional incoming-fang searches used 1321/5669, 42/9648 and 23/7568.
