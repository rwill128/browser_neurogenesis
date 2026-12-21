# Both animals sent energy on the same tick

At tick 15,485, #2232 sent 0.23038 energy to #2167 and received 0.22935 back. A net change of 0.00103 hid almost all the activity. Three physical connections were carrying energy. Two ran one way and the third ran the other.

![Two gold arrows point from the mouth and chloroplast. A mint arrow lower left points back into the repulsor.](images/grip-exchange.jpg)

## Follow a pair in the Observatory

Choose **Ecosystem → Find an organism → Living grips → Sending and receiving with one partner now**. Follow a match. The camera selects the two animals with opposing flows. A sender with two possible partners picks the one with the largest simultaneous transfer in the weaker direction. Pause and open **Living grips** on either animal to check which cells are involved.

- The tracked animals keep their colors. Each arrow takes the sender's color and points at the receiving cell. A thicker arrow carries more energy. An idle grip has no moving pulse.
- The inspector shows the selected animal's cell on the left, its partner's on the right, and the energy gained or lost this tick. Each partner has a separate total. **Energy reversed on one grip** looks for a different event, a single connection that has carried energy each way over its lifetime.
- **Watch grip** counts the selected pair's connections. It favors wounded partners, then pairs currently sending both ways, then a connection that reversed earlier. The selected animal can also hold other partners.
- During a private pair recording, white rims mark a recent direct child. The two figures at top right in a multiple-grip film show the current tick. Totals at the bottom begin with the first recorded frame.

## Why did both arrows turn at birth?

![A white outline picks out newborn 2428 at left as two mint arrows point toward parent 2232](images/grip-child.jpg)

At tick 14,567 both connections were sending energy from #2232. One tick later #2232 paid 429 energy to its new child #2428 and 40.409 in overhead. Circulation drew down local stores. Both connections started supplying the parent. No recognition of a birth is required. Each grip responds to how full the two cells are.

We tested the explanation twice, starting one tick before each birth. A disposable copy deferred the exact payment until after grip exchange on that same tick. The child, its location and initial reserves, the connected cells, tension and conductance matched the ordinary birth. We also deferred half, deferred the grant alone, deferred overhead alone, or skipped the birth. We repeated the ordinary measurement. Positive values in this table mean energy left **the parent in that row**.

| Parent | Tick | Payment timing | Mouth ↔ chloroplast | Chloroplast ↔ swimmer |
| --- | ---: | --- | ---: | ---: |
| #2232 | 14,567 | Previous tick | +0.00546 | +0.16100 |
| #2232 | 14,568 | Paid normally | −0.06098 | −0.06276 |
| #2232 | 14,568 | Half deferred | −0.02776 | +0.04991 |
| #2232 | 14,568 | Fully deferred | +0.00551 | +0.16215 |
| #2167 | 14,976 | Previous tick | +0.02853 | −0.13908 |
| #2167 | 14,977 | Paid normally | −0.05288 | −0.30850 |
| #2167 | 14,977 | Half deferred | −0.01225 | −0.22396 |
| #2167 | 14,977 | Fully deferred | +0.02843 | −0.13942 |

The second birth cost 624 for child #2515 plus 31.757 overhead. One route changed direction and the other more than doubled its supply to #2167. Deferring the entire payment in each case gave exactly the flows seen when skipping the birth. Paying the grant while deferring overhead reproduced the observed directions at both births. These experiments isolate the first tick. They do not isolate downstream behavior or reproduction.

## What a single connection misses

We chose the pair because of the very large one-way total on a single grip in the [two-world study](SURFACE-CHEMISTRY.md). The first collision and grip occurred at tick 13,892 in 8× Archipelago 1329. The two animals stayed attached through 17,421. Each connection joined different physical cells. Cell numbers below are one-based at first observation.

| #2232 | #2167 | Ticks attached | #2232 sent | #2167 sent |
| --- | --- | ---: | ---: | ---: |
| Mouth 3 | Chloroplast 6 | 3,489 | 24.806 | 20.313 |
| Chloroplast 4 | Swimmer 2 | 3,418 | 529.252 | 1.219 |
| Repulsor 11 | Chloroplast 15 | 1,940 | 0.710 | 240.770 |

