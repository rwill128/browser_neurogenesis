# When does a feeding fang pay for itself?

Checkpoint 489 adds a per-cell accounting of feeding fangs and physical contact between fangs and thorns. A feeding fang withdraws food from living tissue or seeds. A fixed thorn can cause a wound and deflect an incoming tooth. Its owner can sometimes eat the debris later.

**The main loss comes before striking.** In four new 4× Tidelands worlds, only 74 of 2,506 fangs (3.0%) paid their tracked costs and self-injury from living prey. Seeds raised the count to 92 (3.7%). More than half never came within reach of a foreign cell. Once a fang actually reached tissue, 4,645 of 5,381 contact episodes paid something.

I ran four seeds for 18,000 ticks each under both rulesets. Each group began with 704 founders. Rules 201 produced 5,241 births and rules 202 produced 4,970. Neither group lost bodies to unstable physics. Both groups include every region and use adaptive rhythms, WebGPU and workers. The percentages below apply to cells on owners followed through death, including cells that grew or were shed along the way.

## Where feeding fails

In the fresh rules 201 baseline, **1,529 of 2,796 feeding fangs went their whole observed lives without another animal's cell ever coming within maximum reach**. Those cells alone cost 176,996 energy. At the other end of the sequence, 436 of the 463 fangs that actually contacted tissue took food. Even a meal could be small. Only 114 took enough from live prey to cover both their running costs and the injuries they inflicted on themselves.

The table counts each fang at most once per row over the owner's completed life. A close approach can be to any animal, including a relative. The first five checks use the live geometry at the time of the strike, before the solver chooses the first obstacle. They allow the observer to distinguish position, power, support, aim and extension.

| Feeding fangs | Previous rules 201 | New rules 202 |
|---|---:|---:|
| All with measured upkeep | 2,796 | 2,506 |
| Another animal’s cell inside maximum reach in any direction | 1,267 | 1,196 |
| Power available during a close approach | 1,249 | 1,182 |
| Supporting joints also allow a projection | 1,210 | 1,150 |
| Full extension on the current axis would intersect | 754 | 727 |
| Actual extension intersects before checking obstacles | 675 | 619 |
| Reached another animal’s cell after obstructions and kin checks | 463 | 454 |
| Took food from a living animal | 436 | 434 |

Of the fangs that projected into another cell's space without ever resolving a cell strike, 206 of 212 under rules 201 and 159 of 165 under rules 202 withheld at least one attack on a relative or surface match. A similar stranger can trigger recognition. Those counts cannot establish why each individual attempt failed. Folded tissue, intervening joints, mucus filters and rocks also matter.

Count consecutive strike ticks on the same target cell as one episode. In rules 201, 5,584 of 6,550 episodes removed energy. Of 49,310 contact ticks, 13,789 had no mechanical load. In 4,238 more, load did no cutting work. A fang can also stay lodged and feed after the first wound. Feeding through an existing hold counts as income separately from the strike episode.

## What goes into the bill

| Across fangs on completed lives, in energy units | Rules 201 | Rules 202 |
|---|---:|---:|
| Ordinary cell upkeep and renewal | 314,572 | 299,201 |
| Chemical protection and dye affinity | 10,095 | 8,253 |
| Extension and turning | 15,094 | 13,265 |
| Pushing against a contact | 792 | 666 |
| Toxin resistance | 10,383 | 9,538 |
| Cleaning | 307 | 540 |
| Repair | 3,689 | 3,699 |
| **Total tracked running cost** | 354,931 | 335,162 |
| Self-inflicted losses, additional | 21,613 | 32,084 |
| **Live prey** | 48,089 | 37,937 |
| Of that, from a lodged fang | 6,213 | 3,716 |
| Of that, from immediate family | 11,858 | 7,432 |
| **Seeds** | 9,039 | 6,782 |

Gross prey includes food reserved for offspring. Feeding through a hold and feeding from immediate family can overlap. The wound ledger records energy removed at the time of injury. The rest of the diet, joint maintenance, growth, locomotion, armor, ordinary toxin production, detoxifying incoming venom and the cost of forgoing another organ are outside this comparison. Replacing a fang with a mouth would still require maintaining a living cell.

| Break-even checks | Rules 201 | Rules 202 |
|---|---:|---:|
| Fangs covering just motor, pushing, resistance, cleaning, repair and self-injury from prey | 358 | 348 |
| Fangs covering all running costs from prey before self-injury | 120 | 79 |
| Fangs covering all running costs and self-injury from prey | 114 | 74 |
| Same, excluding income from immediate family | 86 | 60 |
| Fangs covering all running costs and self-injury from prey plus seeds | 134 | 92 |
| Owners studied | 1,090 | 913 |
| Owners covering their combined fang costs and self-injury from prey | 36 | 17 |
| Same, including seeds | 46 | 19 |

