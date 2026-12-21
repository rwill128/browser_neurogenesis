# What did the cleaner get out of it?

In 8× Archipelago 1327, #1732 cleaned its grandparent’s fang with an emitter. The fang bit that very emitter three times. Watching the energy moving through their grip would have shown only #1393 giving energy to #1732.

| Tick | What happened | Energy lost to the fang |
| ---: | --- | ---: |
| 12,527 | First observed collision | |
| 12,547 | Emitter 9 attached to fang 11 | |
| 12,561 | First bite, then the first cleaning stroke | 19.931190 |
| 12,562 | Second bite, then the second stroke | 8.767638 |
| 12,563 | Final bite, release and a child born to #1393 | 4.670488 |

The emitter received 3.020292 through the grip, spent 0.035775 on cleaning and lost 33.369316 to bites. **The cleaner lost 30.384799 energy across those three channels.** The fang kept all the bite income as liquid reserves. Disabling just cleaning left the first bite unchanged and brought total withdrawals to 33.370006. The first bite preceded the first stroke. The cleaner’s parent was #1599, a child of #1393.

## Find encounters like this

In a fresh world, open **Ecosystem → Find an organism → Living grips**.

- **Attached pair with wounds** finds currently connected animals where either partner injured the other during this encounter. **Watch grip** favors a wounded cleaner when there is one. The labels describe events in this encounter, which can span many ticks.
- **Lifetime · cleaned an attacker** finds living cleaners even after release. Open **Organism → Living grips → Recent encounters**. The bars show the selected animal’s gains and losses. A fang can store provisions, so its liquid gain can be smaller than the victim’s loss. A thorn wounds without feeding. The inspector keeps four recent encounters and lifetime totals. A former partner may have left the list.
- A continuing grip can change cells or include multiple attachments. The inspector counts a successful wound once between the two animals, even if it involved other cells. It cannot tell which event came first. The study below records exact strike sites and timing. A blocked strike, self-injury or toxin exposure alone does not count.
- The fang solver runs before grips settle. It counts a strike between partners attached on entry to that pass, including one followed by release. A bite before a first attachment is excluded. The displayed grip duration ends on the last attached tick. A gap starts a new encounter.

New worlds use rules 158. In a fresh 8× run of 1327 at tick 12,000, 69 of 413 living bodies had inflicted or suffered a wound while attached, five had cleaned an attacker and five pairs were still attached after a wound. These are survivor counts. #1541 spent 0.012 cleaning #1609, lost 27.26 to two bites and sent no energy through the grip. #1609 took 24.04 in liquid energy. These are different animals from the earlier experiment, which used rules 156.

One solver correction applies to new worlds. When both cells clean, they now use each cell’s activity before either stroke. In rules 155–157, two initially identical cells could remove 0.01000 and 0.01025 units of dye because the second cleaner immediately benefited from the first. The extra cost induced a transfer that changed direction with ID order. With the correction the identical fixture exchanges zero. One-sided cleaning still costs local energy and can reverse a gradient. Existing saves retain their rules. Combat history cannot be reconstructed from old grip totals.

## A reversal can come from the cost of cleaning

In 1326, #1074’s photosynthetic cell 3 attached to its parent #961’s swimmer 7 from ticks 12,012 to 13,039. #1074 first sent 16.93727 energy. At 12,129 cleaning cost 0.004999 energy. Using the real transfer equation on copies at that exact pose, before paying, the cell would have sent 0.00000181. After paying, it received 0.00006677.

That explanation accounts for the direction of the next 452 receipts including the first, totaling 0.02999. On the following 459 ticks the gradient was already inward before payment. They brought back 88.83183. The cleaner spent 4.85813 on cleaning over the encounter. The swimmer’s lowest dye load fell from 0.84315 without cleaning to 0.80699 with it. Activity remained zero above the 0.8 cutoff. Over 1,028 attached ticks the swimmer produced no propulsion.

## Two prospective cases, with matched replays

Before inspecting outcomes, select the first new continuous grip in each of two different 8× Archipelagos where an animal both cleaned and received energy from the same partner in one tick. Break ties by cleaner ID then partner ID. The fallback to a first transfer if none qualified was unnecessary. Both cases used one cell pair at the selected tick. The search allows multiple sites.

Start at tick 12,000 and observe 3,000 ticks. Count distinct pairs with resolved disk hits, including swept contacts. Exclude pairs already attached at load from eligibility, require both animals before their first observed disk contact and use only their first continuous grip in this window. A prior meeting before loading is possible.

| Seed | Disk pairs | After excluding held pairs | New grips | Transferred | Cleaned and received on one tick |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1326 | 950 | 927 | 238 | 133 | 7 |
| 1327 | 2,392 | 2,333 | 1,089 | 233 | 6 |

Replay from the tick before first attachment, 12,011 or 12,546. Preserve previous collisions. Compare normal behavior, no cleaning, and closed pores for only the named pair, in both directions. Two more trials per world block the corresponding service for a different pair active on the selected untreated tick. Supplementary comparisons retain just the mechanical grip or remove that as well. **All trials retain disk collisions, feeding and fluid dynamics.** Each untreated repeat matched the original pair histories and descendant outcomes.

The tables cover 6,000 ticks per trial. Each animal’s columns show ticks observed alive after the save and children admitted / children that themselves reproduced before the endpoint. Count either genetic parent, including delayed germination after a parent dies. A star marks an admitted child conceived before the save. A plus sign marks survival through the endpoint.

### 1326

