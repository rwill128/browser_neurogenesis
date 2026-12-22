# What happens when a fang cleans a jet?

A cell with an inherited cleaning surface spends its own energy to loosen material bound to the cell it grips. It can remove dye, venom, toxin and mucus together. It cannot clear a patch of water or remove a neighbor's inherited defenses. The rate depends on the cells' sizes, how well their surfaces match, the cleaner's activity and how its inherited response changes with local reserves. The cleaner spends two energy units per unit of material removed. The two cells can also exchange energy through pores, independently of cleaning.

In **Find an organism**, choose **Washed each other**. Open **Living grips → Cleaning partners**. Each arrow points from the cell that paid to the cell it washed. Each line shows one most recent stroke, including the price and any immediate change in the receiving tissue's capacity to function. A motor with higher capacity can still receive a zero command.

![Two swimmers washed different chloroplasts 458 ticks apart](images/wash-partners.jpg)

A meeting without cleaning used to push a paid wash out of view. From rules 166 each animal also remembers its four most recent distinct cleaning partners, in order of payment. A later payment replaces the previous record in that direction, even if made by another cell. A pair can qualify across separate meetings and after tissue loss. Each animal has its own list. A fifth cleaning partner can displace an older record on only one side. Follow both is available while both animals are alive. Earlier worlds retain their existing records.

At tick 18,000 in seed 1339, 326 of 1,211 living animals had a record of cleaning or being cleaned. Of these, 105 had been on both sides with the same partner. Deduplication by the two IDs gave 81 pairs. Both animals were alive in 72 pairs and both still had a two-way record in 61. For 44 of the 81 pairs the latest washes in opposite directions were more than 60 ticks apart. These figures describe the surviving records at one instant. They miss dead pairs and overwritten contacts.

To check that recording the washes did not change the outcome, I ran the same world under rules 165 and 166 with WebGPU and three workers. At every 3,000 ticks through 18,000, every new record survived a round trip through the viewer. After removing those records and restoring the earlier rules number in an isolated copy, all six uncompressed saves matched the earlier run byte for byte. I also replayed from 15,000 and recorded ten samples of the pair below. The final save including all wash records matched the uninterrupted run.

## Same partners, different tissues

In a 12× Archipelago with seed 1339, #3078 grew [two fangs at different sites](GROWTH-RETURNS.md). #3898 had a chloroplast with a strong cleaning surface. At tick 16,495 the chloroplast began lifting dye and a trace of mucus from the first fang. Its activity rose from 59% before the first wash to 100% after the last one at 16,527. The rise spans 33 ticks, including changes between washes.

| Ticks with a payment | Cleaner | Receiving tissue | Payments | Energy spent |
| --- | --- | --- | ---: | ---: |
| 16,495–16,527 | #3898 chloroplast | #3078 first fang | 33 | 0.87984 |
| 16,720–16,722 | #3078 first fang | #3898 jet | 3 | 0.06467 |
| 16,951–16,966 and 16,973–16,978 | #3078 second fang | Same jet | 22 | 0.43584 |

#3078 initiated all their grips during ticks 15,001–18,000. No energy moved through their pores. Their pedigrees share #1618 and #824. The jet retained an address that became a mouth on #3078. Its fangs reused the cleaning properties of an emitter. These two animals show how a surface travels across organ types. The encounters do not establish kin recognition or deliberate repayment.

![At tick 16,722 the first fang cleans a jet as the second fang attacks a neighbor](images/cleaning-jet.jpg)

## What the jet did

I restored the world immediately before tick 16,720. In one copy the fang spent energy and cleaned the jet normally. In a second it paid the same amounts at the same instants without removing material. I also ran an inactive wash that still charged according to local conditions, and a fourth copy with this direction of cleaning switched off. The rest of the world kept running in each case.

All three payments matched across the runs that charged for cleaning. The jet first fired at tick 16,726 in both the ordinary and price-matched runs with the same command. It delivered a stronger impulse after cleaning.

| First push | Normal | Same costs, material retained |
| --- | ---: | ---: |
| Motor effort | 0.31614 | 0.31614 |
| Bound dye | 0.01730 | 0.03023 |
| Tissue activity | 97.84% | 96.22% |
| Impulse magnitude delivered to water | 0.06863 | 0.06750 |
| Sum of impulse magnitudes over all 30 ticks | 2.79139 | 2.75553 |

The first impulse was 1.68% stronger. The 30-tick sum was 1.30% higher. This measures the water injection before mixing. It cannot establish swimming speed, displacement or fitness. At tick 16,722 the other fang drained 41.923 units from an eye on #3607 in both runs.

The next test started just before tick 16,951. The motor fired before the wash that tick. Its first impulse was identical. The 30-tick sum rose from 3.63571 to 3.81709. Only the first 16 payments could be matched continuously. A six-tick gap separated two sets of washes. Do not attribute the entire later difference to a matched price.

## Did both benefit?

Removing all cleaning between the pair from tick 15,000 to 18,000 changed their movements, subsequent contacts and later payments. With cleaning, #3078 gained 57.55 more units from predation but finished with 18.37 fewer in reserve. #3898 finished with 91.76 more. Both survived either way, with four and one cumulative offspring respectively. The pair spent 85 linked cell ticks together in the ordinary run and 671 in the control.

The first extra bite in that broader comparison was the second fang hitting #3607. The first fang was the one #3898 had washed. A control that kept charging for ineffective washes produced yet another contact history. The direction of the feeding difference reversed. The short comparison supports a mechanical effect on the jet. The longer comparisons leave mutual benefit unresolved.

## Repeat the motor measurements

Use a fresh output directory. The commands require Chrome with WebGPU and the three simulation workers. The starting file for each trial must be the tick immediately before the first wash. Positions in the command are one-based cell numbers in that pose. Each replay then follows the original point through changes of slot and stops counting pushes if that tissue vanishes.

```sh
W=artifacts/wash-1339
node scripts/clasp-evolution.mjs "$W" 12 1339 18000 3000 --rules=165 > "$W.log"
node scripts/clasp-evolution.mjs "$W-first" 12 1339 16719 16719 "$W/tick-15000.ngz" --rules=165
node scripts/wash-motor.mjs "$W-first/tick-16719.ngz" 3078 2 3898 9 30 "$W-short"
node scripts/clasp-evolution.mjs "$W-next" 12 1339 16950 16950 "$W-first/tick-16719.ngz" --rules=165
node scripts/wash-motor.mjs "$W-next/tick-16950.ngz" 3078 3 3898 9 30 "$W-later"
```

The **natural** arm measures the intact interaction. **Priced** withholds the wash at that exact point and applies the original charges until the opening grip ends. A price the cell cannot afford or a missing grip ends that comparison early. **Inert** keeps charging for each attempted wash but restores the prior coating before pore exchange. **Skip** withholds the wash and the cost. The output includes each arm's actual horizon, individual directions of impulse, payments, intervening wounds and births. No control writes a resumable world.
