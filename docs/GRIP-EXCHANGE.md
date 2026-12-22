# The grip that changed direction

Open **Field guide → Watch energy change direction in a grip**. Choose **Seed forms**. The eye on #4722 keeps washing the chloroplast on #4900 as energy starts flowing the other way. Switch **Washing** off, then jump to **Flow returns**. The recovery takes 14 ticks longer. At **Last contact** compare each animal with both switches off.

![An eye washes a chloroplast as energy changes direction in the original grip at 17,473.](images/energy-reversal.jpg)

A cleaning surface spends its own local energy to lift dye, venom, toxin or mucus off the cell it grips. This trait can occur on any tissue. Washing does not remove the partner’s permanent armor, empty its venom stock or clear the surrounding water. Pores independently allow energy to pass from a fuller cell to a less full cell. Either partner can restrict flow. The simulation gives no reward for performing a wash.

The drawing separates the cells so both directions are visible. The rings show local reserves after wash payments and immediately before transfer. The lines follow these two readings for the entire encounter. The arrows show what actually happened on the selected tick. Amounts under the graph and the comparison of whole animals use the end of that tick. The diagram, which loads only on request, uses four complete replays of the same 12× world. Opening it leaves the current world and its saves alone. Simulation rules remain at 168.

## Two effects of dye

The contact took place in Archipelago 1339 under rules 167. These two generation 11 animals shared a distant origin but no recorded parent. #4722 had grown a new eye. Its surface first failed to grip this chloroplast at 17,037. At 17,369 the dye in the water altered recognition enough for it to attach. Bound dye on the chloroplast also reduced its ability to photosynthesize. The attached eye could scrub that dye off.

The eye’s adhesion score was 0.18003 with the local dye signal and 0.06534 without. The chloroplast scored 0.03920 and 0.05708. At least one score must exceed 0.09 to attempt attachment. An attempt can still fail to hold.

I hid the water signal only in the selected cell’s opening calculation. The same dye remained in the water, in other sensors and on both bodies. An existing grip still read the real environment. Hiding the signal from the eye once delayed attachment one tick. Hiding it from the chloroplast alone reproduced the original world exactly. Hiding it from the eye on all 249 eligible offers prevented this link through 18,000. Hiding it from both sides produced the same result. This isolates a local recognition effect. We do not know who emitted the dye or whether an emitter benefited.

## Who gained?

Each replay started at 17,368. With either or both switches off the same grip still lasted 476 ticks. These are differences in whole-body energy at the last attached tick, 17,844, relative to the same animal with both switches off.

| Processes allowed on this contact | #4722, eye | #4900, chloroplast |
| --- | ---: | ---: |
| Washing and transfer | +1.876 | +2.253 |
| Transfer alone | +2.109 | −2.122 |
| Washing alone | −0.303 | +4.445 |
| Grip alone | 0 | 0 |

The eye paid 0.30394 for 234 washes. The chloroplast made 4.44481 extra usable energy from light relative to grip alone. The eye received 2.02292 through 17,472. Then #4900 formed a seed with pollen from #5150. Its chloroplast went from full to 56.95% and received 0.04389 over the next 255 ticks. After recovering, it sent another 0.21259. The net transfer to the eye was 2.19162. Whole-body differences include other activity and other partners.

**Both did better than with a grip alone. The cleaner would have kept more energy by skipping the washing.** That is a possible incentive to exploit a partner. The eye did the same number of washes even with transfer disabled. Its inherited wash response to its own reserves was zero. Its rate still depended on recognition, available work and its ability to pay.

At 17,845 the grip was gone. At 18,000 the original animals were ahead by 0.574 and 4.174. Those are later observations after another 156 ticks of activity.

## Which children went on to reproduce?

I continued five copies of the full world through 21,000. The seed formed at 17,473 sprouted at 17,883 in all four attached runs. In the original, #5539 first reproduced 3,024 ticks later. Counts include offspring admitted after the split through direct birth, seeds and donated pollen. The last two columns count those offspring with a child of their own by the endpoint.

| Treatment | Children of #4722 | Children of #4900 | Reproduced, #4722’s | Reproduced, #4900’s |
| --- | ---: | ---: | ---: | ---: |
| Original | 5 | 4 | 1 | 1 |
| Transfer alone | 5 | 4 | 1 | 0 |
| Washing alone | 3 | 5 | 1 | 0 |
| Grip alone | 3 | 5 | 1 | 1 |
| Water signal hidden at every eye offer | 2 | 5 | 1 | 0 |

Only one admitted child per parent in each attached run had 3,000 ticks of follow-up. One individual can be both a child and grandchild. Later divergence includes interactions with the entire population. With the cue repeatedly hidden, #4722 had more energy at 17,907 but failed the resource check and gave birth directly at 18,214 instead. #4900 died at 20,477 in that run. These observations do not separate the many later consequences of missing a grip.

## How unusual was the encounter?

Four earlier rules 166 histories had 42,613 distinct first attachments. Both partners paid on the opening tick in 175, including 136 in world 1339. Multiple simultaneous links can contribute. Earlier anatomy snapshots can miss rapid turnover. The new observer records actual cells, including failed offers, in two independent rules 167 worlds between 15,000 and 18,000. Each SHA-256 digest of the final world matched its original archive. The table excludes pairs already gripping at load.