The owner rows pool all actual fangs, including those added during growth and lost to damage. One productive fang can carry several idle ones. Immediate family includes parents, children and siblings through either parent. More distant relatives and animals with similar inherited surfaces remain in the outside-family column.

**High intake can coexist with reproductive failure.** In seed 502223776 under rules 201, #213's five fangs took 2,901.5 from live prey outside its immediate family and 92.3 from seeds against 1,258.4 in bills. It had no observed offspring. In seed 1321, #740's two fangs collected 1,141 from live prey against 542 in bills. It had two children. Of the 36 owners whose combined fangs covered their bill and self-injury from prey, 28 had observed offspring. These observations leave open whether each parent would have reproduced without its fangs.

### Two very different animals in the new world

In seed 17, founder #33 earned 1,224 energy on four fangs against 880 in bills and never wounded itself. Its prey were #120, #217 and #336. It had one observed child.

The showier attacker #225 grew or replaced nine fang cells over its life. Its fangs collected 204 from animals, of which 112 came from immediate family. They cost 1,021 to operate and inflicted **4,106** in self-injury. One did 1,348 damage to its owner and never collected a meal. The animal still produced two observed children. Counting all fang-bearing descendants as successful predators would hide this distinction.

Even removing the self-injury line from the ledger leaves only 79 profitable fangs under rules 202. Preventing those injuries in the simulation could also change later encounters and survival. That requires a separate replay.

## What changed in new worlds

* A cell with a different primary function can grow a short, dry point. It needs the inherited thorn switch and a resting bias above 0.55. These genes were already present in the plans, so some founders carry points immediately. Repeated or mirrored organ rows can express them together. A local exception can lose one. On an ordinary tissue, the bias controls whether the point appears. There is no timed attack.
* At full support the outer edge reaches 1.75 cell radii from the center, compared with 2.2 for a dedicated thorn. The host keeps its normal metabolism. The point adds 5–10% of its host's base cost according to thickness, plus actual cleaning. Adhesive or coating debris can foul the host too. Dedicated thorns retain their mass and can make venom. Their basal rate is 35% of the prior rate. They still pay to maintain the tip, handle toxins and replenish venom. These are initial tuning choices.
* Both kinds of thorn inherit the per-site **Spare kin** setting. An enabled point withholds injury to its own folded tissue, immediate relatives and surface matches. The protected surface still obstructs whatever is behind it. This makes self-injury and family damage optional through evolution.
* A projecting fang can meet the flank or end of an exposed thorn before it reaches the animal. The two supports take the reaction at the crossing, including twist and sliding friction. The fang pays for its motor work and can wear. Neither side can stab through the crossing on that strike. A hard push makes an ivory spark in Natural view with Bite feedback at 125% zoom or closer. Find a short point under **Find an organism → Fangs and defense → Projected surface thorn**.
* Old saves retain their simulation rules. Fang strength, range, feeding efficiency and costs are unchanged. Only the private audit runs the extra search for potential targets.

### Does interception actually help?

I replayed four naturally occurring contacts in seed 17, starting with the first four attacker–defender pairs where a projecting fang met a thorn under load with a cell of the same defender behind it. The control disables only that directed pair's interceptions from the selected tick. The rest of the world continues to run. Both copies began each 120-tick comparison with identical positions, previous positions and reserves for those two animals.

| First tick | Attacker → defender | Defending point | Direct contact ticks, active / disabled | Energy taken, active / disabled |
|---:|---|---|---:|---:|
| 4,077 | #225 → #311 | Dedicated | 14 / 47 | 1.39 / 0.40 |
| 4,220 | #265 → #207 | Mouth | 4 / 30 | 0 / 0 |
| 4,762 | #225 → #281 | Dedicated | 12 / 54 | 20.84 / 34.83 |
| 4,934 | #265 → #368 | Mouth | 0 / 1 | 0 / 0 |

These comparisons cover direct cell contact ticks and all fang withdrawals between the named animals, including lodged teeth. Multiple fangs can contact on the same tick. The first successful bite on #311 came at tick 4,122 with interception, compared with 4,089 without it. The two later withdrawals were larger in total. For #281 the thorn delayed the first meal from 4,762 to 4,771 and reduced the amount taken by about 40%. Neither mouth case paid the attacker in either replay. Other food, movement, reproduction and further attacks also changed each animal's final reserves.

A spark alone proves very little. A separate search run over 18,000 ticks in seed 1321 counted 196 interceptions with force. Only four had a cell of the same defender behind the thorn on the original path. Tip crossings can happen in empty space. The four replay pairs above share two attackers and one neighborhood, so they cannot give a general probability of protection.