All 1.219 energy returned through the swimmer came during 43 ticks starting at the first birth. The new third connection at tick 15,482 joined tissues that had grown since the animals first met. Across all connections the pair sent energy simultaneously in both directions on 2,483 of 3,530 attached ticks. Summing only the magnitude of the net change on each tick would hide 62% of the energy transferred.

## Did both partners benefit?

Four trajectories started from the same save at 13,891. We counted each animal's time alive and the children it produced that themselves reproduced through tick 19,891. Each cell in the last three columns lists #2232 first and #2167 second. New admissions exclude seeds already fertilized at the start.

| Treatment | Attached ticks | Ticks alive | New admissions | Children that reproduced |
| --- | ---: | ---: | ---: | ---: |
| Normal | 3,530 | 3,697 / 3,536 | 1 / 1 | 1 / 1 |
| Close this pair's pores | 3,449 | 4,050 / 3,449 | 2 / 1 | 1 / 0 |
| Prevent this pair attaching | 0 | 3,571 / 4,121 | 2 / 1 | 2 / 0 |
| Close pores between #1540 and #1687 | 3,595 | 3,808 / 3,595 | 2 / 0 | 2 / 0 |

One child of each parent reproduced in the intact run. Changing a different pair's exchange also changed the result. In that comparison #2232 and #2167 formed a joint seed, still dormant at the endpoint. A different seed, fertilized before the original pair met, sprouted in the closed run at tick 18,740 after the donor died. Including it would have inflated #2232's new admissions.

The two focal animals shared ancestor #900, beyond one animal's four-generation history. The other pair was in the same region and #1540 also descended from #900. This is a local sensitivity check. These branches cannot establish evolved cooperation, exploitation or a preference for relatives.

Better supply also failed to guarantee action. Over ticks 14,004–17,340 the swimmer averaged 0.957 local power with the connection open and 0.805 with it closed. It produced zero measured propulsion impulse in both. Over the comparable interval the mouth received no loose food in the intact run and 34.06 with pores closed. These observations warrant following what happens to transferred energy inside the recipient.

## Reproduce the birth controls

Use Chrome with WebGPU, Playwright and a new output folder. These commands recreate the recorded world on the same solver and backend. A different device may generate different contacts. The assay requires a direct birth on the next step with the same physical grips throughout. Each arm runs in its own disposable world. A control never writes a simulation checkpoint.

```sh
d=$(mktemp -d)
node scripts/clasp-evolution.mjs "$d/world" 8 1329 14567 14567 --rules=158 > "$d/first.log"
node scripts/clasp-evolution.mjs "$d/next" 8 1329 14976 14976 "$d/world/tick-14567.ngz" --rules=158 > "$d/second.log"
node scripts/grip-birth.mjs "$d/world/tick-14567.ngz" 2232 2167 "$d/first"
node scripts/grip-birth.mjs "$d/next/tick-14976.ngz" 2167 2232 "$d/second"
```

To film the three grips, use the 15,000-tick save from the [cleaning study](SURFACE-CHEMISTRY.md) as `SAVE` and supply FFmpeg.

```sh
node scripts/record-basin.mjs --resume "$SAVE" --start 468 --camera follow \
  --follow 2232 --partner 2167 --span 74 --ticks-per-frame 1 --fps 24 --seconds 9 \
  --width 1152 --height 864 --metadata "$d/three.json" --out "$d/three.mp4"
```

The two films matched every grip row and current flow in the longer assay across 324 sampled ticks. Twelve full-world samples verified the same connections, including a backward seek across a birth, the third attachment and a return to tick 15,485. The finder and the inspector changed direction together in Chrome.

In a separate live Chrome 159 session with the finder tracking the pair and the inspector open, the 8× world ran from tick 15,500 through 15,802 in 9.60 seconds with WebGPU and three helpers. That is 31.46 ticks/s at 4×. The 95th percentile interval between browser animation callbacks was 19.58 ms. This single observation measures interactive throughput and cannot establish an improvement.