| First observed attachment in this window | 1338 | 1339 |
| --- | ---: | ---: |
| Pairs | 1,467 | 2,338 |
| One paid | 149 | 220 |
| Both paid | 4 | 19 |
| Both paid and a first-ever grip can be established | 0 | 12 |
| Expected pairs ready on both sides, matching time, regions and kin | 3.59 | 11.38 |
| Also matching the two tissue roles | 3.53 | 17.93 |
| First free in-range cell pairs | 5,088 | 10,692 |
| Dye raised an otherwise failing offer above threshold | 37 | 142 |
| Dye lowered a passing offer below threshold | 152 | 1,051 |
| Dye changed which side would own the link | 12 | 195 |

All 23 two-way washes removed dye at both ends of the same physical link. The expectation uses the first retained link in solver order per pair. A ready endpoint has something to remove on itself and has active cleaning tissue, available reserves and an open wash response. Within each 600-tick block, ordered region pair, recorded kin category and optionally ordered tissue pair, the expected overlap under random pairing is the product of the two ready counts divided by the group size. This is a comparison of observed endpoints. It does not simulate new contacts or guarantee that the hypothetical partners could recognize or reach each other.

Only 12 and 149 openings fell in tissue-matched groups with variation at both ends. Keeping one pair per individual left zero and 14 informative openings. Holding the same physical cleaner fixed and requiring an earlier comparable partner yielded zero and one paid vs unpaid comparison. The data give little evidence beyond local opportunity and tissue composition for a preference for other cleaners. Kin classes omit distant ancestry. A first observed encounter can have an unknown earlier history.

The water screen compares the first free offer for each pair of physical cells within reach, with the same pose and bound loads. One and three offers were ambiguous. A threshold crossing does not establish a durable grip. I chose the eye example from nine paid openings in 1339 that fell below threshold in the dry calculation. It was selected for close study.

## Verification

The full suite passed 3,688 tests with 32 skipped. Hardware tests passed 46 with five skipped. The controls and the ordinary run shared identical opening observations. The original matched the untouched 18,000 archive. Repeating all four conditions with a local reserve observer produced identical final digests for each. I checked every switch combination, event jumps, playback and reopening on a separate Chrome session. The diagram's clock stayed independent of the world in the viewer.

Checkpoint 407 and 408 produced identical complete world saves in both orders on two rules 168 populations. With WebGPU, three workers, 40 warm-up and 120 timed ticks, the 2,079-animal trial averaged 89.01 and 89.42 ms per tick respectively. The 829-animal trial averaged 36.70 and 36.68 ms. Other work ran concurrently. Neither comparison indicates a substantial speed change.

## Reproduce

Use a fresh working directory under the repository. The simulations need Chrome with WebGPU and three workers. The scripts stop on a missing archive, inconsistent timeline, mismatched outcome or lost GPU.

```sh
d=artifacts/exchange-study
mkdir -p "$d"/{release,tests,future}
for s in 1338 1339
do
  node scripts/clasp-evolution.mjs "$d/w$s" 12 "$s" 18000 3000 --rules=167 --history >"$d/w$s.log"
  node scripts/grip-opportunities.mjs "$d/w$s/tick-15000.ngz" 3000 "$d/o-$s"
  node scripts/grip-opportunities.mjs --verify "$d/o-$s" "$d/w$s"
  node scripts/grip-opportunities.mjs --report "$d/o-$s" >"$d/report-$s.json"
done
node scripts/clasp-evolution.mjs "$d/offer" 12 1339 17036 3000 "$d/w1339/tick-15000.ngz" --rules=167
node scripts/clasp-evolution.mjs "$d/eye" 12 1339 17368 3000 "$d/offer/tick-17036.ngz" --rules=167
f="$d/eye/tick-17368.ngz"
node scripts/dye-offer.mjs "$f" "$d/release" 17844 natural noWash noFlow neither
node scripts/dye-offer.mjs "$f" "$d/tests" 18000 natural eye leaf both clearEye clearBoth noWash noFlow neither
node scripts/dye-offer.mjs "$f" "$d/future" 21000 natural clearEye noWash noFlow neither
node scripts/verify-dye-offer.mjs "$d" "$d/w1339/tick-18000.ngz" >"$d/verified.json"
node scripts/pack-exchange.mjs "$d/tests" >"$d/exchangeData.mjs"
cmp "$d/exchangeData.mjs" sim-server/public/observatory/exchangeData.mjs
node scripts/record-basin.mjs --resume "$f" --camera follow --follow 4722 --partner 4900 \
  --span 70 --seconds 9 --fps 20 --ticks-per-frame 3 --width 1200 --height 880 \
  --out "$d/offer.mp4" --metadata "$d/offer.json"
```

For the earlier comparison use `node scripts/first-wash.mjs DIR ...` on complete rules 166 histories with adjacent .log files and 3,000-tick saves. Use seeds 1337, 1338, 1339 and 1340 through 24,000, 18,000, 30,000 and 18,000 respectively. The last uses 16× and the others use 12×.