| Trial | Grip ticks | #1074 alive | Children | #961 alive | Children |
| --- | ---: | ---: | ---: | ---: | ---: |
| Normal | 1,028 | 2,747 | 1 / 0 | 2,664 | 3 / 1 ★ |
| No cleaning | 1,028 | 2,749 | 1 / 0 | 2,664 | 3 / 1 ★ |
| Closed pores | 1,028 | 2,567 | 1 / 0 | 2,664 | 3 / 1 ★ |
| No cleaning elsewhere | 1,255 | 2,824 | 2 / 0 | 2,664 | 2 / 0 |
| Closed pores elsewhere | 1,028 | 2,746 | 2 / 0 | 2,664 | 3 / 0 ★ |
| Grip only | 1,028 | 2,571 | 1 / 0 | 2,664 | 3 / 1 ★ |
| No grip | 0 | 2,722 | 1 / 0 | 2,664 | 3 / 1 ★ |

In every trial where one of #961’s new children reproduced, it was the seed already fertilized before the experiment. In the normal trial it sprouted at 14,931, after #961 died. Both animals still had a pending seed at 18,011. Even without a grip their centers were only 18.56 world units apart after 1,200 ticks, compared with 18.41 normally.

### 1327

| Trial | Grip ticks | #1732 alive | Children | #1393 alive | Children |
| --- | ---: | ---: | ---: | ---: | ---: |
| Normal | 16 | 3,174 | 0 / 0 | 6,000+ | 3 / 1 |
| No cleaning | 16 | 3,983 | 0 / 0 | 6,000+ | 6 / 2 |
| Closed pores | 16 | 2,226 | 0 / 0 | 6,000+ | 2 / 2 |
| No cleaning elsewhere | 16 | 3,340 | 0 / 0 | 6,000+ | 2 / 1 |
| Closed pores elsewhere | 16 | 3,148 | 0 / 0 | 5,337 | 4 / 3 |
| Grip only | 16 | 3,103 | 0 / 0 | 4,560 | 3 / 3 |
| No grip | 0 | 3,134 | 1 / 0 | 5,339 | 1 / 0 |

**The mechanical grip made a difference to the fight.** With cleaning and transfer both disabled, #1393 still took 31.11 in three bites. Preventing that same pair from attaching left just one bite for 18.79. That comparison keeps both services off. #1393’s next child arrived at 12,563 in the six trials with a grip and 12,608 without one. There was no joint child of either study pair.

The different-pair interventions test sensitivity to perturbation. They do not match dose, duration, geography or relatedness. The control pairs were the lowest ordered disjoint IDs carrying out that service on the untreated qualifying tick. In 1326 the cleaning comparison (#952 and #1011) was nearby and shared recent ancestry with the subjects. The exchange comparison was #763 and #998. In 1327 the cleaning comparison (#1407 and #1484) and exchange comparison (#1054 and #1516) were in other regions. The control hooks matched 861 and 45 site-ticks respectively in 1326, 1,253 and 390 in 1327. Matches count chances to intervene, including sites where no service would have occurred. A different-pair change alone could alter survival or reproduction thousands of ticks later.

These two examples demonstrate a cost-induced reversal and a grip that helped sustain an attack. They cannot tell us how often a relationship helps both animals or whether a lineage evolved to exploit its neighbors. In particular, each selected pair was closely related. A useful next test is whether a cleaned cell actually starts doing work again, accounting for how often related and unrelated animals meet.

## Reproduce the study

Use separate empty output directories. The runs used Chrome 159 with hardware WebGPU and three water helpers, 704 initial organisms, adaptive rhythms and full updates throughout a 4,800 × 3,520 world. Repeat the following with 1326 and 1327. Use the local Playwright and FFmpeg setup from the [recording guide](../README.md).

```sh
seed=1327
node scripts/clasp-evolution.mjs world-$seed 8 $seed 12000 3000 --rules=156 > world-$seed.log
node scripts/grip-sample.mjs world-$seed/tick-12000.ngz 3000 sample-$seed
node scripts/grip-controls.mjs sample-$seed 6000 1200 arms-$seed
node scripts/grip-controls.mjs sample-$seed 6000 1200 forces-$seed --mechanical
```

The sampler recreates the untreated selection from a fresh load and checks every grip and the census on the selected tick. Check the IDs in sample.json on your hardware. The controls store all pair contacts, strikes and cell observations for the first 1,200 ticks, plus survival, admissions, remaining embryos and reproduction across all 6,000. The body of a newly attached cell is observed after its first grip. Earlier work on that same step is unavailable except for the separate strike log. Filters, sunlight and thrust are different physical quantities.

For 1327, record each trial from the same archive. The optional control flag only operates on an isolated resumed world. It cannot target a linked viewer. The HTML file embeds the videos and requires the measured sites, tick sequence, individual strikes, grip records and cumulative transfers to match each film. For 1326, use #1074 and #961 at 20 frames per second for nine seconds.

```sh
recordGrip() {
  local output="$1"
  shift
  node scripts/record-basin.mjs --resume sample-1327/before.ngz --camera follow \
    --follow 1732 --partner 1393 --span 68 --ticks-per-frame 1 --fps 12 --seconds 8 \
    --width 1056 --height 686 --metadata "$output.json" --out "$output.mp4" "$@"
}
recordGrip normal
recordGrip grip-only --grip-control grip-only
recordGrip apart --grip-control apart
node scripts/grip-film.mjs comparison.html normal.mp4 arms-1327/normal.json \
  grip-only.mp4 forces-1327/grip-only.json apart.mp4 forces-1327/apart.json
```

At tick 12,563, switch between **Normal**, **Grip only** and **No grip**. The player holds the tick fixed. **This tick** separates the final bite from the total since the first frame. This is a pair balance. It omits other metabolism, storage as spendable income and interactions with third parties.