## Did the weapons persist?

| Seed | Fang owners at start | At 18,000 under 201 | At 18,000 under 202 | Dedicated thorn owners at start | At 18,000 under 201 | At 18,000 under 202 | Surface thorn owners under 202, start → end |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1321 | 41/176 | 106/415 | 96/378 | 27/176 | 31/415 | 24/378 | 56/176 → 53/378 |
| 1322 | 45/176 | 168/590 | 61/621 | 33/176 | 35/590 | 57/621 | 44/176 → 222/621 |
| 17 | 44/176 | 246/701 | 177/664 | 32/176 | 193/701 | 279/664 | 44/176 → 152/664 |
| 502223776 | 39/176 | 69/375 | 103/413 | 29/176 | 29/375 | 53/413 | 54/176 → 212/413 |

| Point on a completed life | Points | Wounded others | Intercepted a fang | Upkeep | Self-injury | Injury to close kin | Food recovered | Covered upkeep and self-injury |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Dedicated, 201 | 2,251 | 432 | 0 | 247,752 | 30,232 | 22,473 | 4,331 | 4 |
| Dedicated, 202 | 2,637 | 477 | 10 | 138,762 | 28,230 | 20,391 | 4,831 | 25 |
| Surface, 202 | 2,777 | 241 | 7 | 23,479 | 14,418 | 14,110 | 2,270 | 44 |

The dedicated thorn and surface columns count cells, including points that never made contact. A wound can scatter an edible particle. Food recovered credits only traced wound particles eaten by the owner. The bills for surface points include 23,133 energy in upkeep and 346 for cleaning, excluding the primary organ's costs and food. A defensive payoff may also come from denying an attack or weakening a competitor.

Across **all** living and dead owners in the main rules 202 sample, 20 feeding fangs on 15 animals hit thorns on 21 defenders. Of 1,793 interception ticks, 1,770 came from seed 17. One attacker, #847, supplied 968. These counts include unloaded contacts. Several adjacent ticks can belong to a single encounter. In this set the main seed 1321 run had just seven interception ticks, compared with 196 loaded ticks in the separate search. Rare encounters can diverge sharply after a small change in a long run.

Dedicated thorns increased their share of the population in only one of the four new worlds. Surface points increased their share in two. The lower observed break-even rate for feeding fangs cannot be attributed to interception alone. Body plans, abundance and spatial encounters diverge, and the new rules also change costs and kin recognition.

The next test should follow animals with recurring opportunities. Compare a working fang against the same socket with only its food transfer suppressed, measuring survival, self-injury and surviving offspring. Test responses to prey on the exposed side of an arm and withdrawal during a fold. Preserve the animal's ability to spare relatives. Raising bite damage alone cannot help a fang that never gets close enough.

## Reproduce the measurements

Run from the project root with Chrome, WebGPU and the server's Playwright dependency available. The survey uses adaptive rhythms, parallel flow and two drift workers. Each seed starts with 176 organisms. The audit checks owner counts, gross predation, seed intake and the point, motor and drive ledger against the simulator, including deaths.

```sh
mkdir -p artifacts/weapons489/repeat
for rules in 201 202
do
  for seed in 17 1321 1322 502223776
  do
    node scripts/audit-weapon-returns.mjs "artifacts/weapons489/repeat/r$rules-$seed.json" "$seed" 18000 4 "$rules"
  done
  node scripts/report-weapon-returns.mjs artifacts/weapons489/repeat/r"$rules"-*.json
done
```

The lifetime comparison omits owners alive at tick 18,000. This favors shorter lives. Including those still alive through the cutoff, 205 of 4,308 fangs under rules 201 and 106 of 3,730 under rules 202 had covered their running costs and self-injury from prey so far. These are fresh runs. Small numerical differences can grow over long simulations. Keep repeat runs separate from the [earlier survey](THORN-RETURNS.md) and verify opening states before comparing a short encounter.

```sh
node scripts/compare-guards.mjs 17 18000
GUARD_SAVE=artifacts/weapons489/repeat/before.ngz node scripts/compare-guards.mjs 17 4196 4077 225 311 0
export GUARD_RESUME=artifacts/weapons489/repeat/before.ngz
for omit in 0 1
do
  node scripts/compare-guards.mjs 17 4196 4077 225 311 "$omit"
  node scripts/compare-guards.mjs 17 4339 4220 265 207 "$omit"
  node scripts/compare-guards.mjs 17 4881 4762 225 281 "$omit"
  node scripts/compare-guards.mjs 17 5053 4934 265 368 "$omit"
done
```
