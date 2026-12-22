# What a wash can change

An attached cell can spend its own energy to clear material from its neighbor. A jet, a chloroplast and even a fang can inherit that surface. The reaction is automatic. It removes a share of the dye, mucus, toxin and venom on the cell in contact. The surrounding water can coat that cell again. [Energy can also pass through pores](WASH-AND-FLOW.md). Neither payment entitles the cleaner to anything in return.

In **Ecosystem → Watch cleaning**, pause and follow the lines to the two cells. For example, “Jet removed dye” and “Fang 17 → 19% active” describe one wash. Open either animal’s **Living grips** panel to compare the last stroke with the start of the series. More activity gives a fang the potential to draw more energy. It still needs to land a bite.

## Three teeth, two sides of one cell

![Side by side at tick 6,759. On the left a third organism bit the cleaner. On the right its partner bit it.](images/fang-comparison.jpg)

In Archipelago 1332, #2398’s jet 9 washed #2488’s fang 11 at tick 6,630. We chose these relatives because the inherited jet washed several fangs. We saved the whole 12× world one tick before the first wash between these cells. We followed the two bodies through tick 6,809. Neither passed any energy through pores.

| Change to the pair | Ticks attached | Energy #2488 took from #2398’s fang | Energy #2067 took from the same cell |
| --- | ---: | ---: | ---: |
| Original | 150 | 0 | 15.705 |
| #2398 pays but leaves material on #2488 | 144 | 0 | 30.501 |
| Neither washes the other | 165 | 8.757 | 14.615 |

In the last replay #2488 wore one patch of armor from 0.01668 to 0.00347 at tick 6,757. Two ticks later it struck an overlapping patch and took 3.919 energy. Four more bites followed. #2067 was working on the other side of the same cell. At tick 6,759 in the original run #2488 touched #2398 without doing mechanical work. #2067 drew energy.

The experiment changed both the cost and the chemistry. The ineffective treatment kept encountering material and spent 5.326 instead of 4.856. Starting the no-wash intervention later, just before the reverse wash at 6,734, produced no such bite from #2488 through 6,845. Bites precede grip payment within a tick. A label showing a touch only means the tooth reached that cell without a resolved load. There is no measurement of the local armor thickness for that touch.

## Why did the bodies move differently on the very next tick?

The first payment was 0.087345. Jet 9 retained full power. We turned off cleaning for that pair and briefly gave #2398’s adaptive controller the balance it would have seen after payment. We restored the true balance before billing or physical action. Its commands, impulses, both animals’ positions and the tension of both grips matched the original exactly.

We repeated this one-decision check on the reverse contact and on [two chloroplast encounters](RETURN-VISITS.md) in the same world. The four cases include relatives and repeat visits.

| Cleaner | Tick of payment | Absolute change in steering, radians | Largest shift in a cleaner cell’s position, world units |
| --- | ---: | ---: | ---: |
| #2722 | 6,208 | 0.0009183 | 0.00006750 |
| #2398 | 6,630 | 0.0013172 | 0.00007082 |
| #2488 | 6,734 | 0.0000153 | 0.00000126 |
| #3110 | 7,821 | 0.0001797 | 0.00001372 |

These are differences between the original and no cleaning. Substituting just the controller input reproduced both bodies’ positions exactly in all four cases. For #3110, grip tension still differed. The balance enters both reserve sensing and the calculation of recent reward. These checks explain the first small change of motion. They do not establish learning, deliberate help or the cause of a bite 128 ticks later.

## Where did the extra energy come from?

In a separate 12× Archipelago, seed 1333, 241 pairs formed a new grip during ticks 12,001–12,500. Nine cleaned in the first observed episode. No wash took a cell from zero activity to positive activity. We followed the largest immediate activity increase on a newly attached pair. #3973’s fang washed #3593’s chloroplast. They share ancestor #1605. The fang also sent energy, with none flowing back.

| Pair treatment from tick 12,470 | Ticks attached | Sent by #3973 | #3973 at 12,630 | #3593 at 12,630 |
| --- | ---: | ---: | ---: | ---: |
| Normal | 160 | 19.892 | 999.870 | 468.050 |
| No washing | 134 | 17.859 | 999.852 | 461.924 |
| Pores closed | 134 | 0 | 999.975 | 448.110 |
| Pores closed and no washing | 134 | 0 | 999.977 | 444.047 |
| No attachment between these two | 0 | 0 | 999.881 | 444.714 |

With pores closed in both replays, allowing cleaning left #3593 with 4.063 extra energy. With pores open the chloroplast harvested 40.939 over the 159 ticks after the first wash, versus 36.833 without washing. The cleaner spent 0.710 on cleaning and started near its energy capacity. Neither reproduced. Disabling a wash or closing pores on a different active pair left both focal histories unchanged over this window.

One family shows why short-term gains deserve a longer check. Over 6,000 ticks from 6,207 in 1332, #2722 and #2822 lived another 3,478 and 3,818 ticks with washing, with two subsequent children each and one reproducing child each. With washing disabled between them, #2722 lived 4,932 ticks with four children, two of which reproduced. #2822 was still alive at the end with one child that reproduced. The two paths had different offspring and contacts. We cannot conclude that washing increases or decreases fitness.

## Repeat the experiments

Run in fresh output directories with Chrome and WebGPU. The script that temporarily changes a controller input accepts an isolated, one-way payment with no simultaneous pore flow on the pair. It checks cell identity and the first two complete motion steps. No treated world is saved.

```sh
node scripts/clasp-evolution.mjs artifacts/a1332 12 1332 9000 3000 --rules=159
node scripts/wash-at.mjs artifacts/a1332/tick-6000.ngz 630 2398 9 2488 11 artifacts/fangs
node scripts/wash-cue.mjs artifacts/fangs artifacts/decision
node scripts/grip-function.mjs artifacts/fangs 180 180 artifacts/impact unclean inert-all
node scripts/record-basin.mjs --resume artifacts/fangs/before.ngz --camera follow --follow 2398 --partner 2488 --bites --span 55 --ticks-per-frame 1 --fps 12 --seconds 15 --width 1152 --height 864 --metadata artifacts/paid.json --out artifacts/paid.mp4
node scripts/clasp-evolution.mjs artifacts/a1333 12 1333 15000 3000 --rules=159
node scripts/grip-exposure.mjs artifacts/a1333/tick-12000.ngz 500 artifacts/leaf
node scripts/grip-function.mjs artifacts/leaf 160 160 artifacts/leaf-work inert-all unclean
node scripts/grip-controls.mjs artifacts/leaf 160 160 artifacts/leaf-controls
node scripts/grip-controls.mjs artifacts/leaf 160 160 artifacts/leaf-contact --mechanical
```

For the second film add `--grip-control unclean` and use fresh output names. Both films start on the saved pose at 6,629. Their 179 subsequent ticks end at 6,808. We matched 341 and 351 fang contacts in solver order, every grip and all paid pair strikes against the separate trials. In the local film, `exchange.fangs` records contacts on the frame’s tick. The captions highlight one outcome within the pair and one involving a third party. `exchange.strikes` is restricted to the pair. A recorded viewer lacks the hook for unloaded touches.
