# Can cleaning keep up with the water?

Cleaning is an inherited property of a cell's surface. While attached to another animal, the cell can spend its own energy to remove a share of the dye, mucus, venom and toxin on the cell it touches. A fang, mouth or swimmer can do this while still performing its usual functions. It leaves the surrounding water, armor and internal venom supply alone. Energy can also flow through open pores. The cleaner receives no automatic payment.

In two 12× Archipelagos at tick 18,000, 205 living cells had enough dye on them to stop working. Just two were being washed. We replayed both encounters in full. Both cleaners removed dye. Only one recipient resumed work sooner.

## A large jet in violet water

![A chloroplast washes a disabled jet next to a rock. Violet dye builds up a little faster than the chloroplast can remove it on this tick.](images/wash-1338.jpg)

Try **Ecosystem → Find an organism → Living grips → Washing a cell blocked by dye**. The camera follows both animals. A line points to each cell. Check **Organism → Living grips** for the colored bar. Dye stops that tissue at 80% bound load, marked by the white line. The smaller bars compare two changes on the same scale. One shows the net change since the previous wash, which includes binding and natural clearance. The other shows what this wash removed. A gap in payment or a change of partner resets the comparison.

In seed 1338, #6325's chloroplast 8 had already been gripping #5580's jet for 733 ticks. During the following 300 ticks it removed 0.29948 units of dye. The water added back a net 0.29869. The cell stayed blocked. Its jet delivered no impulse. Its owner finished with precisely the same energy in all three replays.

Size mattered. At the observed cell sizes the maximum removal per tick was 0.002398, even at full power and perfect recognition. At the shutdown boundary the measured water would have added at least 0.003452 per tick throughout the window. That cleaner alone could never have brought the jet across the boundary in those conditions.

The chloroplast paid 6.201 energy. The difference in its owner's final reserves was only 0.021. The body hit its storage limit on every tick and used energy it would otherwise have discarded.

## A brief wash in red water

![A swimmer removes red dye from a chloroplast while another cell on its body has a separate grip.](images/wash-1339.jpg)

In seed 1339, #5028's swimmer 6 washed #4565's chloroplast 10 at ticks 17,999 and 18,000. The chloroplast was still blocked after both payments. The grip released on the next tick. At 18,009 the water had changed enough that a cell at the cutoff would begin losing dye on its own.

At **18,022** the washed chloroplast's bound load fell to 0.799666. It collected a small amount of energy that tick. In the replay where it stayed coated while the swimmer paid exactly the same bill, its load was 0.806129. It first collected energy at **18,030**. The measured water colors matched through both recoveries. The pair's positions first diverged at 18,023.

| 300 ticks from each fork | Wash normally | Pay the same amount, leave the dye | Skip both wash and payment |
|---|---:|---:|---:|
| Violet, final jet load | 0.86423 | 0.89100 | 0.89100 |
| Violet, ticks with jet output | 0 | 0 | 0 |
| Violet, cleaner's final energy | 899.979 | 899.979 | 900.000 |
| Red, ticks with chloroplast output | 277 | 269 | 269 |
| Red, light energy from this cell | 0.52779 | 0.51840 | 0.51840 |
| Red, recipient's final energy | 195.16835 | 195.16180 | 195.16180 |

Neither link transferred energy. Both pairs survived. These examples were selected because the cells were still blocked and attached at the census. They cannot tell us the usual recovery rate, the long-term payoff to either lineage or how often other cells recover during the first wash.

## What happened to the four animals?

We followed the same three versions of each world through tick 21,000. In violet water the chloroplast paid 11.95 energy over another 590 attached ticks. The jet never fired while attached. The grip released at 18,591 and the recipient died at 19,058 in all three versions. The cleaner survived. Both of its new children, #9246 and #10212, carried the cleaning surface on the same chloroplast. Both were alive and neither had reproduced by the end in any version.

In red water the chloroplast's eight-tick head start translated to two more ticks of life for its owner. It died at 18,595 with washing and 18,593 in both controls. The swimmer's owner died at 19,848 with washing, 19,904 with the same bill and 19,917 with neither process. Neither animal had a new child. Two encounters selected for severe dye exposure tell us little about the typical value of the trait.

For a case where the largest change came **before** the first wash, see [the jet supplied by a child](WASH-AND-FLOW.md#a-childs-chloroplast-supplies-a-parents-jet).

## Reproduce the interventions

Use fresh paths, three water workers and a hardware WebGPU browser. Generate the two rules 168 archives with `scripts/clasp-evolution.mjs` as in [the food-eye comparison](FOOD-EYES.md), with seeds 1338 and 1339 and 3,000-tick saves. The examples below assume those archives are in `life-1338` and `life-1339`.

```sh
d=artifacts/recovery
mkdir -p "$d"
node scripts/wash-recovery.mjs life-1338/tick-18000.ngz "$d/jet" 300 6325 8 5580 12 --age=733
node scripts/clasp-evolution.mjs "$d/fork" 12 1339 17998 17998 life-1339/tick-15000.ngz --rules=168
node scripts/wash-recovery.mjs "$d/fork/tick-17998.ngz" "$d/check" 2 5028 locus/1055/5 4565 locus/52/9 --age=0 --check=life-1339/tick-18000.ngz natural
node scripts/wash-recovery.mjs "$d/fork/tick-17998.ngz" "$d/red" 300 5028 locus/1055/5 4565 locus/52/9 --age=0
node scripts/wash-recovery.mjs life-1338/tick-18000.ngz "$d/jet-long" 3000 6325 8 5580 12 --age=733 --check=life-1338/tick-21000.ngz
node scripts/wash-recovery.mjs "$d/fork/tick-17998.ngz" "$d/red-long" 3002 5028 locus/1055/5 4565 locus/52/9 --age=0 --check=life-1339/tick-21000.ngz
```

The harness accepts a one-based slot or a unique material origin, then follows the original physical point even if its slot changes. The controls change one direction of cleaning on that link only. A scheduled payment requires the actual attachment and sufficient local and body reserves. No scheduled payments were missed. Repeating each trial reproduced all six ending streams. The two-tick check reproduced the archived world. A nine-sample recording of the red encounter reached the same tick 18,298 stream as the ordinary run. The private browser verified both live finder selections, then sought back across the attachment and both washes.
